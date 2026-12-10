import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { APP_CONFIG } from '../../config/app-config.token';
import { Env } from '../../config/env.schema';
import { hashPassword, verifyPassword } from '../../common/security/password';
import { UserRole } from '../../database/entities/enums';
import { User } from '../../database/entities/user.entity';
import { toUserDto, UserDto } from '../users/user.dto';
import { UsersService } from '../users/users.service';
import { LoginDto, RegisterDto, TokenResponseDto } from './dto/auth.dto';

/** Payload signed into the access token. Roles travel in the token; the user is re-checked on each request. */
export interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
}

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  /** Public registration always creates a `user`; roles are granted only by an administrator. */
  async register(dto: RegisterDto): Promise<UserDto> {
    const user = await this.users.create({
      email: dto.email,
      full_name: dto.full_name,
      password: dto.password,
      role: UserRole.USER,
    });
    return toUserDto(user);
  }

  async login(dto: LoginDto): Promise<TokenResponseDto> {
    const user = await this.users.findByEmailWithPassword(dto.email);
    if (!user) {
      // Spend the same bcrypt time as a real check so response timing does not reveal which emails exist.
      await verifyPassword(dto.password, await this.getDummyHash());
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await verifyPassword(dto.password, user.password_hash);
    if (!valid || !user.is_active) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return this.issueToken(user);
  }

  async issueToken(user: User): Promise<TokenResponseDto> {
    const expiresIn = this.env.ACCESS_TOKEN_EXPIRE_MINUTES * 60;
    const payload: JwtPayload = { sub: user.id, role: user.role, email: user.email };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn });
    return { access_token: accessToken, token_type: 'bearer', expires_in: expiresIn };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword('dummy-password-for-timing');
    return this.dummyHash;
  }
}
