import * as os from 'os';
import Joi from 'joi';

/**
 * Validated environment. Every value comes from process.env; nothing is hardcoded
 * in the code except safe defaults for non-secret settings.
 */
export interface Env {
  APP_ENV: 'development' | 'test' | 'production';
  APP_VERSION: string;
  INSTANCE_ID: string;
  LOG_LEVEL: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  PORT: number;
  JWT_SECRET: string;
  ACCESS_TOKEN_EXPIRE_MINUTES: number;
  CORS_ORIGINS: string;
  ENABLE_SWAGGER: boolean;
  DATABASE_URL: string;
  DB_SSL: boolean;
  DB_SSL_REJECT_UNAUTHORIZED: boolean;
  DB_POOL_SIZE: number;
  DB_STATEMENT_TIMEOUT_MS: number;
  RUN_MIGRATIONS_ON_START: boolean;
  REDIS_ENABLED: boolean;
  REDIS_URL: string;
  CACHE_TTL_SECONDS: number;
  STORAGE_PROVIDER: 'local' | 'azure_blob';
  LOCAL_STORAGE_PATH: string;
  AZURE_STORAGE_CONNECTION_STRING: string;
  AZURE_STORAGE_ACCOUNT_URL: string;
  AZURE_STORAGE_CONTAINER: string;
  MAX_UPLOAD_MB: number;
  ENABLE_CHAOS: boolean;
  WORKER_POLL_INTERVAL_SECONDS: number;
  WORKER_METRICS_PORT: number;
  JOB_MAX_ATTEMPTS: number;
  JOB_VISIBILITY_TIMEOUT_SECONDS: number;
  SLA_CHECK_INTERVAL_SECONDS: number;
  CB_FAILURE_THRESHOLD: number;
  CB_RESET_TIMEOUT_SECONDS: number;
  STORAGE_TIMEOUT_MS: number;
  REDIS_COMMAND_TIMEOUT_MS: number;
  SEED_ADMIN_PASSWORD?: string;
  SEED_AGENT_PASSWORD?: string;
  SEED_USER_PASSWORD?: string;
}

const schema = Joi.object({
  APP_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  APP_VERSION: Joi.string().default('0.0.0-dev'),
  INSTANCE_ID: Joi.string().default(os.hostname()),
  LOG_LEVEL: Joi.string().valid('trace', 'debug', 'info', 'warn', 'error', 'fatal').default('info'),
  PORT: Joi.number().integer().min(1).max(65535).default(8000),
  JWT_SECRET: Joi.string().min(32).required().messages({
    'any.required': 'JWT_SECRET is required (min 32 chars)',
    'string.min': 'JWT_SECRET must be at least 32 characters long',
  }),
  ACCESS_TOKEN_EXPIRE_MINUTES: Joi.number().integer().min(1).max(10080).default(60),
  CORS_ORIGINS: Joi.string().allow('').default('http://localhost'),
  ENABLE_SWAGGER: Joi.boolean().truthy('true').falsy('false').default(false),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  DB_SSL: Joi.boolean().truthy('true').falsy('false').default(false),
  DB_SSL_REJECT_UNAUTHORIZED: Joi.boolean().truthy('true').falsy('false').default(true),
  DB_POOL_SIZE: Joi.number().integer().min(1).max(100).default(10),
  DB_STATEMENT_TIMEOUT_MS: Joi.number().integer().min(100).default(10000),
  RUN_MIGRATIONS_ON_START: Joi.boolean().truthy('true').falsy('false').default(false),

  REDIS_ENABLED: Joi.boolean().truthy('true').falsy('false').default(false),
  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis', 'rediss'] })
    .default('redis://localhost:6379'),
  CACHE_TTL_SECONDS: Joi.number().integer().min(1).max(3600).default(30),

  STORAGE_PROVIDER: Joi.string().valid('local', 'azure_blob').default('local'),
  LOCAL_STORAGE_PATH: Joi.string().default('./data/uploads'),
  AZURE_STORAGE_CONNECTION_STRING: Joi.string().allow('').default(''),
  AZURE_STORAGE_ACCOUNT_URL: Joi.string().allow('').default(''),
  AZURE_STORAGE_CONTAINER: Joi.string()
    .pattern(/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/)
    .default('attachments'),
  MAX_UPLOAD_MB: Joi.number().integer().min(1).max(100).default(10),

  ENABLE_CHAOS: Joi.boolean().truthy('true').falsy('false').default(false),
  WORKER_POLL_INTERVAL_SECONDS: Joi.number().min(0.1).max(60).default(2),
  WORKER_METRICS_PORT: Joi.number().integer().min(1).max(65535).default(9100),
  JOB_MAX_ATTEMPTS: Joi.number().integer().min(1).max(20).default(5),
  JOB_VISIBILITY_TIMEOUT_SECONDS: Joi.number().integer().min(5).default(120),
  SLA_CHECK_INTERVAL_SECONDS: Joi.number().integer().min(5).default(60),

  CB_FAILURE_THRESHOLD: Joi.number().integer().min(1).max(100).default(5),
  CB_RESET_TIMEOUT_SECONDS: Joi.number().integer().min(1).max(3600).default(30),
  STORAGE_TIMEOUT_MS: Joi.number().integer().min(100).max(60000).default(5000),
  REDIS_COMMAND_TIMEOUT_MS: Joi.number().integer().min(50).max(10000).default(500),

  SEED_ADMIN_PASSWORD: Joi.string().min(8).allow('').optional(),
  SEED_AGENT_PASSWORD: Joi.string().min(8).allow('').optional(),
  SEED_USER_PASSWORD: Joi.string().min(8).allow('').optional(),
}).unknown(true);

/**
 * Validates the environment and returns typed values.
 * Throws a single Error listing every invalid variable, so startup fails fast and clearly.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const { error, value } = schema.validate(raw, { abortEarly: false, convert: true });
  const problems: string[] = error ? error.details.map((d) => d.message) : [];
  const env = value as Env;

  if (env.STORAGE_PROVIDER === 'azure_blob') {
    if (!env.AZURE_STORAGE_CONNECTION_STRING && !env.AZURE_STORAGE_ACCOUNT_URL) {
      problems.push(
        'STORAGE_PROVIDER=azure_blob requires AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT_URL',
      );
    }
  }
  if (env.APP_ENV === 'production' && /^change-me/i.test(env.JWT_SECRET ?? '')) {
    problems.push('JWT_SECRET must be replaced with a real secret in production');
  }
  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}`);
  }
  return env;
}

/** Splits a comma-separated env value into a clean list. */
export function parseList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
