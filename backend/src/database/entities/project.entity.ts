import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProjectMember } from './project-member.entity';
import { User } from './user.entity';

/** A project is a workspace with a board. Projects are archived, never deleted through the API. */
@Entity({ name: 'projects' })
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  /** Accent color key (blue, green, purple, ...), resolved by the UI. */
  @Column({ type: 'varchar', length: 24, default: 'blue' })
  color!: string;

  @Column({ type: 'uuid' })
  owner_id!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id' })
  owner?: User;

  @Column({ type: 'boolean', default: false })
  archived!: boolean;

  @OneToMany(() => ProjectMember, (member) => member.project)
  members?: ProjectMember[];

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
