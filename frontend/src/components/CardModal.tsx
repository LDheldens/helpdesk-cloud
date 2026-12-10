import { useEffect, useState, type FormEvent } from 'react';
import { downloadFile } from '../api/client';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  STATUS_LABELS,
  STATUS_ORDER,
  formatBytes,
  formatDateTime,
  ROLE_PROJECT_LABELS,
} from '../api/labels';
import { ticketsApi } from '../api/services';
import type { Attachment, Comment, ProjectMember, ProjectRole, Ticket } from '../api/types';
import { useSession } from '../auth/session';
import { Avatar } from './Avatar';
import { ErrorMessage } from './ErrorMessage';
import { AlertIcon, BoardIcon, ClockIcon, PaperclipIcon, TagIcon, UsersIcon } from './Icons';
import { Modal } from './Modal';
import { PriorityBadge, StatusBadge } from './StatusBadge';

const ACCEPTED_FILES = '.png,.jpg,.jpeg,.pdf,.txt,.log,.docx,.xlsx';

interface CardModalProps {
  ticketId: string;
  members: ProjectMember[];
  role: ProjectRole;
  onClose: () => void;
  onChanged: () => void;
}

export function CardModal({ ticketId, members, role, onClose, onChanged }: CardModalProps) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const editable = role !== 'viewer';

  const { token } = useSession();

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((value) => value + 1);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([
      ticketsApi.get(token, ticketId),
      ticketsApi.comments(token, ticketId),
      ticketsApi.attachments(token, ticketId),
    ])
      .then(([nextTicket, nextComments, nextAttachments]) => {
        if (cancelled) return;
        setTicket(nextTicket);
        setTitle(nextTicket.title);
        setDescription(nextTicket.description);
        setComments(nextComments.data);
        setAttachments(nextAttachments.data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, ticketId, version]);

  const patch = async (input: Parameters<typeof ticketsApi.update>[2]) => {
    if (!token) return;
    try {
      const updated = await ticketsApi.update(token, ticketId, input);
      setTicket(updated);
      onChanged();
    } catch (err) {
      setError(err);
    }
  };

  const saveText = async (event: FormEvent) => {
    event.preventDefault();
    await patch({ title, description });
  };

  const addComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || comment.trim().length === 0) return;
    setBusy(true);
    try {
      await ticketsApi.addComment(token, ticketId, comment);
      setComment('');
      reload();
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File | undefined) => {
    if (!token || !file) return;
    setBusy(true);
    try {
      await ticketsApi.upload(token, ticketId, file);
      reload();
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };


  return (
    <Modal
      wide
      onClose={onClose}
      title={
        ticket ? (
          <div className="card-modal-heading">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <span className="muted small">#{ticket.id.slice(0, 8)}</span>
          </div>
        ) : (
          'Tarjeta'
        )
      }
    >
      <ErrorMessage error={error} />
      {!ticket ? <p className="muted">Cargando tarjeta…</p> : null}
      {ticket ? (
        <div className="card-modal-grid">
          <div className="card-modal-main">
            {editable ? (
              <form onSubmit={saveText} className="stack">
                <input
                  className="title-input"
                  required
                  minLength={3}
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  aria-label="Título de la tarjeta"
                />
                <label>
                  Descripción
                  <textarea
                    required
                    minLength={5}
                    maxLength={5000}
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
                <div>
                  <button
                    type="submit"
                    className="small-button"
                    disabled={title === ticket.title && description === ticket.description}
                  >
                    Guardar cambios
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h2>{ticket.title}</h2>
                <p className="description">{ticket.description}</p>
              </>
            )}

            <section className="card-section">
              <h3>
                <span className="section-icon">💬</span> Comentarios
              </h3>
              <ul className="comment-list">
                {comments.map((item) => (
                  <li key={item.id} className={item.kind === 'system' ? 'comment system' : 'comment'}>
                    <Avatar name={item.author?.full_name ?? 'Sistema'} size={26} />
                    <div>
                      <p className="comment-meta">
                        <strong>{item.kind === 'system' ? 'Sistema' : item.author?.full_name ?? 'Usuario'}</strong>
                        <span className="muted"> · {formatDateTime(item.created_at)}</span>
                      </p>
                      <p>{item.body}</p>
                    </div>
                  </li>
                ))}
                {comments.length === 0 ? <li className="muted">Sin comentarios todavía.</li> : null}
              </ul>
              <form onSubmit={addComment} className="stack">
                <textarea
                  required
                  maxLength={5000}
                  rows={2}
                  placeholder="Escribe un comentario…"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  aria-label="Nuevo comentario"
                />
                <div>
                  <button type="submit" disabled={busy || comment.trim().length === 0}>
                    Comentar
                  </button>
                </div>
              </form>
            </section>
          </div>

          <aside className="card-modal-side">
            <div className="side-block">
              <p className="side-label"><BoardIcon size={13} /> Estado</p>
              {editable ? (
                <select value={ticket.status} onChange={(e) => void patch({ status: e.target.value as Ticket['status'] })}>
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              ) : (
                <StatusBadge status={ticket.status} />
              )}
            </div>

            <div className="side-block">
              <p className="side-label"><AlertIcon size={13} /> Prioridad</p>
              {editable ? (
                <select value={ticket.priority} onChange={(e) => void patch({ priority: e.target.value as Ticket['priority'] })}>
                  {PRIORITY_ORDER.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              ) : (
                <PriorityBadge priority={ticket.priority} />
              )}
            </div>

            <div className="side-block">
              <p className="side-label"><TagIcon size={13} /> Categoría</p>
              {editable ? (
                <select value={ticket.category} onChange={(e) => void patch({ category: e.target.value as Ticket['category'] })}>
                  {CATEGORY_ORDER.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{CATEGORY_LABELS[ticket.category]}</span>
              )}
            </div>

            <div className="side-block">
              <p className="side-label"><UsersIcon size={13} /> Asignada a</p>
              {editable ? (
                <select
                  value={ticket.assigned_to ?? ''}
                  onChange={(e) => void patch({ assigned_to: e.target.value || null })}
                  aria-label="Persona asignada"
                >
                  <option value="">Sin asignar</option>
                  {members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {member.full_name} ({ROLE_PROJECT_LABELS[member.role]})
                    </option>
                  ))}
                </select>
              ) : ticket.assignee ? (
                <div className="row gap">
                  <Avatar name={ticket.assignee.full_name} size={24} />
                  <span>{ticket.assignee.full_name}</span>
                </div>
              ) : (
                <span className="muted">Sin asignar</span>
              )}
            </div>

            <div className="side-block">
              <p className="side-label"><ClockIcon size={13} /> Plazo SLA</p>
              <p className={ticket.sla_breached ? 'sla-text breached' : 'sla-text'}>
                {ticket.sla_breached ? 'Incumplido' : formatDateTime(ticket.sla_due_at)}
              </p>
              <p className="muted small">Creada {formatDateTime(ticket.created_at)} por {ticket.creator?.full_name ?? '—'}</p>
            </div>

            <div className="side-block">
              <p className="side-label">
                <PaperclipIcon size={14} /> Adjuntos
              </p>
              <ul className="attachment-list">
                {attachments.map((file) => (
                  <li key={file.id}>
                    <span className="attachment-name" title={file.original_filename}>
                      {file.original_filename}
                    </span>
                    <span className="muted small">{formatBytes(file.size_bytes)}</span>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        if (token) void downloadFile(`/attachments/${file.id}/download`, token, file.original_filename);
                      }}
                    >
                      Descargar
                    </button>
                  </li>
                ))}
                {attachments.length === 0 ? <li className="muted small">Ninguno.</li> : null}
              </ul>
              <label className="attach-button">
                <PaperclipIcon size={14} /> Adjuntar archivo
                <input
                  type="file"
                  accept={ACCEPTED_FILES}
                  disabled={busy}
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </aside>
        </div>
      ) : null}
    </Modal>
  );
}

