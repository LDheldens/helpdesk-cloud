# HelpDesk Cloud — Visión general

HelpDesk Cloud es una mesa de ayuda (help desk) pensada como proyecto final de **Servicios Cloud**.
Resuelve un problema concreto: centralizar la gestión de incidencias y peticiones de soporte, asignar
prioridades con un SLA, adjuntar evidencias y dar visibilidad del estado del servicio a usuarios,
agentes y administradores.

El software está preparado para ejecutarse en máquinas virtuales de **Microsoft Azure** con Docker Compose,
PostgreSQL administrado, Azure Blob Storage, balanceador de carga y una VNet con subredes públicas y
privadas. En esta entrega **no se despliega en Azure**: se entrega el software listo para ese despliegue.

## Objetivos

- **Sencillez**: un único backend NestJS (monolito modular) en dos modos (`api` y `worker`), un frontend React
  servido por Nginx y PostgreSQL como única fuente de verdad. Sin Kubernetes, brokers ni microservicios.
- **Sin estado (stateless)**: la sesión viaja en un JWT, los archivos en Blob Storage (o un volumen en desarrollo)
  y los datos (incluidas las membresías de proyecto) en PostgreSQL. Cualquier réplica puede atender cualquier petición.
- **Elasticidad**: se escala añadiendo réplicas de API; el balanceador reparte la carga y `X-Served-By` permite
  demostrarlo. El worker escala con consumidores competidores (`SKIP LOCKED`).
- **Observabilidad**: logs JSON, `/metrics` de Prometheus, probes de salud, dashboard de Grafana y alertas.
- **Resiliencia**: reintentos con backoff, circuit breakers, timeouts explícitos y degradación elegante
  (el sistema sigue operando sin Redis).
- **Preparado para la nube**: configuración por variables de entorno, logs a stdout, hora UTC, TLS hacia PostgreSQL,
  Managed Identity para Blob y migraciones ejecutables una sola vez.

## Componentes

| Componente | Tecnología | Función |
|---|---|---|
| `web` | React 19 + Vite, Nginx unprivileged | SPA en español; proxy `/api/` hacia las réplicas de la API; `/healthz` para el balanceador |
| `api` | NestJS (Express), TypeScript estricto | REST `/api/v1`, autenticación JWT, proyectos/tableros, tarjetas, comentarios, adjuntos, panel, administración, caos |
| `worker` | Mismo código e imagen, `dist/worker.main.js` | Consumidor de la cola de trabajos, notificaciones simuladas y barrido de SLA; `/metrics` propio |
| `postgres` | PostgreSQL 16 | Usuarios, **proyectos y membresías**, tickets, comentarios, metadatos de adjuntos y **cola de trabajos** |
| `redis` | Redis 7 (opcional) | Caché cache-aside del panel **por proyecto**; si cae, la API degrada |
| Blob Storage | Azure Blob o carpeta local | Bytes de los adjuntos detrás de una interfaz `StorageProvider` |
| `migrate` | CLI del backend | Aplica migraciones TypeORM una sola vez (con advisory lock) |
| Monitorización | Prometheus, Grafana, node-exporter, cAdvisor | Métricas, dashboards provisionados y alertas |

## Arquitectura por capas (backend)

```
controllers (HTTP, validación, Swagger)
        │
        ▼
services (reglas de negocio: permisos, SLA, transacciones)
        │
        ▼
repositories / TypeORM (entidades, migraciones, SQL para la cola)
        │
        ▼
entities (PostgreSQL, timestamptz en UTC)
```

Los controladores no contienen lógica de negocio. Los módulos sugeridos están implementados como
`auth`, `users`, `projects` (con `ProjectAccessService`), `tickets`, `comments`, `attachments`, `dashboard`,
`system`, `chaos`, `health`, `metrics`, `jobs`, `storage` y `cache`.

## Flujos principales

### Registro y sesión
El registro público crea siempre un `user`. El login devuelve un JWT de acceso (HS256). En cada petición el
`JwtAuthGuard` (global, seguro por defecto) valida el token y recarga el usuario, de modo que una cuenta
desactivada pierde el acceso al instante.

### Proyectos, membresía y permisos
1. Cualquier usuario autenticado crea un proyecto y se convierte en su **propietario**.
2. El propietario invita por correo a usuarios registrados y les asigna rol de proyecto: **editor** o **lector**.
3. El acceso se decide por membresía: un miembro ve todas las tarjetas del tablero; un no-miembro recibe 403.
   El rol global `admin` es una excepción operativa con acceso a todos los proyectos.
4. `ProjectAccessService` es la única fuente de permisos; tickets, comentarios, adjuntos y panel lo consultan.

### Ciclo de vida de una tarjeta (ticket)
1. Un editor crea una tarjeta (o la añade desde una columna): se calcula `sla_due_at` (alta 4 h, media 24 h,
   baja 72 h) y se encola `ticket_created_notification` **en la misma transacción**.
2. Los editores mueven la tarjeta entre columnas con drag & drop (equivale a cambiar `status`), cambian
   prioridad/categoría y asignan a un miembro del proyecto. Si cambia la prioridad, se recalcula el SLA.
3. Los lectores pueden abrir la tarjeta, comentar y adjuntar, pero no modificarla.
4. El worker consume el trabajo, registra una notificación simulada y añade un comentario `system`.
5. Un barrido periódico (`sla_check`) marca `sla_breached` y deja un comentario `system` en las tarjetas vencidas.
6. La descarga de adjuntos pasa por la API con el mismo control de permisos del proyecto.

### Escalado y balanceo
`docker compose up --scale api=N`: N réplicas sin estado comparten PostgreSQL, Redis y Blob. Nginx reparte las
peticiones y cada respuesta indica la instancia que atendió (`X-Served-By`). El worker también escala: varios
procesos consumen la misma cola sin duplicar trabajo.

## Limitaciones conocidas

- El frontend guarda el token en `localStorage` (mitigado con CSP y el escape de React).
- En desarrollo los adjuntos viven en un volumen local; en producción debe usarse `azure_blob` (la app avisa al arrancar).
- El tablero devuelve las 50 tarjetas más recientes de cada columna (con el total); el resto está disponible por la API de listado.
- Al quitar un miembro del proyecto, sus tarjetas se desasignan para no dejar asignaciones inválidas.
- El estado de los circuit breakers y del caos es por instancia, no global.
- `docker kill` detiene un contenedor de forma "manual" para Docker: **ninguna** política de reinicio lo relanza.
  El crash del proceso (endpoint de caos) sí se reinicia solo; ver `docs/DEMO_SCRIPT.md`.
