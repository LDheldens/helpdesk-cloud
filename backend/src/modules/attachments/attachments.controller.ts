import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Paginated, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { User } from '../../database/entities/user.entity';
import { AttachmentsService, UploadedFile as Upload } from './attachments.service';
import { AttachmentDto } from './dto/attachment.dto';

@ApiTags('attachments')
@ApiBearerAuth()
@Controller()
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('tickets/:ticketId/attachments')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({ summary: 'Upload an attachment (png, jpg, pdf, txt, log, docx, xlsx)' })
  upload(
    @CurrentUser() user: User,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @UploadedFile() file: Upload | undefined,
  ): Promise<AttachmentDto> {
    return this.attachments.upload(user, ticketId, file);
  }

  @Get('tickets/:ticketId/attachments')
  @ApiOperation({ summary: 'List attachments of a ticket' })
  list(
    @CurrentUser() user: User,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<AttachmentDto>> {
    return this.attachments.list(user, ticketId, query);
  }

  @Get('attachments/:id/download')
  @ApiOperation({
    summary: 'Download an attachment (streamed through the API, permission-checked)',
  })
  async download(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.attachments.openForDownload(user, id);
    res.setHeader('Content-Length', String(file.sizeBytes));
    return new StreamableFile(file.stream, {
      type: file.contentType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
}
