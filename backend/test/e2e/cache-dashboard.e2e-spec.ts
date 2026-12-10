import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { RedisService } from '../../src/modules/cache/redis.service';
import {
  api,
  bearer,
  createProject,
  createTestApp,
  createTicketInProject,
  registerUser,
  resetDatabase,
  Session,
} from './helpers';

const REDIS_ENV_KEYS = [
  'REDIS_ENABLED',
  'REDIS_URL',
  'REDIS_COMMAND_TIMEOUT_MS',
  'CB_FAILURE_THRESHOLD',
] as const;

/** Each suite sets its own Redis configuration and restores the previous values afterwards. */
function withRedisEnv(
  values: Partial<Record<(typeof REDIS_ENV_KEYS)[number], string>>,
): () => void {
  const previous = Object.fromEntries(REDIS_ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of REDIS_ENV_KEYS) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const key of REDIS_ENV_KEYS) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

const STATS_KEYS = [
  'project_id',
  'total',
  'by_status',
  'by_priority',
  'sla_breached',
  'created_last_24h',
  'generated_at',
];

async function projectWithTickets(server: unknown): Promise<{ owner: Session; projectId: string }> {
  const owner = await registerUser(server, 'dash-owner');
  const project = await createProject(server, owner);
  await createTicketInProject(server, owner, project.id, { priority: 'low' });
  await createTicketInProject(server, owner, project.id, {
    priority: 'high',
    status: 'in_progress',
  });
  return { owner, projectId: project.id };
}

describe('Project dashboard with cache-aside (e2e)', () => {
  describe('when Redis is disabled', () => {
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

    it('serves project statistics straight from PostgreSQL (X-Cache: BYPASS)', async () => {
      const { owner, projectId } = await projectWithTickets(server);
      const res = await api(server)
        .get(`/api/v1/projects/${projectId}/dashboard/stats`)
        .set(bearer(owner))
        .expect(200);
      expect(res.headers['x-cache']).toBe('BYPASS');
      expect(Object.keys(res.body).sort()).toEqual([...STATS_KEYS].sort());
      expect(res.body).toMatchObject({ project_id: projectId, total: 2, created_last_24h: 2 });
      expect(res.body.by_status).toMatchObject({ open: 1, in_progress: 1, resolved: 0, closed: 0 });
      expect(res.body.by_priority).toMatchObject({ high: 1, medium: 0, low: 1 });
    });

    it('is only available to project members (admins excepted)', async () => {
      const owner = await registerUser(server, 'dash-owner-2');
      const stranger = await registerUser(server, 'dash-stranger');
      const project = await createProject(server, owner);
      await api(server)
        .get(`/api/v1/projects/${project.id}/dashboard/stats`)
        .set(bearer(stranger))
        .expect(403);
      await api(server).get(`/api/v1/projects/${project.id}/dashboard/stats`).expect(401);
    });
  });

  describe('when Redis is configured but unreachable (degradation)', () => {
    let app: NestExpressApplication;
    let server: Parameters<typeof request>[0];
    let restoreEnv: () => void;

    beforeAll(async () => {
      restoreEnv = withRedisEnv({
        REDIS_ENABLED: 'true',
        REDIS_URL: 'redis://127.0.0.1:1',
        REDIS_COMMAND_TIMEOUT_MS: '200',
        CB_FAILURE_THRESHOLD: '2',
      });
      await resetDatabase();
      app = await createTestApp();
      server = app.getHttpServer();
    });

    afterAll(async () => {
      await app?.close();
      restoreEnv();
    });

    it('keeps answering from the database and opens the Redis circuit', async () => {
      const { owner, projectId } = await projectWithTickets(server);
      for (let i = 0; i < 4; i++) {
        const res = await api(server)
          .get(`/api/v1/projects/${projectId}/dashboard/stats`)
          .set(bearer(owner))
          .expect(200);
        expect(res.headers['x-cache']).toBe('BYPASS');
      }
      expect(app.get(RedisService).circuitState).toBe('open');
      expect(await app.get(RedisService).ping()).toBe(false);
    });
  });

  describe('when Redis is available (cache hit / miss)', () => {
    let app: NestExpressApplication;
    let server: Parameters<typeof request>[0];
    let restoreEnv: () => void;
    const redisUrl = process.env.TEST_REDIS_URL;

    beforeAll(async () => {
      if (!redisUrl) return;
      restoreEnv = withRedisEnv({ REDIS_ENABLED: 'true', REDIS_URL: redisUrl });
      await resetDatabase();
      app = await createTestApp();
      server = app.getHttpServer();
    });

    afterAll(async () => {
      if (!redisUrl) return;
      await app?.close();
      restoreEnv();
    });

    const itWithRedis = redisUrl ? it : it.skip;

    itWithRedis(
      'returns MISS, then HIT, and invalidates the cache when a card is created',
      async () => {
        const { owner, projectId } = await projectWithTickets(server);
        const first = await api(server)
          .get(`/api/v1/projects/${projectId}/dashboard/stats`)
          .set(bearer(owner))
          .expect(200);
        const second = await api(server)
          .get(`/api/v1/projects/${projectId}/dashboard/stats`)
          .set(bearer(owner))
          .expect(200);
        expect(first.headers['x-cache']).toBe('MISS');
        expect(second.headers['x-cache']).toBe('HIT');
        expect(second.body.generated_at).toBe(first.body.generated_at);
        expect(await app.get(RedisService).ping()).toBe(true);

        // Creating a card invalidates the project's cached statistics.
        await createTicketInProject(server, owner, projectId);
        const third = await api(server)
          .get(`/api/v1/projects/${projectId}/dashboard/stats`)
          .set(bearer(owner))
          .expect(200);
        expect(third.headers['x-cache']).toBe('MISS');
        expect(third.body.total).toBe(first.body.total + 1);
      },
    );
  });
});
