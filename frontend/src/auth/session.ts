import { createContext, useContext } from 'react';
import type { Role, User } from '../api/types';

export interface RegisterInput {
  full_name: string;
  email: string;
  password: string;
}

export interface SessionContextValue {
  user: User | null;
  token: string | null;
  /** 'loading' only while a stored token is being validated at startup. */
  status: 'loading' | 'ready';
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useSession must be used inside <AuthProvider>');
  }
  return value;
}

/** Staff are agents and admins: they see every ticket and can change status and assignment. */
export function isStaff(role: Role | undefined): boolean {
  return role === 'agent' || role === 'admin';
}
