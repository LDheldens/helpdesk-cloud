import { randomUUID } from 'crypto';
import { IncomingMessage, ServerResponse } from 'http';
import { stdTimeFunctions } from 'pino';
import { Env } from '../../config/env.schema';

const INCOMING_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** Route template (e.g. /api/v1/tickets/:id) so logs and metrics never explode in cardinality. */
export function routeLabel(req: IncomingMessage): string {
  const request = req as IncomingMessage & { route?: { path?: string }; baseUrl?: string };
  if (!request.route?.path) {
    return 'unmatched';
  }
  return `${request.baseUrl ?? ''}${request.route.path}`;
}

/**
 * JSON logs to stdout (UTC ISO timestamps), one line per event.
 * Secrets are redacted by path; request bodies are never logged.
 */
export function buildPinoHttpOptions(env: Env, service: 'api' | 'worker') {
  return {
    level: env.LOG_LEVEL,
    base: {
      service,
      instance_id: env.INSTANCE_ID,
      version: env.APP_VERSION,
      environment: env.APP_ENV,
    },
    timestamp: stdTimeFunctions.isoTime,
    genReqId: (req: IncomingMessage, res: ServerResponse): string => {
      const incoming = req.headers['x-request-id'];
      const id =
        typeof incoming === 'string' && INCOMING_REQUEST_ID.test(incoming)
          ? incoming
          : randomUUID();
      res.setHeader('X-Request-ID', id);
      return id;
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        '*.password',
        '*.password_hash',
        '*.access_token',
        '*.SEED_ADMIN_PASSWORD',
      ],
      censor: '[REDACTED]',
    },
    serializers: {
      req: (req: IncomingMessage & { id?: string }) => ({
        request_id: req.id,
        method: req.method,
        path: (req.url ?? '').split('?')[0],
      }),
      res: (res: ServerResponse) => ({ status: res.statusCode }),
    },
    // pino-http calls customProps at request start (route not resolved yet) and again when the response
    // finishes. Only the second call carries the real route, so the first one returns nothing.
    customProps: (req: IncomingMessage, res: ServerResponse) =>
      res.writableFinished ? { route_template: routeLabel(req) } : {},
    autoLogging: {
      // Probes and scrapes run every few seconds; logging them would drown the useful lines.
      ignore: (req: IncomingMessage) => {
        const path = (req.url ?? '').split('?')[0];
        return path === '/api/health/live' || path === '/api/health/ready' || path === '/metrics';
      },
    },
  };
}
