import { JOB_TYPES } from './handlers';
import { JobQueue } from './job-queue';

/**
 * Periodically enqueues the SLA sweep. The enqueue is skipped while one is already pending or
 * running, so the queue never builds up duplicate sweeps. Safe to run in every worker.
 */
export class JobScheduler {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly queue: JobQueue,
    private readonly intervalMs: number,
    private readonly onError: (error: unknown) => void,
  ) {}

  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    try {
      await this.queue.enqueueIfNoneActive(JOB_TYPES.SLA_CHECK, {});
    } catch (error) {
      this.onError(error);
    }
  }
}
