import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import {
  CIRCUIT_STATE_VALUE,
  CircuitBreaker,
  CircuitState,
} from '../../common/resilience/circuit-breaker';
import { MetricsService } from '../metrics/metrics.service';

/** Connect timeout (ms). Redis is optional, so a missing server must be detected quickly. */
const CONNECT_TIMEOUT_MS = 2000;
const RECONNECT_MAX_DELAY_MS = 5000;

/**
 * Thin wrapper around ioredis with:
 * - fail-fast behaviour (no offline queue, bounded command timeout),
 * - a circuit breaker so a dead Redis costs at most a few slow calls before everything bypasses it,
 * - `enabled` flag so the app runs unchanged when REDIS_ENABLED=false.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis | null;
  readonly breaker: CircuitBreaker;

  constructor(@Inject(APP_CONFIG) env: Env, metrics: MetricsService) {
    this.breaker = new CircuitBreaker({
      name: 'redis',
      failureThreshold: env.CB_FAILURE_THRESHOLD,
      resetTimeoutMs: env.CB_RESET_TIMEOUT_SECONDS * 1000,
      onStateChange: (name, state) => {
        metrics.circuitState.set({ name }, CIRCUIT_STATE_VALUE[state]);
        this.logger.warn(`Circuit ${name} -> ${state}`);
      },
    });
    metrics.circuitState.set({ name: 'redis' }, CIRCUIT_STATE_VALUE.closed);

    if (!env.REDIS_ENABLED) {
      this.client = null;
      return;
    }
    this.client = new Redis(env.REDIS_URL, {
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: env.REDIS_COMMAND_TIMEOUT_MS,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 200, RECONNECT_MAX_DELAY_MS),
      lazyConnect: false,
    });
    // Without a listener ioredis would emit an unhandled 'error' event and crash the process.
    this.client.on('error', (error: Error) => {
      this.logger.debug(`Redis connection error: ${error.message}`);
    });
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  get circuitState(): CircuitState {
    return this.breaker.getState();
  }

  /** Throws CircuitOpenError while the breaker is open; callers treat any throw as "cache unavailable". */
  async get(key: string): Promise<string | null> {
    const client = this.requireClient();
    return this.breaker.execute(() => client.get(key));
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    const client = this.requireClient();
    await this.breaker.execute(() => client.set(key, value, 'EX', ttlSeconds));
  }

  async del(key: string): Promise<void> {
    const client = this.requireClient();
    await this.breaker.execute(() => client.del(key));
  }

  /** Health probe: true when Redis answers PING. Never throws. */
  async ping(): Promise<boolean> {
    if (!this.client) return false;
    const client = this.client;
    try {
      return (await this.breaker.execute(() => client.ping())) === 'PONG';
    } catch {
      return false;
    }
  }

  private requireClient(): Redis {
    if (!this.client) {
      throw new Error('Redis is disabled');
    }
    return this.client;
  }

  onModuleDestroy(): void {
    if (this.client) {
      this.client.disconnect();
    }
  }
}
