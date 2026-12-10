# Guía de inicio — HelpDesk Cloud

Guía corta para entender el proyecto y ejecutarlo en tu máquina. Para el detalle técnico están
[README.md](README.md) y la carpeta [docs/](docs/).

## ¿Qué es?

**HelpDesk Cloud** es una mesa de ayuda con **espacios de trabajo por proyecto al estilo Trello**: cada proyecto
tiene su tablero, su equipo con roles y sus tarjetas. Los usuarios abren tarjetas de soporte, los editores las
atienden y el propietario del proyecto decide quién colabora. Incluye SLA por prioridad, comentarios, adjuntos,
panel de estadísticas por proyecto, un worker asíncrono y observabilidad (métricas, logs y dashboards).

Está pensado para desplegarse en Azure con Docker Compose, pero **se ejecuta completo en local con un comando**.
El backend es un único proyecto NestJS que corre en dos modos (`api` y `worker`), y el frontend es React servido por Nginx.

## Funcionalidades

- **Proyectos y tableros**: cada proyecto es un espacio de trabajo con su propio tablero de 4 columnas
  (Abierto, En progreso, Resuelto, Cerrado) y tarjetas arrastrables entre columnas.
- **Colaboradores y permisos por proyecto**: el propietario invita por correo y asigna un rol de proyecto:
  - `owner`: control total, incluida la gestión de miembros y ajustes del proyecto.
  - `editor`: crea, edita, mueve y asigna tarjetas; comenta y adjunta.
  - `viewer`: lee el tablero, comenta y adjunta; no modifica tarjetas.
  El acceso se decide por pertenencia al proyecto. El rol global `admin` es la excepción y ve todos los proyectos.
- **Autenticación**: registro (siempre rol global `user`), login con JWT. Ser `agent` global ya no da acceso
  automático a todo: para colaborar hay que ser miembro del proyecto.
- **Tarjetas (tickets)**: crear (también desde cada columna), editar, mover con drag & drop, asignar, filtrar
  y buscar. SLA automático: prioridad alta = 4 h, media = 24 h, baja = 72 h.
- **Comentarios**: de cualquier miembro del proyecto; el sistema añade comentarios automáticos.
- **Adjuntos**: subir (PNG, JPG, PDF, TXT, LOG, DOCX, XLSX, máximo configurable), listar y descargar con permisos.
  Se guardan en disco en local o en **Azure Blob Storage** en la nube.
- **Panel por proyecto**: estadísticas por estado y prioridad, SLA vencidos y tarjetas de las últimas 24 h
  (con caché en Redis y clave por proyecto).
- **Diseño tipo Trello**: barra lateral de proyectos, tablero con columnas, tarjeta en ventana modal con
  comentarios y adjuntos, avatares y contadores por columna.
- **Worker asíncrono**: notificación simulada al crear un ticket (comentario `system` en segundos) y barrido
  periódico de SLA. Varios workers pueden correr a la vez sin duplicar trabajo.
- **Estado del sistema**: página que muestra el estado de PostgreSQL, Redis y el almacenamiento, y qué instancia
  atendió cada petición.
- **Observabilidad**: `/metrics` de Prometheus, logs JSON, health checks y dashboard de Grafana.
- **Resiliencia**: reintentos, timeouts, circuit breakers y degradación si Redis cae.
- **Demo de fallos**: escalado horizontal, `X-Served-By`, parada de una réplica y endpoints de caos (solo con flag).

## Requisitos para ejecutarlo en local

Lo normal es usar **Docker** (no hace falta instalar Node ni PostgreSQL).

| Necesitas | Versión recomendada | Para qué | Comprobar |
|---|---|---|---|
| **Docker Engine** o Docker Desktop | 24 o superior (probado con 29) | Construir y ejecutar los contenedores | `docker --version` |
| **Docker Compose v2** | 2.20 o superior (probado con v5) | Orquestar los servicios | `docker compose version` |
| **make** | cualquiera reciente | Ejecutar los comandos de la guía | `make --version` |
| **openssl** | cualquiera reciente | Generar los secretos de `.env` | `openssl version` |
| **curl** | cualquiera reciente | Smoke test y comprobaciones manuales | `curl --version` |
| Puerto **80** libre | — | Entrada web por defecto (se puede cambiar) | `ss -ltn \| grep ':80 '` |

Recursos recomendados: **4 GB de RAM libres** y **~4 GB de disco** para imágenes y volúmenes.

Notas por sistema operativo:

- **Linux**: tu usuario debe poder usar Docker sin `sudo` (grupo `docker`). Cierra sesión y vuelve a entrar tras añadirte.
- **macOS / Windows**: instala **Docker Desktop** (en Windows, con backend **WSL2**). `make` y `openssl` vienen con
  WSL/Git Bash; si no, instálalos.
- **Sin Docker** (solo desarrollo): Node.js 22 y npm; necesitarías PostgreSQL, Redis y ejecutar backend y frontend por separado.
  No es necesario para probar el proyecto.

## Arrancarlo en local (recomendado)

Desde la carpeta `helpdesk-cloud/`:

```sh
make up          # crea .env con secretos, construye y levanta todo
make seed        # carga usuarios, 3 proyectos y tarjetas de ejemplo
```

Espera a que los contenedores estén `healthy` (`make up` muestra el estado). Abre:

- **Frontend:** <http://localhost>
- **Documentación de la API (Swagger):** <http://localhost/api/docs>
- **Estado del sistema:** <http://localhost/estado> (dentro de la app)

Para ver la monitorización (opcional):

```sh
make monitoring-up
# Prometheus: http://localhost:9090
# Grafana:    http://localhost:3000  (o GRAFANA_HOST_PORT de .env)
```

### Credenciales demo

El correo es fijo; **la contraseña se genera en `.env`** al ejecutar `make up`:

```sh
grep '^SEED_.*_PASSWORD=' .env
```

| Rol | Email |
|---|---|
| Administrador | `admin@helpdesk.local` |
| Agente | `agente@helpdesk.local` |
| Usuario | `usuario@helpdesk.local` |

También puedes crear una cuenta nueva desde la pantalla de registro (siempre será rol global `user`).
En los datos demo, `agente@helpdesk.local` es **editor** de *Soporte TI* y **propietario** de *Onboarding*;
`usuario@helpdesk.local` es editor de *Soporte TI* y **lector** de *Onboarding*. Así puedes probar los tres roles.

### Primeros pasos en la app

1. Entra con cualquier cuenta demo. Verás **Mis proyectos** (los espacios a los que perteneces).
2. Abre un proyecto: el **tablero** tiene cuatro columnas. Con **Añadir tarjeta** creas una tarjeta en esa columna;
   arrástrala para cambiar de estado.
3. Haz clic en una tarjeta: se abre en una **ventana modal** con descripción, comentarios y adjuntos.
4. Entra en **Miembros** (solo el propietario o un admin): invita por correo y elige **Editor** o **Lector**.
5. **Panel** muestra las estadísticas del proyecto y si los datos vienen de la caché (`MISS`, `HIT` o `BYPASS`).
6. Arriba a la izquierda, **Nuevo proyecto** crea un espacio nuevo; serás su propietario.

### Si el puerto 80 está ocupado

Edita `.env` y cambia `WEB_HOST_PORT`, por ejemplo a `8080`, y vuelve a ejecutar `make up`. La app quedará en
<http://localhost:8080>.

## Comandos útiles

| Comando | Qué hace |
|---|---|
| `make up` | Construye y arranca todo (2 réplicas de API) |
| `make seed` | Datos demo (usuarios, proyectos y tarjetas) |
| `make logs` | Ver logs de todos los servicios en vivo |
| `make smoke` | Comprobación rápida: salud, login, ticket, adjunto |
| `make test` | Lint, tipos, pruebas unitarias y e2e (dentro de contenedores) |
| `make monitoring-up` / `make monitoring-down` | Arrancar / parar Prometheus y Grafana |
| `make down` | Parar y borrar contenedores (conserva los datos) |
| `make help` | Lista todos los comandos disponibles |

Escalar la API: `docker compose up -d --scale api=3`.

> Si ejecutas `docker compose up` a mano, incluye siempre `--scale api=2` (o el número que quieras).
> Un `up` sin esa opción reconcilia el servicio y lo deja en una sola réplica.

## Parar y reiniciar

```sh
make down                 # para todo; los datos (volúmenes) se conservan
make up                   # vuelve a arrancar con los mismos datos
docker compose down -v    # OJO: borra también la base de datos y los archivos subidos
```

## Problemas habituales

- **`make: command not found`** → instala `make` (en Windows usa WSL o Git Bash).
- **`permission denied` al usar Docker** → añade tu usuario al grupo `docker` y reinicia la sesión.
- **`port is already allocated`** → cambia `WEB_HOST_PORT` (web) o `GRAFANA_HOST_PORT`/`PROMETHEUS_HOST_PORT` en `.env`.
- **La web carga pero la API falla** → revisa `make logs` y <http://localhost/api/health/ready>.
- **Quiero empezar de cero** → `docker compose down -v` y luego `make up && make seed`.
- **No aparecen datos demo** → ejecuta `make seed` (es idempotente, puedes repetirlo sin duplicar).

## Seguridad

- `.env` y `.env.test` contienen secretos generados y están ignorados por Git. **No los subas al repositorio**;
  solo `.env.example` debe versionarse.
- En producción cambia las contraseñas demo, `JWT_SECRET`, desactiva `ENABLE_CHAOS` y usa `STORAGE_PROVIDER=azure_blob`.
  El checklist completo está en el [README](README.md#checklist-previo-a-azure).
