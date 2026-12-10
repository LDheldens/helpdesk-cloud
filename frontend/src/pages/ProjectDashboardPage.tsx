import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  STATUS_LABELS,
  STATUS_ORDER,
  formatDateTime,
} from '../api/labels';
import { projectsApi } from '../api/services';
import type { DashboardStats } from '../api/types';
import { useSession } from '../auth/session';
import { ErrorMessage } from '../components/ErrorMessage';
import { AlertIcon, BoardIcon, ChartIcon, ClockIcon } from '../components/Icons';

export function ProjectDashboardPage() {
  const { projectId = '' } = useParams();
  const { token } = useSession();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [cache, setCache] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const load = async () => {
      try {
        const result = await projectsApi.stats(token, projectId);
        if (cancelled) return;
        setStats(result.stats);
        setCache(result.cache);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token, projectId]);

  const maxStatus = stats ? Math.max(1, ...Object.values(stats.by_status)) : 1;

  return (
    <section className="page">
      <header className="page-hero">
        <div>
          <Link to={`/p/${projectId}`} className="muted small">
            ← Volver al tablero
          </Link>
          <span className="eyebrow">Métricas</span>
          <h1>
            <ChartIcon size={22} /> Panel del proyecto
          </h1>
          <p className="muted">Se actualiza cada 30 segundos; el indicador de caché es informativo.</p>
        </div>
        {stats ? (
          <span className="chip brand">
            <ClockIcon size={13} /> {stats.total} tarjetas
          </span>
        ) : null}
      </header>

      <ErrorMessage error={error} />
      {!stats ? <p className="muted">Cargando estadísticas…</p> : null}

      {stats ? (
        <>
          <div className="stat-grid">
            <div className="stat-tile">
              <span className="stat-icon"><BoardIcon size={18} /></span>
              <span className="muted">Tarjetas</span>
              <strong>{stats.total}</strong>
            </div>
            <div className="stat-tile">
              <span className="stat-icon"><ClockIcon size={18} /></span>
              <span className="muted">Creadas en 24 h</span>
              <strong>{stats.created_last_24h}</strong>
            </div>
            <div className="stat-tile danger">
              <span className="stat-icon"><AlertIcon size={18} /></span>
              <span className="muted">SLA incumplido</span>
              <strong>{stats.sla_breached}</strong>
            </div>
          </div>

          <div className="dash-columns">
            <div className="card">
              <h2>Por estado</h2>
              <ul className="bar-list">
                {STATUS_ORDER.map((status) => (
                  <li key={status}>
                    <span className="bar-label">{STATUS_LABELS[status]}</span>
                    <span className="bar-track">
                      <span className={`bar-fill status-${status}`} style={{ width: `${(stats.by_status[status] / maxStatus) * 100}%` }} />
                    </span>
                    <strong>{stats.by_status[status]}</strong>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <h2>Por prioridad</h2>
              <ul className="bar-list">
                {PRIORITY_ORDER.map((priority) => (
                  <li key={priority}>
                    <span className="bar-label">{PRIORITY_LABELS[priority]}</span>
                    <span className="bar-track">
                      <span className={`bar-fill priority-${priority}`} style={{ width: `${(stats.by_priority[priority] / Math.max(1, ...Object.values(stats.by_priority))) * 100}%` }} />
                    </span>
                    <strong>{stats.by_priority[priority]}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="muted small">
            Actualizado {formatDateTime(stats.generated_at)} · Caché: {cache ?? '—'}
            {cache === 'BYPASS' ? ' (Redis no disponible; datos leídos de la base de datos)' : ''}
          </p>
        </>
      ) : null}
    </section>
  );
}
