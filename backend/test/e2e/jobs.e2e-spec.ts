import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Ticket } from '../../src/database/entities/ticket.entity';
import { TicketPriority, TicketStatus } from '../../src/database/entities/enums';
import {
  createJobHandlers,
  JOB_TYPES,
  NOTIFICATION_COMMENT,
  SLA_BREACH_COMMENT,
  SLA_LOCK_KEY,
} from '../../src/modules/jobs/handlers';
import { ClaimedJob, JobQueue } from '../../src/modules/jobs/job-queue';
import { JobHandler, JobWorker, NonRetryableJobError } from '../../src/modules/jobs/job-worker';
import { JOB_QUEUE } from '../../src/modules/jobs/jobs.module';
import {
  bearer,
  createProject,
  createTestApp,
  registerUser,
  resetDatabase,
  silentLogger,
  ticketPayload,
} from './helpers';

const MAX_ATTEMPTS = 3;

describe('Jobs queue, worker and SLA sweep (e2e)', () => {
  let app: NestExpressApplication;
  let server: Parameters<typeof request>[0];
  let ds: DataSource;
  let queue: JobQueue;

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    server = app.getHttpServer();
    ds = app.get(DataSource);
    queue = app.get<JobQueue>(JOB_QUEUE);
  });

  afterAll(async () => {
    await app?.close();
  });

  const workerWith = (handlers: Map<string, JobHandler>, backoffBaseMs = 5) =>
    new JobWorker(queue, handlers, {
      pollIntervalMs: 10,
      visibilityTimeoutSeconds: 60,
      backoffBaseMs,
      backoffMaxMs: 50,
      logger: silentLogger,
    });

  const jobRow = async (id: string) =>
    (
      await ds.query(
        'SELECT status, attempts, max_attempts, last_error, locked_at FROM jobs WHERE id = $1',
        [id],
      )
    )[0] as {
      status: string;
      attempts: number;
      max_attempts: number;
      last_error: string | null;
      locked_at: Date | null;
    };

  const systemComments = async (ticketId: string, body: string) =>
    (await ds.query<{ id: string }[]>(
      "SELECT id FROM comments WHERE ticket_id = $1 AND kind = 'system' AND body = $2",
      [ticketId, body],
    )) as {
      id: string;
    }[];

  it('creates the notification job in the same transaction as the ticket, then the worker adds a system comment', async () => {
    const user = await registerUser(server, 'job-notify');
    const project = await createProject(server, user);
    const created = await request(server)
      .post(`/api/v1/projects/${project.id}/tickets`)
      .set(bearer(user))
      .send(ticketPayload())
      .expect(201);
    const ticketId = created.body.id as string;

    const pending = (await ds.query<{ id: string; payload: { ticket_id: string } }[]>(
      "SELECT id, payload FROM jobs WHERE type = $1 AND payload->>'ticket_id' = $2",
      [JOB_TYPES.TICKET_CREATED_NOTIFICATION, ticketId],
    )) as { id: string; payload: { ticket_id: string } }[];
    expect(pending).toHaveLength(1);

    const worker = workerWith(createJobHandlers(ds, silentLogger));
    // Process the queue until empty: other jobs from earlier tests may be pending too.
    while (await worker.tick()) {
      // keep draining
    }

    expect(await systemComments(ticketId, NOTIFICATION_COMMENT)).toHaveLength(1);
    const comments = await request(server)
      .get(`/api/v1/tickets/${ticketId}/comments`)
      .set(bearer(user))
      .expect(200);
    expect(
      comments.body.data.some(
        (c: { kind: string; author: unknown }) => c.kind === 'system' && c.author === null,
      ),
    ).toBe(true);
    expect((await jobRow(pending[0].id)).status).toBe('done');
  });

  it('is idempotent: running the notification handler twice writes one comment', async () => {
    const user = await registerUser(server, 'job-idem');
    const project = await createProject(server, user);
    const created = await request(server)
      .post(`/api/v1/projects/${project.id}/tickets`)
      .set(bearer(user))
      .send(ticketPayload())
      .expect(201);
    const handlers = createJobHandlers(ds, silentLogger);
    const job: ClaimedJob = {
      id: 'manual',
      type: JOB_TYPES.TICKET_CREATED_NOTIFICATION,
      payload: { ticket_id: created.body.id as string },
      attempts: 1,
      max_attempts: MAX_ATTEMPTS,
    };
    await handlers.get(JOB_TYPES.TICKET_CREATED_NOTIFICATION)!(job);
    await handlers.get(JOB_TYPES.TICKET_CREATED_NOTIFICATION)!(job);
    expect(await systemComments(created.body.id as string, NOTIFICATION_COMMENT)).toHaveLength(1);
  });

  it('lets competing workers share jobs without processing any job twice', async () => {
    const seen: string[] = [];
    const handlers = new Map<string, JobHandler>([
      [
        'test_count',
        async (job) => {
          seen.push(job.id);
          await new Promise((resolve) => setTimeout(resolve, 2));
        },
      ],
    ]);
    for (let i = 0; i < 40; i++) {
      await queue.enqueue(ds.manager, 'test_count', { n: i });
    }
    await ds.query("DELETE FROM jobs WHERE type <> 'test_count' AND status = 'pending'");

    const workers = [workerWith(handlers), workerWith(handlers), workerWith(handlers)];
    await Promise.all(
      workers.map(async (worker) => {
        while (await worker.tick()) {
          // drain concurrently
        }
      }),
    );

    expect(seen).toHaveLength(40);
    expect(new Set(seen).size).toBe(40);
  });

  it('retries a failing job with backoff and completes it on the next attempt', async () => {
    let calls = 0;
    const handlers = new Map<string, JobHandler>([
      [
        'test_flaky',
        () => {
          calls++;
          return calls === 1 ? Promise.reject(new Error('transient failure')) : Promise.resolve();
        },
      ],
    ]);
    const id = await queue.enqueue(ds.manager, 'test_flaky', {});
    const worker = workerWith(handlers, 20);

    await worker.tick();
    expect(await jobRow(id)).toMatchObject({
      status: 'pending',
      attempts: 1,
      last_error: 'transient failure',
    });

    // Wait out the backoff (20 ms base), then the job is due again.
    await new Promise((resolve) => setTimeout(resolve, 60));
    await worker.tick();
    expect(await jobRow(id)).toMatchObject({ status: 'done', attempts: 2 });
  });

  it('moves a job to dead-letter ("failed") after JOB_MAX_ATTEMPTS', async () => {
    const handlers = new Map<string, JobHandler>([
      ['test_broken', () => Promise.reject(new Error('always broken'))],
    ]);
    const id = await queue.enqueue(ds.manager, 'test_broken', {}, { maxAttempts: 2 });
    const worker = workerWith(handlers, 1);

    await worker.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await worker.tick();

    expect(await jobRow(id)).toMatchObject({
      status: 'failed',
      attempts: 2,
      last_error: 'always broken',
    });
  });

  it('fails non-retryable errors and unknown job types immediately', async () => {
    const handlers = new Map<string, JobHandler>([
      ['test_bad_payload', () => Promise.reject(new NonRetryableJobError('payload is invalid'))],
    ]);
    const bad = await queue.enqueue(ds.manager, 'test_bad_payload', {});
    const unknown = await queue.enqueue(ds.manager, 'test_unregistered', {});
    const worker = workerWith(handlers);
    await worker.tick();
    await worker.tick();
    expect(await jobRow(bad)).toMatchObject({ status: 'failed', attempts: 1 });
    expect(await jobRow(unknown)).toMatchObject({ status: 'failed', attempts: 1 });
  });

  it('returns running jobs with an expired visibility timeout to the queue (or dead-letters them)', async () => {
    const stale = await queue.enqueue(ds.manager, 'test_stale', {}, { maxAttempts: 5 });
    const exhausted = await queue.enqueue(ds.manager, 'test_stale', {}, { maxAttempts: 1 });
    await ds.query(
      `UPDATE jobs SET status = 'running', attempts = 1, locked_at = now() - interval '10 minutes'
       WHERE id = ANY($1::uuid[])`,
      [[stale, exhausted]],
    );

    const released = await queue.releaseStale(60);
    expect(released).toBe(2);
    expect(await jobRow(stale)).toMatchObject({ status: 'pending', locked_at: null });
    expect(await jobRow(exhausted)).toMatchObject({ status: 'failed' });
  });

  it('runs the SLA sweep: marks overdue tickets once and adds a system comment', async () => {
    const user = await registerUser(server, 'job-sla');
    const project = await createProject(server, user);
    const created = await request(server)
      .post(`/api/v1/projects/${project.id}/tickets`)
      .set(bearer(user))
      .send(ticketPayload({ priority: 'high' }))
      .expect(201);
    const ticketId = created.body.id as string;
    // Push the creation and deadline into the past, simulating a ticket that waited too long.
    await ds.getRepository(Ticket).update(ticketId, {
      created_at: new Date(Date.now() - 10 * 3600 * 1000),
      sla_due_at: new Date(Date.now() - 6 * 3600 * 1000),
      status: TicketStatus.OPEN,
      priority: TicketPriority.HIGH,
    });

    const handlers = createJobHandlers(ds, silentLogger);
    const sla = handlers.get(JOB_TYPES.SLA_CHECK)!;
    await sla({
      id: 'sweep-1',
      type: JOB_TYPES.SLA_CHECK,
      payload: {},
      attempts: 1,
      max_attempts: 3,
    });

    expect((await ds.getRepository(Ticket).findOneByOrFail({ id: ticketId })).sla_breached).toBe(
      true,
    );
    expect(await systemComments(ticketId, SLA_BREACH_COMMENT)).toHaveLength(1);

    await sla({
      id: 'sweep-2',
      type: JOB_TYPES.SLA_CHECK,
      payload: {},
      attempts: 1,
      max_attempts: 3,
    });
    expect(await systemComments(ticketId, SLA_BREACH_COMMENT)).toHaveLength(1);
  });

  it('skips the SLA sweep when another worker holds the advisory lock', async () => {
    const user = await registerUser(server, 'job-lock');
    const project = await createProject(server, user);
    const created = await request(server)
      .post(`/api/v1/projects/${project.id}/tickets`)
      .set(bearer(user))
      .send(ticketPayload())
      .expect(201);
    const ticketId = created.body.id as string;
    await ds.getRepository(Ticket).update(ticketId, { sla_due_at: new Date(Date.now() - 60_000) });

    const holder = ds.createQueryRunner();
    await holder.connect();
    try {
      await holder.query('SELECT pg_advisory_lock($1)', [SLA_LOCK_KEY]);
      await createJobHandlers(ds, silentLogger).get(JOB_TYPES.SLA_CHECK)!({
        id: 'sweep-locked',
        type: JOB_TYPES.SLA_CHECK,
        payload: {},
        attempts: 1,
        max_attempts: 3,
      });
      expect((await ds.getRepository(Ticket).findOneByOrFail({ id: ticketId })).sla_breached).toBe(
        false,
      );
    } finally {
      await holder.query('SELECT pg_advisory_unlock($1)', [SLA_LOCK_KEY]);
      await holder.release();
    }
  });

  it('keeps a single pending SLA sweep when the scheduler enqueues repeatedly', async () => {
    await ds.query("DELETE FROM jobs WHERE type = 'sla_check'");
    expect(await queue.enqueueIfNoneActive(JOB_TYPES.SLA_CHECK, {})).toBe(true);
    expect(await queue.enqueueIfNoneActive(JOB_TYPES.SLA_CHECK, {})).toBe(false);
    const [{ n }] = await ds.query(
      "SELECT COUNT(*)::int AS n FROM jobs WHERE type = 'sla_check' AND status = 'pending'",
    );
    expect(n).toBe(1);
  });
});
