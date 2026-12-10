# Patrones cloud implementados

Rutas relativas a `backend/src/` salvo que se indique lo contrario.

| # | Patrón | Problema que resuelve | Dónde está implementado |
|---|---|---|---|
| 1 | **Health Endpoint Monitoring** | Saber si una instancia vive y si puede recibir tráfico sin expulsarla por una dependencia opcional caída | `modules/health/health.service.ts:68` (`ready`), `:94` (`checkDatabase`), `:85` (`dependencies`); rutas `GET /api/health/live` y `/api/health/ready` en `modules/health/health.controller.ts` |
| 2 | **Cache-Aside** | Evitar recalcular estadísticas en cada petición y seguir funcionando sin caché | `modules/cache/cache.service.ts:32` (`getOrLoad`); uso en `modules/dashboard/dashboard.service.ts` (`DASHBOARD_CACHE_KEY`) |
| 3 | **Retry con backoff exponencial** | Tolerar fallos transitorios (BD al arrancar, almacenamiento, jobs) | `common/resilience/retry.util.ts:18` (`backoffDelay`) y `:35` (`withRetry`); conexión inicial en `database/data-source.ts:67` |
| 4 | **Circuit Breaker** | Dejar de llamar a una dependencia caída en lugar de acumular timeouts | `common/resilience/circuit-breaker.ts:34` (clase), `:49` (`getState`), `:57` (`execute`); Redis en `modules/cache/redis.service.ts`; almacenamiento en `modules/storage/resilient-storage.ts:43` (`run`) |
| 5 | **Queue-Based Load Leveling + Competing Consumers** | Desacoplar el trabajo asíncrono y repartirlo entre varios workers sin duplicar | `modules/jobs/job-queue.ts:66` (`claimNext`, `FOR UPDATE SKIP LOCKED`), `:102` (`markFailed`), `:127` (`releaseStale`); consumidor en `modules/jobs/job-worker.ts:28/50/75` |
| 6 | **Stateless services / Externalized state** | Escalar horizontalmente sin sesiones pegajosas | JWT en `modules/auth/jwt.strategy.ts`; archivos en `modules/storage/*`; datos en PostgreSQL; `INSTANCE_ID` por réplica |
| 7 | **Timeouts explícitos** | Evitar que una llamada externa bloquee un worker indefinidamente | PostgreSQL `database/data-source.ts:42-46`; Redis `modules/cache/redis.service.ts:45-48`; Blob `modules/storage/azure-blob.provider.ts` (`AbortSignal.timeout`); health `modules/health/health.service.ts` (`withTimeout`) |
| 8 | **Graceful Degradation** | Seguir sirviendo si Redis o el almacenamiento fallan | `modules/cache/cache.service.ts:38` (`bypass`); `/api/health/ready` responde `degraded` con HTTP 200 (`modules/health/health.service.ts:68`) |
| 9 | **Idempotencia de trabajos** | Evitar efectos duplicados al reintentar tras un crash | `modules/jobs/handlers.ts:30` (comprueba el comentario antes de insertarlo) |
| 10 | **Transacción + cola atómica** | No perder notificaciones ni notificar tickets inexistentes | `modules/tickets/tickets.service.ts:74` (`dataSource.transaction` + `jobs.enqueue`) |
| 11 | **Single instance of a periodic task** | Evitar que varios workers ejecuten el barrido SLA a la vez | `modules/jobs/handlers.ts:79` (`pg_try_advisory_lock`) |
| 12 | **Migraciones seguras con réplicas** | Evitar carreras al migrar desde varias instancias | `database/migrate.ts:11` (`runMigrationsWithLock`, `pg_advisory_lock`) |
| 13 | **Instance identification / load-balancing proof** | Demostrar qué réplica atendió cada petición | `app.setup.ts:44` (`X-Served-By`); frontend `src/components/Layout.tsx` |
| 14 | **Cache-aside invalidation-free by TTL** | Simplicidad: el dashboard puede servir datos de hasta `CACHE_TTL_SECONDS` | `CACHE_TTL_SECONDS` en `modules/dashboard/dashboard.service.ts` |
| 15 | **Bulkhead del event loop** | Generar carga de CPU sin bloquear la API | `modules/chaos/chaos.service.ts:21` (`worker_threads`) |
| 16 | **Authorization by membership (RBAC por recurso)** | Que cada proyecto controle quién entra y con qué rol, sin romper el JWT stateless | `modules/projects/project-access.service.ts` (`getAccess`, `requireEditor`, `requireOwner`); aplicado en `modules/tickets/tickets.service.ts` y propagado a comentarios y adjuntos |
| 17 | **Board aggregation (read model)** | Pintar el tablero con contadores por columna sin N+1 | `modules/projects/projects.service.ts` (`board`: 4 consultas con límite + contadores) |
| 18 | **Per-project cache key + invalidation** | Evitar datos cruzados entre tableros y servir cifras frescas tras cambios | `modules/dashboard/dashboard.service.ts` (`dashboardCacheKey`); invalidación en `modules/tickets/tickets.service.ts` (crear/editar) |
