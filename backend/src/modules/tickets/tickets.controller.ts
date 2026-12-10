import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../database/entities/user.entity';
import { TicketDto, UpdateTicketDto } from './dto/ticket.dto';
import { TicketsService } from './tickets.service';

/**
 * Card-level operations. Creating and listing cards live under /projects/:projectId/tickets
 * (ProjectsController), because a card always belongs to a project board.
 */
@ApiTags('tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get a ticket by id (any member of its project)' })
  findOne(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string): Promise<TicketDto> {
    return this.tickets.findOne(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a ticket (editors and owners; also moving it between columns)' })
  update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketDto,
  ): Promise<TicketDto> {
    return this.tickets.update(user, id, dto);
  }
}
