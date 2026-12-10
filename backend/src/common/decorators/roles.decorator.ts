import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../database/entities/enums';

export const ROLES_KEY = 'roles';

/** Restricts a route (or controller) to the given roles. Enforced by RolesGuard. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
