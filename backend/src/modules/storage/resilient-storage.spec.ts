import { Readable } from 'stream';
import { CircuitOpenError } from '../../common/resilience/circuit-breaker';
import { ResilientStorage } from './resilient-storage';
import { StorageObjectNotFoundError, StorageProvider } from './storage.interface';

/** Builds a provider whose every method rejects with `error`, keeping handles to each mock. */
function failingProvider(error: Error) {
  const put = jest.fn(() => Promise.reject(error));
  const get = jest.fn(() => Promise.reject(error));
  const provider: StorageProvider = {
    kind: 'azure_blob',
    put,
    get,
    delete: () => Promise.reject(error),
    ping: () => Promise.reject(error),
  };
  return { provider, put, get };
}

const settings = {
  failureThreshold: 3,
  resetTimeoutMs: 60_000,
  attempts: 3,
  baseDelayMs: 1,
  maxDelayMs: 2,
};

describe('ResilientStorage', () => {
  it('retries transient failures and then opens the circuit', async () => {
    const { provider, put } = failingProvider(new Error('503 from upstream'));
    const storage = new ResilientStorage(provider, settings);

    await expect(storage.put('a.txt', Buffer.from('x'), 'text/plain')).rejects.toThrow('503');
    expect(put).toHaveBeenCalledTimes(3);
    expect(storage.breaker.getState()).toBe('open');

    // Circuit open: no more calls reach the provider and no retries are attempted.
    await expect(storage.put('b.txt', Buffer.from('x'), 'text/plain')).rejects.toBeInstanceOf(
      CircuitOpenError,
    );
    expect(put).toHaveBeenCalledTimes(3);
  });

  it('does not retry or count a missing object as a failure', async () => {
    const { provider, get } = failingProvider(new StorageObjectNotFoundError('x.png'));
    const storage = new ResilientStorage(provider, settings);
    await expect(storage.get('x.png')).rejects.toBeInstanceOf(StorageObjectNotFoundError);
    expect(get).toHaveBeenCalledTimes(1);
    expect(storage.breaker.getState()).toBe('closed');
  });

  it('passes successful results through', async () => {
    const ping = jest.fn(() => Promise.resolve());
    const inner: StorageProvider = {
      kind: 'local',
      put: () => Promise.resolve(),
      get: () => Promise.resolve(Readable.from(['ok'])),
      delete: () => Promise.resolve(),
      ping,
    };
    const storage = new ResilientStorage(inner, settings);
    await expect(storage.ping()).resolves.toBeUndefined();
    expect(ping).toHaveBeenCalledTimes(1);
    expect(storage.kind).toBe('local');
  });
});
