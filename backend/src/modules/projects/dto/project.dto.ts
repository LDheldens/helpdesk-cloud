import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ProjectRole } from '../../../database/entities/enums';
import { ProjectMember } from '../../../database/entities/project-member.entity';
import { Project } from '../../../database/entities/project.entity';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);
const COLOR = /^[a-z]{3,20}$/;

/** Roles that can be granted through the API (ownership is transferred only by creating the project). */
export const ASSIGNABLE_ROLES = ['editor', 'viewer'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class CreateProjectDto {
  @ApiProperty({ minLength: 2, maxLength: 120 })
  @trim
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @trim
  @IsString()
  @Length(0, 500)
  description?: string;

  @ApiPropertyOptional({ default: 'blue', description: 'Accent color key' })
  @IsOptional()
  @Matches(COLOR)
  color?: string;
}

export class UpdateProjectDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 120 })
  @IsOptional()
  @trim
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @trim
  @IsString()
  @Length(0, 500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(COLOR)
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class AddMemberDto {
  @ApiProperty({ example: 'agente@example.com' })
  @trim
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: ASSIGNABLE_ROLES, default: 'editor' })
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole = 'editor';
}

export class UpdateMemberDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role!: AssignableRole;
}

export class ProjectDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  description!: string;
  @ApiProperty()
  color!: string;
  @ApiProperty({ format: 'uuid' })
  owner_id!: string;
  @ApiProperty()
  archived!: boolean;
  @ApiProperty({ enum: ProjectRole, description: 'Effective role of the requesting user' })
  role!: ProjectRole;
  @ApiProperty()
  member_count!: number;
  @ApiProperty()
  ticket_count!: number;
  @ApiProperty({ format: 'date-time' })
  created_at!: Date;
  @ApiProperty({ format: 'date-time' })
  updated_at!: Date;
}

export class MemberDto {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;
  @ApiProperty()
  full_name!: string;
  @ApiProperty({ nullable: true, description: 'Only returned to the project owner or an admin' })
  email!: string | null;
  @ApiProperty({ enum: ProjectRole })
  role!: ProjectRole;
  @ApiProperty()
  is_active!: boolean;
  @ApiProperty({ format: 'date-time' })
  created_at!: Date;
}

export function toMemberDto(member: ProjectMember, includeEmail: boolean): MemberDto {
  return {
    user_id: member.user_id,
    full_name: member.user?.full_name ?? 'Usuario',
    email: includeEmail ? (member.user?.email ?? null) : null,
    role: member.role,
    is_active: member.user?.is_active ?? true,
    created_at: member.created_at,
  };
}

export interface ProjectAggregates {
  member_count: number;
  ticket_count: number;
}

export function toProjectDto(
  project: Project,
  role: ProjectRole,
  counts: ProjectAggregates,
): ProjectDto {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    color: project.color,
    owner_id: project.owner_id,
    archived: project.archived,
    role,
    member_count: counts.member_count,
    ticket_count: counts.ticket_count,
    created_at: project.created_at,
    updated_at: project.updated_at,
  };
}

export class BoardColumnDto {
  @ApiProperty({ enum: ['open', 'in_progress', 'resolved', 'closed'] })
  status!: string;
  @ApiProperty({ description: 'Total cards in this column (the list may be truncated)' })
  count!: number;
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  tickets!: unknown[];
}

export class BoardDto {
  @ApiProperty({ type: ProjectDto })
  project!: ProjectDto;
  @ApiProperty({ type: [MemberDto] })
  members!: MemberDto[];
  @ApiProperty({ type: [BoardColumnDto] })
  columns!: BoardColumnDto[];
  @ApiProperty({ format: 'date-time' })
  generated_at!: string;
}
