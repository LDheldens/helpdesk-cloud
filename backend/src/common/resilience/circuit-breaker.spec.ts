import { CircuitBreaker, CircuitOpenError } from './circuit-breaker';

describe('CircuitBreaker', () => {
  let clock: number;
  const make = (onStateChange?: jest.Mock) =>
    new CircuitBreaker({
      name: 'test',
      failureThreshold: 3,
      resetTimeoutMs: 1000,
      now: () => clock,
      onStateChange,
    });
  const fail = () => Promise.reject(new Error('down'));
  const ok = () => Promise.resolve('ok');

  beforeEach(() => {
    clock = 0;
  });

  it('opens after N consecutive failures and then fails fast without calling the operation', async () => {
    const breaker = make();
    for (let i = 0; i < 3; i++) {
      await expect(breaker.execute(fail)).rejects.toThrow('down');
    }
    expect(breaker.getState()).toBe('open');
    const operation = jest.fn(ok);
    await expect(breaker.execute(operation)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(operation).not.toHaveBeenCalled();
  });

  it('resets the failure count on success', async () => {
    const breaker = make();
    await expect(breaker.execute(fail)).rejects.toThrow();
    await expect(breaker.execute(fail)).rejects.toThrow();
    await breaker.execute(ok);
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(breaker.getState()).toBe('closed');
  });

  it('allows a single trial after the reset timeout and closes on success', async () => {
    const onStateChange = jest.fn();
    const breaker = make(onStateChange);
    for (let i = 0; i < 3; i++) await expect(breaker.execute(fail)).rejects.toThrow();

    clock = 1000;
    expect(breaker.getState()).toBe('half_open');
    await expect(breaker.execute(ok)).resolves.toBe('ok');
    expect(breaker.getState()).toBe('closed');
    expect(onStateChange.mock.calls.map((c) => c[1])).toEqual(['open', 'half_open', 'closed']);
  });

  it('re-opens immediately when the trial fails', async () => {
    const breaker = make();
    for (let i = 0; i < 3; i++) await expect(breaker.execute(fail)).rejects.toThrow();
    clock = 1000;
    await expect(breaker.execute(fail)).rejects.toThrow('down');
    expect(breaker.getState()).toBe('open');
    clock = 1500;
    expect(breaker.getState()).toBe('open');
  });

  it('lets only one call through while the half-open trial is in flight', async () => {
    const breaker = make();
    for (let i = 0; i < 3; i++) await expect(breaker.execute(fail)).rejects.toThrow();
    clock = 1000;
    let release!: () => void;
    const slow = new Promise<string>((resolve) => (release = () => resolve('ok')));
    const trial = breaker.execute(() => slow);
    await expect(breaker.execute(ok)).rejects.toBeInstanceOf(CircuitOpenError);
    release();
    await expect(trial).resolves.toBe('ok');
  });
});
