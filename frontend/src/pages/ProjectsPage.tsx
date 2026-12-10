import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PROJECT_COLOR_KEYS, projectColor, ROLE_PROJECT_LABELS } from '../api/labels';
import { projectsApi } from '../api/services';
import type { Project } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { BoardIcon, PlusIcon, UsersIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { useSession } from '../auth/session';

export function ProjectsPage() {
  const { token, user } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('blue');
  const [busy, setBusy] = useState(false);
  const creating = params.get('nuevo') === '1';

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    projectsApi
      .list(token)
      .then((list) => {
        if (!cancelled) setProjects(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const close = () => setParams({}, { replace: true });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const project = await projectsApi.create(token, { name, description, color });
      close();
      navigate(`/p/${project.id}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page">
      <header className="page-hero">
        <div>
          <span className="eyebrow">Espacios de trabajo</span>
          <h1>Mis proyectos</h1>
          <p className="muted">Cada proyecto tiene su tablero, su equipo y su propio panel de métricas.</p>
        </div>
        <button type="button" className="button" onClick={() => setParams({ nuevo: '1' })}>
          <PlusIcon size={16} /> Nuevo proyecto
        </button>
      </header>

      <ErrorMessage error={error} />

      {projects && projects.length === 0 ? (
        <div className="empty-state">
          <BoardIcon size={40} />
          <h2>Aún no tienes proyectos</h2>
          <p className="muted">Crea tu primer espacio de trabajo para empezar a organizar tarjetas.</p>
          <button type="button" className="button" onClick={() => setParams({ nuevo: '1' })}>
            Crear proyecto
          </button>
        </div>
      ) : null}

      <div className="project-grid">
        {(projects ?? []).map((project) => (
          <Link
            key={project.id}
            to={`/p/${project.id}`}
            className="project-card"
            style={{ ['--project-color' as string]: projectColor(project.color) }}
          >
            <span className="project-card-top" />
            <div className="project-card-body">
              <div className="project-card-head">
                <span className="project-monogram">{project.name.slice(0, 1).toUpperCase()}</span>
                <span className="project-card-title">
                  <h3>{project.name}</h3>
                  <span className={`role-badge role-${project.role}`}>{ROLE_PROJECT_LABELS[project.role]}</span>
                </span>
              </div>
              <p className="project-card-desc">{project.description || 'Sin descripción todavía.'}</p>
              <div className="project-card-meta">
                <span className="chip">
                  <BoardIcon size={13} /> {project.ticket_count} tarjetas
                </span>
                <span className="chip">
                  <UsersIcon size={13} /> {project.member_count} miembros
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {creating ? (
        <Modal title={<h2>Nuevo proyecto</h2>} onClose={close}>
          <form onSubmit={submit} className="stack">
            <label>
              Nombre
              <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Descripción
              <textarea maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <div className="color-picker" role="radiogroup" aria-label="Color del proyecto">
              {PROJECT_COLOR_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={color === key}
                  aria-label={`Color ${key}`}
                  className={color === key ? 'color-swatch selected' : 'color-swatch'}
                  style={{ background: projectColor(key) }}
                  onClick={() => setColor(key)}
                />
              ))}
            </div>
            <p className="muted small">Serás el propietario y podrás invitar a otras personas desde la sección Miembros.</p>
            <div className="row gap end">
              <button type="button" className="secondary" onClick={close}>
                Cancelar
              </button>
              <button type="submit" disabled={busy}>
                {busy ? 'Creando…' : 'Crear proyecto'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {user?.role === 'admin' ? <p className="muted small">Como administrador ves todos los proyectos del sistema.</p> : null}
    </section>
  );
}
