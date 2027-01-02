import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { VyonexApiClient } from '@vyonex/api-client';
import {
  ADMIN_DASHBOARD_SHORTCUTS,
  ADMIN_MODERATION_SCREENS,
  ADMIN_MORE_SCREENS,
  ADMIN_PRIMARY_TABS,
  resolveAdminNotificationRoute,
} from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 13 Phase A: Client Timeouts, Video Focus, Login URL Removal & Dashboard Shortcuts (Unit)', () => {
  it('NEW-02: sets bounded 25s timeout on VyonexApiClient and maps AbortError to REQUEST_TIMEOUT', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;

    try {
      const client = new VyonexApiClient({ baseUrl: 'http://localhost:5000/api/v1' });
      expect((client as unknown as { timeoutMs: number }).timeoutMs).toBe(25000);
      await expect(
        client.auth.login({ email: 'test@vyonex.test.local', password: 'Password@123' }),
      ).rejects.toMatchObject({
        status: 408,
        code: 'REQUEST_TIMEOUT',
      });
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('NEW-01: enforces screen focus and AppState pauses in HomeScreen and VideoFeedCard', () => {
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/HomeScreen.tsx'),
      'utf8',
    );
    const cardSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/components/VideoFeedCard.tsx'),
      'utf8',
    );

    expect(homeSource).toContain('useIsFocused');
    expect(homeSource).toContain("AppState.addEventListener('change'");
    expect(homeSource).toMatch(
      /isActive=\{\s*isScreenFocused\s*&&\s*isAppActive[\s\S]*?item\.id === activeVideoId/,
    );

    expect(cardSource).toContain('videoRef.current?.pauseAsync()');
    expect(cardSource).toContain('dubbedSoundRef.current?.pauseAsync()');
    expect(cardSource).toContain('playerRef.current?.unloadAsync()');
    expect(cardSource).toContain('setFullScreenOpen(false)');
  });

  it('NEW-03: hides server URLs, IPs, and Configure toggles from ordinary user and admin login screens', () => {
    const userLoginSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/LoginScreen.tsx'),
      'utf8',
    );
    const adminLoginSource = fs.readFileSync(
      path.resolve(process.cwd(), '../apps/admin-mobile/src/screens/AdminLoginScreen.tsx'.replace('../apps/', '../')),
      'utf8',
    );

    for (const src of [userLoginSource, adminLoginSource]) {
      expect(src).not.toContain('Server URL');
      expect(src).not.toContain('getRuntimeApiBaseUrl');
      expect(src).not.toContain('getAdminRuntimeApiBaseUrl');
      expect(src).not.toContain('Backend Server URL');
    }
  });

  it('NEW-10: routes all AdminDashboardScreen shortcuts to valid 4-tab nested destinations without stale Subs route', () => {
    expect(ADMIN_DASHBOARD_SHORTCUTS.map((s) => s.label)).toEqual([
      'Approvals',
      'Users',
      'Sponsors',
      'Billing',
    ]);

    for (const sc of ADMIN_DASHBOARD_SHORTCUTS) {
      expect((ADMIN_PRIMARY_TABS as readonly string[]).includes(sc.tab)).toBe(true);
      if (sc.tab === 'Moderation') {
        expect((ADMIN_MODERATION_SCREENS as readonly string[]).includes(sc.screen!)).toBe(true);
      } else if (sc.tab === 'More') {
        expect((ADMIN_MORE_SCREENS as readonly string[]).includes(sc.screen!)).toBe(true);
      } else {
        expect(sc.screen).toBeUndefined();
      }
    }

    const dashSource = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-mobile/src/screens/AdminDashboardScreen.tsx'),
      'utf8',
    );
    expect(dashSource).toContain('ADMIN_DASHBOARD_SHORTCUTS');
    expect(dashSource).not.toContain("tab: 'Subs'");

    // Batch 2 notification routing stays intact
    expect(resolveAdminNotificationRoute({ entityType: 'SUBSCRIPTION' })).toEqual({
      tab: 'More',
      screen: 'Billing',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'VIDEO' })).toEqual({
      tab: 'Moderation',
      screen: 'Approvals',
    });
  });
});
