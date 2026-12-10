// Mirrors the DTOs returned by the backend (snake_case, timestamps in UTC ISO strings).

export type Role = 'user' | 'agent' | 'admin';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'medium' | 'high';
export type TicketCategory = 'hardware' | 'software' | 'red' | 'accesos' | 'otros';
export type CommentKind = 'user' | 'system';
export type ProjectRole = 'owner' | 'editor' | 'viewer';

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface UserSummary {
  id: string;
  full_name: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
}

export interface Ticket {
  id: string;
  project_id: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  created_by: string;
  creator: UserSummary | null;
  assigned_to: string | null;
  assignee: UserSummary | null;
  sla_due_at: string;
  sla_breached: boolean;
  created_at: string;
  updated_at: string;
}

export interface Comment {
  id: string;
  ticket_id: string;
  author_id: string | null;
  author: UserSummary | null;
  body: string;
  kind: CommentKind;
  created_at: string;
}

export interface Attachment {
  id: string;
  ticket_id: string;
  uploaded_by: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
  download_url: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  owner_id: string;
  archived: boolean;
  role: ProjectRole;
  member_count: number;
  ticket_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  user_id: string;
  full_name: string;
  email: string | null;
  role: ProjectRole;
  is_active: boolean;
  created_at: string;
}

export interface BoardColumn {
  status: TicketStatus;
  count: number;
  tickets: Ticket[];
}

export interface Board {
  project: Project;
  members: ProjectMember[];
  columns: BoardColumn[];
  generated_at: string;
}

export interface DashboardStats {
  project_id: string;
  total: number;
  by_status: Record<TicketStatus, number>;
  by_priority: Record<TicketPriority, number>;
  sla_breached: number;
  created_last_24h: number;
  generated_at: string;
}

export type ComponentStatus = 'up' | 'down' | 'disabled';

export interface SystemInfo {
  instance_id: string;
  version: string;
  environment: string;
  started_at: string;
  uptime_seconds: number;
  node_version: string;
  storage_provider: string;
  dependencies: {
    database: { status: 'up' | 'down'; latency_ms?: number; error?: string };
    redis: { status: ComponentStatus; circuit: string | null };
    storage: { status: 'up' | 'down'; provider: string; circuit: string | null; error?: string };
  };
}
