import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto, Paginated } from '../../common/dto/pagination.dto';
import { UserRole } from '../../database/entities/enums';
import { User } from '../../database/entities/user.entity';
import { UsersService } from './users.service';
import { UserDto } from './user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List users (admin only)' })
  list(@Query() query: PaginationQueryDto): Promise<Paginated<UserDto>> {
    return this.users.list(query.page, query.limit);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a user role or activation (admin only)' })
  update(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.users.updateByAdmin(actor.id, id, dto);
  }
}
