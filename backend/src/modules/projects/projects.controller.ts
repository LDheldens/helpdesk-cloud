import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Paginated } from '../../common/dto/pagination.dto';
import { User } from '../../database/entities/user.entity';
import { ListTicketsQueryDto, CreateTicketDto, TicketDto } from '../tickets/dto/ticket.dto';
import { TicketsService } from '../tickets/tickets.service';
import {
  BoardDto,
  CreateProjectDto,
  MemberDto,
  ProjectDto,
  UpdateProjectDto,
} from './dto/project.dto';
import { AddMemberDto, UpdateMemberDto } from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly tickets: TicketsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Projects the user belongs to (admins see every project)' })
  list(@CurrentUser() user: User): Promise<ProjectDto[]> {
    return this.projects.list(user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a project; the creator becomes its owner' })
  create(@CurrentUser() user: User, @Body() dto: CreateProjectDto): Promise<ProjectDto> {
    return this.projects.create(user, dto);
  }

  @Get(':projectId')
  @ApiOperation({ summary: 'Get a project (members and admins)' })
  get(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ProjectDto> {
    return this.projects.get(user, projectId);
  }

  @Patch(':projectId')
  @ApiOperation({ summary: 'Rename, recolor or archive a project (owner only)' })
  update(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectDto> {
    return this.projects.update(user, projectId, dto);
  }

  @Get(':projectId/board')
  @ApiOperation({ summary: 'Board: the four status columns with counts and their latest cards' })
  board(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<BoardDto> {
    return this.projects.board(user, projectId);
  }

  @Get(':projectId/members')
  @ApiOperation({ summary: 'Project members (emails only for the owner or an admin)' })
  members(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<MemberDto[]> {
    return this.projects.listMembers(user, projectId);
  }

  @Post(':projectId/members')
  @ApiOperation({ summary: 'Add an existing user to the project by email (owner only)' })
  addMember(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: AddMemberDto,
  ): Promise<MemberDto> {
    return this.projects.addMember(user, projectId, dto);
  }

  @Patch(':projectId/members/:userId')
  @ApiOperation({ summary: 'Change a member role (owner only)' })
  updateMember(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<MemberDto> {
    return this.projects.updateMember(user, projectId, userId, dto);
  }

  @Delete(':projectId/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from the project (owner only)' })
  async removeMember(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.projects.removeMember(user, projectId, userId);
  }

  @Post(':projectId/tickets')
  @ApiOperation({ summary: 'Create a card in a project (editors and owners)' })
  createTicket(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTicketDto,
  ): Promise<TicketDto> {
    return this.tickets.create(user, projectId, dto);
  }

  @Get(':projectId/tickets')
  @ApiOperation({ summary: 'List a project cards with filters and pagination' })
  listTickets(
    @CurrentUser() user: User,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: ListTicketsQueryDto,
  ): Promise<Paginated<TicketDto>> {
    return this.tickets.list(user, projectId, query);
  }
}
