import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ACCOUNT_ROLES, PermissionKey, UserProfile } from '@vyonex/shared-types';
import { adminMobileApi } from '../lib/api';

interface AdminAuthContextValue {
  adminUser: UserProfile | null;
  permissions: PermissionKey[];
  isInitializing: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);

  const restoreSession = useCallback(async () => {
    const tokens = await adminMobileApi.getTokens();
    if (!tokens?.accessToken) {
      setAdminUser(null);
      setPermissions([]);
      setIsInitializing(false);
      return;
    }

    try {
      const me = await adminMobileApi.auth.me();
      if (!me.data.user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
        await adminMobileApi.clearTokens();
        setAdminUser(null);
        setPermissions([]);
      } else {
        setAdminUser(me.data.user);
        setPermissions(me.data.permissions);
      }
    } catch {
      await adminMobileApi.clearTokens();
      setAdminUser(null);
      setPermissions([]);
    } finally {
      setIsInitializing(false);
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const login = async (email: string, password: string) => {
    const res = await adminMobileApi.admin.login({ email, password });
    setAdminUser(res.data.user);
    const me = await adminMobileApi.auth.me();
    setPermissions(me.data.permissions);
  };

  const logout = async () => {
    try {
      await adminMobileApi.auth.logout();
    } finally {
      setAdminUser(null);
      setPermissions([]);
    }
  };

  const logoutAll = async () => {
    try {
      await adminMobileApi.auth.logoutAll();
    } finally {
      setAdminUser(null);
      setPermissions([]);
    }
  };

  return (
    <AdminAuthContext.Provider
      value={{
        adminUser,
        permissions,
        isInitializing,
        isAuthenticated: Boolean(adminUser),
        login,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
};

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
