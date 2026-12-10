import './config/load-env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { Logger as PinoLogger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { configureApp } from './app.setup';
import { AppModule } from './app.module';
import { APP_CONFIG } from './config/app-config.token';
import { Env } from './config/env.schema';
import { runMigrationsWithLock } from './database/migrate';
import { warnIfLocalStorageInProduction } from './modules/storage/storage.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  const env = app.get<Env>(APP_CONFIG);

  if (env.RUN_MIGRATIONS_ON_START) {
    const applied = await runMigrationsWithLock(app.get(DataSource));
    logger.log(
      `Migrations applied: ${applied.length === 0 ? 'none (up to date)' : applied.join(', ')}`,
    );
  }

  warnIfLocalStorageInProduction(env);
  configureApp(app, env);
  // SIGTERM/SIGINT: stop accepting requests, finish in-flight ones, close the DB pool.
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');
  logger.log(`API listening on port ${env.PORT} (instance ${env.INSTANCE_ID}, env ${env.APP_ENV})`);
}

bootstrap().catch((error: unknown) => {
  console.error('Fatal error during startup:', error);
  process.exit(1);
});
