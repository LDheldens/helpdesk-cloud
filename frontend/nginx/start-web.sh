#!/bin/sh
# Container command: render the nginx templates, prepare the upstream list, start the sync loop,
# then run nginx in the foreground.
# The official entrypoint only runs its template scripts when the command is "nginx", so they are called here.
set -eu
/docker-entrypoint.d/20-envsubst-on-templates.sh
/usr/local/bin/upstream-sync.sh init
/usr/local/bin/upstream-sync.sh loop &
exec nginx -g 'daemon off;'
