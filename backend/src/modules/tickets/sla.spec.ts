import { TicketPriority } from '../../database/entities/enums';
import { computeSlaDueAt, isSlaBreached, SLA_HOURS } from './sla';

describe('SLA', () => {
  const createdAt = new Date('2026-01-10T08:00:00.000Z');

  it('defines 4h / 24h / 72h for high / medium / low priority', () => {
    expect(SLA_HOURS).toEqual({ high: 4, medium: 24, low: 72 });
  });

  it.each([
    [TicketPriority.HIGH, '2026-01-10T12:00:00.000Z'],
    [TicketPriority.MEDIUM, '2026-01-11T08:00:00.000Z'],
    [TicketPriority.LOW, '2026-01-13T08:00:00.000Z'],
  ])('computes the due date for %s priority', (priority, expected) => {
    expect(computeSlaDueAt(priority, createdAt).toISOString()).toBe(expected);
  });

  it('does not mutate the creation date', () => {
    const copy = new Date(createdAt.getTime());
    computeSlaDueAt(TicketPriority.HIGH, createdAt);
    expect(createdAt.getTime()).toBe(copy.getTime());
  });

  it('is breached only when the due instant is strictly in the past', () => {
    const due = new Date('2026-01-10T12:00:00.000Z');
    expect(isSlaBreached(due, new Date('2026-01-10T11:59:59.999Z'))).toBe(false);
    expect(isSlaBreached(due, due)).toBe(false);
    expect(isSlaBreached(due, new Date('2026-01-10T12:00:00.001Z'))).toBe(true);
  });
});
