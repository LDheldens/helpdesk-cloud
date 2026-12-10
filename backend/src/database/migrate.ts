import { DataSource } from 'typeorm';

/** Arbitrary constant identifying the "schema migrations" lock in PostgreSQL. */
export const MIGRATION_LOCK_KEY = 728194001;

/**
 * Runs pending migrations while holding a session-level advisory lock, so several
 * API replicas starting with RUN_MIGRATIONS_ON_START=true never race each other.
 * The lock is held on a dedicated connection; the migrations run on pooled connections.
 */
export async function runMigrationsWithLock(dataSource: DataSource): Promise<string[]> {
  const lockRunner = dataSource.createQueryRunner();
  await lockRunner.connect();
  try {
    await lockRunner.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    const executed = await dataSource.runMigrations({ transaction: 'all' });
    return executed.map((migration) => migration.name);
  } finally {
    await lockRunner
      .query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY])
      .catch(() => undefined);
    await lockRunner.release();
  }
}
