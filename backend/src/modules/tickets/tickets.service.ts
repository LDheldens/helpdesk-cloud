import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Inject } from '@nestjs/common';
import { paginate, Paginated } from '../../common/dto/pagination.dto';
import { TicketStatus } from '../../database/entities/enums';
import { Ticket } from '../../database/entities/ticket.entity';
import { User } from '../../database/entities/user.entity';
import { CacheService } from '../cache/cache.service';
import { dashboardCacheKey } from '../dashboard/dashboard.service';
import { JOB_TYPES } from '../jobs/handlers';
import { JobQueue } from '../jobs/job-queue';
import { JOB_QUEUE } from '../jobs/jobs.module';
import { MetricsService } from '../metrics/metrics.service';
import { ProjectAccessService } from '../projects/project-access.service';
import {
  CreateTicketDto,
  ListTicketsQueryDto,
  TicketDto,
  toTicketDto,
  UpdateTicketDto,
} from './dto/ticket.dto';
import { computeSlaDueAt, isSlaBreached } from './sla';

@Injectable()
export class TicketsService {
  constructor(
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    private readonly dataSource: DataSource,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    private readonly metrics: MetricsService,
    private readonly access: ProjectAccessService,
    private readonly cache: CacheService,
  ) {}

  private baseQuery() {
    return this.tickets
      .createQueryBuilder('ticket')
      .leftJoinAndSelect('ticket.creator', 'creator')
      .leftJoinAndSelect('ticket.assignee', 'assignee');
  }

  /**
   * Loads a ticket the actor is allowed to see: a member of its project, or a global admin.
   * Returns 404 when the ticket does not exist and 403 when the actor cannot access its project.
   */
  async findVisibleOrFail(actor: User, id: string): Promise<Ticket> {
    const ticket = await this.baseQuery().where('ticket.id = :id', { id }).getOne();
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    await this.access.assertTicketVisible(actor, ticket.project_id);
    return ticket;
  }

  /**
   * Creates the ticket and its notification job in ONE transaction: either both exist or neither does,
   * so a notification can never be lost (and never sent for a ticket that was not created).
   */
  async create(actor: User, projectId: string, dto: CreateTicketDto): Promise<TicketDto> {
    await this.access.requireEditor(actor, projectId);
    const now = new Date();
    const saved = await this.dataSource.transaction(async (manager) => {
      const ticket = await manager.getRepository(Ticket).save(
        manager.getRepository(Ticket).create({
          project_id: projectId,
          title: dto.title,
          description: dto.description,
          category: dto.category,
          priority: dto.priority,
          status: dto.status ?? TicketStatus.OPEN,
          created_by: actor.id,
          assigned_to: null,
          created_at: now,
          sla_due_at: computeSlaDueAt(dto.priority, now),
          sla_breached: false,
        }),
      );
      await this.jobs.enqueue(manager, JOB_TYPES.TICKET_CREATED_NOTIFICATION, {
        ticket_id: ticket.id,
      });
      return ticket;
    });
    this.metrics.ticketsCreated.inc();
    await this.cache.invalidate(dashboardCacheKey(projectId));
    return toTicketDto(await this.findVisibleOrFail(actor, saved.id));
  }

  async list(
    actor: User,
    projectId: string,
    query: ListTicketsQueryDto,
  ): Promise<Paginated<TicketDto>> {
    await this.access.requireMember(actor, projectId);
    const qb = this.baseQuery().andWhere('ticket.project_id = :projectId', { projectId });
    if (query.status) qb.andWhere('ticket.status = :status', { status: query.status });
    if (query.priority) qb.andWhere('ticket.priority = :priority', { priority: query.priority });
    if (query.category) qb.andWhere('ticket.category = :category', { category: query.category });
    if (query.q) qb.andWhere('ticket.title ILIKE :q', { q: `%${query.q}%` });

    const [rows, total] = await qb
      .orderBy('ticket.created_at', 'DESC')
      .addOrderBy('ticket.id', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return paginate(rows.map(toTicketDto), total, query.page, query.limit);
  }

  async findOne(actor: User, id: string): Promise<TicketDto> {
    return toTicketDto(await this.findVisibleOrFail(actor, id));
  }

  async update(actor: User, id: string, dto: UpdateTicketDto): Promise<TicketDto> {
    const ticket = await this.findVisibleOrFail(actor, id);
    // Viewers can read, comment and attach, but not modify the card.
    await this.access.requireEditor(actor, ticket.project_id);

    if (dto.title !== undefined) ticket.title = dto.title;
    if (dto.description !== undefined) ticket.description = dto.description;
    if (dto.status !== undefined) ticket.status = dto.status;
    if (dto.category !== undefined) ticket.category = dto.category;

    if (dto.assigned_to !== undefined) {
      // Keep the FK column and the loaded relation in sync: TypeORM persists the relation if it is set.
      if (dto.assigned_to === null) {
        ticket.assigned_to = null;
        ticket.assignee = null;
      } else {
        const assignee = await this.tickets.manager
          .getRepository(User)
          .findOne({ where: { id: dto.assigned_to } });
        if (!assignee || !assignee.is_active) {
          throw new BadRequestException('assigned_to must be an active user');
        }
        const member = await this.access.membership(assignee, ticket.project_id);
        if (!member && !this.access.isAdmin(assignee)) {
          throw new BadRequestException('assigned_to must belong to the project');
        }
        ticket.assigned_to = assignee.id;
        ticket.assignee = assignee;
      }
    }

    if (dto.priority !== undefined && dto.priority !== ticket.priority) {
      // SLA is measured from creation, so a priority change moves the deadline accordingly.
      ticket.priority = dto.priority;
      ticket.sla_due_at = computeSlaDueAt(dto.priority, ticket.created_at);
      ticket.sla_breached = isSlaBreached(ticket.sla_due_at, new Date());
    }

    await this.tickets.save(ticket);
    await this.cache.invalidate(dashboardCacheKey(ticket.project_id));
    return this.findOne(actor, id);
  }
}
