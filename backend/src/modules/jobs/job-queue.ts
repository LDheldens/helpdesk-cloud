import { DataSource, EntityManager } from 'typeorm';
import { rowsOf } from '../../database/query-rows';

export interface ClaimedJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

export interface EnqueueOptions {
  maxAttempts?: number;
  runAfter?: Date;
}

/**
 * Durable queue in the `jobs` table.
 * - enqueue() takes an EntityManager so the job can be written in the SAME transaction as the business change.
 * - claimNext() uses SELECT ... FOR UPDATE SKIP LOCKED: competing workers never receive the same job.
 * - Stale "running" jobs (worker died) are returned to "pending" after the visibility timeout.
 *
 * Enum columns are cast explicitly in CASE expressions, because PostgreSQL cannot infer them there.
 */
export class JobQueue {
  constructor(
    private readonly dataSource: DataSource,
    private readonly defaultMaxAttempts: number,
  ) {}

  async enqueue(
    manager: EntityManager,
    type: string,
    payload: Record<string, unknown>,
    options: EnqueueOptions = {},
  ): Promise<string> {
    const result = await manager.query(
      `INSERT INTO jobs (type, payload, max_attempts, run_after)
       VALUES ($1, $2::jsonb, $3, $4)
       RETURNING id`,
      [
        type,
        JSON.stringify(payload),
        options.maxAttempts ?? this.defaultMaxAttempts,
        options.runAfter ?? new Date(),
      ],
    );
    return rowsOf<{ id: string }>(result)[0].id;
  }

  /** Adds a job only when no job of this type is pending or running (used by periodic schedulers). */
  async enqueueIfNoneActive(type: string, payload: Record<string, unknown>): Promise<boolean> {
    const rows = rowsOf<{ id: string }>(
      await this.dataSource.query(
        `INSERT INTO jobs (type, payload, max_attempts, run_after)
       SELECT $1::varchar, $2::jsonb, $3, now()
       WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE type = $1 AND status IN ('pending', 'running'))
       RETURNING id`,
        [type, JSON.stringify(payload), this.defaultMaxAttempts],
      ),
    );
    return rows.length > 0;
  }

  /** Atomically moves one due job to "running" and increments its attempt counter. */
  async claimNext(): Promise<ClaimedJob | null> {
    return this.dataSource.transaction(async (manager) => {
      const candidates = await manager.query<{ id: string }[]>(
        `SELECT id FROM jobs
         WHERE status = 'pending' AND run_after <= now()
         ORDER BY run_after ASC, created_at ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
      );
      if (candidates.length === 0) {
        return null;
      }
      const rows = rowsOf<ClaimedJob>(
        await manager.query(
          `UPDATE jobs
         SET status = 'running', attempts = attempts + 1, locked_at = now(), updated_at = now()
         WHERE id = $1
         RETURNING id, type, payload, attempts, max_attempts`,
          [candidates[0].id],
        ),
      );
      return rows[0];
    });
  }

  async markDone(id: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE jobs SET status = 'done', locked_at = NULL, last_error = NULL, updated_at = now() WHERE id = $1`,
      [id],
    );
  }

  /**
   * Retries with the given delay, or moves the job to dead-letter ("failed") when attempts are exhausted
   * or the error is not retryable.
   */
  async markFailed(
    job: ClaimedJob,
    error: string,
    delayMs: number,
    nonRetryable: boolean,
  ): Promise<'pending' | 'failed'> {
    const rows = rowsOf<{ status: 'pending' | 'failed' }>(
      await this.dataSource.query(
        `UPDATE jobs
       SET status = CASE WHEN $4::boolean OR attempts >= max_attempts
                         THEN 'failed'::jobs_status_enum
                         ELSE 'pending'::jobs_status_enum END,
           run_after = now() + make_interval(secs => $2::double precision),
           locked_at = NULL,
           last_error = $3,
           updated_at = now()
       WHERE id = $1
       RETURNING status`,
        [job.id, delayMs / 1000, error.slice(0, 2000), nonRetryable],
      ),
    );
    return rows[0].status;
  }

  /** Returns jobs whose worker vanished (running longer than the visibility timeout) to the queue. */
  async releaseStale(visibilityTimeoutSeconds: number): Promise<number> {
    const rows = rowsOf<{ id: string }>(
      await this.dataSource.query(
        `UPDATE jobs
       SET status = CASE WHEN attempts >= max_attempts
                         THEN 'failed'::jobs_status_enum
                         ELSE 'pending'::jobs_status_enum END,
           locked_at = NULL,
           run_after = now(),
           last_error = 'Visibility timeout expired: the worker processing this job is presumed dead',
           updated_at = now()
       WHERE status = 'running' AND locked_at < now() - make_interval(secs => $1::double precision)
       RETURNING id`,
        [visibilityTimeoutSeconds],
      ),
    );
    return rows.length;
  }

  async depthByStatus(): Promise<Record<string, number>> {
    const rows = await this.dataSource.query<{ status: string; n: number }[]>(
      'SELECT status, COUNT(*)::int AS n FROM jobs GROUP BY status',
    );
    const depth: Record<string, number> = { pending: 0, running: 0, done: 0, failed: 0 };
    for (const row of rows) depth[row.status] = row.n;
    return depth;
  }
}
