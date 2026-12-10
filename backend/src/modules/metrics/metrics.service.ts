import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';
import { DataSource } from 'typeorm';

/** Shape of the pg Pool that TypeORM keeps on its PostgreSQL driver. */
interface PgPoolStats {
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

/**
 * All Prometheus metrics of one process, in a private registry (never the global default one,
 * so several Nest apps can live in the same test process without clashing).
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpRequests = new Counter({
    name: 'http_requests_total',
    help: 'Completed HTTP requests',
    labelNames: ['method', 'route', 'status'],
    registers: [this.registry],
  });

  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly httpInProgress = new Gauge({
    name: 'http_requests_in_progress',
    help: 'HTTP requests currently being served',
    registers: [this.registry],
  });

  readonly ticketsCreated = new Counter({
    name: 'tickets_created_total',
    help: 'Tickets created through the API',
    registers: [this.registry],
  });

  readonly cacheHits = new Counter({
    name: 'cache_hits_total',
    help: 'Dashboard cache hits',
    registers: [this.registry],
  });
  readonly cacheMisses = new Counter({
    name: 'cache_misses_total',
    help: 'Dashboard cache misses',
    registers: [this.registry],
  });

  readonly circuitState = new Gauge({
    name: 'circuit_breaker_state',
    help: 'Circuit breaker state: 0 closed, 1 open, 2 half-open',
    labelNames: ['name'],
    registers: [this.registry],
  });

  readonly jobsProcessed = new Counter({
    name: 'jobs_processed_total',
    help: 'Jobs finished by this worker, by outcome',
    labelNames: ['type', 'status'],
    registers: [this.registry],
  });

  readonly jobsFailed = new Counter({
    name: 'jobs_failed_total',
    help: 'Job attempts that raised an error',
    labelNames: ['type'],
    registers: [this.registry],
  });

  readonly jobDuration = new Histogram({
    name: 'job_duration_seconds',
    help: 'Job execution time in seconds',
    labelNames: ['type'],
    buckets: [0.01, 0.05, 0.1, 0.5, 1, 5, 30],
    registers: [this.registry],
  });

  private queueSampler: (() => Promise<Record<string, number>>) | null = null;

  readonly jobsQueueDepth = new Gauge({
    name: 'jobs_queue_depth',
    help: 'Jobs in the queue by status (sampled at scrape time)',
    labelNames: ['status'],
    registers: [this.registry],
    collect: async (): Promise<void> => {
      if (!this.queueSampler) return;
      const depth = await this.queueSampler();
      for (const [status, count] of Object.entries(depth)) {
        this.jobsQueueDepth.set({ status }, count);
      }
    },
  });

  readonly dbPoolInUse: Gauge = new Gauge({
    name: 'db_pool_in_use',
    help: 'PostgreSQL pool connections currently checked out',
    registers: [this.registry],
    collect: (): void => this.dbPoolInUse.set(this.inUse()),
  });

  readonly dbPoolWaiting: Gauge = new Gauge({
    name: 'db_pool_waiting',
    help: 'Requests waiting for a PostgreSQL connection',
    registers: [this.registry],
    collect: (): void => this.dbPoolWaiting.set(this.poolStats()?.waitingCount ?? 0),
  });

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    collectDefaultMetrics({ register: this.registry });
  }

  private inUse(): number {
    const pool = this.poolStats();
    return pool ? pool.totalCount - pool.idleCount : 0;
  }

  private poolStats(): PgPoolStats | null {
    const driver = this.dataSource.driver as unknown as { master?: PgPoolStats };
    return driver.master ?? null;
  }

  /** Worker only: tells the gauge how to read the queue when Prometheus scrapes. */
  bindQueueDepth(sample: () => Promise<Record<string, number>>): void {
    this.queueSampler = sample;
  }
}
