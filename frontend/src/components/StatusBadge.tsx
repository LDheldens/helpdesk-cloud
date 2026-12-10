import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../api/labels';
import type { TicketPriority, TicketStatus } from '../api/types';

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`badge status-${status}`}>{STATUS_LABELS[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <span className={`badge priority-${priority}`}>{PRIORITY_LABELS[priority]}</span>;
}

export function CategoryLabel({ category }: { category: keyof typeof CATEGORY_LABELS }) {
  return <span>{CATEGORY_LABELS[category]}</span>;
}
