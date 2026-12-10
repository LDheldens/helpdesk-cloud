export interface RetryOptions {
  /** Total number of attempts (1 = no retries). */
  attempts: number;
  /** Delay before the first retry, in milliseconds. */
  baseDelayMs: number;
  /** Upper bound for any single delay, in milliseconds. */
  maxDelayMs: number;
  /** Return false to stop retrying immediately (e.g. validation errors). */
  shouldRetry?: (error: unknown) => boolean;
  /** Hook for logging each retry. */
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
}

/**
 * Exponential backoff delay for a 1-based attempt number that just failed.
 * attempt 1 -> base, attempt 2 -> 2*base, attempt 3 -> 4*base ... capped at maxDelayMs.
 */
export function backoffDelay(
  failedAttempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  const exponential = baseDelayMs * Math.pow(2, Math.max(0, failedAttempt - 1));
  return Math.min(exponential, maxDelayMs);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `operation` up to `attempts` times with exponential backoff between failures.
 * Rethrows the last error when all attempts are exhausted.
 */
export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  if (options.attempts < 1) {
    throw new RangeError('attempts must be >= 1');
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      const retryable = options.shouldRetry ? options.shouldRetry(error) : true;
      if (!retryable || attempt === options.attempts) {
        break;
      }
      const delayMs = backoffDelay(attempt, options.baseDelayMs, options.maxDelayMs);
      options.onRetry?.(error, attempt, delayMs);
      await sleep(delayMs);
    }
  }
  throw lastError;
}
