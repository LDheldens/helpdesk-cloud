import { backoffDelay, sleep } from '../../common/resilience/retry.util';
import { ClaimedJob, JobQueue } from './job-queue';

export type JobHandler = (job: ClaimedJob) => Promise<void>;

/** Thrown by a handler (or for unknown types) when retrying cannot help. Moves the job straight to "failed". */
export class NonRetryableJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableJobError';
  }
}

export interface JobWorkerOptions {
  pollIntervalMs: number;
  visibilityTimeoutSeconds: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
  logger: { log(message: string): void; warn(message: string): void; error(message: string): void };
  onFinished?: (type: string, status: 'done' | 'pending' | 'failed', durationMs: number) => void;
}

/**
 * Competing consumer: one job at a time per worker process. Run several processes (or containers)
 * against the same database and each job is handled by exactly one of them.
 * Shutdown is cooperative: stop() lets the job in progress finish before the loop exits.
 */
export class JobWorker {
  private stopping = false;
  private loop: Promise<void> | null = null;

  constructor(
    private readonly queue: JobQueue,
    private readonly handlers: ReadonlyMap<string, JobHandler>,
    private readonly options: JobWorkerOptions,
  ) {}

  start(): void {
    if (!this.loop) {
      this.loop = this.run();
    }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    await this.loop;
  }

  /** Processes at most one job. Returns false when the queue had nothing due. */
  async tick(): Promise<boolean> {
    await this.queue.releaseStale(this.options.visibilityTimeoutSeconds);
    const job = await this.queue.claimNext();
    if (!job) {
      return false;
    }
    await this.execute(job);
    return true;
  }

  private async run(): Promise<void> {
    while (!this.stopping) {
      let processed = false;
      try {
        processed = await this.tick();
      } catch (error) {
        // Database unavailable or similar: log and keep polling; the loop must not die.
        this.options.logger.error(`Job loop error: ${String(error)}`);
      }
      if (!processed && !this.stopping) {
        await sleep(this.options.pollIntervalMs);
      }
    }
  }

  private async execute(job: ClaimedJob): Promise<void> {
    const started = Date.now();
    const handler = this.handlers.get(job.type);
    try {
      if (!handler) {
        throw new NonRetryableJobError(`No handler registered for job type "${job.type}"`);
      }
      await handler(job);
      await this.queue.markDone(job.id);
      this.options.onFinished?.(job.type, 'done', Date.now() - started);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const nonRetryable = error instanceof NonRetryableJobError;
      const delayMs = backoffDelay(
        job.attempts,
        this.options.backoffBaseMs,
        this.options.backoffMaxMs,
      );
      const status = await this.queue.markFailed(job, message, delayMs, nonRetryable);
      this.options.logger.warn(
        JSON.stringify({
          event: 'job_failed',
          job_id: job.id,
          type: job.type,
          attempt: job.attempts,
          status,
          error: message,
        }),
      );
      this.options.onFinished?.(job.type, status, Date.now() - started);
    }
  }
}
