import { Readable } from 'stream';
import {
  CircuitBreaker,
  CircuitOpenError,
  CircuitState,
} from '../../common/resilience/circuit-breaker';
import { withRetry } from '../../common/resilience/retry.util';
import { StorageKind, StorageObjectNotFoundError, StorageProvider } from './storage.interface';

export interface ResilienceSettings {
  failureThreshold: number;
  resetTimeoutMs: number;
  attempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  onCircuitStateChange?: (name: string, state: CircuitState) => void;
}

/**
 * Decorates any StorageProvider with timeouts (inside the provider), retries with exponential
 * backoff, and a circuit breaker. Each retry attempt goes through the breaker, so failures are counted.
 * A missing object is a client error and is neither retried nor counted against the breaker.
 */
export class ResilientStorage implements StorageProvider {
  readonly breaker: CircuitBreaker;

  constructor(
    private readonly inner: StorageProvider,
    private readonly settings: ResilienceSettings,
  ) {
    this.breaker = new CircuitBreaker({
      name: `storage:${inner.kind}`,
      failureThreshold: settings.failureThreshold,
      resetTimeoutMs: settings.resetTimeoutMs,
      onStateChange: settings.onCircuitStateChange,
    });
  }

  get kind(): StorageKind {
    return this.inner.kind;
  }

  private run<T>(operation: () => Promise<T>): Promise<T> {
    return withRetry(() => this.breaker.execute(operation), {
      attempts: this.settings.attempts,
      baseDelayMs: this.settings.baseDelayMs,
      maxDelayMs: this.settings.maxDelayMs,
      shouldRetry: (error) =>
        !(error instanceof CircuitOpenError) && !(error instanceof StorageObjectNotFoundError),
    });
  }

  put(blobName: string, data: Buffer, contentType: string): Promise<void> {
    return this.run(() => this.inner.put(blobName, data, contentType));
  }

  get(blobName: string): Promise<Readable> {
    return this.run(() => this.inner.get(blobName));
  }

  delete(blobName: string): Promise<void> {
    return this.run(() => this.inner.delete(blobName));
  }

  /** Health probes must answer fast: no retries here, only the breaker. */
  ping(): Promise<void> {
    return this.breaker.execute(() => this.inner.ping());
  }
}
