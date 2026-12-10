# API de HelpDesk Cloud

Generado desde el OpenAPI en vivo (`GET /api/docs-json`). Interfaz interactiva en `/api/docs`.

- Prefijo versionado: `/api/v1`. Salud y métricas fuera: `/api/health/*` y `/metrics`.
- Todas las respuestas incluyen `X-Served-By` y `X-Request-ID`; errores con cuerpo uniforme.
- El acceso a un proyecto se decide por membresía (`owner`, `editor`, `viewer`). El rol global `admin` tiene acceso global.
- Crear y listar tarjetas vive bajo `/projects/{projectId}/tickets`; la tarjeta individual bajo `/tickets/{id}`.

Versión OpenAPI: 1.0.0

## Administración

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/users` | List users (admin only) | JWT |
| PATCH | `/api/v1/users/{id}` | Change a user role or activation (admin only) | JWT |

## Autenticación

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Register a new user (role is always "user") | pública |
| POST | `/api/v1/auth/login` | Log in and receive a JWT access token | pública |
| GET | `/api/v1/auth/me` | Return the authenticated user | JWT |

## Tarjetas (tickets)

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/tickets/{id}` | Get a ticket by id (any member of its project) | JWT |
| PATCH | `/api/v1/tickets/{id}` | Update a ticket (editors and owners; also moving it between columns) | JWT |

## Comentarios

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/tickets/{ticketId}/comments` | List comments of a ticket (oldest first) | JWT |
| POST | `/api/v1/tickets/{ticketId}/comments` | Add a comment to a ticket | JWT |

## Adjuntos

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| POST | `/api/v1/tickets/{ticketId}/attachments` | Upload an attachment (png, jpg, pdf, txt, log, docx, xlsx) | JWT |
| GET | `/api/v1/tickets/{ticketId}/attachments` | List attachments of a ticket | JWT |
| GET | `/api/v1/attachments/{id}/download` | Download an attachment (streamed through the API, permission-checked) | JWT |

## Panel por proyecto

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/projects/{projectId}/dashboard/stats` | Project statistics (any project member). X-Cache reports hit, miss or bypass (Redis unavailable) | JWT |

## Proyectos y tableros

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/projects` | Projects the user belongs to (admins see every project) | JWT |
| POST | `/api/v1/projects` | Create a project; the creator becomes its owner | JWT |
| GET | `/api/v1/projects/{projectId}` | Get a project (members and admins) | JWT |
| PATCH | `/api/v1/projects/{projectId}` | Rename, recolor or archive a project (owner only) | JWT |
| GET | `/api/v1/projects/{projectId}/board` | Board: the four status columns with counts and their latest cards | JWT |
| GET | `/api/v1/projects/{projectId}/members` | Project members (emails only for the owner or an admin) | JWT |
| POST | `/api/v1/projects/{projectId}/members` | Add an existing user to the project by email (owner only) | JWT |
| PATCH | `/api/v1/projects/{projectId}/members/{userId}` | Change a member role (owner only) | JWT |
| DELETE | `/api/v1/projects/{projectId}/members/{userId}` | Remove a member from the project (owner only) | JWT |
| POST | `/api/v1/projects/{projectId}/tickets` | Create a card in a project (editors and owners) | JWT |
| GET | `/api/v1/projects/{projectId}/tickets` | List a project cards with filters and pagination | JWT |

## Sistema

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| GET | `/api/v1/system/info` | Instance, version, uptime and dependency status (for the demo status page) | JWT |

## Caos (demo)

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| POST | `/api/v1/chaos/cpu` | Generate CPU load for N seconds without blocking the API | JWT |
| POST | `/api/v1/chaos/crash` | Terminate this instance (exit code 1) so the orchestrator restarts it | JWT |

## Roles dentro de un proyecto

- **owner**: todo, incluida la gestión de miembros y ajustes del proyecto.
- **editor**: crea, edita, mueve y asigna tarjetas; puede comentar y adjuntar.
- **viewer**: lee el tablero, comenta y adjunta; no modifica tarjetas.

## Notas

- `POST /api/v1/projects/{projectId}/attachments` no existe: se sube a `/tickets/{id}/attachments` (multipart, campo `file`).
- `POST /api/v1/chaos/*` solo existe con `ENABLE_CHAOS=true`.
- El panel por proyecto se cachea en Redis con `CACHE_TTL_SECONDS` y se invalida al crear o editar tarjetas.
