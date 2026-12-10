import { validateEnv } from './env.schema';

const base = {
  DATABASE_URL: 'postgres://user:pass@db:5432/helpdesk',
  JWT_SECRET: '0123456789abcdef0123456789abcdef',
};

describe('validateEnv', () => {
  it('applies safe defaults and converts types', () => {
    const env = validateEnv({ ...base, PORT: '9000', DB_SSL: 'true', ENABLE_SWAGGER: 'false' });
    expect(env.PORT).toBe(9000);
    expect(env.DB_SSL).toBe(true);
    expect(env.DB_SSL_REJECT_UNAUTHORIZED).toBe(true);
    expect(env.ENABLE_SWAGGER).toBe(false);
    expect(env.ENABLE_CHAOS).toBe(false);
    expect(env.STORAGE_PROVIDER).toBe('local');
    expect(env.CACHE_TTL_SECONDS).toBe(30);
    expect(env.MAX_UPLOAD_MB).toBe(10);
    expect(env.WORKER_METRICS_PORT).toBe(9100);
  });

  it('fails with a message naming every missing required variable', () => {
    expect(() => validateEnv({})).toThrow(/JWT_SECRET is required/);
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a JWT secret that is too short', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/at least 32 characters/);
  });

  it('rejects an invalid enum value', () => {
    expect(() => validateEnv({ ...base, STORAGE_PROVIDER: 's3' })).toThrow(/STORAGE_PROVIDER/);
  });

  it('requires Azure credentials when the azure_blob provider is selected', () => {
    expect(() => validateEnv({ ...base, STORAGE_PROVIDER: 'azure_blob' })).toThrow(
      /requires AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT_URL/,
    );
    expect(() =>
      validateEnv({
        ...base,
        STORAGE_PROVIDER: 'azure_blob',
        AZURE_STORAGE_ACCOUNT_URL: 'https://x.blob.core.windows.net',
      }),
    ).not.toThrow();
  });

  it('refuses the example JWT secret in production', () => {
    expect(() =>
      validateEnv({
        ...base,
        APP_ENV: 'production',
        JWT_SECRET: 'change-me-change-me-change-me-123',
      }),
    ).toThrow(/must be replaced/);
  });

  it('rejects a DATABASE_URL that is not PostgreSQL', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'mysql://u:p@h/db' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
