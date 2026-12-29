import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { VYONEX_BRAND } from '../../../packages/design-tokens/src';
import { resolveAnalyticsPeriod } from '../src/modules/admin/adminAnalytics.service';
import {
  ADMIN_DASHBOARD_SHORTCUTS,
  ADMIN_PRIMARY_TABS,
} from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 13 Phase C: FIC VYONEX Branding, Asset Integrity & Analytics Period Validation (Unit)', () => {
  it('NEW-07 & NEW-08: updates visible brand to FIC VYONEX while preserving tagline, package IDs, and deep-link schemes', () => {
    expect(VYONEX_BRAND.name).toBe('FIC VYONEX');
    expect(VYONEX_BRAND.tagline).toBe('Where Ideas Meet Opportunities.');

    const userAppJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), '../user-mobile/app.json'), 'utf8'),
    );
    expect(userAppJson.expo.name).toBe('FIC VYONEX');
    expect(userAppJson.expo.scheme).toBe('vyonex');
    expect(userAppJson.expo.ios.bundleIdentifier).toBe('com.vyonex.user');
    expect(userAppJson.expo.android.package).toBe('com.vyonex.user');
    expect(fs.existsSync(path.resolve(process.cwd(), '../user-mobile/assets/icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../user-mobile/assets/adaptive-icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../user-mobile/assets/splash-icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../user-mobile/assets/brand-logo.png'))).toBe(true);

    const adminAppJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), '../admin-mobile/app.json'), 'utf8'),
    );
    expect(adminAppJson.expo.name).toBe('FIC VYONEX Admin');
    expect(adminAppJson.expo.scheme).toBe('vyonex-admin');
    expect(adminAppJson.expo.ios.bundleIdentifier).toBe('com.vyonex.admin');
    expect(adminAppJson.expo.android.package).toBe('com.vyonex.admin');
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-mobile/assets/icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-mobile/assets/adaptive-icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-mobile/assets/splash-icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-mobile/assets/brand-logo.png'))).toBe(true);

    const adminHtml = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-web/index.html'),
      'utf8',
    );
    expect(adminHtml).toContain('<title>FIC VYONEX Super Admin – Control Centre</title>');
    expect(adminHtml).toContain('href="/favicon.png"');
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-web/public/favicon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), '../admin-web/src/assets/fic-vyonex-logo.png'))).toBe(true);

    const emailSvcSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/common/email/email.service.ts'),
      'utf8',
    );
    expect(emailSvcSrc).toContain('Verify your FIC VYONEX account email');
    expect(emailSvcSrc).toContain('vyonex://verify-email?token=');
  });

  it('NEW-09: preserves 4-tab admin navigation and dashboard shortcuts alongside visual analytics UI', () => {
    expect([...ADMIN_PRIMARY_TABS]).toEqual(['Dashboard', 'Users', 'Moderation', 'More']);
    expect(ADMIN_DASHBOARD_SHORTCUTS.map((s) => s.label)).toEqual([
      'Approvals',
      'Users',
      'Sponsors',
      'Billing',
    ]);

    const adminDashSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-mobile/src/screens/AdminDashboardScreen.tsx'),
      'utf8',
    );
    expect(adminDashSrc).toContain('FIC VYONEX Analytics');
    expect(adminDashSrc).toContain('CompactTrendBars');
    expect(adminDashSrc).toContain('SegmentedMixBar');

    const webDashSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-web/src/pages/DashboardPage.tsx'),
      'utf8',
    );
    expect(webDashSrc).toContain('FIC VYONEX Executive Analytics');
    expect(webDashSrc).toContain('TrendLineChart');
    expect(webDashSrc).toContain('GroupedBarChart');
    expect(webDashSrc).toContain('PipelineDonut');
  });

  it('NEW-09: resolves Today, 7d, 30d, 90d, and Custom date windows and rejects invalid ranges', () => {
    const fixedNow = new Date('2026-12-29T10:15:00.000Z');

    const today = resolveAnalyticsPeriod({ range: 'today' }, fixedNow);
    expect(today.granularity).toBe('hour');
    expect(today.buckets.length).toBe(11); // 00:00..10:00 UTC

    const d7 = resolveAnalyticsPeriod({ range: '7d' }, fixedNow);
    expect(d7.granularity).toBe('day');
    expect(d7.buckets.length).toBe(7);

    const d30 = resolveAnalyticsPeriod({ range: '30d' }, fixedNow);
    expect(d30.granularity).toBe('day');
    expect(d30.buckets.length).toBe(30);

    const d90 = resolveAnalyticsPeriod({ range: '90d' }, fixedNow);
    expect(d90.granularity).toBe('week');
    expect(d90.buckets.length).toBeGreaterThanOrEqual(12);

    const custom = resolveAnalyticsPeriod(
      { range: 'custom', startDate: '2026-12-01', endDate: '2026-12-10' },
      fixedNow,
    );
    expect(custom.granularity).toBe('day');
    expect(custom.buckets.length).toBe(10);

    expect(() =>
      resolveAnalyticsPeriod({ range: 'custom', startDate: '2026-12-15', endDate: '2026-12-10' }),
    ).toThrow(/earlier than startDate/);
    expect(() => resolveAnalyticsPeriod({ range: 'custom' })).toThrow(/required/);
  });
});
