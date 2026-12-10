#!/bin/sh
# Keeps the nginx "api_backend" upstream in sync with every API replica behind the Docker DNS name.
# Open-source nginx resolves server names only once, at startup, so this script polls the name and
# reloads nginx when the set of addresses changes (scale up, scale down, restarted containers).
#
#   upstream-sync.sh init   write the first upstream file (waits for DNS, fails after ~60 s)
#   upstream-sync.sh loop   keep polling forever and reload nginx on change
set -u

HOST="${API_UPSTREAM%:*}"
PORT="${API_UPSTREAM##*:}"
OUT="${UPSTREAM_FILE:-/tmp/api-upstream.conf}"
INTERVAL="${UPSTREAM_SYNC_INTERVAL:-5}"

# Writes the upstream file. Returns non-zero when the name does not resolve (the previous file is kept).
sync_once() {
  ips=$(getent ahostsv4 "$HOST" | awk '{print $1}' | sort -u)
  [ -n "$ips" ] || return 1
  tmp="$OUT.tmp"
  : > "$tmp"
  for ip in $ips; do
    echo "    server $ip:$PORT max_fails=2 fail_timeout=5s;" >> "$tmp"
  done
  if cmp -s "$tmp" "$OUT" 2>/dev/null; then
    rm -f "$tmp"
    return 0
  fi
  mv "$tmp" "$OUT"
  echo "upstream-sync: api replicas are now: $(echo $ips)"
  if [ "${1:-loop}" = "loop" ]; then
    nginx -s reload 2>/dev/null || echo "upstream-sync: reload failed"
  fi
  return 0
}

case "${1:-loop}" in
  init)
    attempt=0
    until sync_once init; do
      attempt=$((attempt + 1))
      if [ "$attempt" -ge 60 ]; then
        echo "upstream-sync: $HOST does not resolve after 60 s" >&2
        exit 1
      fi
      sleep 1
    done
    ;;
  loop)
    while true; do
      sync_once loop || echo "upstream-sync: cannot resolve $HOST, keeping the last known replicas"
      sleep "$INTERVAL"
    done
    ;;
esac
