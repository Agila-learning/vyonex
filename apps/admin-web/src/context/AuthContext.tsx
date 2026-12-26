import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ACCOUNT_ROLES, PermissionKey, UserProfile } from '@vyonex/shared-types';
import { AdminRegisterPayload } from '@vyonex/api-client';
import { adminApi } from '../lib/api';

interface AuthContextValue {
  user: UserProfile | null;
  permissions: PermissionKey[];
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, mfaCode?: string) => Promise<void>;
  registerAdmin: (payload: AdminRegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    const tokens = await adminApi.getTokens();
    if (!tokens?.accessToken) {
      setUser(null);
      setPermissions([]);
      setIsLoading(false);
      return;
    }

    try {
      const res = await adminApi.auth.me();
      if (!res.data.user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
        await adminApi.clearTokens();
        setUser(null);
        setPermissions([]);
      } else {
        setUser(res.data.user);
        setPermissions(res.data.permissions);
      }
    } catch {
      await adminApi.clearTokens();
      setUser(null);
      setPermissions([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = async (email: string, password: string, mfaCode?: string) => {
    const res = await adminApi.admin.login({ email, password, ...(mfaCode ? { mfaCode } : {}) });
    setUser(res.data.user);
    const me = await adminApi.auth.me();
    setPermissions(me.data.permissions);
  };

  const registerAdmin = async (payload: AdminRegisterPayload) => {
    const res = await adminApi.admin.register(payload);
    setUser(res.data.user);
    const me = await adminApi.auth.me();
    setPermissions(me.data.permissions);
  };

  const logout = async () => {
    try {
      await adminApi.auth.logout();
    } finally {
      setUser(null);
      setPermissions([]);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        registerAdmin,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
