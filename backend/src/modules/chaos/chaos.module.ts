import { Module } from '@nestjs/common';
import { ChaosController } from './chaos.controller';
import { ChaosService } from './chaos.service';

/**
 * Controllers are registered at import time, so the flag is read from process.env directly.
 * Entry points load .env first (config/load-env.ts), so the file value is honoured too.
 */
export const CHAOS_ENABLED = process.env.ENABLE_CHAOS === 'true';

@Module({
  controllers: CHAOS_ENABLED ? [ChaosController] : [],
  providers: [ChaosService],
})
export class ChaosModule {}
