# Guion de demo (10 minutos)

Objetivo: mostrar funcionalidad, balanceo, tolerancia a fallos, elasticidad, degradación y observabilidad.
Todo corre en local con Docker Compose.

## Preparación (antes de la demo)

```sh
make env                 # crea .env y .env.test con secretos generados
make up                  # 2 réplicas de API + worker + web + PostgreSQL + Redis
make seed                # usuarios y ~20 tickets de ejemplo
make monitoring-up       # Prometheus, Grafana, node-exporter, cAdvisor
```

- Frontend: <http://localhost>
- Swagger: <http://localhost/api/docs>
- Prometheus: <http://localhost:9090>
- Grafana: <http://localhost:3000> o el puerto de `GRAFANA_HOST_PORT` en `.env` (usuario y contraseña en `.env`)

Credenciales demo (las contraseñas están en `.env`, variables `SEED_*_PASSWORD`):

| Cuenta | Rol global | En los proyectos demo |
|---|---|---|
| `admin@helpdesk.local` | admin | Propietario de *Soporte TI* e *Infraestructura*; ve todos los proyectos |
| `agente@helpdesk.local` | agent | Editor de *Soporte TI*; propietario de *Onboarding* |
| `usuario@helpdesk.local` | user | Editor de *Soporte TI*; **lector** de *Onboarding* |

## 1. Proyectos y tablero (3 min)

1. Entrar con `agente@helpdesk.local`. Se ven los proyectos a los que pertenece: *Soporte TI* (editor) y
   *Onboarding* (propietario).
2. Abrir *Onboarding*: tablero con 4 columnas y contadores. Añadir una tarjeta desde **Abierto**, cambiar su
   prioridad y **arrastrarla** a *En progreso*. Explicar que arrastrar equivale a cambiar el estado y recalcula
   el SLA al cambiar la prioridad.
3. Abrir la tarjeta: ventana modal con descripción, comentarios y adjuntos. Añadir un comentario y un PNG.
   En unos segundos aparece el comentario `system` del **worker**.
4. Ir a **Miembros** (es propietario): invitar a `usuario@helpdesk.local` como **Lector** y mostrar los roles.
5. Cerrar sesión, entrar como `usuario@helpdesk.local` y abrir *Onboarding*: puede leer, comentar y adjuntar,
   pero no mover ni editar tarjetas (rol lector). En *Soporte TI* sí puede mover porque es editor.
6. **Panel**: estadísticas del proyecto e indicador de caché (`MISS`/`HIT`/`BYPASS`).

## 2. Balanceo de carga (1 min)

```sh
for i in $(seq 1 10); do
  curl -s -D - -o /dev/null http://localhost/api/health/live | grep -i x-served-by
done | sort | uniq -c
```

Salida esperada: dos identificadores de instancia, ~5 y ~5. El pie del frontend muestra "Atendido por: <instancia>".

## 3. Tolerancia a fallos (2 min)

```sh
make chaos               # MODE=kill: mata una réplica mientras siguen las peticiones
```

- Mientras la réplica está caída, las peticiones siguen respondiendo con la otra (30/30 en la salida).
- El script restaura la réplica con `docker compose up --scale api=2` y espera a que nginx vuelva a repartir.

Recuperación automática del proceso:

```sh
MODE=crash CHAOS_ADMIN_EMAIL=admin@helpdesk.local \
  CHAOS_ADMIN_PASSWORD="$(sed -n 's/^SEED_ADMIN_PASSWORD=//p' .env)" make chaos
```

El endpoint `POST /api/v1/chaos/crash` responde 202 y termina el proceso; Docker lo reinicia
(`RestartCount` sube a 1) y el servicio no se interrumpe.

> Limitación de Docker: `docker kill` cuenta como parada **manual** y ninguna política de reinicio relanza el
> contenedor. Por eso la demo usa el crash del proceso para mostrar el reinicio automático y `compose up` para
> restaurar tras un `docker kill`.

## 4. Elasticidad y carga (2 min)

```sh
docker compose up -d --scale api=3    # escala en caliente (nginx lo detecta en ~5 s)
make load                             # k6: rampa, meseta y bajada; p95 < 800 ms, errores < 2 %
```

En Grafana: peticiones/s por instancia, latencia p95, errores 5xx, CPU y memoria por contenedor, profundidad de la
cola, hit ratio de caché y estado de los circuit breakers.

## 5. Degradación elegante (1 min)

```sh
docker stop helpdesk-cloud-redis-1
curl -i http://localhost/api/v1/dashboard/stats -H "Authorization: Bearer $TOKEN"   # 200, X-Cache: BYPASS
curl -s http://localhost/api/health/ready                                            # status: degraded (HTTP 200)
docker start helpdesk-cloud-redis-1
```

El dashboard sigue funcionando (más lento) leyendo de PostgreSQL; el circuito de Redis se abre
(`circuit_breaker_state{name="redis"} 1`) y se cierra al volver.

## 6. Observabilidad y cierre (2 min)

- `/metrics` de la API y del worker: Prometheus los marca `up` (los scrapea por separado).
- Logs JSON en `docker compose logs -f api`: `request_id`, `instance_id`, ruta con plantilla, duración; sin secretos.
- `/api/health/ready` muestra BD, Redis y almacenamiento.
- Alertas: `HelpdeskInstanceDown`, `HelpdeskHighServerErrorRate`, `HelpdeskHighP95Latency`, `HostCpuHighSustained`.

## Comprobación rápida de todo

```sh
make smoke               # health, login, ticket, adjunto, instancias
make test                # lint, tipos, unitarias y e2e en contenedores
```
