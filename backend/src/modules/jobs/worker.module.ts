import {
  Inject,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { buildPinoHttpOptions } from '../../common/observability/logger.config';
import { AppConfigModule } from '../../config/config.module';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { DatabaseModule } from '../../database/database.module';
import { MetricsModule } from '../metrics/metrics.module';
import { MetricsService } from '../metrics/metrics.service';
import { createJobHandlers } from './handlers';
import { JobQueue } from './job-queue';
import { JobScheduler } from './job-scheduler';
import { JobWorker } from './job-worker';
import { JOB_QUEUE, JobsModule } from './jobs.module';

/**
 * Starts the consumer loop and the SLA scheduler when the worker context boots,
 * and stops them cooperatively (the job in progress finishes) when it shuts down.
 */
@Injectable()
export class WorkerRuntime implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Worker');
  private worker?: JobWorker;
  private scheduler?: JobScheduler;

  constructor(
    @Inject(APP_CONFIG) private readonly env: Env,
    private readonly dataSource: DataSource,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    private readonly metrics: MetricsService,
  ) {}

  onApplicationBootstrap(): void {
    this.metrics.bindQueueDepth(() => this.queue.depthByStatus());
    const handlers = createJobHandlers(this.dataSource, this.logger);
    this.worker = new JobWorker(this.queue, handlers, {
      pollIntervalMs: this.env.WORKER_POLL_INTERVAL_SECONDS * 1000,
      visibilityTimeoutSeconds: this.env.JOB_VISIBILITY_TIMEOUT_SECONDS,
      backoffBaseMs: 1000,
      backoffMaxMs: 5 * 60 * 1000,
      logger: this.logger,
      onFinished: (type, status, durationMs) => {
        this.metrics.jobsProcessed.inc({ type, status });
        this.metrics.jobDuration.observe({ type }, durationMs / 1000);
        if (status !== 'done') {
          this.metrics.jobsFailed.inc({ type });
        }
      },
    });
    this.scheduler = new JobScheduler(
      this.queue,
      this.env.SLA_CHECK_INTERVAL_SECONDS * 1000,
      (error) => this.logger.error(`SLA scheduler error: ${String(error)}`),
    );
    this.worker.start();
    this.scheduler.start();
    this.logger.log(
      `Worker ${this.env.INSTANCE_ID} started (poll ${this.env.WORKER_POLL_INTERVAL_SECONDS}s)`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.scheduler?.stop();
    await this.worker?.stop();
    this.logger.log('Worker stopped after finishing the job in progress');
  }
}

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (env: Env) => ({ pinoHttp: buildPinoHttpOptions(env, 'worker') }),
    }),
    DatabaseModule,
    MetricsModule,
    JobsModule,
  ],
  providers: [WorkerRuntime],
})
export class WorkerModule {}
