import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ProjectRole } from './enums';
import { Project } from './project.entity';
import { User } from './user.entity';

/** Membership (and role) of a user in a project. The owner always has a row with role "owner". */
@Entity({ name: 'project_members' })
export class ProjectMember {
  @PrimaryColumn({ type: 'uuid' })
  project_id!: string;

  @PrimaryColumn({ type: 'uuid' })
  user_id!: string;

  @ManyToOne(() => Project, (project) => project.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({
    type: 'enum',
    enum: ProjectRole,
    enumName: 'project_members_role_enum',
    default: ProjectRole.VIEWER,
  })
  role!: ProjectRole;

  /** Who added this member (null for the owner row created with the project). */
  @Column({ type: 'uuid', nullable: true })
  added_by!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
