import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto, Paginated } from '../../common/dto/pagination.dto';
import { User } from '../../database/entities/user.entity';
import { CommentDto, CreateCommentDto } from './dto/comment.dto';
import { CommentsService } from './comments.service';

@ApiTags('comments')
@ApiBearerAuth()
@Controller('tickets/:ticketId/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get()
  @ApiOperation({ summary: 'List comments of a ticket (oldest first)' })
  list(
    @CurrentUser() user: User,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<CommentDto>> {
    return this.comments.list(user, ticketId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a comment to a ticket' })
  create(
    @CurrentUser() user: User,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentDto> {
    return this.comments.create(user, ticketId, dto);
  }
}
