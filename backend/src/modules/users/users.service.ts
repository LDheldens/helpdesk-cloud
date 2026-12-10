import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { hashPassword } from '../../common/security/password';
import { paginate, Paginated } from '../../common/dto/pagination.dto';
import { UserRole } from '../../database/entities/enums';
import { User } from '../../database/entities/user.entity';
import { toUserDto, UserDto } from './user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const PG_UNIQUE_VIOLATION = '23505';

export interface CreateUserInput {
  email: string;
  full_name: string;
  password: string;
  role: UserRole;
}

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async create(input: CreateUserInput): Promise<User> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.exists({ where: { email } })) {
      throw new ConflictException('Email already registered');
    }
    const user = this.users.create({
      email,
      full_name: input.full_name.trim(),
      password_hash: await hashPassword(input.password),
      role: input.role,
      is_active: true,
    });
    try {
      return await this.users.save(user);
    } catch (error) {
      // Two concurrent registrations with the same email: the unique index decides the winner.
      if ((error as { code?: string }).code === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  /** Loads the password hash too; only the authentication flow should call this. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .where('user.email = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  async list(page: number, limit: number): Promise<Paginated<UserDto>> {
    const [rows, total] = await this.users.findAndCount({
      order: { created_at: 'ASC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(rows.map(toUserDto), total, page, limit);
  }

  async updateByAdmin(actorId: string, targetId: string, dto: UpdateUserDto): Promise<UserDto> {
    const user = await this.findById(targetId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (actorId === targetId && dto.is_active === false) {
      throw new BadRequestException('An administrator cannot deactivate their own account');
    }
    if (dto.role !== undefined) {
      user.role = dto.role;
    }
    if (dto.is_active !== undefined) {
      user.is_active = dto.is_active;
    }
    return toUserDto(await this.users.save(user));
  }
}
