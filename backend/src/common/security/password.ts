import * as bcrypt from 'bcryptjs';

/** bcrypt work factor (requirement: between 10 and 12). */
export const BCRYPT_COST = 11;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
