import { Controller, Get, Header, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../database/entities/user.entity';
import { DashboardService, DashboardStats } from './dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('projects/:projectId/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('stats')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Project statistics (any project member). X-Cache reports hit, miss or bypass (Redis unavailable)',
  })
  async stats(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DashboardStats> {
    const result = await this.dashboard.getStats(user, projectId);
    res.setHeader('X-Cache', result.cache.toUpperCase());
    return result.stats;
  }
}
