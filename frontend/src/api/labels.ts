import type { Role, TicketCategory, TicketPriority, TicketStatus } from './types';

// All user-facing text is Spanish; identifiers and API values stay in English.

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Abierto',
  in_progress: 'En progreso',
  resolved: 'Resuelto',
  closed: 'Cerrado',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
};

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  hardware: 'Hardware',
  software: 'Software',
  red: 'Red',
  accesos: 'Accesos',
  otros: 'Otros',
};

export const ROLE_LABELS: Record<Role, string> = {
  user: 'Usuario',
  agent: 'Agente',
  admin: 'Administrador',
};

export const STATUS_ORDER: TicketStatus[] = ['open', 'in_progress', 'resolved', 'closed'];
export const PRIORITY_ORDER: TicketPriority[] = ['high', 'medium', 'low'];
export const CATEGORY_ORDER: TicketCategory[] = ['hardware', 'software', 'red', 'accesos', 'otros'];

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [days && `${days} d`, hours && `${hours} h`, minutes && `${minutes} min`, `${seconds} s`];
  return parts.filter(Boolean).join(' ');
}

export const ROLE_PROJECT_LABELS: Record<'owner' | 'editor' | 'viewer', string> = {
  owner: 'Propietario',
  editor: 'Editor',
  viewer: 'Lector',
};

/** Accent colors offered when creating a project (keys are stored in the database). */
export const PROJECT_COLORS: Record<string, string> = {
  blue: '#2563eb',
  green: '#16a34a',
  purple: '#7c3aed',
  red: '#dc2626',
  orange: '#ea580c',
  teal: '#0d9488',
  pink: '#db2777',
  slate: '#475569',
};

export const PROJECT_COLOR_KEYS = Object.keys(PROJECT_COLORS);

export function projectColor(key: string): string {
  return PROJECT_COLORS[key] ?? PROJECT_COLORS.blue;
}

/** Initials for avatars: "Ana Pérez" -> "AP". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Stable hue per name, so an avatar always has the same color. */
export function avatarHue(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

export function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `hace ${days} d`;
}
