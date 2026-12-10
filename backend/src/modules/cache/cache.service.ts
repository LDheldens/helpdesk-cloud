import { Injectable, Logger } from '@nestjs/common';
import { MetricsService } from '../metrics/metrics.service';
import { RedisService } from './redis.service';

export type CacheSource = 'hit' | 'miss' | 'bypass';

/**
 * Cache-aside helper.
 * - Read: try the cache; on a miss, load from the source of truth and store the result.
 * - Degradation: if Redis is disabled, unreachable or its circuit is open, the loader runs
 *   directly and the request still succeeds (reported as "bypass").
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private hitCount = 0;
  private missCount = 0;

  constructor(
    private readonly redis: RedisService,
    private readonly metrics: MetricsService,
  ) {}

  get hits(): number {
    return this.hitCount;
  }

  get misses(): number {
    return this.missCount;
  }

  async getOrLoad<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<{ value: T; source: CacheSource }> {
    if (!this.redis.enabled) {
      return { value: await loader(), source: 'bypass' };
    }

    let cached: string | null;
    try {
      cached = await this.redis.get(key);
    } catch (error) {
      this.logger.warn(`Cache read skipped for ${key}: ${String(error)}`);
      return { value: await loader(), source: 'bypass' };
    }

    if (cached !== null) {
      this.hitCount++;
      this.metrics.cacheHits.inc();
      return { value: JSON.parse(cached) as T, source: 'hit' };
    }

    this.missCount++;
    this.metrics.cacheMisses.inc();
    const value = await loader();
    try {
      await this.redis.set(key, JSON.stringify(value), ttlSeconds);
    } catch (error) {
      this.logger.warn(`Cache write skipped for ${key}: ${String(error)}`);
    }
    return { value, source: 'miss' };
  }

  async invalidate(key: string): Promise<void> {
    if (!this.redis.enabled) return;
    try {
      await this.redis.del(key);
    } catch (error) {
      this.logger.warn(`Cache invalidation skipped for ${key}: ${String(error)}`);
    }
  }
}
