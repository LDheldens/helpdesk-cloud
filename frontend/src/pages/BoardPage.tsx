import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Link, useNavigate, useParams } from 'react-router';
import {
  CATEGORY_LABELS,
  relativeTime,
  ROLE_PROJECT_LABELS,
  STATUS_LABELS,
  STATUS_ORDER,
  projectColor,
} from '../api/labels';
import { projectsApi, ticketsApi } from '../api/services';
import type { Board, BoardColumn, ProjectRole, Ticket, TicketStatus } from '../api/types';
import { useSession } from '../auth/session';
import { Avatar } from '../components/Avatar';
import { CardModal } from '../components/CardModal';
import { ErrorMessage } from '../components/ErrorMessage';
import { AlertIcon, BoardIcon, ChartIcon, ClockIcon, HomeIcon, PlusIcon, TagIcon, UsersIcon } from '../components/Icons';
import { PriorityBadge } from '../components/StatusBadge';

const COLUMN_ACCENT: Record<TicketStatus, string> = {
  open: '#2563eb',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#64748b',
};

interface CardViewProps {
  ticket: Ticket;
  draggable: boolean;
  onOpen: () => void;
}

function CardView({ ticket, draggable, onOpen }: CardViewProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: ticket.id,
    disabled: !draggable,
  });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`board-card prio-${ticket.priority}${isDragging ? ' dragging' : ''}`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
    >
      <div className="card-top">
        <PriorityBadge priority={ticket.priority} />
        {ticket.sla_breached ? (
          <span className="card-sla" title="SLA incumplido">
            <AlertIcon size={14} />
          </span>
        ) : null}
      </div>
      <p className="card-title">{ticket.title}</p>
      {ticket.description ? <p className="card-desc">{ticket.description}</p> : null}
      <div className="card-footer">
        <span className="card-meta">
          <TagIcon size={12} /> {CATEGORY_LABELS[ticket.category]} · {relativeTime(ticket.updated_at)}
        </span>
        {ticket.assignee ? <Avatar name={ticket.assignee.full_name} size={22} /> : <span className="card-unassigned" />}
      </div>
    </div>
  );
}

interface ColumnViewProps {
  column: BoardColumn;
  projectId: string;
  role: ProjectRole;
  onOpen: (ticketId: string) => void;
  onQuickAdd: (status: TicketStatus) => void;
}

function ColumnView({ column, projectId, role, onOpen, onQuickAdd }: ColumnViewProps) {
  const { setNodeRef, isOver } = useDroppable({ id: column.status });
  const editable = role !== 'viewer';
  return (
    <section
      ref={setNodeRef}
      className={`board-column col-${column.status}${isOver ? ' over' : ''}`}
      aria-label={STATUS_LABELS[column.status]}
    >
      <header className="column-header">
        <span className="column-dot" style={{ background: COLUMN_ACCENT[column.status] }} />
        <h2>{STATUS_LABELS[column.status]}</h2>
        <span className="column-count">{column.count}</span>
      </header>
      <div className="column-body">
        {column.tickets.map((ticket) => (
          <CardView key={ticket.id} ticket={ticket} draggable={editable} onOpen={() => onOpen(ticket.id)} />
        ))}
        {column.tickets.length === 0 ? <p className="column-empty">Suelta aquí una tarjeta.</p> : null}
      </div>
      {editable ? (
        <button type="button" className="column-add" onClick={() => onQuickAdd(column.status)}>
          <PlusIcon size={14} /> Añadir tarjeta
        </button>
      ) : null}
      {column.count > column.tickets.length ? (
        <p className="column-more muted small">Mostrando {column.tickets.length} de {column.count}</p>
      ) : null}
      <span className="sr-only">Proyecto {projectId}</span>
    </section>
  );
}

export function BoardPage() {
  const { projectId = '', ticketId } = useParams();
  const { token } = useSession();
  const navigate = useNavigate();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState<TicketStatus | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDesc, setQuickDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const refresh = useCallback(async () => {
    if (!token) return;
    const data = await projectsApi.board(token, projectId);
    setBoard(data);
    setError(null);
  }, [token, projectId]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    projectsApi
      .board(token, projectId)
      .then((data) => {
        if (!cancelled) setBoard(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, projectId]);

  const activeTicket = useMemo(
    () => board?.columns.flatMap((column) => column.tickets).find((ticket) => ticket.id === activeId) ?? null,
    [board, activeId],
  );

  const columns = useMemo(
    () => STATUS_ORDER.map((status) => board?.columns.find((column) => column.status === status)).filter(Boolean) as BoardColumn[],
    [board],
  );

  const moveTicket = async (ticketId: string, target: TicketStatus) => {
    const source = board?.columns.find((column) => column.tickets.some((ticket) => ticket.id === ticketId));
    if (!source || source.status === target || !board) return;
    const ticket = source.tickets.find((item) => item.id === ticketId)!;
    const optimistic: Board = {
      ...board,
      columns: board.columns.map((column) => {
        if (column.status === source.status) {
          return { ...column, count: column.count - 1, tickets: column.tickets.filter((item) => item.id !== ticketId) };
        }
        if (column.status === target) {
          return { ...column, count: column.count + 1, tickets: [{ ...ticket, status: target }, ...column.tickets] };
        }
        return column;
      }),
    };
    setBoard(optimistic);
    if (!token) return;
    try {
      await ticketsApi.update(token, ticketId, { status: target });
    } catch (err) {
      setError(err);
    } finally {
      await refresh().catch(() => undefined);
    }
  };

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const target = event.over?.id as TicketStatus | undefined;
    if (target) void moveTicket(String(event.active.id), target);
  };

  const openQuickAdd = (status: TicketStatus) => {
    setQuickAdd(status);
    setQuickTitle('');
    setQuickDesc('');
  };

  const submitQuickAdd = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !quickAdd) return;
    setSaving(true);
    try {
      await projectsApi.createTicket(token, projectId, {
        title: quickTitle,
        description: quickDesc,
        category: 'otros',
        priority: 'medium',
        status: quickAdd,
      });
      setQuickAdd(null);
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  if (error && !board) {
    return (
      <section className="spin">
        <ErrorMessage error={error} />
        <Link to="/">Volver a mis proyectos</Link>
      </section>
    );
  }

  if (!board) {
    return (
      <section className="skeleton-board">
        {STATUS_ORDER.map((status) => (
          <div key={status} className="skeleton-column" />
        ))}
      </section>
    );
  }

  const { project, members } = board;
  const editable = project.role !== 'viewer';

  return (
    <section className="board-page">
      <header className="board-header">
        <div className="board-heading">
          <div className="board-crumbs">
            <Link to="/">
              <HomeIcon size={13} /> Mis proyectos
            </Link>
            <span>/</span>
            <span>{project.name}</span>
          </div>
          <h1>
            <span className="project-chip" style={{ background: projectColor(project.color) }} />
            {project.name}
            <span className={`role-badge role-${project.role}`}>{ROLE_PROJECT_LABELS[project.role]}</span>
          </h1>
          <div className="board-sub">
            <span className="chip">
              <BoardIcon size={13} /> {board.columns.reduce((total, column) => total + column.count, 0)} tarjetas
            </span>
            <span className="chip">
              <UsersIcon size={13} /> {members.length} miembros
            </span>
            <span className="chip">
              <ClockIcon size={13} /> Actualizado {relativeTime(board.generated_at)}
            </span>
            {project.description ? <span className="muted small">{project.description}</span> : null}
          </div>
        </div>
        <div className="board-actions">
          <div className="member-stack" title="Miembros del proyecto">
            {members.slice(0, 4).map((member) => (
              <Avatar key={member.user_id} name={member.full_name} size={28} />
            ))}
            {members.length > 4 ? <span className="member-more">+{members.length - 4}</span> : null}
          </div>
          <Link to={`/p/${project.id}/panel`} className="button secondary">
            <ChartIcon size={16} /> Panel
          </Link>
          <Link to={`/p/${project.id}/miembros`} className="button secondary">
            <UsersIcon size={16} /> Miembros
          </Link>
        </div>
      </header>

      <ErrorMessage error={error} />

      {columns.length === 0 ? (
        <div className="empty-state">
          <BoardIcon size={32} />
          <p>Este tablero no tiene columnas.</p>
        </div>
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div className="board-columns">
            {columns.map((column) => (
              <div key={column.status} className="column-wrap">
                <ColumnView
                  column={column}
                  projectId={project.id}
                  role={project.role}
                  onOpen={(id) => navigate(`/p/${project.id}/c/${id}`)}
                  onQuickAdd={openQuickAdd}
                />
                {quickAdd === column.status ? (
                  <form className="quick-add" onSubmit={submitQuickAdd}>
                    <input
                      autoFocus
                      required
                      minLength={3}
                      maxLength={200}
                      placeholder="Título de la tarjeta"
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      aria-label="Título de la nueva tarjeta"
                    />
                    <textarea
                      required
                      minLength={5}
                      maxLength={5000}
                      rows={2}
                      placeholder="Descripción breve"
                      value={quickDesc}
                      onChange={(e) => setQuickDesc(e.target.value)}
                      aria-label="Descripción de la nueva tarjeta"
                    />
                    <div className="row gap">
                      <button type="submit" disabled={saving}>
                        {saving ? 'Creando…' : 'Añadir'}
                      </button>
                      <button type="button" className="secondary" onClick={() => setQuickAdd(null)}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            ))}
          </div>
          <DragOverlay>
            {activeTicket ? (
              <div className="board-card overlay">
                <div className="card-top">
                  <PriorityBadge priority={activeTicket.priority} />
                </div>
                <p className="card-title">{activeTicket.title}</p>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {!editable ? <p className="muted small board-note">Tienes rol de lector: puedes comentar y adjuntar, pero no mover tarjetas.</p> : null}

      {ticketId ? (
        <CardModal
          ticketId={ticketId}
          members={members}
          role={project.role}
          onClose={() => navigate(`/p/${project.id}`, { replace: true })}
          onChanged={() => void refresh().catch(() => undefined)}
        />
      ) : null}
    </section>
  );
}
