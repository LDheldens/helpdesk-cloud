import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectRole, UserRole } from '../../database/entities/enums';
import { ProjectMember } from '../../database/entities/project-member.entity';
import { Project } from '../../database/entities/project.entity';
import { User } from '../../database/entities/user.entity';

export interface ProjectAccess {
  project: Project;
  /** Effective role. A global admin gets "owner" on every project. */
  role: ProjectRole;
}

const EDITOR_ROLES = new Set<ProjectRole>([ProjectRole.OWNER, ProjectRole.EDITOR]);

/**
 * Single source of truth for access to a project.
 * Access is decided by membership; the global `admin` role is an operational override over every project.
 */
@Injectable()
export class ProjectAccessService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectMember) private readonly members: Repository<ProjectMember>,
  ) {}

  isAdmin(user: User): boolean {
    return user.role === UserRole.ADMIN;
  }

  async membership(user: User, projectId: string): Promise<ProjectMember | null> {
    return this.members.findOne({ where: { project_id: projectId, user_id: user.id } });
  }

  /** Project + effective role, or 404/403. */
  async getAccess(user: User, projectId: string): Promise<ProjectAccess> {
    const project = await this.projects.findOne({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    if (this.isAdmin(user)) {
      return { project, role: ProjectRole.OWNER };
    }
    const member = await this.membership(user, projectId);
    if (!member) {
      throw new ForbiddenException('You are not a member of this project');
    }
    return { project, role: member.role };
  }

  /** Any membership role (viewer included). */
  requireMember(user: User, projectId: string): Promise<ProjectAccess> {
    return this.getAccess(user, projectId);
  }

  /** Editor or owner (admin included). */
  async requireEditor(user: User, projectId: string): Promise<ProjectAccess> {
    const access = await this.getAccess(user, projectId);
    if (!EDITOR_ROLES.has(access.role)) {
      throw new ForbiddenException('Your project role does not allow this action');
    }
    return access;
  }

  /** Owner only (admin included). */
  async requireOwner(user: User, projectId: string): Promise<ProjectAccess> {
    const access = await this.getAccess(user, projectId);
    if (access.role !== ProjectRole.OWNER) {
      throw new ForbiddenException('Only the project owner can do this');
    }
    return access;
  }

  /**
   * Throws unless the user can see the given ticket's project.
   * Used by tickets and propagated to comments and attachments.
   */
  async assertTicketVisible(user: User, projectId: string): Promise<ProjectAccess> {
    return this.getAccess(user, projectId);
  }

  /** Effective role per project, for the project list (single query, no N+1). */
  async rolesFor(user: User): Promise<Map<string, ProjectRole>> {
    if (this.isAdmin(user)) {
      const all = await this.projects.find({ select: { id: true } });
      return new Map(all.map((project) => [project.id, ProjectRole.OWNER]));
    }
    const rows = await this.members.find({ where: { user_id: user.id } });
    return new Map(rows.map((row) => [row.project_id, row.role]));
  }
}
