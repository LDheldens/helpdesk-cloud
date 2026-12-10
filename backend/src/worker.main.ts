import './config/load-env';
import 'reflect-metadata';
import * as http from 'http';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger as PinoLogger } from 'nestjs-pino';
import { APP_CONFIG } from './config/app-config.token';
import { Env } from './config/env.schema';
import { MetricsService } from './modules/metrics/metrics.service';
import { WorkerModule } from './modules/jobs/worker.module';
import { warnIfLocalStorageInProduction } from './modules/storage/storage.module';

/**
 * Worker entry point. Same code and image as the API, without the business HTTP server.
 * Shutdown: SIGTERM/SIGINT -> stop polling, let the current job finish, close the DB pool, exit.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('WorkerMain');
  // Signals are handled below (not enableShutdownHooks) so the side-channel server closes too.
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  const env = app.get<Env>(APP_CONFIG);
  const metrics = app.get(MetricsService);
  warnIfLocalStorageInProduction(env);

  // HTTP side channel: liveness for probes and Prometheus metrics for the scraper.
  const server = http.createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && path === '/api/health/live') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', instance_id: env.INSTANCE_ID, role: 'worker' }));
      return;
    }
    if (req.method === 'GET' && path === '/metrics') {
      metrics.registry
        .metrics()
        .then((text) => {
          res.writeHead(200, { 'Content-Type': metrics.registry.contentType });
          res.end(text);
        })
        .catch(() => {
          res.writeHead(500);
          res.end();
        });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ statusCode: 404, message: 'Not found' }));
  });
  await new Promise<void>((resolve) => server.listen(env.WORKER_METRICS_PORT, '0.0.0.0', resolve));
  logger.log(
    `Worker ${env.INSTANCE_ID} side channel (health, /metrics) on port ${env.WORKER_METRICS_PORT}`,
  );

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log(`Received ${signal}, shutting down gracefully`);
    try {
      await app.close();
    } finally {
      server.close();
      process.exit(0);
    }
  };
  process.once('SIGTERM', (signal) => void shutdown(signal));
  process.once('SIGINT', (signal) => void shutdown(signal));
}

bootstrap().catch((error: unknown) => {
  console.error('Fatal error in worker:', error);
  process.exit(1);
});
