import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { memoryStorage } from 'multer';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { Attachment } from '../../database/entities/attachment.entity';
import { StorageModule } from '../storage/storage.module';
import { TicketsModule } from '../tickets/tickets.module';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';

const MB = 1024 * 1024;

@Module({
  imports: [
    TypeOrmModule.forFeature([Attachment]),
    TicketsModule,
    StorageModule,
    // Multer buffers the single upload in memory, capped by MAX_UPLOAD_MB (larger bodies get 413).
    MulterModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (env: Env) => ({
        storage: memoryStorage(),
        limits: { fileSize: env.MAX_UPLOAD_MB * MB, files: 1, fields: 5 },
      }),
    }),
  ],
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
})
export class AttachmentsModule {}
