# syntax=docker/dockerfile:1
# Static single-page app served by Nginx (unprivileged, port 8080).

ARG NODE_IMAGE=node:22.22-slim
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29.8-alpine

# --- 1. Build the static bundle --------------------------------------------------------------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# --- Test stage (make test): lint, types and the Vitest suite. Build-only: a failing check fails the build.
FROM build AS test
RUN npm run lint && npm run typecheck && npm test

# --- 2. Serve with Nginx ---------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS runtime
# The entrypoint renders /etc/nginx/templates/*.template with envsubst. Only these two variables are substituted.
ENV API_UPSTREAM=api:8000 \
    MAX_UPLOAD_MB=10 \
    NGINX_ENVSUBST_FILTER='^(API_UPSTREAM|MAX_UPLOAD_MB)$'
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/upstream-sync.sh /usr/local/bin/upstream-sync.sh
COPY nginx/start-web.sh /usr/local/bin/start-web.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["/usr/local/bin/start-web.sh"]
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
