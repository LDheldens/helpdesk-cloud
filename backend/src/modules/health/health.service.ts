import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { CircuitState } from '../../common/resilience/circuit-breaker';
import { RedisService } from '../cache/redis.service';
import { ResilientStorage } from '../storage/resilient-storage';
import { STORAGE_PROVIDER, StorageProvider } from '../storage/storage.interface';

const DATABASE_TIMEOUT_MS = 2000;
const STORAGE_TIMEOUT_MS = 3000;

export type ComponentStatus = 'up' | 'down' | 'disabled';
export type OverallStatus = 'ok' | 'degraded' | 'down';

export interface DependencyReport {
  database: { status: 'up' | 'down'; latency_ms?: number; error?: string };
  redis: { status: ComponentStatus; circuit: CircuitState | null };
  storage: {
    status: 'up' | 'down';
    provider: string;
    circuit: CircuitState | null;
    error?: string;
  };
}

export interface ReadinessReport {
  status: OverallStatus;
  instance_id: string;
  version: string;
  timestamp: string;
  checks: DependencyReport;
}

/** Rejects if `work` does not settle within `ms`. The timer is always cleared. */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class HealthService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly redis: RedisService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  /** Liveness: the process runs and the event loop answers. It never checks dependencies. */
  live(): { status: 'ok'; instance_id: string; version: string; uptime_seconds: number } {
    return {
      status: 'ok',
      instance_id: this.env.INSTANCE_ID,
      version: this.env.APP_VERSION,
      uptime_seconds: Math.round(process.uptime()),
    };
  }

  /**
   * Readiness: the database is mandatory. Redis and storage are optional, so their failure
   * yields "degraded" (still HTTP 200, the instance keeps serving) rather than taking it out of rotation.
   */
  async ready(): Promise<ReadinessReport> {
    const checks = await this.dependencies();
    let status: OverallStatus = 'ok';
    if (checks.database.status === 'down') {
      status = 'down';
    } else if (checks.redis.status === 'down' || checks.storage.status === 'down') {
      status = 'degraded';
    }
    return {
      status,
      instance_id: this.env.INSTANCE_ID,
      version: this.env.APP_VERSION,
      timestamp: new Date().toISOString(),
      checks,
    };
  }

  async dependencies(): Promise<DependencyReport> {
    const [database, redis, storage] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkStorage(),
    ]);
    return { database, redis, storage };
  }

  private async checkDatabase(): Promise<DependencyReport['database']> {
    const started = Date.now();
    try {
      await withTimeout(this.dataSource.query('SELECT 1'), DATABASE_TIMEOUT_MS, 'database');
      return { status: 'up', latency_ms: Date.now() - started };
    } catch (error) {
      return { status: 'down', error: errorMessage(error) };
    }
  }

  private async checkRedis(): Promise<DependencyReport['redis']> {
    if (!this.redis.enabled) {
      return { status: 'disabled', circuit: null };
    }
    const up = await this.redis.ping();
    return { status: up ? 'up' : 'down', circuit: this.redis.circuitState };
  }

  private async checkStorage(): Promise<DependencyReport['storage']> {
    const circuit =
      this.storage instanceof ResilientStorage ? this.storage.breaker.getState() : null;
    try {
      await withTimeout(this.storage.ping(), STORAGE_TIMEOUT_MS, 'storage');
      return { status: 'up', provider: this.storage.kind, circuit };
    } catch (error) {
      return { status: 'down', provider: this.storage.kind, circuit, error: errorMessage(error) };
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
