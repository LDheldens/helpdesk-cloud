import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { buildPinoHttpOptions } from './common/observability/logger.config';
import { AppConfigModule } from './config/config.module';
import { APP_CONFIG } from './config/app-config.token';
import { Env } from './config/env.schema';
import { DatabaseModule } from './database/database.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { AuthModule } from './modules/auth/auth.module';
import { CacheModule } from './modules/cache/cache.module';
import { ChaosModule } from './modules/chaos/chaos.module';
import { CommentsModule } from './modules/comments/comments.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { ProjectAccessModule } from './modules/projects/project-access.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { HealthModule } from './modules/health/health.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { StorageModule } from './modules/storage/storage.module';
import { SystemModule } from './modules/system/system.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (env: Env) => ({ pinoHttp: buildPinoHttpOptions(env, 'api') }),
    }),
    DatabaseModule,
    MetricsModule,
    HealthModule,
    JobsModule,
    CacheModule,
    StorageModule,
    UsersModule,
    AuthModule,
    TicketsModule,
    CommentsModule,
    AttachmentsModule,
    DashboardModule,
    ProjectAccessModule,
    ProjectsModule,
    SystemModule,
    ChaosModule,
  ],
  providers: [
    // Secure by default: every route needs a JWT unless @Public(), then roles are checked.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
