import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { JobStatus } from './enums';

/** Durable job queue stored in PostgreSQL, consumed with SELECT ... FOR UPDATE SKIP LOCKED. */
@Entity({ name: 'jobs' })
@Index('idx_jobs_status_run_after', ['status', 'run_after'])
export class Job {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64 })
  type!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  payload!: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: JobStatus,
    enumName: 'jobs_status_enum',
    default: JobStatus.PENDING,
  })
  status!: JobStatus;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  @Column({ type: 'integer', default: 5 })
  max_attempts!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  run_after!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  locked_at!: Date | null;

  @Column({ type: 'text', nullable: true })
  last_error!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
