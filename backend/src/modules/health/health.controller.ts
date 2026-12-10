import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';

/**
 * Health endpoints live outside /api/v1 (paths excluded from the global prefix in app.setup.ts),
 * so load balancers can probe them without knowing the API version.
 */
@ApiExcludeController()
@Controller('api/health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @Get('live')
  live() {
    return this.health.live();
  }

  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const report = await this.health.ready();
    // 503 only when the database is down; a degraded instance keeps serving traffic.
    res.status(report.status === 'down' ? 503 : 200);
    return report;
  }
}
