#!/usr/bin/env sh
# Failure demo for a local stack started with `make up` (at least 2 API replicas).
#
#   scripts/chaos_demo.sh [BASE_URL]
#       MODE=kill (default): docker kill one API replica while requests keep flowing, then restore it with compose.
#       MODE=crash: process crash through /chaos/crash (needs ENABLE_CHAOS=true and CHAOS_ADMIN_EMAIL /
#                   CHAOS_ADMIN_PASSWORD). The restart policy brings the container back by itself.
set -eu

BASE="${1:-http://localhost}"
MODE="${MODE:-kill}"
REPLICAS="${API_REPLICAS:-2}"
COMPOSE="docker compose"

log() { echo "== $*"; }

count_requests() {
  ok=0; fail=0; i=0
  while [ "$i" -lt "$1" ]; do
    code="$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$BASE/api/health/live" || true)"
    if [ "$code" = 200 ]; then ok=$((ok + 1)); else fail=$((fail + 1)); fi
    i=$((i + 1)); sleep 0.2
  done
  echo "requests: $ok ok, $fail failed"
  [ "$fail" -eq 0 ]
}

show_instances() {
  i=0
  while [ "$i" -lt 10 ]; do
    curl -s -m 5 -D - -o /dev/null "$BASE/api/health/live" | tr -d '\r' | sed -n 's/^[Xx]-[Ss]erved-[Bb]y: //p'
    i=$((i + 1))
  done | sort | uniq -c | sed 's/^/   /'
}

running_api() { $COMPOSE ps -q --status running api | wc -l | tr -d ' '; }
healthy_api() { $COMPOSE ps --status running api | grep -c '(healthy)' || true; }

[ "$(running_api)" -ge 2 ] || { echo "Start the stack with at least 2 API replicas: make up"; exit 1; }

log "baseline: instances answering"
show_instances

case "$MODE" in
  kill)
    VICTIM="$($COMPOSE ps -q --status running api | head -n 1)"
    log "docker kill $(docker inspect -f '{{.Name}}' "$VICTIM")"
    docker kill "$VICTIM" >/dev/null
    log "requests while the replica is down (the other replica must keep answering)"
    count_requests 30 || echo "WARNING: some requests failed while a replica was down"
    log "restoring the replica with compose (Docker restart policies do not restart after docker kill)"
    $COMPOSE up -d --scale api="$REPLICAS" >/dev/null
    i=0
    until [ "$(running_api)" -ge "$REPLICAS" ] && [ "$(healthy_api)" -ge "$REPLICAS" ]; do
      i=$((i + 1))
      [ "$i" -lt 90 ] || { echo "replicas did not become healthy in time"; exit 1; }
      sleep 1
    done
    # nginx reloads its upstream list every few seconds (upstream-sync.sh), so give it time to see the new replica.
    log "waiting for nginx to route to every replica again"
    i=0
    until [ "$(show_instances | wc -l | tr -d ' ')" -ge "$REPLICAS" ]; do
      i=$((i + 1))
      [ "$i" -lt 30 ] || { echo "nginx still routes to a single replica"; exit 1; }
      sleep 1
    done
    log "after recovery: instances answering"
    show_instances
    ;;
  crash)
    : "${CHAOS_ADMIN_EMAIL:?set CHAOS_ADMIN_EMAIL}"
    : "${CHAOS_ADMIN_PASSWORD:?set CHAOS_ADMIN_PASSWORD}"
    TOKEN="$(curl -s -X POST "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$CHAOS_ADMIN_EMAIL\",\"password\":\"$CHAOS_ADMIN_PASSWORD\"}" \
      | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
    [ -n "$TOKEN" ] || { echo "admin login failed"; exit 1; }
    log "POST /chaos/crash (the instance answering this request exits with code 1)"
    curl -s -m 5 -D - -o /dev/null -X POST "$BASE/api/v1/chaos/crash" -H "Authorization: Bearer $TOKEN" \
      | tr -d '\r' | grep -iE '^HTTP|x-served-by' || true
    sleep 5
    log "requests during the restart (the other replica keeps answering)"
    count_requests 20 || true
    sleep 15
    log "restart count after the crash"
    for c in $($COMPOSE ps -q api); do
      docker inspect -f '   {{.Name}} status={{.State.Status}} restarts={{.RestartCount}}' "$c"
    done
    ;;
  *)
    echo "unknown MODE=$MODE (use kill or crash)"; exit 2 ;;
esac
echo "CHAOS DEMO FINISHED"
