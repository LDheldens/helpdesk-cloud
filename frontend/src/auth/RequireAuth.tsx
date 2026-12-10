import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { isStaff, useSession } from './session';

/** Shows a loading text while the stored token is validated. */
function Loading() {
  return <p className="muted center">Cargando…</p>;
}

/** Redirects anonymous visitors to /login and remembers where they were going. */
export function RequireAuth() {
  const { user, status } = useSession();
  const location = useLocation();
  if (status === 'loading') return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Restricts a route to some roles. Staff-only means agent or admin. */
export function RequireRole({ roles, children }: { roles: Role[] | 'staff'; children: ReactNode }) {
  const { user } = useSession();
  const allowed = roles === 'staff' ? isStaff(user?.role) : user !== null && roles.includes(user.role);
  if (!allowed) return <Navigate to="/" replace />;
  return <>{children}</>;
}
