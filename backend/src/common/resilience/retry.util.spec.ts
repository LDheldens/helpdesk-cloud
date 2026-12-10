import { backoffDelay, withRetry } from './retry.util';

describe('backoffDelay', () => {
  it('doubles the delay for each failed attempt', () => {
    expect([1, 2, 3, 4].map((n) => backoffDelay(n, 100, 10_000))).toEqual([100, 200, 400, 800]);
  });

  it('is capped at maxDelayMs', () => {
    expect(backoffDelay(10, 100, 1000)).toBe(1000);
  });
});

describe('withRetry', () => {
  const options = { attempts: 3, baseDelayMs: 1, maxDelayMs: 2 };

  it('returns the result as soon as an attempt succeeds', async () => {
    const operation = jest
      .fn<Promise<string>, [number]>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('ok');
    await expect(withRetry(operation, options)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenLastCalledWith(2);
  });

  it('throws the last error after exhausting all attempts', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('still down'));
    await expect(withRetry(operation, options)).rejects.toThrow('still down');
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('stops immediately when shouldRetry returns false', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('validation'));
    await expect(withRetry(operation, { ...options, shouldRetry: () => false })).rejects.toThrow(
      'validation',
    );
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('reports each retry through onRetry', async () => {
    const onRetry = jest.fn();
    const operation = jest.fn().mockRejectedValue(new Error('x'));
    await expect(withRetry(operation, { ...options, onRetry })).rejects.toThrow();
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenNthCalledWith(1, expect.any(Error), 1, 1);
  });

  it('rejects an invalid attempt count', async () => {
    await expect(withRetry(() => Promise.resolve(1), { ...options, attempts: 0 })).rejects.toThrow(
      RangeError,
    );
  });
});
