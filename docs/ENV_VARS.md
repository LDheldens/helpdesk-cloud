# Variables de entorno

Se validan al arrancar con Joi (`backend/src/config/env.schema.ts`). Si falta una obligatoria o es inválida,
el proceso **no arranca** y muestra la lista de errores. `.env.example` documenta todas. `make env` crea `.env`
(secretos generados) y `.env.test`; ninguno se versiona.

## Aplicación

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `APP_ENV` | Entorno: `development`, `test`, `production` | `development` | no |
| `APP_VERSION` | Versión mostrada en `/system/info` y logs | `0.0.0-dev` | no |
| `INSTANCE_ID` | Identificador de la instancia (se devuelve en `X-Served-By`) | hostname | no |
| `LOG_LEVEL` | `trace`, `debug`, `info`, `warn`, `error`, `fatal` | `info` | no |
| `PORT` | Puerto HTTP de la API | `8000` | no |
| `JWT_SECRET` | Clave HMAC del JWT (mín. 32 caracteres) | — | **sí** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Vida del token (minutos) | `60` | no |
| `CORS_ORIGINS` | Orígenes permitidos, separados por comas | `http://localhost` | no |
| `ENABLE_SWAGGER` | Habilita `/api/docs` también en producción | `false` | no |

## Base de datos

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `DATABASE_URL` | `postgres://usuario:clave@host:5432/bd` | — | **sí** |
| `DB_SSL` | TLS hacia PostgreSQL (obligatorio en Azure Database) | `false` | no |
| `DB_SSL_REJECT_UNAUTHORIZED` | Verifica el certificado del servidor | `true` | no |
| `DB_POOL_SIZE` | Conexiones máximas del pool | `10` | no |
| `DB_STATEMENT_TIMEOUT_MS` | `statement_timeout` de PostgreSQL (ms) | `10000` | no |
| `RUN_MIGRATIONS_ON_START` | Migra al arrancar con `pg_advisory_lock` (por defecto se usa `make migrate`) | `false` | no |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Solo Compose: construyen `DATABASE_URL` para el contenedor de desarrollo | `helpdesk` / — / `helpdesk` | Compose |

> TLS: `pg` 8.23 deja que `sslmode` de la URL sobrescriba la opción `ssl`, así que la aplicación parsea la URL y
> fija `ssl` a partir de `DB_SSL`/`DB_SSL_REJECT_UNAUTHORIZED`. No uses `sslmode` en `DATABASE_URL`.

## Caché

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `REDIS_ENABLED` | Activa la caché (si es `false`, el dashboard va directo a la BD) | `false` | no |
| `REDIS_URL` | `redis://host:6379` (admite `rediss://`) | `redis://localhost:6379` | no |
| `CACHE_TTL_SECONDS` | TTL del dashboard en Redis | `30` | no |
| `REDIS_COMMAND_TIMEOUT_MS` | Timeout por comando de Redis (ms) | `500` | no |

## Almacenamiento de adjuntos

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `STORAGE_PROVIDER` | `local` (solo desarrollo) o `azure_blob` | `local` | no |
| `LOCAL_STORAGE_PATH` | Carpeta del proveedor local | `./data/uploads` | no |
| `AZURE_STORAGE_CONNECTION_STRING` | Connection string de Blob (alternativa a Managed Identity) | — | si `azure_blob` sin cuenta |
| `AZURE_STORAGE_ACCOUNT_URL` | `https://<cuenta>.blob.core.windows.net` (usa `DefaultAzureCredential`) | — | si `azure_blob` sin connection string |
| `AZURE_STORAGE_CONTAINER` | Contenedor de adjuntos (se crea si no existe) | `attachments` | no |
| `STORAGE_TIMEOUT_MS` | Timeout de operaciones de Blob (ms) | `5000` | no |
| `MAX_UPLOAD_MB` | Tamaño máximo por archivo (también límite de Nginx) | `10` | no |

## Resiliencia

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `CB_FAILURE_THRESHOLD` | Fallos consecutivos que abren un circuito | `5` | no |
| `CB_RESET_TIMEOUT_SECONDS` | Tiempo abierto antes de una llamada de prueba | `30` | no |

## Worker y jobs

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `WORKER_POLL_INTERVAL_SECONDS` | Pausa entre sondeos de la cola | `2` | no |
| `WORKER_METRICS_PORT` | Puerto del canal lateral del worker (`/metrics`, liveness) | `9100` | no |
| `JOB_MAX_ATTEMPTS` | Intentos antes de dead-letter (`failed`) | `5` | no |
| `JOB_VISIBILITY_TIMEOUT_SECONDS` | Tiempo tras el cual un job `running` se considera huérfano | `120` | no |
| `SLA_CHECK_INTERVAL_SECONDS` | Periodo del barrido de SLA | `60` | no |

## Demo y caos

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `ENABLE_CHAOS` | Registra `/api/v1/chaos/*` (solo admin). Mantener `false` en producción | `false` | no |
| `SEED_ADMIN_PASSWORD` | Contraseña del admin demo al ejecutar `seed` | aleatoria e impresa una vez | no |
| `SEED_AGENT_PASSWORD` | Contraseña del agente demo | aleatoria e impresa una vez | no |
| `SEED_USER_PASSWORD` | Contraseña del usuario demo | aleatoria e impresa una vez | no |

## Imágenes, puertos y monitorización

| Variable | Descripción | Por defecto | Obligatoria |
|---|---|---|---|
| `REGISTRY` | Prefijo de las imágenes (p. ej. `miregistro.azurecr.io`) | `helpdesk` | no |
| `IMAGE_TAG` | Etiqueta inmutable de las imágenes | `dev` | prod: **sí** |
| `WEB_HOST_PORT` | Puerto público de `web` | `80` | no |
| `API_HOST_PORT` | Puerto de la API publicado en la VM de producción (para Prometheus) | `8000` | no |
| `WORKER_METRICS_HOST_PORT` | Puerto de métricas del worker en la VM de producción | `9100` | no |
| `PROMETHEUS_CONFIG_FILE` | Configuración de Prometheus (`prometheus.local.yml` local, `prometheus.yml` producción) | `prometheus.local.yml` | no |
| `PROMETHEUS_HOST_PORT` / `GRAFANA_HOST_PORT` | Puertos publicados de Prometheus y Grafana | `9090` / `3000` | no |
| `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` | Credenciales de Grafana (provisionadas) | `admin` / — | **sí** (monitorización) |

## Solo tests (`docker-compose.test.yml`)

| Variable | Descripción |
|---|---|
| `POSTGRES_TEST_PASSWORD` | Clave de PostgreSQL efímero de las pruebas e2e |
| `AZURITE_TEST_ACCOUNT_KEY` | Clave del emulador Azurite usado por las pruebas |
