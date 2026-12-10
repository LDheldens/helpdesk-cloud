import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, Length, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { TicketCategory, TicketPriority, TicketStatus } from '../../../database/entities/enums';
import { Ticket } from '../../../database/entities/ticket.entity';

const trimmed = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);

export class CreateTicketDto {
  @ApiProperty({ minLength: 3, maxLength: 200 })
  @trimmed
  @IsString()
  @Length(3, 200)
  title!: string;

  @ApiProperty({ minLength: 5, maxLength: 5000 })
  @trimmed
  @IsString()
  @Length(5, 5000)
  description!: string;

  @ApiProperty({ enum: TicketCategory })
  @IsEnum(TicketCategory)
  category!: TicketCategory;

  @ApiProperty({ enum: TicketPriority })
  @IsEnum(TicketPriority)
  priority!: TicketPriority;

  @ApiPropertyOptional({
    enum: TicketStatus,
    description: 'Optional initial status (quick add from a board column)',
  })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;
}

/**
 * Users may edit title and description of their own tickets. Only agents and admins may change
 * status, priority, category or assignment (enforced in TicketsService).
 */
export class UpdateTicketDto {
  @ApiPropertyOptional({ minLength: 3, maxLength: 200 })
  @IsOptional()
  @trimmed
  @IsString()
  @Length(3, 200)
  title?: string;

  @ApiPropertyOptional({ minLength: 5, maxLength: 5000 })
  @IsOptional()
  @trimmed
  @IsString()
  @Length(5, 5000)
  description?: string;

  @ApiPropertyOptional({ enum: TicketStatus, description: 'Agents and admins only' })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: TicketPriority, description: 'Agents and admins only' })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: TicketCategory, description: 'Agents and admins only' })
  @IsOptional()
  @IsEnum(TicketCategory)
  category?: TicketCategory;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Agent/admin id, or null to unassign. Agents and admins only',
  })
  @IsOptional()
  @ValidateIf((_o, value: unknown) => value !== null)
  @IsUUID()
  assigned_to?: string | null;
}

export class ListTicketsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TicketStatus })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: TicketPriority })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: TicketCategory })
  @IsOptional()
  @IsEnum(TicketCategory)
  category?: TicketCategory;

  @ApiPropertyOptional({ description: 'Case-insensitive title search' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  q?: string;
}

export interface UserSummary {
  id: string;
  full_name: string;
}

export class TicketDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ enum: TicketCategory })
  category!: TicketCategory;

  @ApiProperty({ enum: TicketPriority })
  priority!: TicketPriority;

  @ApiProperty({ enum: TicketStatus })
  status!: TicketStatus;

  @ApiProperty({ format: 'uuid' })
  project_id!: string;

  @ApiProperty({ format: 'uuid' })
  created_by!: string;

  @ApiProperty({ nullable: true })
  creator!: UserSummary | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  assigned_to!: string | null;

  @ApiProperty({ nullable: true })
  assignee!: UserSummary | null;

  @ApiProperty({ format: 'date-time' })
  sla_due_at!: Date;

  @ApiProperty()
  sla_breached!: boolean;

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ format: 'date-time' })
  updated_at!: Date;
}

export function toTicketDto(ticket: Ticket): TicketDto {
  const summary = (u: { id: string; full_name: string } | null | undefined): UserSummary | null =>
    u ? { id: u.id, full_name: u.full_name } : null;
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    project_id: ticket.project_id,
    created_by: ticket.created_by,
    creator: summary(ticket.creator),
    assigned_to: ticket.assigned_to,
    assignee: summary(ticket.assignee),
    sla_due_at: ticket.sla_due_at,
    sla_breached: ticket.sla_breached,
    created_at: ticket.created_at,
    updated_at: ticket.updated_at,
  };
}
