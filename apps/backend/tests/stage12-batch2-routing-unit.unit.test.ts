import { describe, expect, it } from 'vitest';
import {
  parseVerificationDeepLink,
  resolveUserNotificationRoute,
} from '../../user-mobile/src/lib/notificationRouting';
import { resolveAdminNotificationRoute } from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 12 Batch 2: Mobile Notification Tap & Deep Link Parsers (Unit)', () => {
  it('resolves valid user notification payloads to exact destination screens and handles invalid payloads safely', () => {
    expect(
      resolveUserNotificationRoute({
        type: 'NEW_DIRECT_MESSAGE',
        entityType: 'CONVERSATION',
        entityId: '65f001122334455667788990',
      }),
    ).toEqual({
      screen: 'Chat',
      params: { conversationId: '65f001122334455667788990' },
    });

    expect(
      resolveUserNotificationRoute({
        type: 'LEAD_ASSIGNED',
        entityType: 'LEAD',
        entityId: '65f001122334455667788991',
      }),
    ).toEqual({
      screen: 'LeadDetail',
      params: { leadId: '65f001122334455667788991' },
    });

    expect(
      resolveUserNotificationRoute({
        type: 'TRANSLATION_JOB_FAILED',
        entityType: 'VIDEO_TRANSLATION',
        entityId: '65f001122334455667788992',
      }),
    ).toEqual({
      screen: 'VideoTranslationManager',
      params: { videoId: '65f001122334455667788992' },
    });

    // Missing entityId on VIDEO/COMMENT or unknown entity falls back to Notifications
    expect(resolveUserNotificationRoute({ type: 'VIDEO_LIKE', entityType: 'VIDEO' })).toEqual({
      screen: 'Notifications',
    });

    // Invalid / malformed / unrelated payloads return null without throwing
    expect(resolveUserNotificationRoute(null)).toBeNull();
    expect(resolveUserNotificationRoute(undefined)).toBeNull();
    expect(resolveUserNotificationRoute('bad')).toBeNull();
    expect(resolveUserNotificationRoute([])).toBeNull();
    expect(resolveUserNotificationRoute({ unrelated: true })).toBeNull();
  });

  it('resolves valid admin notification payloads to 4-tab nested targets and ignores malformed payloads', () => {
    expect(resolveAdminNotificationRoute({ entityType: 'VIDEO', type: 'ADMIN_ALERT' })).toEqual({
      tab: 'Moderation',
      screen: 'Approvals',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'PROJECT', type: 'ADMIN_ALERT' })).toEqual({
      tab: 'Moderation',
      screen: 'Projects',
    });
    expect(
      resolveAdminNotificationRoute({ entityType: 'MESSAGE_REPORT', type: 'ADMIN_ALERT' }),
    ).toEqual({
      tab: 'Moderation',
      screen: 'Messages',
    });
    expect(resolveAdminNotificationRoute({ entityType: 'USER', type: 'ADMIN_ALERT' })).toEqual({
      tab: 'Users',
    });
    expect(resolveAdminNotificationRoute({ notificationId: 'n_123' })).toEqual({
      tab: 'More',
      screen: 'Alerts',
    });
    expect(resolveAdminNotificationRoute(null)).toBeNull();
    expect(resolveAdminNotificationRoute({ foo: 'bar' })).toBeNull();
  });

  it('parses vyonex:// and https:// email verification deep links strictly', () => {
    const validToken = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
    expect(parseVerificationDeepLink(`vyonex://verify-email?token=${validToken}`)).toBe(
      validToken,
    );
    expect(parseVerificationDeepLink(`https://app.vyonex.com/verify-email?token=${validToken}`)).toBe(
      validToken,
    );

    // Reject invalid schemes, non-verify routes, missing or short tokens
    expect(parseVerificationDeepLink(`javascript://verify-email?token=${validToken}`)).toBeNull();
    expect(parseVerificationDeepLink(`vyonex://reset-password?token=${validToken}`)).toBeNull();
    expect(parseVerificationDeepLink('vyonex://verify-email?token=short')).toBeNull();
    expect(parseVerificationDeepLink('vyonex://verify-email')).toBeNull();
    expect(parseVerificationDeepLink(null)).toBeNull();
  });
});
