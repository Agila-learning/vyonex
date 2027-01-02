import { describe, expect, it } from 'vitest';
import {
  registerPushDeviceSchema,
  updateNotificationPreferencesSchema,
} from '@vyonex/validation';
import {
  buildFcmMulticastPayload,
  chunkArray,
  FCM_MULTICAST_MAX_BATCH,
  isIncompatibleFcmToken,
} from '../src/modules/notifications/fcmPushProvider';
import { resolveUserNotificationRoute } from '../../user-mobile/src/lib/notificationRouting';
import { resolveAdminNotificationRoute } from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 17C.2 Push Notification Unit Verification', () => {
  describe('Validation & provider token format isolation', () => {
    it('accepts valid native FCM tokens and rejects Expo or raw 64-char APNs hex tokens for FCM', () => {
      const fcmOk = registerPushDeviceSchema.safeParse({
        token: 'fM9-abcDEF123456:APA91bG_valid_native_fcm_registration_token_sample',
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
      expect(fcmOk.success).toBe(true);

      const expoOnFcm = registerPushDeviceSchema.safeParse({
        token: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
      expect(expoOnFcm.success).toBe(false);

      const apnsHexOnFcm = registerPushDeviceSchema.safeParse({
        token: 'a'.repeat(64),
        platform: 'IOS',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
      expect(apnsHexOnFcm.success).toBe(false);

      const nonExpoOnExpo = registerPushDeviceSchema.safeParse({
        token: 'fM9-abcDEF123456:APA91bG_valid_native_fcm_token',
        platform: 'IOS',
        appTarget: 'ADMIN_MOBILE',
        provider: 'EXPO',
      });
      expect(nonExpoOnExpo.success).toBe(false);

      const expoOnExpo = registerPushDeviceSchema.safeParse({
        token: 'ExpoPushToken[abc123XYZ]',
        platform: 'IOS',
        appTarget: 'USER_MOBILE',
        provider: 'EXPO',
      });
      expect(expoOnExpo.success).toBe(true);
    });

    it('validates hideLockScreenPreviews notification preference flag', () => {
      expect(updateNotificationPreferencesSchema.safeParse({ hideLockScreenPreviews: true }).success).toBe(
        true,
      );
      expect(updateNotificationPreferencesSchema.safeParse({ hideLockScreenPreviews: 'yes' }).success).toBe(
        false,
      );
    });
  });

  describe('FCM Multicast Batching & APNs/Android Payload Structure', () => {
    it('chunks tokens cleanly by FCM 500-token limit', () => {
      expect(FCM_MULTICAST_MAX_BATCH).toBe(500);
      const tokens = Array.from({ length: 1003 }, (_, idx) => `fcm_tok_${idx}`);
      const chunks = chunkArray(tokens);
      expect(chunks.length).toBe(3);
      expect(chunks[0]?.length).toBe(500);
      expect(chunks[1]?.length).toBe(500);
      expect(chunks[2]?.length).toBe(3);
    });

    it('detects incompatible FCM token formats reliably', () => {
      expect(isIncompatibleFcmToken('')).toBe(true);
      expect(isIncompatibleFcmToken('ExponentPushToken[abc]')).toBe(true);
      expect(isIncompatibleFcmToken('ExpoPushToken[abc]')).toBe(true);
      expect(isIncompatibleFcmToken('0123456789abcdef'.repeat(4))).toBe(true);
      expect(
        isIncompatibleFcmToken('dG8k_9zQ7-APA91bHk_sample_valid_firebase_fcm_token_string_123'),
      ).toBe(false);
    });

    it('builds high-priority Android vyonex_default and iOS APNs alert multicast payloads', () => {
      const longTitle = 'T'.repeat(160);
      const longBody = 'B'.repeat(300);
      const payload = buildFcmMulticastPayload(
        ['tok_1', 'tok_2'],
        { title: longTitle, message: longBody },
        { notificationId: 'n_1', type: 'NEW_DIRECT_MESSAGE', entityType: 'CONVERSATION', entityId: 'c_1' },
      );

      expect(payload.tokens).toEqual(['tok_1', 'tok_2']);
      expect(payload.notification?.title).toHaveLength(120);
      expect(payload.notification?.body).toHaveLength(240);
      expect(payload.android?.priority).toBe('high');
      expect(payload.android?.notification?.channelId).toBe('vyonex_default');
      expect(payload.android?.notification?.sound).toBe('default');
      expect(payload.apns?.headers?.['apns-priority']).toBe('10');
      expect(payload.apns?.headers?.['apns-push-type']).toBe('alert');
      expect(payload.apns?.payload?.aps?.alert).toEqual({
        title: 'T'.repeat(120),
        body: 'B'.repeat(240),
      });
      expect(payload.apns?.payload?.aps?.sound).toBe('default');
      expect(payload.apns?.payload?.aps?.badge).toBe(1);
      expect(payload.data?.notificationId).toBe('n_1');
    });
  });

  describe('User Mobile Notification Deep-Link Routing', () => {
    it('routes rewards, referral, subscription, story, role verification, and networking notifications accurately', () => {
      expect(resolveUserNotificationRoute({ entityType: 'REWARD_WALLET' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'REWARD_REDEMPTION' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'REWARD_COUPON' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'REWARD_ACHIEVEMENT' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'REWARD_EXPERIENCE' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'REFERRAL' })).toEqual({
        screen: 'RewardsHub',
      });
      expect(
        resolveUserNotificationRoute({ entityType: 'SCRATCH_CARD', entityId: 'sc_99' }),
      ).toEqual({ screen: 'RewardsHub', params: { focusScratchCardId: 'sc_99' } });
      expect(resolveUserNotificationRoute({ entityType: 'SUBSCRIPTION_PAYMENT' })).toEqual({
        screen: 'SubscriptionHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'SUBSCRIPTION_MANDATE' })).toEqual({
        screen: 'SubscriptionHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'SUBSCRIPTION_REFUND' })).toEqual({
        screen: 'SubscriptionHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'SUBSCRIPTION_INVOICE' })).toEqual({
        screen: 'SubscriptionHub',
      });
      expect(resolveUserNotificationRoute({ entityType: 'STORY', entityId: 'st_1' })).toEqual({
        screen: 'Tabs',
      });
      expect(resolveUserNotificationRoute({ entityType: 'ROLE_VERIFICATION' })).toEqual({
        screen: 'RoleVerification',
        params: {},
      });
      expect(resolveUserNotificationRoute({ entityType: 'JOB', entityId: 'job_12' })).toEqual({
        screen: 'JobDetails',
        params: { jobId: 'job_12' },
      });
      expect(resolveUserNotificationRoute({ entityType: 'CONVERSATION', entityId: 'conv_7' })).toEqual({
        screen: 'Chat',
        params: { conversationId: 'conv_7' },
      });
      expect(resolveUserNotificationRoute({ entityType: 'UNKNOWN_X', notificationId: 'n_1' })).toEqual({
        screen: 'Notifications',
      });
      expect(resolveUserNotificationRoute(null)).toBeNull();
      expect(resolveUserNotificationRoute({})).toBeNull();
    });
  });

  describe('Admin Mobile Notification Deep-Link Routing', () => {
    it('routes rewards, job, post, story, role verification, and fallback alerts cleanly into Admin hubs', () => {
      expect(resolveAdminNotificationRoute({ entityType: 'REWARD_REDEMPTION' })).toEqual({
        tab: 'More',
        screen: 'Rewards',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'SCRATCH_CARD' })).toEqual({
        tab: 'More',
        screen: 'Rewards',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'REFERRAL' })).toEqual({
        tab: 'More',
        screen: 'Rewards',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'JOB_APPLICATION' })).toEqual({
        tab: 'Moderation',
        screen: 'Projects',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'POST' })).toEqual({
        tab: 'Moderation',
        screen: 'Approvals',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'STORY' })).toEqual({
        tab: 'Moderation',
        screen: 'Approvals',
      });
      expect(resolveAdminNotificationRoute({ entityType: 'ROLE_VERIFICATION' })).toEqual({
        tab: 'Users',
      });
      expect(resolveAdminNotificationRoute({ type: 'POST_ADMIN_ACTION' })).toEqual({
        tab: 'Moderation',
        screen: 'Approvals',
      });
      expect(resolveAdminNotificationRoute({ type: 'JOB_ADMIN_ACTION' })).toEqual({
        tab: 'Moderation',
        screen: 'Projects',
      });
      expect(resolveAdminNotificationRoute({ type: 'CUSTOM_SYSTEM_NOTE' })).toEqual({
        tab: 'More',
        screen: 'Alerts',
      });
      expect(resolveAdminNotificationRoute(undefined)).toBeNull();
    });
  });
});
