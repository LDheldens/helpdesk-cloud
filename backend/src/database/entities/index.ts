import { Attachment } from './attachment.entity';
import { Comment } from './comment.entity';
import { Job } from './job.entity';
import { ProjectMember } from './project-member.entity';
import { Project } from './project.entity';
import { Ticket } from './ticket.entity';
import { User } from './user.entity';

export * from './enums';
export { Attachment, Comment, Job, Project, ProjectMember, Ticket, User };

export const ENTITIES = [User, Project, ProjectMember, Ticket, Comment, Attachment, Job];
