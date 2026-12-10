import { randomBytes } from 'crypto';

/**
 * Loaded before e2e suites. Points the app at a disposable PostgreSQL instance.
 * TEST_DATABASE_URL is required: the suite drops and recreates the `public` schema.
 */
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL must point to a disposable PostgreSQL database for e2e tests');
}

process.env.APP_ENV = 'test';
process.env.LOG_LEVEL = 'warn';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.INSTANCE_ID = 'e2e-test';
process.env.REDIS_ENABLED = 'false';
process.env.STORAGE_PROVIDER = 'local';
process.env.LOCAL_STORAGE_PATH = './data/test-uploads';
process.env.ENABLE_SWAGGER = 'true';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.DB_POOL_SIZE = '5';
