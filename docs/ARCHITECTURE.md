# Arquitectura

## Diagrama de componentes

```mermaid
flowchart TB
    User([Navegador]) -->|"HTTP :80"| Web

    subgraph VM["VM de aplicación (Docker Compose)"]
        Web["web<br/>React SPA + Nginx<br/>/healthz, proxy /api/"]
        Migrate["migrate (one-shot)<br/>node dist/cli.js migrate"]
        subgraph ApiReplicas["api (N réplicas, stateless)"]
            Api1["api-1<br/>NestJS · /metrics"]
            Api2["api-2<br/>NestJS · /metrics"]
        end
        Worker["worker<br/>dist/worker.main.js<br/>/metrics :9100"]
    end

    DB[("PostgreSQL administrado<br/>usuarios, proyectos, membresías,<br/>tarjetas + tabla jobs")]
    Redis[("Redis 7<br/>caché (opcional)")]
    Blob[("Azure Blob Storage<br/>adjuntos")]

    subgraph Mon["VM de monitorización"]
        Prom["Prometheus"]
        Graf["Grafana"]
        Node["node-exporter"]
        Cad["cAdvisor"]
    end

    Web -->|"balanceo round-robin"| Api1
    Web --> Api2
    Api1 --> DB
    Api2 --> DB
    Worker --> DB
    Api1 -.->|"cache-aside"| Redis
    Api1 -->|"StorageProvider"| Blob
    Worker -->|"StorageProvider"| Blob
    Migrate --> DB

    Prom -->|"scrape /metrics"| Api1
    Prom --> Api2
    Prom --> Worker
    Prom --> Node
    Prom --> Cad
    Graf --> Prom
```

## Secuencia: crear una tarjeta con adjunto en un proyecto

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuario (SPA)
    participant N as Nginx
    participant API as api (réplica)
    participant DB as PostgreSQL
    participant W as worker
    participant B as Blob Storage

    U->>N: POST /api/v1/projects/:pid/tickets (JWT)
    N->>API: proxy /api/
    API->>DB: comprueba membresía del proyecto (owner/editor)
    API->>API: valida DTO
    API->>DB: BEGIN
    API->>DB: INSERT ticket (project_id, sla_due_at = now + SLA)
    API->>DB: INSERT job ticket_created_notification
    API->>DB: COMMIT + invalida caché del panel
    API-->>U: 201 ticket (+ X-Served-By)

    U->>N: POST /tickets/:id/attachments (multipart)
    N->>API: proxy (límite MAX_UPLOAD_MB)
    API->>API: valida extensión, content-type y firma
    API->>B: PUT <uuid>.<ext>
    API->>DB: INSERT attachment (metadatos)
    API-->>U: 201 attachment

    loop polling con SKIP LOCKED
        W->>DB: claimNext() FOR UPDATE SKIP LOCKED
        W->>DB: INSERT comment kind=system (idempotente)
        W->>DB: UPDATE job status=done
    end

    U->>N: GET /tickets/:id/comments
    N->>API: proxy
    API->>DB: SELECT comments
    API-->>U: comentarios (incluye el system del worker)
```

## Orden de arranque

1. `postgres` y `redis` arrancan con healthcheck.
2. `migrate` aplica las migraciones pendientes (con `pg_advisory_lock`) y termina con código 0.
3. `api` y `worker` arrancan; la conexión a PostgreSQL se reintenta con backoff, así que no dependen del orden.
4. `web` arranca cuando `api` está `healthy`. El script `upstream-sync.sh` mantiene la lista de réplicas al día.

## Redes y puertos

- `frontend`: solo `web` publica el puerto del host (80 por defecto). `web` alcanza a `api`.
- `backend`: interna (sin salida a Internet en desarrollo). Contiene PostgreSQL, Redis, API y worker.
- API `:8000`, worker `/metrics` `:9100`, nginx `:8080` (publicado como 80), Prometheus `:9090`, Grafana `:3000`.
- `/metrics` nunca se expone a través de `web`: el proxy externo devuelve 404 para esa ruta.

## Decisiones de diseño

- **Sin estado**: JWT sin sesión de servidor, archivos fuera del contenedor, datos y membresías en PostgreSQL.
- **Tablero de columnas fijas**: las 4 columnas son los estados del ticket, así el SLA, el worker y el panel siguen funcionando sin un modelo de columnas aparte.
- **Permisos por proyecto**: `ProjectAccessService` centraliza la comprobación (membresía; admin global como excepción).
- **Cola en PostgreSQL**: evita un broker; `FOR UPDATE SKIP LOCKED` da consumidores competidores correctos.
- **Un proceso Node por contenedor**: métricas y apagado por señal simples; la escala es horizontal.
- **Circuit breaker propio**: pocas líneas, sin dependencias, aplicado a Redis y al almacenamiento.
- **Nginx con sincronización de upstream**: nginx de código abierto resuelve nombres una sola vez; el script
  resuelve el nombre de Docker cada 5 s y recarga solo cuando cambia el conjunto de réplicas.
