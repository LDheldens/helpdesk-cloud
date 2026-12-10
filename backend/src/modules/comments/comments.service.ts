import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { paginate, Paginated, PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CommentKind } from '../../database/entities/enums';
import { Comment } from '../../database/entities/comment.entity';
import { User } from '../../database/entities/user.entity';
import { TicketsService } from '../tickets/tickets.service';
import { CommentDto, CreateCommentDto, toCommentDto } from './dto/comment.dto';

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment) private readonly comments: Repository<Comment>,
    private readonly tickets: TicketsService,
  ) {}

  /** Visibility follows the ticket: if you can see the ticket, you can read its comments. */
  async list(
    actor: User,
    ticketId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<CommentDto>> {
    await this.tickets.findVisibleOrFail(actor, ticketId);
    const [rows, total] = await this.comments
      .createQueryBuilder('comment')
      .leftJoinAndSelect('comment.author', 'author')
      .where('comment.ticket_id = :ticketId', { ticketId })
      .orderBy('comment.created_at', 'ASC')
      .addOrderBy('comment.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return paginate(rows.map(toCommentDto), total, query.page, query.limit);
  }

  async create(actor: User, ticketId: string, dto: CreateCommentDto): Promise<CommentDto> {
    await this.tickets.findVisibleOrFail(actor, ticketId);
    const saved = await this.comments.save(
      this.comments.create({
        ticket_id: ticketId,
        author_id: actor.id,
        body: dto.body,
        kind: CommentKind.USER,
      }),
    );
    const withAuthor = await this.comments.findOneOrFail({
      where: { id: saved.id },
      relations: { author: true },
    });
    return toCommentDto(withAuthor);
  }
}
