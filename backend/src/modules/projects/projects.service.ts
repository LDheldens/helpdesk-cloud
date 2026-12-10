import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ProjectRole, TicketStatus } from '../../database/entities/enums';
import { ProjectMember } from '../../database/entities/project-member.entity';
import { Project } from '../../database/entities/project.entity';
import { Ticket } from '../../database/entities/ticket.entity';
import { User } from '../../database/entities/user.entity';
import { toTicketDto } from '../tickets/dto/ticket.dto';
import { ProjectAccessService } from './project-access.service';
import {
  AddMemberDto,
  BoardDto,
  CreateProjectDto,
  MemberDto,
  ProjectAggregates,
  ProjectDto,
  toMemberDto,
  toProjectDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './dto/project.dto';

const BOARD_COLUMN_LIMIT = 50;

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectMember) private readonly members: Repository<ProjectMember>,
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly access: ProjectAccessService,
    private readonly dataSource: DataSource,
  ) {}

  private async counts(projectIds: string[]): Promise<Map<string, ProjectAggregates>> {
    const result = new Map<string, ProjectAggregates>();
    for (const id of projectIds) result.set(id, { member_count: 0, ticket_count: 0 });
    if (projectIds.length === 0) return result;

    const memberRows = await this.members
      .createQueryBuilder('member')
      .select('member.project_id', 'project_id')
      .addSelect('COUNT(*)::int', 'n')
      .where('member.project_id IN (:...projectIds)', { projectIds })
      .groupBy('member.project_id')
      .getRawMany<{ project_id: string; n: number }>();
    const ticketRows = await this.tickets
      .createQueryBuilder('ticket')
      .select('ticket.project_id', 'project_id')
      .addSelect('COUNT(*)::int', 'n')
      .where('ticket.project_id IN (:...projectIds)', { projectIds })
      .groupBy('ticket.project_id')
      .getRawMany<{ project_id: string; n: number }>();

    for (const row of memberRows) result.get(row.project_id)!.member_count = Number(row.n);
    for (const row of ticketRows) result.get(row.project_id)!.ticket_count = Number(row.n);
    return result;
  }

  /** Projects the user belongs to (admins see every project). Archived ones are included; the UI can filter. */
  async list(user: User): Promise<ProjectDto[]> {
    const roles = await this.access.rolesFor(user);
    const ids = [...roles.keys()];
    if (ids.length === 0) return [];
    const projects = await this.projects.find({
      where: { id: In(ids) },
      order: { created_at: 'ASC' },
    });
    const counts = await this.counts(projects.map((p) => p.id));
    return projects.map((project) =>
      toProjectDto(project, roles.get(project.id)!, counts.get(project.id)!),
    );
  }

  async create(user: User, dto: CreateProjectDto): Promise<ProjectDto> {
    const project = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.getRepository(Project).save(
        manager.getRepository(Project).create({
          name: dto.name,
          description: dto.description ?? '',
          color: dto.color ?? 'blue',
          owner_id: user.id,
          archived: false,
        }),
      );
      await manager.getRepository(ProjectMember).save({
        project_id: saved.id,
        user_id: user.id,
        role: ProjectRole.OWNER,
        added_by: null,
      });
      return saved;
    });
    return toProjectDto(project, ProjectRole.OWNER, { member_count: 1, ticket_count: 0 });
  }

  async get(user: User, projectId: string): Promise<ProjectDto> {
    const { project, role } = await this.access.getAccess(user, projectId);
    const counts = await this.counts([project.id]);
    return toProjectDto(project, role, counts.get(project.id)!);
  }

  async update(user: User, projectId: string, dto: UpdateProjectDto): Promise<ProjectDto> {
    const { project } = await this.access.requireOwner(user, projectId);
    if (dto.name !== undefined) project.name = dto.name;
    if (dto.description !== undefined) project.description = dto.description;
    if (dto.color !== undefined) project.color = dto.color;
    if (dto.archived !== undefined) project.archived = dto.archived;
    await this.projects.save(project);
    return this.get(user, projectId);
  }

  async listMembers(user: User, projectId: string): Promise<MemberDto[]> {
    const { project, role } = await this.access.requireMember(user, projectId);
    const includeEmail = role === ProjectRole.OWNER || this.access.isAdmin(user);
    if (project.archived && !includeEmail) {
      throw new NotFoundException('Project not found');
    }
    const rows = await this.members.find({
      where: { project_id: projectId },
      relations: { user: true },
      order: { created_at: 'ASC' },
    });
    return rows.map((row) => toMemberDto(row, includeEmail || row.user_id === user.id));
  }

  async addMember(user: User, projectId: string, dto: AddMemberDto): Promise<MemberDto> {
    await this.access.requireOwner(user, projectId);
    const target = await this.users.findOne({ where: { email: dto.email.trim().toLowerCase() } });
    if (!target || !target.is_active) {
      throw new NotFoundException('There is no active user with that email');
    }
    const existing = await this.members.findOne({
      where: { project_id: projectId, user_id: target.id },
    });
    if (existing) {
      if (existing.role === ProjectRole.OWNER) {
        throw new ConflictException('The owner already belongs to this project');
      }
      existing.role = dto.role as ProjectRole;
      await this.members.save(existing);
    } else {
      await this.members.save({
        project_id: projectId,
        user_id: target.id,
        role: dto.role as ProjectRole,
        added_by: user.id,
      });
    }
    return this.memberDto(projectId, target.id);
  }

  async updateMember(
    user: User,
    projectId: string,
    memberId: string,
    dto: UpdateMemberDto,
  ): Promise<MemberDto> {
    await this.access.requireOwner(user, projectId);
    const member = await this.members.findOne({
      where: { project_id: projectId, user_id: memberId },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    if (member.role === ProjectRole.OWNER) {
      throw new BadRequestException('The owner role cannot be changed');
    }
    member.role = dto.role as ProjectRole;
    await this.members.save(member);
    return this.memberDto(projectId, memberId);
  }

  async removeMember(user: User, projectId: string, memberId: string): Promise<void> {
    await this.access.requireOwner(user, projectId);
    const member = await this.members.findOne({
      where: { project_id: projectId, user_id: memberId },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    if (member.role === ProjectRole.OWNER) {
      throw new BadRequestException('The owner cannot be removed from the project');
    }
    // Cards assigned to the removed member stay assigned but unassigned is safer for the board picker.
    await this.tickets.update(
      { project_id: projectId, assigned_to: memberId },
      { assigned_to: null },
    );
    await this.members.delete({ project_id: projectId, user_id: memberId });
  }

  /** Callers are owner or admin, so the member email can be returned. */
  /** Board for one project: fixed columns (one per status) with counts and the latest cards of each. */
  async board(user: User, projectId: string): Promise<BoardDto> {
    const { project, role } = await this.access.requireMember(user, projectId);
    const counts = await this.counts([projectId]);
    const columns: { status: string; count: number; tickets: unknown[] }[] = [];
    for (const status of Object.values(TicketStatus)) {
      const [rows, total] = await this.tickets.findAndCount({
        where: { project_id: projectId, status },
        relations: { creator: true, assignee: true },
        order: { updated_at: 'DESC', id: 'DESC' },
        take: BOARD_COLUMN_LIMIT,
      });
      columns.push({ status, count: total, tickets: rows.map(toTicketDto) });
    }
    return {
      project: toProjectDto(project, role, counts.get(projectId)!),
      members: await this.listMembers(user, projectId),
      columns,
      generated_at: new Date().toISOString(),
    };
  }

  private async memberDto(projectId: string, userId: string): Promise<MemberDto> {
    const row = await this.members.findOneOrFail({
      where: { project_id: projectId, user_id: userId },
      relations: { user: true },
    });
    return toMemberDto(row, true);
  }
}
