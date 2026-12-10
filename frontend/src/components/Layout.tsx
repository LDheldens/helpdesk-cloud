import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { getLastServedBy, subscribeServedBy } from '../api/client';
import { projectColor, ROLE_LABELS, ROLE_PROJECT_LABELS } from '../api/labels';
import { projectsApi } from '../api/services';
import type { Project } from '../api/types';
import { useSession } from '../auth/session';
import { Avatar } from './Avatar';
import { BoardIcon, LogoutIcon, MenuIcon, PlusIcon, PulseIcon, UsersIcon } from './Icons';

function useServedBy(): string | null {
  return useSyncExternalStore(subscribeServedBy, getLastServedBy, getLastServedBy);
}

export function Layout() {
  const { user, token, logout } = useSession();
  const servedBy = useServedBy();
  const navigate = useNavigate();
  const location = useLocation();
  const [projects, setProjects] = useState<Project[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    projectsApi
      .list(token)
      .then((list) => {
        if (!cancelled) setProjects(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="shell">
      <button type="button" className="mobile-menu" aria-label="Menú" onClick={() => setMenuOpen((v) => !v)}>
        <MenuIcon />
      </button>
      {menuOpen ? <div className="sidebar-scrim" onClick={() => setMenuOpen(false)} /> : null}

      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <Link to="/" className="sidebar-brand" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark">H</span>
          <span>HelpDesk</span>
        </Link>

        <button type="button" className="sidebar-create" onClick={() => { setMenuOpen(false); navigate('/?nuevo=1'); }}>
          <PlusIcon size={16} /> Nuevo proyecto
        </button>

        <nav className="sidebar-nav" aria-label="Proyectos">
          <p className="sidebar-section">Espacios de trabajo</p>
          {projects.length === 0 ? (
            <p className="sidebar-empty">Todavía no hay proyectos.</p>
          ) : (
            projects.map((project) => (
              <NavLink
                key={project.id}
                to={`/p/${project.id}`}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => (isActive ? 'project-link active' : 'project-link')}
              >
                <span className="project-dot" style={{ background: projectColor(project.color) }} />
                <span className="project-name">{project.name}</span>
                <span className="project-role">{ROLE_PROJECT_LABELS[project.role]}</span>
              </NavLink>
            ))
          )}
        </nav>

        <div className="sidebar-footer">
          <NavLink to="/estado" className="sidebar-link" onClick={() => setMenuOpen(false)}>
            <PulseIcon size={16} /> Estado del sistema
          </NavLink>
          {user?.role === 'admin' ? (
            <NavLink to="/admin/usuarios" className="sidebar-link" onClick={() => setMenuOpen(false)}>
              <UsersIcon size={16} /> Usuarios
            </NavLink>
          ) : null}
          <div className="sidebar-user">
            <Avatar name={user?.full_name ?? '?'} size={32} />
            <div className="sidebar-user-info">
              <strong>{user?.full_name}</strong>
              <span>{user ? ROLE_LABELS[user.role] : ''}</span>
            </div>
            <button type="button" className="icon-button" aria-label="Cerrar sesión" onClick={handleLogout}>
              <LogoutIcon />
            </button>
          </div>
          <p className="served-by" data-testid="served-by">
            Atendido por: {servedBy ?? 'esperando respuesta…'}
          </p>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

/** Small helper used by project pages to show "no project selected" states. */
export function NoProject() {
  return (
    <section className="empty-state">
      <BoardIcon size={40} />
      <h2>Selecciona un proyecto</h2>
      <p className="muted">Elige un espacio de trabajo en la barra lateral o crea uno nuevo.</p>
      <Link to="/" className="button">
        Ir a mis proyectos
      </Link>
    </section>
  );
}
