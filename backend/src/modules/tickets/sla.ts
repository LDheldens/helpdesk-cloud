import { TicketPriority } from '../../database/entities/enums';

/** Response-time SLA per priority, in hours (requirements: high=4h, medium=24h, low=72h). */
export const SLA_HOURS: Readonly<Record<TicketPriority, number>> = {
  [TicketPriority.HIGH]: 4,
  [TicketPriority.MEDIUM]: 24,
  [TicketPriority.LOW]: 72,
};

const HOUR_MS = 60 * 60 * 1000;

/** Returns the instant (UTC) at which a ticket with `priority` created at `createdAt` breaches its SLA. */
export function computeSlaDueAt(priority: TicketPriority, createdAt: Date): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[priority] * HOUR_MS);
}

/** A ticket breaches its SLA when the due instant is strictly in the past. */
export function isSlaBreached(slaDueAt: Date, now: Date): boolean {
  return slaDueAt.getTime() < now.getTime();
}
