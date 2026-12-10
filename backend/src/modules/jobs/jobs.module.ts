import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { JobQueue } from './job-queue';

/** Injection token for the producer side of the job queue (used by the API). */
export const JOB_QUEUE = 'JOB_QUEUE';

@Global()
@Module({
  providers: [
    {
      provide: JOB_QUEUE,
      inject: [DataSource, APP_CONFIG],
      useFactory: (dataSource: DataSource, env: Env) =>
        new JobQueue(dataSource, env.JOB_MAX_ATTEMPTS),
    },
  ],
  exports: [JOB_QUEUE],
})
export class JobsModule {}
