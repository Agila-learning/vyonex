import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, PERMISSIONS } from '@vyonex/shared-types';

// Provide minimal browser localStorage shim in Node SSR test environment
const memoryStore = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => memoryStore.get(k) ?? null,
  setItem: (k: string, v: string) => void memoryStore.set(k, v),
  removeItem: (k: string) => void memoryStore.delete(k),
  clear: () => memoryStore.clear(),
  key: () => null,
  length: 0,
};

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'admin-1',
      fullName: 'Root Super Admin',
      email: 'superadmin@vyonex.com',
      location: { country: 'India' },
      preferredLanguage: 'English',
      interests: [],
      skills: [],
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      isPhoneVerified: false,
      onboardingCompleted: true,
      adminMfaEnabled: true,
      authProviders: ['EMAIL'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    permissions: [PERMISSIONS.ADMIN_DASHBOARD_VIEW],
    isLoading: false,
    isAuthenticated: true,
    login: vi.fn(),
    registerAdmin: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

vi.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));

vi.mock('../src/components/ui', async () => {
  const actual = await vi.importActual<typeof import('../src/components/ui')>('../src/components/ui');
  return {
    ...actual,
    useToast: () => ({ showToast: vi.fn() }),
  };
});

import { LoginPage } from '../src/pages/LoginPage';
import { SettingsPage } from '../src/pages/SettingsPage';

describe('Stage 7 Super Admin Web UI & API Client Contracts (DEF-006)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    memoryStore.clear();
  });

  beforeEach(() => {
    memoryStore.clear();
  });

  it('renders Super Admin LoginPage with MFA trigger and security notice without secrets', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(html).toContain('VYONEX Super Admin');
    expect(html).toContain('Administrator Email');
    expect(html).toContain('Have MFA code?');
    expect(html).not.toContain('JWT_ACCESS_SECRET');
    expect(html).not.toContain('mongodb+srv');
  });

  it('renders Super Admin SettingsPage with TOTP MFA status and Operational Health panel', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('Super Admin TOTP Multi-Factor Authentication');
    expect(html).toContain('MFA Enabled');
    expect(html).toContain('Operational Health');
    expect(html).toContain('Current 6-Digit Code to Disable MFA');
    expect(html).not.toContain('adminMfaSecretEncrypted');
    expect(html).not.toContain('RAZORPAY_KEY_SECRET');
  });

  it('sends correct MFA setup/enable/disable and operations health requests through VyonexApiClient', async () => {
    const fetchCalls: Array<{ url: string; method: string; body?: string }> = [];
    const tokenStorage = new MemoryTokenStorage();
    await tokenStorage.setTokens({
      accessToken: 'admin-jwt',
      refreshToken: 'admin-refresh',
      expiresIn: '15m',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        fetchCalls.push({
          url,
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? init.body : undefined,
        });
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: url.includes('/operations/health')
              ? {
                  environment: 'test',
                  instanceId: 'api-1',
                  uptimeSeconds: 42,
                  memoryMb: { rss: 128, heapUsed: 64 },
                  database: { status: 'connected', readyState: 1 },
                  storage: { driver: 'local', status: 'ok' },
                  monitoring: {
                    totalRequests: 10,
                    total5xxErrors: 0,
                    authFailuresLast15m: 0,
                    paymentFailuresLast1h: 0,
                  },
                  workers: [],
                  queues: { translationQueued: 0, translationFailed: 0 },
                }
              : { enabled: true },
            timestamp: new Date().toISOString(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const api = new VyonexApiClient({
      baseUrl: 'http://localhost:5000/api/v1',
      tokenStorage,
    });

    await api.admin.setupMfa();
    await api.admin.enableMfa('654321');
    await api.admin.disableMfa('111222');
    const ops = await api.admin.getOperationsHealth();

    expect(ops.data.storage?.driver).toBe('local');
    expect(fetchCalls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST http://localhost:5000/api/v1/admin/auth/mfa/setup',
      'POST http://localhost:5000/api/v1/admin/auth/mfa/enable',
      'POST http://localhost:5000/api/v1/admin/auth/mfa/disable',
      'GET http://localhost:5000/api/v1/admin/operations/health',
    ]);
    expect(fetchCalls[1]?.body).toBe(JSON.stringify({ code: '654321' }));
  });
});
