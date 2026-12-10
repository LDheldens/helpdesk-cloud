import { request, send } from './client';
import type {
  Attachment,
  Board,
  Comment,
  DashboardStats,
  Paginated,
  Project,
  ProjectMember,
  ProjectRole,
  Role,
  SystemInfo,
  Ticket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TokenResponse,
  User,
} from './types';

/** Thin, typed wrappers around the REST API. Every call that needs authentication receives the token. */

export interface TicketFilters {
  page: number;
  limit: number;
  status?: TicketStatus | '';
  priority?: TicketPriority | '';
  category?: TicketCategory | '';
  q?: string;
}

export interface TicketInput {
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status?: TicketStatus;
}

export interface TicketUpdate {
  title?: string;
  description?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  category?: TicketCategory;
  assigned_to?: string | null;
}

export interface ProjectInput {
  name: string;
  description?: string;
  color?: string;
}

function query(params: Record<string, string | number | undefined | ''>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const authApi = {
  register: (input: { full_name: string; email: string; password: string }) =>
    request<User>('/auth/register', { method: 'POST', body: input }),
  login: (email: string, password: string) =>
    request<TokenResponse>('/auth/login', { method: 'POST', body: { email, password } }),
  me: (token: string) => request<User>('/auth/me', { token }),
};

export const projectsApi = {
  list: (token: string) => request<Project[]>('/projects', { token }),
  create: (token: string, input: ProjectInput) => request<Project>('/projects', { method: 'POST', token, body: input }),
  get: (token: string, projectId: string) => request<Project>(`/projects/${projectId}`, { token }),
  update: (token: string, projectId: string, input: Partial<ProjectInput> & { archived?: boolean }) =>
    request<Project>(`/projects/${projectId}`, { method: 'PATCH', token, body: input }),
  board: (token: string, projectId: string) => request<Board>(`/projects/${projectId}/board`, { token }),
  tickets: (token: string, projectId: string, filters: TicketFilters) =>
    request<Paginated<Ticket>>(
      `/projects/${projectId}/tickets${query({
        page: filters.page,
        limit: filters.limit,
        status: filters.status,
        priority: filters.priority,
        category: filters.category,
        q: filters.q,
      })}`,
      { token },
    ),
  createTicket: (token: string, projectId: string, input: TicketInput) =>
    request<Ticket>(`/projects/${projectId}/tickets`, { method: 'POST', token, body: input }),
  members: (token: string, projectId: string) => request<ProjectMember[]>(`/projects/${projectId}/members`, { token }),
  addMember: (token: string, projectId: string, email: string, role: Exclude<ProjectRole, 'owner'>) =>
    request<ProjectMember>(`/projects/${projectId}/members`, { method: 'POST', token, body: { email, role } }),
  updateMember: (token: string, projectId: string, userId: string, role: Exclude<ProjectRole, 'owner'>) =>
    request<ProjectMember>(`/projects/${projectId}/members/${userId}`, { method: 'PATCH', token, body: { role } }),
  removeMember: (token: string, projectId: string, userId: string) =>
    request<void>(`/projects/${projectId}/members/${userId}`, { method: 'DELETE', token }),
  stats: async (token: string, projectId: string): Promise<{ stats: DashboardStats; cache: string | null }> => {
    const { data, response } = await send<DashboardStats>(`/projects/${projectId}/dashboard/stats`, { token });
    return { stats: data, cache: response.headers.get('X-Cache') };
  },
};

export const ticketsApi = {
  get: (token: string, id: string) => request<Ticket>(`/tickets/${id}`, { token }),
  update: (token: string, id: string, input: TicketUpdate) =>
    request<Ticket>(`/tickets/${id}`, { method: 'PATCH', token, body: input }),
  comments: (token: string, ticketId: string) =>
    request<Paginated<Comment>>(`/tickets/${ticketId}/comments?limit=100`, { token }),
  addComment: (token: string, ticketId: string, body: string) =>
    request<Comment>(`/tickets/${ticketId}/comments`, { method: 'POST', token, body: { body } }),
  attachments: (token: string, ticketId: string) =>
    request<Paginated<Attachment>>(`/tickets/${ticketId}/attachments?limit=100`, { token }),
  upload: (token: string, ticketId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<Attachment>(`/tickets/${ticketId}/attachments`, { method: 'POST', token, form });
  },
};

export const systemApi = {
  info: (token: string) => request<SystemInfo>('/system/info', { token }),
};

export const usersApi = {
  list: (token: string, page: number) =>
    request<Paginated<User>>(`/users${query({ page, limit: 20 })}`, { token }),
  update: (token: string, id: string, input: { role?: Role; is_active?: boolean }) =>
    request<User>(`/users/${id}`, { method: 'PATCH', token, body: input }),
};
