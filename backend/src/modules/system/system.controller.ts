import { Controller, Get, Inject } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { DependencyReport, HealthService } from '../health/health.service';

const STARTED_AT = new Date();

export interface SystemInfo {
  instance_id: string;
  version: string;
  environment: string;
  started_at: string;
  uptime_seconds: number;
  node_version: string;
  storage_provider: string;
  dependencies: DependencyReport;
}

@ApiTags('system')
@ApiBearerAuth()
@Controller('system')
export class SystemController {
  constructor(
    private readonly health: HealthService,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  @Get('info')
  @ApiOperation({
    summary: 'Instance, version, uptime and dependency status (for the demo status page)',
  })
  async info(): Promise<SystemInfo> {
    return {
      instance_id: this.env.INSTANCE_ID,
      version: this.env.APP_VERSION,
      environment: this.env.APP_ENV,
      started_at: STARTED_AT.toISOString(),
      uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
      storage_provider: this.env.STORAGE_PROVIDER,
      dependencies: await this.health.dependencies(),
    };
  }
}
