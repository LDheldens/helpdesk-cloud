import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { Repository } from 'typeorm';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { paginate, Paginated, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { Attachment } from '../../database/entities/attachment.entity';
import { User } from '../../database/entities/user.entity';
import {
  STORAGE_PROVIDER,
  StorageObjectNotFoundError,
  StorageProvider,
} from '../storage/storage.interface';
import { TicketsService } from '../tickets/tickets.service';
import { AttachmentDto, toAttachmentDto } from './dto/attachment.dto';
import { ALLOWED_FILE_TYPES, extensionOf, matchesSignature } from './file-types';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface DownloadResult {
  stream: Readable;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

const MB = 1024 * 1024;

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    @InjectRepository(Attachment) private readonly attachments: Repository<Attachment>,
    private readonly tickets: TicketsService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  /** Checks presence, size, extension, declared content-type and signature. Throws a 4xx on failure. */
  validateFile(file: UploadedFile | undefined): { extension: string } {
    if (!file) {
      throw new BadRequestException('A file must be sent in the "file" form field');
    }
    if (file.size > this.env.MAX_UPLOAD_MB * MB) {
      throw new BadRequestException(`File exceeds the ${this.env.MAX_UPLOAD_MB} MB limit`);
    }
    if (file.size === 0) {
      throw new BadRequestException('Empty files are not allowed');
    }
    const extension = extensionOf(file.originalname);
    const rule = ALLOWED_FILE_TYPES[extension];
    if (!rule) {
      throw new UnsupportedMediaTypeException(
        `File type ".${extension || '?'}" is not allowed. Allowed: ${Object.keys(ALLOWED_FILE_TYPES).join(', ')}`,
      );
    }
    if (!rule.mimeTypes.includes(file.mimetype)) {
      throw new UnsupportedMediaTypeException(
        `Content-type "${file.mimetype}" does not match ".${extension}"`,
      );
    }
    if (!matchesSignature(file.buffer, rule)) {
      throw new UnsupportedMediaTypeException(
        `File content does not match the ".${extension}" format`,
      );
    }
    return { extension };
  }

  async upload(
    actor: User,
    ticketId: string,
    file: UploadedFile | undefined,
  ): Promise<AttachmentDto> {
    const { extension } = this.validateFile(file);
    const uploaded = file as UploadedFile;
    const ticket = await this.tickets.findVisibleOrFail(actor, ticketId);
    // The storage name is server-generated; the user-supplied name is only kept as metadata.
    const blobName = `${randomUUID()}.${extension}`;

    try {
      await this.storage.put(blobName, uploaded.buffer, uploaded.mimetype);
    } catch (error) {
      this.logger.error(`Storage put failed for ${blobName}: ${String(error)}`);
      throw new ServiceUnavailableException(
        'Attachment storage is temporarily unavailable, try again later',
      );
    }

    try {
      const saved = await this.attachments.save(
        this.attachments.create({
          ticket_id: ticket.id,
          uploaded_by: actor.id,
          original_filename: sanitizeFilename(uploaded.originalname),
          blob_name: blobName,
          content_type: uploaded.mimetype,
          size_bytes: uploaded.size,
        }),
      );
      return toAttachmentDto(saved);
    } catch (error) {
      // Metadata failed after the bytes were stored: remove the orphan object (best effort).
      await this.storage.delete(blobName).catch(() => undefined);
      throw error;
    }
  }

  async list(
    actor: User,
    ticketId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<AttachmentDto>> {
    await this.tickets.findVisibleOrFail(actor, ticketId);
    const [rows, total] = await this.attachments.findAndCount({
      where: { ticket_id: ticketId },
      order: { created_at: 'ASC', id: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return paginate(rows.map(toAttachmentDto), total, query.page, query.limit);
  }

  /** Permissions are checked against the parent ticket; the bytes are streamed through the API. */
  async openForDownload(actor: User, attachmentId: string): Promise<DownloadResult> {
    const attachment = await this.attachments.findOne({ where: { id: attachmentId } });
    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }
    await this.tickets.findVisibleOrFail(actor, attachment.ticket_id);
    try {
      const stream = await this.storage.get(attachment.blob_name);
      return {
        stream,
        filename: attachment.original_filename,
        contentType: attachment.content_type,
        sizeBytes: attachment.size_bytes,
      };
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError) {
        this.logger.error(`Attachment ${attachmentId} has metadata but its object is missing`);
        throw new NotFoundException('Attachment content is not available');
      }
      throw new ServiceUnavailableException(
        'Attachment storage is temporarily unavailable, try again later',
      );
    }
  }
}

/** Keeps only a safe display name: no path separators or control characters. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = Array.from(base)
    .filter((char) => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) !== 0x7f)
    .join('')
    .trim();
  return (cleaned || 'file').slice(0, 255);
}
