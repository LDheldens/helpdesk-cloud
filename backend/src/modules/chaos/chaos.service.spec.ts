import { ChaosService } from './chaos.service';

describe('ChaosService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('terminates the process with exit code 1 after the delay, not before', () => {
    jest.useFakeTimers();
    const exit = jest.fn();
    new ChaosService().scheduleCrash(500, exit);

    jest.advanceTimersByTime(499);
    expect(exit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
