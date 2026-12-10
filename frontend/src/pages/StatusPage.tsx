import { useEffect, useState } from 'react';
import { systemApi } from '../api/services';
import { formatDuration, formatDateTime } from '../api/labels';
import type { ComponentStatus, SystemInfo } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { PulseIcon } from '../components/Icons';
import { useSession } from '../auth/session';

function StatusChip({ status }: { status: ComponentStatus | 'up' | 'down' }) {
  const label = status === 'up' ? 'Operativo' : status === 'down' ? 'Caído' : 'Deshabilitado';
  return <span className={`badge health-${status}`}>{label}</span>;
}

export function StatusPage() {
  const { token } = useSession();
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const refresh = () =>
      systemApi
        .info(token)
        .then((data) => {
          if (!cancelled) {
            setInfo(data);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err);
        });
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token]);

  return (
    <section className="page">
      <header className="page-hero">
        <div>
          <span className="eyebrow">Observabilidad</span>
          <h1>Estado del sistema</h1>
          <p className="muted">Se actualiza cada 10 segundos. Cada petición puede responder una instancia distinta.</p>
        </div>
        {info ? (
          <span className="chip brand">
            <PulseIcon size={13} /> {info.instance_id}
          </span>
        ) : null}
      </header>
      <ErrorMessage error={error} />
      {!info ? <p className="muted">Cargando…</p> : null}
      {info ? (
        <>
          <div className="cards">
            <div className="card stat">
              <span className="muted">Instancia que responde</span>
              <strong>{info.instance_id}</strong>
            </div>
            <div className="card stat">
              <span className="muted">Versión</span>
              <strong>{info.version}</strong>
            </div>
            <div className="card stat">
              <span className="muted">Tiempo activo</span>
              <strong>{formatDuration(info.uptime_seconds)}</strong>
            </div>
          </div>
          <div className="card">
            <h2>Dependencias</h2>
            <table>
              <thead>
                <tr>
                  <th>Componente</th>
                  <th>Estado</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Base de datos (PostgreSQL)</td>
                  <td>
                    <StatusChip status={info.dependencies.database.status} />
                  </td>
                  <td className="muted">
                    {info.dependencies.database.latency_ms !== undefined ? `${info.dependencies.database.latency_ms} ms` : info.dependencies.database.error}
                  </td>
                </tr>
                <tr>
                  <td>Caché (Redis)</td>
                  <td>
                    <StatusChip status={info.dependencies.redis.status} />
                  </td>
                  <td className="muted">{info.dependencies.redis.circuit ? `Circuito: ${info.dependencies.redis.circuit}` : 'Sin caché: el sistema funciona sin ella'}</td>
                </tr>
                <tr>
                  <td>Almacenamiento de adjuntos ({info.dependencies.storage.provider})</td>
                  <td>
                    <StatusChip status={info.dependencies.storage.status} />
                  </td>
                  <td className="muted">{info.dependencies.storage.error ?? `Circuito: ${info.dependencies.storage.circuit ?? '—'}`}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Entorno {info.environment} · Node {info.node_version} · Iniciada {formatDateTime(info.started_at)}
          </p>
        </>
      ) : null}
    </section>
  );
}
