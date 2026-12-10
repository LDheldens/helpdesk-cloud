/* eslint-disable @typescript-eslint/no-require-imports -- deliberate: the isolated load must run after the flag is set */
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  PASSWORD,
  Session,
  bearer,
  login,
  registerUser,
  resetDatabase,
  uniqueEmail,
} from './helpers';

interface IsolatedModules {
  createTestApp: () => Promise<NestExpressApplication>;
  UsersService: new (...args: never[]) => { create(input: unknown): Promise<unknown> };
}

/**
 * ENABLE_CHAOS is read when the chaos module is first imported, so this suite loads the
 * application (and every class it uses) inside an isolated module registry with the flag set.
 */
describe('Chaos endpoints (ENABLE_CHAOS=true, e2e)', () => {
  let app: NestExpressApplication;
  let server: Parameters<typeof request>[0];
  let modules: IsolatedModules;
  let previous: string | undefined;

  /** Creates a staff account with the isolated UsersService (same DI token as the isolated app). */
  async function createAdmin(prefix: string): Promise<Session> {
    const email = uniqueEmail(prefix);
    await app.get(modules.UsersService).create({
      email,
      full_name: `Admin ${prefix}`,
      password: PASSWORD,
      role: 'admin',
    });
    return login(server, email);
  }

  beforeAll(async () => {
    previous = process.env.ENABLE_CHAOS;
    process.env.ENABLE_CHAOS = 'true';
    await resetDatabase();
    jest.isolateModules(() => {
      // Deliberate require: a static import would evaluate the chaos module before the flag is set.
      modules = {
        createTestApp: (require('./helpers') as typeof import('./helpers')).createTestApp,
        UsersService: (
          require('../../src/modules/users/users.service') as typeof import('../../src/modules/users/users.service')
        ).UsersService,
      };
    });
    app = await modules.createTestApp();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
    if (previous === undefined) delete process.env.ENABLE_CHAOS;
    else process.env.ENABLE_CHAOS = previous;
  });

  it('is restricted to admins', async () => {
    const email = uniqueEmail('chaos-agent');
    await app
      .get(modules.UsersService)
      .create({ email, full_name: 'Agente', password: PASSWORD, role: 'agent' });
    const agent = await login(server, email);
    const user = await registerUser(server, 'chaos-user');
    await request(server).post('/api/v1/chaos/cpu?seconds=1').set(bearer(agent)).expect(403);
    await request(server).post('/api/v1/chaos/cpu?seconds=1').set(bearer(user)).expect(403);
    await request(server).post('/api/v1/chaos/crash').set(bearer(agent)).expect(403);
  });

  it('validates the duration (1..120 seconds)', async () => {
    const admin = await createAdmin('chaos-val');
    await request(server).post('/api/v1/chaos/cpu?seconds=0').set(bearer(admin)).expect(400);
    await request(server).post('/api/v1/chaos/cpu?seconds=121').set(bearer(admin)).expect(400);
  });

  it('keeps the API responsive while CPU load runs in worker threads', async () => {
    const admin = await createAdmin('chaos-cpu');
    const started = await request(server)
      .post('/api/v1/chaos/cpu?seconds=3')
      .set(bearer(admin))
      .expect(202);
    expect(started.body.workers).toBeGreaterThanOrEqual(1);

    // While the burn runs, the event loop must keep answering probes quickly.
    const latencies: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      await request(server).get('/api/health/live').expect(200);
      latencies.push(Date.now() - t0);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(Math.max(...latencies)).toBeLessThan(1000);

    // Only one CPU run per instance at a time.
    await request(server).post('/api/v1/chaos/cpu?seconds=1').set(bearer(admin)).expect(409);
  });
});
