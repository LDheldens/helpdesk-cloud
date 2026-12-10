import { BadRequestException, Controller, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../database/entities/enums';
import { ChaosService } from './chaos.service';

export const CPU_SECONDS_MAX = 120;

/** Parses and bounds the requested duration. Kept explicit: a plain string keeps the rule obvious. */
export function parseCpuSeconds(raw: string | undefined): number {
  if (raw === undefined) return 30;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > CPU_SECONDS_MAX) {
    throw new BadRequestException(`seconds must be an integer between 1 and ${CPU_SECONDS_MAX}`);
  }
  return value;
}

/** Demo-only fault injection. Only registered when ENABLE_CHAOS=true (see chaos.module.ts). */
@ApiTags('chaos')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('chaos')
export class ChaosController {
  constructor(private readonly chaos: ChaosService) {}

  @Post('cpu')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiQuery({ name: 'seconds', required: false, description: 'Duration, 1..120 (default 30)' })
  @ApiOperation({ summary: 'Generate CPU load for N seconds without blocking the API' })
  cpu(@Query('seconds') seconds?: string) {
    return this.chaos.startCpuLoad(parseCpuSeconds(seconds));
  }

  @Post('crash')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Terminate this instance (exit code 1) so the orchestrator restarts it',
  })
  crash() {
    this.chaos.scheduleCrash();
    return { message: 'Instance will exit with code 1 in 500 ms' };
  }
}
