import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { UserRole } from '../../src/database/entities/enums';
import {
  api,
  bearer,
  createProject,
  createStaff,
  createTestApp,
  createTicketInProject,
  registerUser,
  resetDatabase,
} from './helpers';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Returns the numeric value of the first sample line matching `prefix` (labels included). */
function sampleValue(metricsText: string, prefix: string): number {
  const line = metricsText.split('\n').find((l) => l.startsWith(prefix));
  return line ? Number(line.split(' ').pop()) : 0;
}

describe('Health, headers, metrics and system info (e2e)', () => {
  let app: NestExpressApplication;
  let server: Parameters<typeof request>[0];

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('health endpoints', () => {
    it('liveness answers without any dependency and without a token', async () => {
      const res = await api(server).get('/api/health/live').expect(200);
      expect(res.body).toMatchObject({ status: 'ok', instance_id: 'e2e-test' });
      expect(typeof res.body.uptime_seconds).toBe('number');
    });

    it('readiness reports every dependency; Redis disabled is not a failure', async () => {
      const res = await api(server).get('/api/health/ready').expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.checks.database).toMatchObject({ status: 'up' });
      expect(res.body.checks.redis).toEqual({ status: 'disabled', circuit: null });
      expect(res.body.checks.storage).toMatchObject({
        status: 'up',
        provider: 'local',
        circuit: 'closed',
      });
    });

    it('health endpoints are not under the versioned prefix', async () => {
      await api(server).get('/api/v1/health/live').expect(404);
    });
  });

  describe('instance headers and request ids', () => {
    it('stamps every response with X-Served-By and a generated X-Request-ID', async () => {
      const res = await api(server).get('/api/health/live').expect(200);
      expect(res.headers['x-served-by']).toBe('e2e-test');
      expect(res.headers['x-request-id']).toMatch(UUID);
    });

    it('echoes a safe incoming X-Request-ID and replaces an unsafe one', async () => {
      const echoed = await api(server)
        .get('/api/health/live')
        .set('X-Request-ID', 'trace-123_abc')
        .expect(200);
      expect(echoed.headers['x-request-id']).toBe('trace-123_abc');

      const replaced = await api(server)
        .get('/api/health/live')
        .set('X-Request-ID', 'bad id with spaces <script>')
        .expect(200);
      expect(replaced.headers['x-request-id']).toMatch(UUID);
    });

    it('exposes the instance header to browsers through CORS', async () => {
      const res = await api(server)
        .get('/api/health/live')
        .set('Origin', 'http://localhost:5173')
        .expect(200);
      expect(res.headers['access-control-expose-headers']).toContain('X-Served-By');
    });
  });

  describe('Prometheus metrics', () => {
    it('exposes process, HTTP and business metrics with route templates (no raw ids)', async () => {
      const user = await registerUser(server, 'metrics-user');
      const project = await createProject(server, user);
      const ticketId = await createTicketInProject(server, user, project.id);
      await api(server).get(`/api/v1/tickets/${ticketId}`).set(bearer(user)).expect(200);
      await api(server).get('/no/such/route').expect(404);

      const res = await api(server).get('/metrics').expect(200);
      expect(res.headers['content-type']).toContain('text/plain');
      const text = res.text;

      expect(text).toContain('nodejs_eventloop_lag_seconds');
      expect(text).toContain('process_cpu_user_seconds_total');
      expect(text).toContain('db_pool_in_use');
      expect(text).toContain('circuit_breaker_state{name="redis"} 0');
      expect(text).toContain('circuit_breaker_state{name="storage:local"} 0');
      expect(sampleValue(text, 'tickets_created_total')).toBeGreaterThanOrEqual(1);
      expect(text).toMatch(
        /http_requests_total\{method="POST",route="\/api\/v1\/projects\/:projectId\/tickets",status="201"\} \d+/,
      );
      expect(text).toMatch(
        /http_requests_total\{method="GET",route="\/api\/v1\/tickets\/:id",status="200"\} \d+/,
      );
      expect(text).toMatch(
        /http_requests_total\{method="GET",route="unmatched",status="404"\} \d+/,
      );
      expect(text).not.toMatch(/route="[^"]*[0-9a-f]{8}-[0-9a-f]{4}/);
      expect(text).toContain('http_request_duration_seconds_bucket');
    });

    it('does not expose the metrics endpoint under the API prefix', async () => {
      await api(server).get('/api/v1/metrics').expect(404);
    });
  });

  describe('system info', () => {
    it('returns instance, version, uptime and dependency status to authenticated users', async () => {
      const user = await registerUser(server, 'sysinfo');
      const res = await api(server).get('/api/v1/system/info').set(bearer(user)).expect(200);
      expect(res.body).toMatchObject({
        instance_id: 'e2e-test',
        environment: 'test',
        storage_provider: 'local',
        dependencies: {
          database: { status: 'up' },
          redis: { status: 'disabled' },
          storage: { status: 'up' },
        },
      });
      expect(res.body.node_version).toMatch(/^v\d+\./);
      expect(Date.parse(res.body.started_at)).not.toBeNaN();
      await api(server).get('/api/v1/system/info').expect(401);
    });
  });

  describe('chaos endpoints when ENABLE_CHAOS is false', () => {
    it('are not registered at all', async () => {
      const admin = await createStaff(app, server, UserRole.ADMIN, 'chaos-off');
      await api(server).post('/api/v1/chaos/cpu?seconds=1').set(bearer(admin)).expect(404);
    });
  });
});
