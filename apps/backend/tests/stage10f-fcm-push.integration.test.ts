import http from 'http';
import bcrypt from 'bcryptjs';
import type { MulticastMessage } from 'firebase-admin/messaging';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import { FcmPushProvider, setPushProviderOverride } from '../src/modules/notifications/fcmPushProvider';
import { notificationService } from '../src/modules/notifications/notification.service';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

describe('VYONEX Stage 10F: Firebase Cloud Messaging (FCM) Device Tokens, Retry & Cleanup (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    resetEnvCache();

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
          serverApiUrl = `${serverUrl}/api/v1`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    setPushProviderOverride(null);
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    setPushProviderOverride(null);
    const collections = Object.values(mongoose.connection.collections);
    for (const col of collections) {
      await col.deleteMany({});
    }
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
    await ensureDefaultRewardEcosystem();
  });

  it('registers & unregisters user/admin Android FCM tokens, retries transient errors, deactivates expired tokens, and prevents duplicate push', async () => {
    const sentMessages: MulticastMessage[] = [];
    let attempt = 0;

    const testFcmProvider = new FcmPushProvider(async (message) => {
      attempt += 1;
      sentMessages.push(message);

      if (attempt === 1) {
        return {
          successCount: 0,
          failureCount: message.tokens.length,
          responses: message.tokens.map((tok) =>
            tok === 'expired-fcm-token-12345'
              ? {
                  success: false,
                  error: { code: 'messaging/registration-token-not-registered', message: 'Expired' },
                }
              : {
                  success: false,
                  error: { code: 'messaging/server-unavailable', message: 'Retry me' },
                },
          ),
        } as Awaited<ReturnType<FcmPushProvider['sendPush']>> & never;
      }

      return {
        successCount: message.tokens.length,
        failureCount: 0,
        responses: message.tokens.map((_, i) => ({ success: true, messageId: `msg_${i}` })),
      };
    });
    setPushProviderOverride(testFcmProvider);

    const userClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
      timeoutMs: 30000,
    });
    const reg = await userClient.auth.register({
      fullName: 'Mobile Push User',
      email: 'fcm.user@vyonex.com',
      password: 'Password@123',
      roles: [ACCOUNT_ROLES.FREELANCER],
    });

    await userClient.notifications.registerDevice({
      token: 'valid-fcm-token-android-user-12345',
      platform: 'ANDROID',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
    });
    await userClient.notifications.registerDevice({
      token: 'expired-fcm-token-12345',
      platform: 'ANDROID',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
    });

    // Admin mobile registration
    const adminHash = await bcrypt.hash('AdminPass@123', 10);
    await UserModel.create({
      fullName: 'Push Admin',
      email: 'fcm.admin@vyonex.com',
      passwordHash: adminHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
    });
    const adminClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
      timeoutMs: 30000,
    });
    await adminClient.admin.login({ email: 'fcm.admin@vyonex.com', password: 'AdminPass@123' });
    await adminClient.notifications.registerDevice({
      token: 'valid-fcm-token-android-admin-99999',
      platform: 'ANDROID',
      appTarget: 'ADMIN_MOBILE',
      provider: 'FCM',
    });
    const adminDevices = await adminClient.notifications.listDevices();
    expect(adminDevices.data.some((d) => d.appTarget === 'ADMIN_MOBILE' && d.isActive)).toBe(true);

    // Trigger notification with idempotencyKey -> retry attempt 1 fails expired & retries transient -> attempt 2 succeeds
    await notificationService.notify({
      recipientId: reg.data.user.id,
      type: 'PROPOSAL_ACCEPTED',
      title: 'Proposal Accepted',
      message: 'Your business proposal was accepted.',
      entityType: 'PROJECT',
      entityId: 'proj_123',
      idempotencyKey: 's10f-proj-1',
    });
    await new Promise((r) => setTimeout(r, 400));

    expect(attempt).toBe(2);
    expect(sentMessages[0].android?.notification?.channelId).toBe('vyonex_default');
    expect(sentMessages[1].tokens).toEqual(['valid-fcm-token-android-user-12345']);

    const expiredRow = await DevicePushTokenModel.findOne({ token: 'expired-fcm-token-12345' });
    expect(expiredRow?.isActive).toBe(false);
    expect(expiredRow?.lastErrorCode).toBe('messaging/registration-token-not-registered');

    // Duplicate idempotencyKey must NOT fire another push
    await notificationService.notify({
      recipientId: reg.data.user.id,
      type: 'PROPOSAL_ACCEPTED',
      title: 'Proposal Accepted',
      message: 'Your business proposal was accepted.',
      idempotencyKey: 's10f-proj-1',
    });
    await new Promise((r) => setTimeout(r, 150));
    expect(attempt).toBe(2);

    // Respect opt-out preference
    await userClient.notifications.updatePreferences({ projectUpdates: false });
    await notificationService.notify({
      recipientId: reg.data.user.id,
      type: 'TASK_ASSIGNED',
      title: 'New Task',
      message: 'Assigned task',
      idempotencyKey: 's10f-muted-task',
    });
    await new Promise((r) => setTimeout(r, 150));
    expect(attempt).toBe(2);

    // Unregister cleanly
    const unreg = await userClient.notifications.unregisterDevice(
      'valid-fcm-token-android-user-12345',
    );
    expect(unreg.data.unregistered).toBe(true);
    const activeAfter = await DevicePushTokenModel.countDocuments({
      userId: reg.data.user.id,
      isActive: true,
    });
    expect(activeAfter).toBe(0);
  });
});
