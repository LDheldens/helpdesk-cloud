import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from './project.entity';
import { User } from './user.entity';
import { TicketCategory, TicketPriority, TicketStatus } from './enums';

@Entity({ name: 'tickets' })
@Index('idx_tickets_project_status', ['project_id', 'status'])
@Index('idx_tickets_status_priority_created_by', ['status', 'priority', 'created_by'])
export class Ticket {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'enum', enum: TicketCategory, enumName: 'tickets_category_enum' })
  category!: TicketCategory;

  @Column({ type: 'enum', enum: TicketPriority, enumName: 'tickets_priority_enum' })
  priority!: TicketPriority;

  @Column({
    type: 'enum',
    enum: TicketStatus,
    enumName: 'tickets_status_enum',
    default: TicketStatus.OPEN,
  })
  status!: TicketStatus;

  @Column({ type: 'uuid' })
  project_id!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @Column({ type: 'uuid' })
  created_by!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator?: User;

  @Column({ type: 'uuid', nullable: true })
  assigned_to!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignee?: User | null;

  @Column({ type: 'timestamptz' })
  sla_due_at!: Date;

  @Column({ type: 'boolean', default: false })
  sla_breached!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
