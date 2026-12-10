import { Logger } from '@nestjs/common';
import { DataSource, DataSourceOptions } from 'typeorm';
import { Env } from '../config/env.schema';
import { withRetry } from '../common/resilience/retry.util';
import { ENTITIES } from './entities';
import { MIGRATIONS } from './migrations';

export const MIGRATIONS_TABLE = 'schema_migrations';

/** Connect timeout for a new pg connection (ms). Kept explicit so a hung DB never blocks forever. */
const CONNECT_TIMEOUT_MS = 5000;
/** Close idle pooled connections after 30 s (managed DBs and cloud LBs drop idle TCP sessions). */
const IDLE_TIMEOUT_MS = 30000;

/**
 * Builds the TypeORM/pg options from validated env.
 *
 * TLS: we parse DATABASE_URL into its parts and pass `ssl` explicitly from DB_SSL and
 * DB_SSL_REJECT_UNAUTHORIZED. We deliberately do NOT pass the URL to pg, because in pg 8.x a
 * `sslmode` query parameter in the URL overrides the `ssl` option. Keeping one source of truth
 * avoids surprises with Azure Database for PostgreSQL, which requires TLS.
 */
export function buildDataSourceOptions(env: Env): DataSourceOptions {
  const url = new URL(env.DATABASE_URL);
  return {
    type: 'postgres',
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
    ssl: env.DB_SSL ? { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED } : false,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsTableName: MIGRATIONS_TABLE,
    migrationsRun: false,
    // Schema is ONLY managed by versioned migrations.
    synchronize: false,
    logging: false,
    extra: {
      max: env.DB_POOL_SIZE,
      idleTimeoutMillis: IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      statement_timeout: env.DB_STATEMENT_TIMEOUT_MS,
      application_name: `helpdesk-api:${env.INSTANCE_ID}`,
    },
  };
}

export function createDataSource(env: Env): DataSource {
  return new DataSource(buildDataSourceOptions(env));
}

const logger = new Logger('Database');

/**
 * Initializes a DataSource with exponential-backoff retries, so startup does not depend on the
 * database being ready first (managed databases may take time or restart).
 */
export async function initializeWithRetry(options?: DataSourceOptions): Promise<DataSource> {
  if (!options) {
    throw new Error('DataSource options are required');
  }
  const dataSource = new DataSource(options);
  await withRetry(() => dataSource.initialize(), {
    attempts: 10,
    baseDelayMs: 500,
    maxDelayMs: 8000,
    onRetry: (error, attempt, delayMs) =>
      logger.warn(
        `Database not available (attempt ${attempt}), retrying in ${delayMs} ms: ${String(error)}`,
      ),
  });
  logger.log('Database connection established');
  return dataSource;
}
