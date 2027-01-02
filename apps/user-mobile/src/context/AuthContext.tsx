import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AccountRole, PermissionKey, UserProfile } from '@vyonex/shared-types';
import { RegisterPayload, UpdateProfilePayload } from '@vyonex/api-client';
import { initRuntimeApiBaseUrl, userApi } from '../lib/api';
import {
  registerUserPushDevice,
  subscribeUserPushTokenRefresh,
  unregisterUserPushDevice,
} from '../lib/pushNotifications';

interface AuthContextValue {
  user: UserProfile | null;
  permissions: PermissionKey[];
  isInitializing: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<UserProfile>;
  switchRole: (role: AccountRole) => Promise<UserProfile>;
  assignRoles: (roles: AccountRole[]) => Promise<UserProfile>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);

  const refreshSession = useCallback(async () => {
    await initRuntimeApiBaseUrl();
    const tokens = await userApi.getTokens();
    if (!tokens?.accessToken) {
      setUser(null);
      setPermissions([]);
      setIsInitializing(false);
      return;
    }

    try {
      const me = await userApi.auth.me();
      setUser(me.data.user);
      setPermissions(me.data.permissions);
      void registerUserPushDevice();
    } catch {
      await userApi.clearTokens();
      setUser(null);
      setPermissions([]);
    } finally {
      setIsInitializing(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user?.id) return undefined;
    return subscribeUserPushTokenRefresh();
  }, [user?.id]);

  const login = async (email: string, password: string) => {
    const res = await userApi.auth.login({ email, password });
    const me = await userApi.auth.me();
    await new Promise((r) => setTimeout(r, 650));
    setPermissions(me.data.permissions);
    setUser(res.data.user);
    void registerUserPushDevice();
  };

  const register = async (payload: RegisterPayload) => {
    const res = await userApi.auth.register(payload);
    const me = await userApi.auth.me();
    await new Promise((r) => setTimeout(r, 650));
    setPermissions(me.data.permissions);
    setUser(res.data.user);
    void registerUserPushDevice();
  };

  const updateProfile = async (payload: UpdateProfilePayload) => {
    const res = await userApi.users.updateMyProfile(payload);
    setUser(res.data);
    return res.data;
  };

  const switchRole = async (role: AccountRole) => {
    const res = await userApi.roles.switchActiveRole(role);
    setUser(res.data);
    return res.data;
  };

  const assignRoles = async (roles: AccountRole[]) => {
    const res = await userApi.roles.selfAssignRoles(roles);
    setUser(res.data);
    const me = await userApi.auth.me();
    setPermissions(me.data.permissions);
    return res.data;
  };

  const logout = async () => {
    try {
      const pushToken = await unregisterUserPushDevice();
      await userApi.auth.logout(pushToken ?? undefined);
    } finally {
      setUser(null);
      setPermissions([]);
    }
  };

  const logoutAll = async () => {
    try {
      await unregisterUserPushDevice();
      await userApi.auth.logoutAll();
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
        isInitializing,
        isAuthenticated: Boolean(user),
        login,
        register,
        updateProfile,
        switchRole,
        assignRoles,
        logout,
        logoutAll,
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
