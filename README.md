# HelpDesk Cloud

Mesa de ayuda con **proyectos y tableros tipo Trello** lista para desplegar en Azure: backend **NestJS** (monolito modular en dos modos, `api` y `worker`),
**PostgreSQL 16**, **Redis 7** opcional, **Azure Blob Storage** (o disco local en desarrollo), frontend **React 19**
servido por **Nginx**, y monitorización con **Prometheus + Grafana**.

El sistema es **stateless**, observable, resiliente y se escala horizontalmente sin sesiones pegajosas. Cada proyecto tiene su tablero de 4 columnas, su equipo con roles (propietario/editor/lector) y su panel de estadísticas.

## Inicio rápido

Requisitos: Docker con Compose v2 (`docker compose version`).

```sh
make up          # crea .env con secretos, construye y levanta todo (web en http://localhost)
make seed        # usuarios y ~20 tickets de ejemplo
```

Abrir <http://localhost>. La documentación interactiva de la API está en <http://localhost/api/docs>.

Para parar: `make down` (los volúmenes se conservan). `make help` lista todos los comandos.

### Credenciales demo

Creadas por `make seed`. El correo es fijo; **la contraseña está en `.env`** (`SEED_ADMIN_PASSWORD`,
`SEED_AGENT_PASSWORD`, `SEED_USER_PASSWORD`, generadas por `make env`; si faltan, `seed` imprime unas aleatorias).

| Rol | Email | Ve |
|---|---|---|
| Administrador | `admin@helpdesk.local` | todo + administración + caos |
| Agente | `agente@helpdesk.local` | todos los tickets, dashboard |
| Usuario | `usuario@helpdesk.local` | solo sus tickets |

```sh
grep '^SEED_.*_PASSWORD=' .env
```

## Comandos

| Comando | Qué hace |
|---|---|
| `make up` / `make down` | Levanta / para el sistema (2 réplicas de API por defecto) |
| `make logs` | Logs de todos los servicios |
| `make migrate` | Aplica migraciones (también ocurre en `make up`) |
| `make seed` | Datos demo (idempotente) |
| `make test` | Lint, tipos, unitarias y e2e **dentro de contenedores** (backend y frontend) |
| `make build` / `make build-amd64` | Construye imágenes locales / `linux/amd64` para Azure |
| `make push` | Construye `linux/amd64` y sube a `REGISTRY` (requiere `docker login`) |
| `make monitoring-up` / `make monitoring-down` | Prometheus, Grafana, node-exporter, cAdvisor |
| `make smoke` | Smoke test del sistema en marcha |
| `make load` | Test de carga con k6 (p95 < 800 ms, errores < 2 %) |
| `make chaos` | Demo de fallos (`MODE=crash` para el crash del proceso) |

Escalar: `docker compose up -d --scale api=3`. Nginx detecta las réplicas nuevas en ~5 s y `X-Served-By`
muestra qué instancia atendió cada petición. `make up` ya arranca 2 réplicas; si usas `docker compose up`
a mano, pasa siempre `--scale api=N` para no volver a una sola.

## Resultados de pruebas (verificados)

| Suite | Resultado |
|---|---|
| Backend unitarias (Jest) | **48 / 48** |
| Backend e2e (Supertest + PostgreSQL 16 + Redis + Azurite reales) | **67 / 67** |
| Frontend (Vitest + Testing Library) | **8 / 8** |
| `npm run lint` y `tsc` estricto (backend y frontend) | sin errores |
| `make test` (todo en contenedores) | rc = 0 |
| `scripts/smoke_test.sh` | pasa; reparto 5/5 entre dos réplicas |
| k6 (rampa 20→50 VUs, 4 min) | p95 **127 ms**, errores **0 %**, 8304 iteraciones |
| `make chaos` (kill) | 30/30 peticiones durante la caída |
| `make chaos` (crash) | 20/20 peticiones; `RestartCount=1` |

> El smoke test y `make test` se ejecutaron contra esta misma pila. Las cifras de k6 son de una ejecución real.

## Estructura

```
helpdesk-cloud/
├── backend/            NestJS (src, test, Dockerfile con stages build/test/runtime)
├── frontend/           React + Vite + Nginx (nginx/default.conf.template, upstream-sync.sh)
├── monitoring/         Prometheus (config, targets file_sd, alertas) y Grafana provisionado
├── loadtest/           k6-script.js
├── scripts/            init-env.sh, smoke_test.sh, chaos_demo.sh
├── docs/               SYSTEM_OVERVIEW, ARCHITECTURE, PATTERNS, ENV_VARS, API, DEMO_SCRIPT
├── docker-compose.yml            desarrollo (web, api, worker, postgres, redis, migrate, perfiles)
├── docker-compose.prod.yml       VMs en Azure (solo web, api, worker; imágenes del registro)
├── docker-compose.monitoring.yml Prometheus, Grafana, node-exporter, cAdvisor
├── docker-compose.test.yml       pruebas en contenedores (make test)
├── Makefile
└── .env.example
```

Documentación: **[guía de inicio](GUIA.md)** · [visión general](docs/SYSTEM_OVERVIEW.md) ·
[arquitectura](docs/ARCHITECTURE.md) · [patrones](docs/PATTERNS.md) · [variables](docs/ENV_VARS.md) ·
[API](docs/API.md) · [demo](docs/DEMO_SCRIPT.md).

## Seguridad

- Sin secretos en el repositorio: solo `.env.example`. `.env` y `.env.test` están en `.gitignore`.
- Contraseñas con `bcryptjs` (coste 11); JWT HS256; `JwtAuthGuard` global y `RolesGuard`.
- Imágenes sin root (`node`, uid 1000; nginx uid 101), sin devDependencies y con tags fijos.
- Helmet, CORS configurable, `X-Request-ID` seguro, logs con `authorization`/contraseñas redactados.
- `/metrics` no se expone a través de Nginx (404 desde el exterior).

---

## Checklist previo a Azure

Software listo; esto es lo que falta configurar en la infraestructura.

**Red y exposición**
- [ ] VNet con subred **pública** (balanceador y `web`) y **privada** (API, worker, monitorización).
- [ ] Balanceador de carga hacia `web:80`; sonda HTTP en `/healthz` (200).
- [ ] Security Groups: solo 80/443 públicos; API `:8000` y worker `:9100` accesibles **solo** desde la VM de monitorización.
- [ ] Prometheus en otra VM: `docker compose -f docker-compose.monitoring.yml up -d` (sin el override local), con `PROMETHEUS_CONFIG_FILE=prometheus.yml` y las IPs en `monitoring/prometheus/targets/*.json`. En local, `make monitoring-up` añade `docker-compose.monitoring.local.yml` para unir Prometheus a la red interna de la app.

**Datos y almacenamiento**
- [ ] Azure Database for PostgreSQL: `DATABASE_URL`, `DB_SSL=true` (y `DB_SSL_REJECT_UNAUTHORIZED=true` con CA válida). No añadir `sslmode` a la URL.
- [ ] Azure Cache for Redis (o Redis en subred privada): `REDIS_ENABLED=true`, `REDIS_URL=rediss://...`.
- [ ] Storage Account + contenedor; usar **Managed Identity** (`AZURE_STORAGE_ACCOUNT_URL`, sin connection string) y dar el rol *Storage Blob Data Contributor* a la VM.
- [ ] `STORAGE_PROVIDER=azure_blob`. Si se deja `local` en producción, la app emite un WARNING y rompe el escalado.

**Aplicación**
- [ ] `JWT_SECRET` real (≥ 32 bytes), `APP_ENV=production`, `ENABLE_SWAGGER=false`, `ENABLE_CHAOS=false`.
- [ ] `CORS_ORIGINS` con el dominio público.
- [ ] Migraciones una sola vez con `node dist/cli.js migrate` (servicio `migrate` o `docker run`), no en cada réplica.
- [ ] `seed` solo si se quiere datos demo; contraseñas por `SEED_*` y rotadas después.

**Imágenes y ejecución**
- [ ] `make push` con `REGISTRY=<acr>.azurecr.io` e `IMAGE_TAG` inmutable (SHA del commit).
- [ ] Imágenes `linux/amd64`, sin root y sin devDependencies (verificado con `docker run --entrypoint id`).
- [ ] `docker compose -f docker-compose.prod.yml config` válido y sin `build:` (verificado).
- [ ] `restart: always`, `init: true`, límites de CPU/memoria y rotación de logs (`json-file`, 10 MB × 5).
- [ ] `stop_grace_period`: 30 s (API) / 60 s (worker) para terminar el job en curso.

**Operación**
- [ ] Logs a stdout con hora UTC; recogerlos con el agente de la VM (Azure Monitor / Loki).
- [ ] Grafana con usuario y contraseña fuertes; no exponerlo a Internet sin autenticación.
- [ ] Backups de PostgreSQL y ciclo de vida del contenedor de blobs.

**Limitación conocida de Docker** — `docker kill` detiene el contenedor como parada *manual*: ninguna política de
reinicio (incluida `always`) lo relanza; se comprobó con un contenedor aislado. Por eso:
- el **crash del proceso** (`POST /chaos/crash`) sí se reinicia solo (Docker lo ve como fallo);
- tras un `docker kill` hay que reconciliar con `docker compose up -d --scale api=N`.
En Azure, el orquestador de la VM (o el auto-healing del balanceador) cubre ese hueco; si se quiere reinicio
automático ante un kill, hace falta un supervisor externo (p. ej. systemd o un health-check que recree el contenedor).
