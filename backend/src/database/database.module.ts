import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_CONFIG } from '../config/app-config.token';
import { Env } from '../config/env.schema';
import { buildDataSourceOptions, initializeWithRetry } from './data-source';

@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (env: Env) => buildDataSourceOptions(env),
      dataSourceFactory: initializeWithRetry,
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
