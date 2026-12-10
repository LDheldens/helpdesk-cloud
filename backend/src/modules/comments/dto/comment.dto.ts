import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { CommentKind } from '../../../database/entities/enums';
import { Comment } from '../../../database/entities/comment.entity';

export class CreateCommentDto {
  @ApiProperty({ minLength: 1, maxLength: 5000 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 5000)
  body!: string;
}

export class CommentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ticket_id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  author_id!: string | null;

  @ApiProperty({ nullable: true })
  author!: { id: string; full_name: string } | null;

  @ApiProperty()
  body!: string;

  @ApiProperty({ enum: CommentKind })
  kind!: CommentKind;

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;
}

export function toCommentDto(comment: Comment): CommentDto {
  return {
    id: comment.id,
    ticket_id: comment.ticket_id,
    author_id: comment.author_id,
    author: comment.author ? { id: comment.author.id, full_name: comment.author.full_name } : null,
    body: comment.body,
    kind: comment.kind,
    created_at: comment.created_at,
  };
}
