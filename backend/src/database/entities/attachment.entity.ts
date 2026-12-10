import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Ticket } from './ticket.entity';
import { User } from './user.entity';

/** Only metadata is stored in the database; the bytes live in the StorageProvider. */
@Entity({ name: 'attachments' })
@Index('idx_attachments_ticket', ['ticket_id'])
export class Attachment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ticket_id!: string;

  @ManyToOne(() => Ticket, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket?: Ticket;

  @Column({ type: 'uuid' })
  uploaded_by!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'uploaded_by' })
  uploader?: User;

  @Column({ type: 'varchar', length: 255 })
  original_filename!: string;

  @Column({ type: 'varchar', length: 128, unique: true })
  blob_name!: string;

  @Column({ type: 'varchar', length: 100 })
  content_type!: string;

  @Column({ type: 'integer' })
  size_bytes!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
