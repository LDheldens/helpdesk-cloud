import { useEffect, useState } from 'react';
import { usersApi } from '../api/services';
import { ROLE_LABELS, formatDateTime } from '../api/labels';
import type { Paginated, Role, User } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { Avatar } from '../components/Avatar';
import { UsersIcon } from '../components/Icons';
import { Pagination } from '../components/Pagination';
import { useSession } from '../auth/session';

export function AdminUsersPage() {
  const { token, user: me } = useSession();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paginated<User> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    usersApi
      .list(token, page)
      .then((data) => {
        if (!cancelled) {
          setResult(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, page, reload]);

  const change = async (target: User, input: { role?: Role; is_active?: boolean }) => {
    if (!token) return;
    try {
      await usersApi.update(token, target.id, input);
      setReload((n) => n + 1);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <section className="page">
      <header className="page-hero">
        <div>
          <span className="eyebrow">Administración</span>
          <h1>Usuarios</h1>
          <p className="muted">Solo los administradores pueden cambiar roles o desactivar cuentas.</p>
        </div>
        <span className="chip brand">
          <UsersIcon size={13} /> {result ? result.meta.total : '—'} cuentas
        </span>
      </header>
      <ErrorMessage error={error} />
      {!result ? <p className="muted">Cargando usuarios…</p> : null}
      {result ? (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Correo</th>
                  <th>Rol</th>
                  <th>Activo</th>
                  <th>Alta</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((target) => {
                  const self = target.id === me?.id;
                  return (
                    <tr key={target.id}>
                      <td>
                        <span className="user-cell">
                          <Avatar name={target.full_name} size={30} />
                          <strong>{target.full_name}</strong>
                        </span>
                      </td>
                      <td className="muted">{target.email}</td>
                      <td>
                        <select
                          aria-label={`Rol de ${target.full_name}`}
                          value={target.role}
                          disabled={self}
                          onChange={(e) => void change(target, { role: e.target.value as Role })}
                        >
                          {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="secondary"
                          disabled={self}
                          onClick={() => void change(target, { is_active: !target.is_active })}
                        >
                          {target.is_active ? 'Desactivar' : 'Activar'}
                        </button>
                      </td>
                      <td>{formatDateTime(target.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={result.meta} onPage={setPage} />
        </>
      ) : null}
    </section>
  );
}
