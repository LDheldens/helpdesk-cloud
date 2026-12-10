import 'reflect-metadata';
import { validateEnv } from './config/env.schema';
import { buildDataSourceOptions, initializeWithRetry } from './database/data-source';
import { runMigrationsWithLock } from './database/migrate';
import { seedDemoData } from './database/seed';

const USAGE = `Usage: node dist/cli.js <command>

Commands:
  migrate   Apply pending database migrations (safe to run concurrently; uses an advisory lock)
  seed      Create demo users and tickets (idempotent)
`;

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command !== 'migrate' && command !== 'seed') {
    process.stderr.write(USAGE);
    process.exitCode = 2;
    return;
  }

  const env = validateEnv(process.env);
  // Stand-alone DataSource: the CLI does not start an HTTP server or the Nest container.
  const dataSource = await initializeWithRetry(buildDataSourceOptions(env));
  try {
    if (command === 'migrate') {
      const applied = await runMigrationsWithLock(dataSource);
      console.log(
        applied.length === 0
          ? 'Database is up to date (no pending migrations).'
          : `Applied migrations:\n  - ${applied.join('\n  - ')}`,
      );
    } else {
      const { summary, generatedPasswords } = await seedDemoData(dataSource, env);
      console.log(
        `Users created: ${summary.usersCreated.length}, already existed: ${summary.usersSkipped.length}`,
      );
      console.log(
        `Tickets created: ${summary.ticketsCreated}, already existed: ${summary.ticketsSkipped}`,
      );
      const generated = Object.entries(generatedPasswords);
      if (generated.length > 0) {
        console.log('\nGenerated demo passwords (shown only once, store them safely):');
        for (const [email, password] of generated) {
          console.log(`  ${email}  ${password}`);
        }
      }
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error('CLI failed:', error);
  process.exit(1);
});
