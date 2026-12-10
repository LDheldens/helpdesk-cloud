export type CircuitState = 'closed' | 'open' | 'half_open';

/** Numeric encoding used by the circuit_breaker_state metric: 0 closed, 1 open, 2 half-open. */
export const CIRCUIT_STATE_VALUE: Record<CircuitState, number> = {
  closed: 0,
  open: 1,
  half_open: 2,
};

export interface CircuitBreakerOptions {
  name: string;
  /** Consecutive failures that open the circuit. */
  failureThreshold: number;
  /** How long the circuit stays open before a single trial call is allowed (ms). */
  resetTimeoutMs: number;
  /** Injectable clock for tests. */
  now?: () => number;
  onStateChange?: (name: string, state: CircuitState) => void;
}

export class CircuitOpenError extends Error {
  constructor(public readonly circuit: string) {
    super(`Circuit "${circuit}" is open; calls are short-circuited`);
    this.name = 'CircuitOpenError';
  }
}

/**
 * Minimal circuit breaker.
 * - closed: calls pass through; consecutive failures are counted.
 * - open: calls fail fast with CircuitOpenError until resetTimeoutMs has passed.
 * - half_open: one trial call is let through; success closes the circuit, failure re-opens it.
 */
export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failures = 0;
  private openedAt = 0;
  private trialInFlight = false;
  private readonly now: () => number;

  constructor(private readonly options: CircuitBreakerOptions) {
    this.now = options.now ?? Date.now;
  }

  get name(): string {
    return this.options.name;
  }

  getState(): CircuitState {
    // An open circuit becomes eligible for a trial once the reset timeout has elapsed.
    if (this.state === 'open' && this.now() - this.openedAt >= this.options.resetTimeoutMs) {
      this.transition('half_open');
    }
    return this.state;
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const state = this.getState();
    if (state === 'open') {
      throw new CircuitOpenError(this.options.name);
    }
    if (state === 'half_open') {
      if (this.trialInFlight) {
        throw new CircuitOpenError(this.options.name);
      }
      this.trialInFlight = true;
    }
    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    } finally {
      this.trialInFlight = false;
    }
  }

  private onSuccess(): void {
    this.failures = 0;
    if (this.state !== 'closed') {
      this.transition('closed');
    }
  }

  private onFailure(): void {
    this.failures++;
    if (this.state === 'half_open' || this.failures >= this.options.failureThreshold) {
      this.openedAt = this.now();
      this.failures = 0;
      this.transition('open');
    }
  }

  private transition(next: CircuitState): void {
    if (this.state !== next) {
      this.state = next;
      this.options.onStateChange?.(this.options.name, next);
    }
  }
}
