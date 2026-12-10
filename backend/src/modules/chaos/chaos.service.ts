import { ConflictException, Injectable, Logger } from '@nestjs/common';
import * as os from 'os';
import { Worker } from 'worker_threads';

/** Busy loop executed in worker threads: the API event loop stays free while the CPU burns. */
const BUSY_LOOP = `
  const { workerData } = require('worker_threads');
  const end = Date.now() + workerData.seconds * 1000;
  let x = 0;
  while (Date.now() < end) { x += Math.sqrt(x + 1); }
`;

const MAX_CPU_THREADS = 4;

@Injectable()
export class ChaosService {
  private readonly logger = new Logger(ChaosService.name);
  private cpuRunning = false;

  /** Starts CPU-bound worker threads and returns immediately. One run at a time per instance. */
  startCpuLoad(seconds: number): { workers: number; seconds: number } {
    if (this.cpuRunning) {
      throw new ConflictException('A CPU chaos run is already in progress on this instance');
    }
    const workers = Math.max(1, Math.min(os.cpus().length, MAX_CPU_THREADS));
    this.cpuRunning = true;
    let finished = 0;
    this.logger.warn(JSON.stringify({ event: 'chaos_cpu_started', workers, seconds }));

    for (let i = 0; i < workers; i++) {
      const thread = new Worker(BUSY_LOOP, { eval: true, workerData: { seconds } });
      thread.on('error', (error) => this.logger.error(`chaos worker error: ${error.message}`));
      thread.on('exit', () => {
        finished++;
        if (finished === workers) {
          this.cpuRunning = false;
          this.logger.warn(JSON.stringify({ event: 'chaos_cpu_finished', workers }));
        }
      });
    }
    return { workers, seconds };
  }

  /** Terminates the process after a short delay so the 202 response can be sent first. */
  scheduleCrash(delayMs = 500, exit: (code: number) => void = (code) => process.exit(code)): void {
    this.logger.fatal(JSON.stringify({ event: 'chaos_crash_scheduled', delay_ms: delayMs }));
    setTimeout(() => exit(1), delayMs);
  }
}
