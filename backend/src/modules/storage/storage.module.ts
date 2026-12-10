import { Logger, Module } from '@nestjs/common';
import { APP_CONFIG } from '../../config/app-config.token';
import { MetricsService } from '../metrics/metrics.service';
import { CIRCUIT_STATE_VALUE } from '../../common/resilience/circuit-breaker';
import { Env } from '../../config/env.schema';
import { AzureBlobStorageProvider } from './azure-blob.provider';
import { LocalStorageProvider } from './local.provider';
import { ResilientStorage } from './resilient-storage';
import { STORAGE_PROVIDER, StorageProvider } from './storage.interface';

const logger = new Logger('Storage');

/** Builds the configured provider. Exported for the worker and for tests. */
export function createStorageProvider(env: Env, metrics: MetricsService): ResilientStorage {
  const inner: StorageProvider =
    env.STORAGE_PROVIDER === 'azure_blob'
      ? new AzureBlobStorageProvider({
          connectionString: env.AZURE_STORAGE_CONNECTION_STRING || undefined,
          accountUrl: env.AZURE_STORAGE_ACCOUNT_URL || undefined,
          container: env.AZURE_STORAGE_CONTAINER,
          timeoutMs: env.STORAGE_TIMEOUT_MS,
        })
      : new LocalStorageProvider(env.LOCAL_STORAGE_PATH);

  const storage = new ResilientStorage(inner, {
    failureThreshold: env.CB_FAILURE_THRESHOLD,
    resetTimeoutMs: env.CB_RESET_TIMEOUT_SECONDS * 1000,
    attempts: 3,
    baseDelayMs: 200,
    maxDelayMs: 2000,
    onCircuitStateChange: (name, state) => {
      metrics.circuitState.set({ name }, CIRCUIT_STATE_VALUE[state]);
      logger.warn(`Circuit ${name} -> ${state}`);
    },
  });
  metrics.circuitState.set({ name: storage.breaker.name }, CIRCUIT_STATE_VALUE.closed);
  return storage;
}

/** Local disks do not survive horizontal scaling; make the misconfiguration visible at startup. */
export function warnIfLocalStorageInProduction(env: Env): void {
  if (env.STORAGE_PROVIDER === 'local' && env.APP_ENV === 'production') {
    logger.warn(
      'STORAGE_PROVIDER=local in production: attachments live on this container disk and break horizontal scaling. Use azure_blob.',
    );
  }
}

@Module({
  providers: [
    {
      provide: STORAGE_PROVIDER,
      inject: [APP_CONFIG, MetricsService],
      useFactory: (env: Env, metrics: MetricsService) => createStorageProvider(env, metrics),
    },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
