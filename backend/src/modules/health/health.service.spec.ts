import { DataSource } from 'typeorm';
import { Env } from '../../config/env.schema';
import { RedisService } from '../cache/redis.service';
import { StorageProvider } from '../storage/storage.interface';
import { HealthService } from './health.service';

import { withTimeout } from './health.service';

describe('withTimeout', () => {
  it('resolves with the value when the work finishes in time', async () => {
    await expect(withTimeout(Promise.resolve(7), 100, 'db')).resolves.toBe(7);
  });

  it('rejects with a descriptive error when the work is too slow', async () => {
    const slow = new Promise<number>((resolve) => setTimeout(() => resolve(1), 200));
    await expect(withTimeout(slow, 20, 'database')).rejects.toThrow(
      'database timed out after 20 ms',
    );
  });
});

describe('HealthService readiness', () => {
  /** Builds the service with stubs; the database query can be made to fail. */
  function makeService(databaseQuery: () => Promise<unknown>, redisEnabled = false) {
    const dataSource = { query: jest.fn(databaseQuery) };
    const redis = {
      enabled: redisEnabled,
      circuitState: 'closed',
      ping: jest.fn(() => Promise.resolve(false)),
    };
    const storage = { kind: 'local', ping: jest.fn(() => Promise.resolve()) };
    const env = { INSTANCE_ID: 'unit', APP_VERSION: '0.0.0' };
    return new HealthService(
      dataSource as unknown as DataSource,
      redis as unknown as RedisService,
      storage as unknown as StorageProvider,
      env as unknown as Env,
    );
  }

  it('is "down" when the database cannot answer (the only mandatory dependency)', async () => {
    const service = makeService(() => Promise.reject(new Error('connection refused')));
    const report = await service.ready();
    expect(report.status).toBe('down');
    expect(report.checks.database).toMatchObject({ status: 'down', error: 'connection refused' });
  });

  it('is "ok" when the database answers and optional components are disabled or up', async () => {
    const service = makeService(() => Promise.resolve([{ '?column?': 1 }]));
    const report = await service.ready();
    expect(report.status).toBe('ok');
    expect(report.checks.redis.status).toBe('disabled');
  });
});
