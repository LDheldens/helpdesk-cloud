import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { TicketPriority, TicketStatus } from '../../database/entities/enums';
import { User } from '../../database/entities/user.entity';
import { CacheService, CacheSource } from '../cache/cache.service';
import { ProjectAccessService } from '../projects/project-access.service';

/** Cache key per project: a change in one board never serves stale numbers in another. */
export function dashboardCacheKey(projectId: string): string {
  return `dashboard:stats:v2:${projectId}`;
}

export interface DashboardStats {
  project_id: string;
  total: number;
  by_status: Record<TicketStatus, number>;
  by_priority: Record<TicketPriority, number>;
  sla_breached: number;
  created_last_24h: number;
  generated_at: string;
}

export interface DashboardResult {
  stats: DashboardStats;
  cache: CacheSource;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cache: CacheService,
    private readonly access: ProjectAccessService,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  async getStats(actor: User, projectId: string): Promise<DashboardResult> {
    await this.access.requireMember(actor, projectId);
    const { value, source } = await this.cache.getOrLoad(
      dashboardCacheKey(projectId),
      this.env.CACHE_TTL_SECONDS,
      () => this.computeStats(projectId),
    );
    return { stats: value, cache: source };
  }

  /** Source of truth: aggregate queries scoped to one project, all in UTC. */
  async computeStats(projectId: string): Promise<DashboardStats> {
    const [totalRow] = await this.dataSource.query<{ total: string }[]>(
      'SELECT COUNT(*)::int AS total FROM tickets WHERE project_id = $1',
      [projectId],
    );
    const byStatus = await this.dataSource.query<{ key: TicketStatus; n: number }[]>(
      'SELECT status AS key, COUNT(*)::int AS n FROM tickets WHERE project_id = $1 GROUP BY status',
      [projectId],
    );
    const byPriority = await this.dataSource.query<{ key: TicketPriority; n: number }[]>(
      'SELECT priority AS key, COUNT(*)::int AS n FROM tickets WHERE project_id = $1 GROUP BY priority',
      [projectId],
    );
    const [breached] = await this.dataSource.query<{ n: number }[]>(
      'SELECT COUNT(*)::int AS n FROM tickets WHERE project_id = $1 AND sla_breached = true',
      [projectId],
    );
    const [recent] = await this.dataSource.query<{ n: number }[]>(
      "SELECT COUNT(*)::int AS n FROM tickets WHERE project_id = $1 AND created_at >= now() - interval '24 hours'",
      [projectId],
    );

    const status = Object.fromEntries(Object.values(TicketStatus).map((s) => [s, 0])) as Record<
      TicketStatus,
      number
    >;
    for (const row of byStatus) status[row.key] = row.n;
    const priority = Object.fromEntries(Object.values(TicketPriority).map((p) => [p, 0])) as Record<
      TicketPriority,
      number
    >;
    for (const row of byPriority) priority[row.key] = row.n;

    return {
      project_id: projectId,
      total: totalRow?.total ? Number(totalRow.total) : 0,
      by_status: status,
      by_priority: priority,
      sla_breached: breached?.n ?? 0,
      created_last_24h: recent?.n ?? 0,
      generated_at: new Date().toISOString(),
    };
  }
}
