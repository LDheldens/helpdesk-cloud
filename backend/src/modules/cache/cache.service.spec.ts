import { DataSource } from 'typeorm';
import { MetricsService } from '../metrics/metrics.service';
import { CacheService } from './cache.service';
import { RedisService } from './redis.service';

/** Real MetricsService without a database: pool gauges are only read at scrape time. */
function metricsStub(): MetricsService {
  return new MetricsService({ driver: {} } as unknown as DataSource);
}

/** In-memory stand-in for RedisService. Methods return promises without async bodies. */
function fakeRedis(options: { get?: jest.Mock; set?: jest.Mock; enabled?: boolean } = {}) {
  const store = new Map<string, string>();
  const redis = {
    enabled: options.enabled ?? true,
    get: options.get ?? jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set:
      options.set ??
      jest.fn((key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve();
      }),
    del: jest.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
  };
  return { redis: redis as unknown as RedisService, store };
}

describe('CacheService (cache-aside)', () => {
  it('loads from the source on a miss, stores the value, and serves the next read from cache', async () => {
    const { redis, store } = fakeRedis();
    const cache = new CacheService(redis, metricsStub());
    const loader = jest.fn(() => Promise.resolve({ total: 3 }));

    const first = await cache.getOrLoad('k', 30, loader);
    const second = await cache.getOrLoad('k', 30, loader);

    expect(first).toEqual({ value: { total: 3 }, source: 'miss' });
    expect(second).toEqual({ value: { total: 3 }, source: 'hit' });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(JSON.parse(store.get('k')!)).toEqual({ total: 3 });
    expect(cache.hits).toBe(1);
    expect(cache.misses).toBe(1);
  });

  it('bypasses the cache when Redis is disabled', async () => {
    const { redis } = fakeRedis({ enabled: false });
    const loader = jest.fn(() => Promise.resolve('fresh'));
    await expect(
      new CacheService(redis, metricsStub()).getOrLoad('k', 30, loader),
    ).resolves.toEqual({
      value: 'fresh',
      source: 'bypass',
    });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('falls back to the source when Redis reads fail, without failing the request', async () => {
    const { redis } = fakeRedis({ get: jest.fn(() => Promise.reject(new Error('ECONNREFUSED'))) });
    const result = await new CacheService(redis, metricsStub()).getOrLoad('k', 30, () =>
      Promise.resolve(42),
    );
    expect(result).toEqual({ value: 42, source: 'bypass' });
  });

  it('still returns the value when the cache write fails', async () => {
    const { redis } = fakeRedis({ set: jest.fn(() => Promise.reject(new Error('timeout'))) });
    const result = await new CacheService(redis, metricsStub()).getOrLoad('k', 30, () =>
      Promise.resolve('ok'),
    );
    expect(result).toEqual({ value: 'ok', source: 'miss' });
  });
});
