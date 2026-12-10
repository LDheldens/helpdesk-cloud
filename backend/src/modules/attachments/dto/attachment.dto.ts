import { ApiProperty } from '@nestjs/swagger';
import { Attachment } from '../../../database/entities/attachment.entity';

export class AttachmentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ticket_id!: string;

  @ApiProperty({ format: 'uuid' })
  uploaded_by!: string;

  @ApiProperty()
  original_filename!: string;

  @ApiProperty()
  content_type!: string;

  @ApiProperty()
  size_bytes!: number;

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ example: '/api/v1/attachments/<id>/download' })
  download_url!: string;
}

export function toAttachmentDto(attachment: Attachment): AttachmentDto {
  return {
    id: attachment.id,
    ticket_id: attachment.ticket_id,
    uploaded_by: attachment.uploaded_by,
    original_filename: attachment.original_filename,
    content_type: attachment.content_type,
    size_bytes: attachment.size_bytes,
    created_at: attachment.created_at,
    download_url: `/api/v1/attachments/${attachment.id}/download`,
  };
}
