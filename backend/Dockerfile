# syntax=docker/dockerfile:1
# One image for both roles: the API (default CMD) and the worker (command override).
# Build for the cloud target with: docker buildx build --platform linux/amd64 ...
# NOTE: `runtime` must stay the LAST stage: Docker builds the last stage by default.

ARG NODE_IMAGE=node:22.22-slim

# --- 1. Build: all dependencies (dev included) to compile TypeScript -----------------------------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# --- 2. Production dependencies only -----------------------------------------------------------------
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

# --- 3. Test: lint, types, unit and e2e tests (used by `make test`, never shipped) ---------------------
FROM build AS test
COPY eslint.config.mjs .prettierrc ./
COPY test ./test
RUN npm run lint && npm run typecheck
CMD ["sh", "-c", "npm test && npm run test:e2e"]

# --- 4. Runtime: must be the last stage ----------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=8000 \
    WORKER_METRICS_PORT=9100
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# Local attachment folder (development only); the directory must be writable by the node user.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 8000
# Probe without curl: Node 22 has fetch built in. Liveness only, so a degraded dependency never restarts the container.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8000) + '/api/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
# exec form: node is the main process and receives SIGTERM directly (init: true in Compose adds tini too).
CMD ["node", "dist/main.js"]
