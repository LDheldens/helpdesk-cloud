import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { authApi } from '../api/services';
import type { User } from '../api/types';
import { SessionContext, type RegisterInput, type SessionContextValue } from './session';

/**
 * The access token lives in localStorage so a reload keeps the session. The backend is stateless:
 * the token is validated against /auth/me on startup, and any 401 clears it.
 */
const TOKEN_KEY = 'helpdesk.token';

export function AuthProvider({ children }: { children: ReactNode }) {
  // Read once: the stored token only needs validating when the app starts.
  const [initialToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [token, setToken] = useState<string | null>(initialToken);
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>(initialToken ? 'loading' : 'ready');

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const startSession = useCallback(async (accessToken: string) => {
    localStorage.setItem(TOKEN_KEY, accessToken);
    setToken(accessToken);
    setUser(await authApi.me(accessToken));
  }, []);

  useEffect(() => {
    if (!initialToken) return;
    let cancelled = false;
    authApi
      .me(initialToken)
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch((error: unknown) => {
        if (!cancelled && error instanceof ApiError && error.status === 401) clearSession();
      })
      .finally(() => {
        if (!cancelled) setStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [initialToken, clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await authApi.login(email, password);
      await startSession(response.access_token);
    },
    [startSession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      await authApi.register(input);
      await login(input.email, input.password);
    },
    [login],
  );

  const logout = useCallback(() => clearSession(), [clearSession]);

  const value = useMemo<SessionContextValue>(
    () => ({ user, token, status, login, register, logout }),
    [user, token, status, login, register, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
