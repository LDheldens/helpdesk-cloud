import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { ROLE_PROJECT_LABELS, formatDateTime } from '../api/labels';
import { projectsApi } from '../api/services';
import type { Project, ProjectMember } from '../api/types';
import { useSession } from '../auth/session';
import { Avatar } from '../components/Avatar';
import { ErrorMessage } from '../components/ErrorMessage';
import { TrashIcon, UserPlusIcon, UsersIcon } from '../components/Icons';

export function MembersPage() {
  const { projectId = '' } = useParams();
  const { token } = useSession();
  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [busy, setBusy] = useState(false);

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((value) => value + 1);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([projectsApi.get(token, projectId), projectsApi.members(token, projectId)])
      .then(([nextProject, nextMembers]) => {
        if (cancelled) return;
        setProject(nextProject);
        setMembers(nextMembers);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, projectId, version]);

  const isOwner = project?.role === 'owner';

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      await projectsApi.addMember(token, projectId, email, role);
      setEmail('');
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (member: ProjectMember, nextRole: 'editor' | 'viewer') => {
    if (!token) return;
    try {
      await projectsApi.updateMember(token, projectId, member.user_id, nextRole);
      reload();
    } catch (err) {
      setError(err);
    }
  };

  const remove = async (member: ProjectMember) => {
    if (!token) return;
    if (!window.confirm(`¿Quitar a ${member.full_name} del proyecto?`)) return;
    try {
      await projectsApi.removeMember(token, projectId, member.user_id);
      reload();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <section className="page">
      <header className="page-hero">
        <div>
          <Link to={`/p/${projectId}`} className="muted small">
            ← Volver al tablero
          </Link>
          <h1>
            <UsersIcon size={22} /> Miembros{project ? ` de ${project.name}` : ''}
          </h1>
          <p className="muted">Los editores crean y mueven tarjetas; los lectores solo consultan, comentan y adjuntan.</p>
        </div>
        <span className="chip brand">
          <UsersIcon size={13} /> {members.length} {members.length === 1 ? 'persona' : 'personas'}
        </span>
      </header>

      <ErrorMessage error={error} />

      {isOwner ? (
        <form onSubmit={add} className="member-add card">
          <label>
            Correo del usuario
            <input
              type="email"
              required
              placeholder="persona@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Rol
            <select value={role} onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}>
              <option value="editor">Editor</option>
              <option value="viewer">Lector</option>
            </select>
          </label>
          <button type="submit" disabled={busy}>
            <UserPlusIcon size={16} /> {busy ? 'Invitando…' : 'Añadir al proyecto'}
          </button>
        </form>
      ) : (
        <p className="notice">Solo el propietario del proyecto puede gestionar los miembros.</p>
      )}

      <div className="member-list card">
        {members.length === 0 ? <p className="muted">Cargando miembros…</p> : null}
        {members.map((member) => (
          <div className="member-row" key={member.user_id}>
            <Avatar name={member.full_name} size={36} />
            <div className="member-main">
              <strong>{member.full_name}</strong>
              <span className="muted small">
                {member.email ?? 'correo oculto'} · desde {formatDateTime(member.created_at)}
                {member.is_active ? '' : ' · cuenta desactivada'}
              </span>
            </div>
            {isOwner && member.role !== 'owner' ? (
              <>
                <select
                  aria-label={`Rol de ${member.full_name}`}
                  value={member.role}
                  onChange={(e) => void changeRole(member, e.target.value as 'editor' | 'viewer')}
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Lector</option>
                </select>
                <button type="button" className="icon-button danger" aria-label={`Quitar a ${member.full_name}`} onClick={() => void remove(member)}>
                  <TrashIcon />
                </button>
              </>
            ) : (
              <span className={`role-badge role-${member.role}`}>{ROLE_PROJECT_LABELS[member.role]}</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
