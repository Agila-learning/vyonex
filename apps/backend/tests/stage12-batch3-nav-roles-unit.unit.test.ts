import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  PROJECT_PARTICIPATION_ROLES,
  ROLE_METADATA,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import {
  ADMIN_MODERATION_SCREENS,
  ADMIN_MORE_SCREENS,
  ADMIN_PRIMARY_TABS,
  resolveAdminNotificationRoute,
} from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 12 Batch 3: Admin 4-Tab Navigation & Role Clarity (Unit)', () => {
  it('consolidates admin-mobile into exactly 4 primary bottom tabs and keeps all 13 modules uniquely accessible', () => {
    expect(ADMIN_PRIMARY_TABS).toEqual(['Dashboard', 'Users', 'Moderation', 'More']);
    expect(ADMIN_MODERATION_SCREENS).toEqual(['Approvals', 'Projects', 'Sponsors', 'Messages']);
    expect(ADMIN_MORE_SCREENS).toEqual([
      'Billing',
      'Translate',
      'Rewards',
      'Leads',
      'Platform',
      'Alerts',
      'Settings',
    ]);

    const combinedModules = [
      'Dashboard',
      'Users',
      ...ADMIN_MODERATION_SCREENS,
      ...ADMIN_MORE_SCREENS,
    ];
    expect(combinedModules).toHaveLength(13);
    expect(new Set(combinedModules).size).toBe(13);

    // Verify Admin App.tsx renders strictly the 4 Tab.Screen entries
    const adminAppSource = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-mobile/src/App.tsx'),
      'utf8',
    );
    const tabScreenMatches = adminAppSource.match(/<Tab\.Screen\s+name="/g) ?? [];
    expect(tabScreenMatches).toHaveLength(4);
    for (const tabName of ADMIN_PRIMARY_TABS) {
      expect(adminAppSource).toContain(`<Tab.Screen\n          name="${tabName}"`);
    }
  });

  it('preserves Batch 2 notification routing across Moderation hub and More menu sub-screens', () => {
    expect(resolveAdminNotificationRoute({ entityType: 'CAMPAIGN' })).toEqual({
      tab: 'Moderation',
      screen: 'Sponsors',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'SUBSCRIPTION' })).toEqual({
      tab: 'More',
      screen: 'Billing',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'VIDEO_TRANSLATION' })).toEqual({
      tab: 'More',
      screen: 'Translate',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'REWARD' })).toEqual({
      tab: 'More',
      screen: 'Rewards',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'LEAD' })).toEqual({
      tab: 'More',
      screen: 'Leads',
    });
  });

  it('defines clear non-overlapping user role labels, excludes SUPER_ADMIN, and separates project participation roles', () => {
    expect(USER_ASSIGNABLE_ROLES).toHaveLength(10);
    expect(USER_ASSIGNABLE_ROLES).not.toContain(ACCOUNT_ROLES.SUPER_ADMIN);
    expect(ROLE_METADATA[ACCOUNT_ROLES.SUPER_ADMIN].isAdmin).toBe(true);

    const labels = USER_ASSIGNABLE_ROLES.map((r) => ROLE_METADATA[r].label);
    expect(new Set(labels).size).toBe(USER_ASSIGNABLE_ROLES.length);
    for (const roleKey of USER_ASSIGNABLE_ROLES) {
      const meta = ROLE_METADATA[roleKey];
      expect(meta.isAdmin).toBe(false);
      expect(meta.label.trim().length).toBeGreaterThan(2);
      expect(meta.description.trim().length).toBeGreaterThan(10);
    }

    // Specific disambiguated labels
    expect(ROLE_METADATA.INFLUENCER.label).toBe('Influencer');
    expect(ROLE_METADATA.SPONSOR.label).toBe('Sponsor');
    expect(ROLE_METADATA.CONTENT_CREATOR.label).toBe('Content Creator');
    expect(ROLE_METADATA.BRAND_ADVERTISER.label).toBe('Brand Advertiser');

    // Project participation roles stay distinct from account-level roles
    expect(PROJECT_PARTICIPATION_ROLES).toContain('DEVELOPER');
    expect(PROJECT_PARTICIPATION_ROLES).toContain('DESIGNER');
    expect(PROJECT_PARTICIPATION_ROLES).toContain('INVESTOR');
    expect(PROJECT_PARTICIPATION_ROLES).toContain('CONSULTANT');
    expect(PROJECT_PARTICIPATION_ROLES).toContain('BUSINESS_PARTNER');
    expect(PROJECT_PARTICIPATION_ROLES).not.toContain(ACCOUNT_ROLES.SUPER_ADMIN);
  });
});
