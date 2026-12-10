import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { rowsOf } from '../../database/query-rows';
import { JobHandler, NonRetryableJobError } from './job-worker';

export const JOB_TYPES = {
  TICKET_CREATED_NOTIFICATION: 'ticket_created_notification',
  SLA_CHECK: 'sla_check',
} as const;

export const NOTIFICATION_COMMENT = 'Notificación enviada al equipo de soporte (simulada)';
export const SLA_BREACH_COMMENT = 'SLA vencido: el ticket superó su plazo de atención (sistema)';

/** Session-level advisory lock key for the SLA sweep (only one sweep runs at a time cluster-wide). */
export const SLA_LOCK_KEY = 728194002;

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new NonRetryableJobError(`Job payload field "${field}" is missing or invalid`);
  }
  return value;
}

/**
 * Handlers for every job type. Each one is idempotent, so a retry after a crash never duplicates effects.
 */
export function createJobHandlers(dataSource: DataSource, logger: Logger): Map<string, JobHandler> {
  const handlers = new Map<string, JobHandler>();

  handlers.set(JOB_TYPES.TICKET_CREATED_NOTIFICATION, async (job) => {
    const ticketId = requireString(job.payload.ticket_id, 'ticket_id');
    const tickets = await dataSource.query<{ id: string; title: string; priority: string }[]>(
      'SELECT id, title, priority FROM tickets WHERE id = $1',
      [ticketId],
    );
    const ticket = tickets[0];
    if (!ticket) {
      logger.warn(
        JSON.stringify({
          event: 'notification_skipped',
          reason: 'ticket_not_found',
          ticket_id: ticketId,
        }),
      );
      return;
    }

    await dataSource.transaction(async (manager) => {
      // Idempotency: a previous attempt may already have written the comment.
      const existing = await manager.query(
        `SELECT 1 FROM comments WHERE ticket_id = $1 AND kind = 'system' AND body = $2 LIMIT 1`,
        [ticketId, NOTIFICATION_COMMENT],
      );
      if (existing.length === 0) {
        await manager.query(
          `INSERT INTO comments (ticket_id, author_id, body, kind) VALUES ($1, NULL, $2, 'system')`,
          [ticketId, NOTIFICATION_COMMENT],
        );
      }
    });

    // Simulated delivery: a real provider (email, Teams, ...) would be called here.
    logger.log(
      JSON.stringify({
        event: 'ticket_notification_sent',
        simulated: true,
        ticket_id: ticket.id,
        title: ticket.title,
        priority: ticket.priority,
      }),
    );
  });

  handlers.set(JOB_TYPES.SLA_CHECK, async () => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    try {
      // Session-level lock on a dedicated connection: if another worker is sweeping, skip this run.
      const lockRows = (await runner.query('SELECT pg_try_advisory_lock($1) AS locked', [
        SLA_LOCK_KEY,
      ])) as {
        locked: boolean;
      }[];
      if (!lockRows[0]?.locked) {
        logger.log(
          JSON.stringify({ event: 'sla_check_skipped', reason: 'lock_held_by_another_worker' }),
        );
        return;
      }
      try {
        await runner.startTransaction();
        const breached = rowsOf<{ id: string }>(
          await runner.query(
            `UPDATE tickets SET sla_breached = true, updated_at = now()
           WHERE sla_breached = false AND sla_due_at < now()
           RETURNING id`,
          ),
        );
        if (breached.length > 0) {
          await runner.query(
            `INSERT INTO comments (ticket_id, author_id, body, kind)
             SELECT ticket_id, NULL, $2, 'system' FROM unnest($1::uuid[]) AS ticket_id`,
            [breached.map((row) => row.id), SLA_BREACH_COMMENT],
          );
        }
        await runner.commitTransaction();
        logger.log(JSON.stringify({ event: 'sla_check_completed', breached_now: breached.length }));
      } catch (error) {
        if (runner.isTransactionActive) {
          await runner.rollbackTransaction();
        }
        throw error;
      } finally {
        await runner.query('SELECT pg_advisory_unlock($1)', [SLA_LOCK_KEY]).catch(() => undefined);
      }
    } finally {
      await runner.release();
    }
  });

  return handlers;
}
