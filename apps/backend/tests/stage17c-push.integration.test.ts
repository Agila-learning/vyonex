import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import {
  FcmPushProvider,
  setPushProviderOverride,
} from '../src/modules/notifications/fcmPushProvider';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { notificationService } from '../src/modules/notifications/notification.service';
import { PushDispatchLogModel } from '../src/modules/notifications/pushDispatchLog.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { roleService } from '../src/modules/roles/role.service';
import { UserModel } from '../src/modules/users/user.model';
import { privacyService } from '../src/modules/users/privacy.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';
import type { BatchResponse, MulticastMessage } from 'firebase-admin/messaging';

const RUN_TAG = `s17c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

class StubFcmPushProvider extends FcmPushProvider {
  public readonly capturedPayloads: MulticastMessage[] = [];
  private readonly responder: (msg: MulticastMessage, callIndex: number) => BatchResponse;

  constructor(responder: (msg: MulticastMessage, callIndex: number) => BatchResponse) {
    super();
    this.responder = responder;
  }

  protected override async sendMulticast(message: MulticastMessage): Promise<BatchResponse> {
    this.capturedPayloads.push(message);
    return this.responder(message, this.capturedPayloads.length);
  }
}

async function waitForCondition(check: () => Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Timed out waiting for async push dispatch condition');
}

describe.sequential('Stage 17C.2 Push Notification Hardening Integration Tests (vyonex_test)', () => {
  const app = createApp();
  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdIdStrs: string[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function createSyntheticUser(label: string) {
    assertSafetyPreconditions();
    const email = `s17c.${label}.${RUN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage17C ${label}`,
        email,
        password: 'StrongPassword#2026',
        preferredLanguage: 'English',
        roles: ['COMPANY_OWNER'],
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    createdUserIds.push(new mongoose.Types.ObjectId(userId));
    createdIdStrs.push(userId);
    return {
      userId,
      email,
      accessToken: res.body.data.tokens.accessToken as string,
      refreshToken: res.body.data.tokens.refreshToken as string,
    };
  }

  async function createSyntheticSuperAdmin(label: string) {
    assertSafetyPreconditions();
    await roleService.ensureDefaultRolesAndPermissions();

    const email = `s17c.admin.${label}.${RUN_TAG}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('AdminPass#2026!', 10);
    const adminDoc = await UserModel.create({
      fullName: `Stage17C Admin ${label}`,
      email,
      passwordHash,
      roles: ['SUPER_ADMIN'],
      activeRole: 'SUPER_ADMIN',
      scope: 'ADMIN',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      adminMfaEnabled: true,
      onboardingCompleted: true,
    });
    createdUserIds.push(adminDoc._id);
    createdIdStrs.push(adminDoc._id.toString());

    const accessToken = jwt.sign(
      {
        sub: adminDoc._id.toString(),
        email: adminDoc.email,
        scope: 'ADMIN',
        roles: adminDoc.roles,
        activeRole: 'SUPER_ADMIN',
        type: 'access',
        mfaVerified: true,
      },
      getEnv().JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    return { adminId: adminDoc._id.toString(), accessToken };
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertSafetyPreconditions();
  });

  afterEach(() => {
    setPushProviderOverride(null);
  });

  afterAll(async () => {
    setPushProviderOverride(null);
    vi.restoreAllMocks();
    try {
      if (createdUserIds.length > 0) {
        await PushDispatchLogModel.deleteMany({ recipientId: { $in: createdUserIds } });
        await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
        await DevicePushTokenModel.deleteMany({ userId: { $in: createdUserIds } });
        await UserPresenceModel.deleteMany({ userId: { $in: createdUserIds } });
        await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
        await ProfileModel.deleteMany({ userId: { $in: createdUserIds } });
        await RewardWalletModel.deleteMany({ userId: { $in: createdUserIds } });
        await AdminAuditLogModel.deleteMany({ targetId: { $in: createdIdStrs } });
        await UserModel.deleteMany({ _id: { $in: createdUserIds } });
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. validates provider token formats, supports re-registration recovery, and keeps raw tokens out of push-status API', async () => {
    const user = await createSyntheticUser('format-recover');

    // Reject Expo token under FCM provider
    const badExpo = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        token: `ExponentPushToken[bad_${RUN_TAG}]`,
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
    expect(badExpo.status).toBe(400);

    // Reject raw 64-char APNs hex token under FCM provider
    const badApns = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        token: 'f'.repeat(64),
        platform: 'IOS',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
    expect(badApns.status).toBe(400);

    // Register native FCM token
    const validToken = `fcm_native_${RUN_TAG}_tok_alpha:APA91bExampleToken0001`;
    const reg1 = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        token: validToken,
        platform: 'IOS',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
        deviceName: 'iPhone Synthetic',
      });
    expect(reg1.status).toBe(201);
    expect(reg1.body.data.registered).toBe(true);

    // Mark deactivated then re-register same token (simulating token recovery / user swap)
    await DevicePushTokenModel.updateOne(
      { token: validToken },
      { $set: { isActive: false, failureCount: 3, lastErrorCode: 'USER_LOGOUT' } },
    );

    const reg2 = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        token: validToken,
        platform: 'IOS',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
    expect(reg2.status).toBe(201);

    const tokenDoc = await DevicePushTokenModel.findOne({ token: validToken }).lean();
    expect(tokenDoc?.isActive).toBe(true);
    expect(tokenDoc?.failureCount).toBe(0);
    expect(tokenDoc?.lastErrorCode).toBeUndefined();

    // Push status returns safe summary without leaking raw FCM token strings
    const statusRes = await request(app)
      .get('/api/v1/notifications/push-status')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.activeDeviceCount).toBe(1);
    expect(statusRes.body.data.devices).toHaveLength(1);
    expect(JSON.stringify(statusRes.body.data)).not.toContain(validToken);
  });

  it('2. splits >500 tokens across FCM multicast batches, handles partial failures, retries transient errors, and deactivates incompatible/invalid tokens', async () => {
    const user = await createSyntheticUser('batch-retry');
    const objUserId = new mongoose.Types.ObjectId(user.userId);

    // Seed 501 valid FCM tokens + 1 legacy incompatible Expo token marked under FCM
    const bulkTokens = Array.from({ length: 501 }, (_, idx) => ({
      userId: objUserId,
      token: `fcm_bulk_${RUN_TAG}_${idx}:APA91bBatchTok_${idx}`,
      platform: 'ANDROID' as const,
      appTarget: 'USER_MOBILE' as const,
      provider: 'FCM' as const,
      isActive: true,
      lastSeenAt: new Date(),
      failureCount: 0,
    }));
    const legacyIncompatible = `ExponentPushToken[legacy_${RUN_TAG}]`;
    bulkTokens.push({
      userId: objUserId,
      token: legacyIncompatible,
      platform: 'ANDROID' as const,
      appTarget: 'USER_MOBILE' as const,
      provider: 'FCM' as const,
      isActive: true,
      lastSeenAt: new Date(),
      failureCount: 0,
    });
    await DevicePushTokenModel.insertMany(bulkTokens);

    // First token in batch 1 fails permanently; second token fails transiently then succeeds on retry
    const permBadTok = bulkTokens[0]!.token;
    const transientTok = bulkTokens[1]!.token;

    const stubProvider = new StubFcmPushProvider((msg) => ({
      successCount: msg.tokens.filter((t) => t !== permBadTok && (t !== transientTok || msg.tokens.length < 10)).length,
      failureCount: msg.tokens.filter((t) => t === permBadTok || (t === transientTok && msg.tokens.length >= 10)).length,
      responses: msg.tokens.map((t) => {
        if (t === permBadTok) {
          return {
            success: false,
            error: {
              code: 'messaging/registration-token-not-registered',
              message: 'Not registered',
              toJSON: () => ({}),
            },
          };
        }
        if (t === transientTok && msg.tokens.length === 500) {
          return {
            success: false,
            error: {
              code: 'messaging/internal-error',
              message: 'Transient failure',
              toJSON: () => ({}),
            },
          };
        }
        return { success: true, messageId: `msg_${t.slice(-6)}` };
      }),
    }));
    setPushProviderOverride(stubProvider);

    const idemKey = `s17c-batch-${RUN_TAG}`;
    await notificationService.notify({
      recipientId: user.userId,
      type: 'REWARD_POINTS_EARNED',
      title: 'Batch Reward Check',
      message: 'Secret reward text must not appear in pushDispatchLogs.',
      entityType: 'REWARD_WALLET',
      idempotencyKey: idemKey,
    });

    await waitForCondition(async () => {
      const logCount = await PushDispatchLogModel.countDocuments({
        recipientId: objUserId,
        idempotencyKey: idemKey,
      });
      return logCount === 1;
    });

    // Duplicate idempotencyKey dispatch is ignored cleanly
    await notificationService.notify({
      recipientId: user.userId,
      type: 'REWARD_POINTS_EARNED',
      title: 'Batch Reward Check',
      message: 'Duplicate idempotency event.',
      entityType: 'REWARD_WALLET',
      idempotencyKey: idemKey,
    });
    expect(
      await PushDispatchLogModel.countDocuments({ recipientId: objUserId, idempotencyKey: idemKey }),
    ).toBe(1);

    // Expect 3 multicast calls: chunk1 (500), chunk1 retry (1 transient token), chunk2 (1 remaining token)
    expect(stubProvider.capturedPayloads).toHaveLength(3);
    expect(stubProvider.capturedPayloads[0]!.tokens).toHaveLength(500);
    expect(stubProvider.capturedPayloads[1]!.tokens).toEqual([transientTok]);
    expect(stubProvider.capturedPayloads[2]!.tokens).toHaveLength(1);
    expect(stubProvider.capturedPayloads[0]!.android?.notification?.channelId).toBe('vyonex_default');
    expect(stubProvider.capturedPayloads[0]!.apns?.headers?.['apns-priority']).toBe('10');

    // Legacy incompatible Expo token + permanent unregistered token are both deactivated
    const legacyDoc = await DevicePushTokenModel.findOne({ token: legacyIncompatible }).lean();
    expect(legacyDoc?.isActive).toBe(false);
    expect(legacyDoc?.lastErrorCode).toBe('INCOMPATIBLE_TOKEN_FORMAT');

    const permBadDoc = await DevicePushTokenModel.findOne({ token: permBadTok }).lean();
    expect(permBadDoc?.isActive).toBe(false);
    expect(permBadDoc?.lastErrorCode).toBe('messaging/registration-token-not-registered');

    // Transient token recovered to active with failureCount 0
    const transientDoc = await DevicePushTokenModel.findOne({ token: transientTok }).lean();
    expect(transientDoc?.isActive).toBe(true);
    expect(transientDoc?.failureCount).toBe(0);

    const logDoc = await PushDispatchLogModel.findOne({
      recipientId: objUserId,
      idempotencyKey: idemKey,
    }).lean();
    expect(logDoc?.targetedCount).toBe(502);
    expect(logDoc?.sentCount).toBe(500);
    expect(logDoc?.failureCount).toBe(2);
    expect(logDoc?.deactivatedCount).toBe(2);
    expect(JSON.stringify(logDoc)).not.toContain('Secret reward text');
  });

  it('3. enforces single-device logout, logout-all, admin suspension, and DPDP deletion push-token revocation', async () => {
    const admin = await createSyntheticSuperAdmin('revoke');

    // A) Single-device logout + logout-all
    const userA = await createSyntheticUser('logout-rev');
    const tokA1 = `fcm_${RUN_TAG}_A1:APA91bDeviceOne`;
    const tokA2 = `fcm_${RUN_TAG}_A2:APA91bDeviceTwo`;
    await DevicePushTokenModel.create([
      { userId: userA.userId, token: tokA1, platform: 'ANDROID', appTarget: 'USER_MOBILE', provider: 'FCM', isActive: true },
      { userId: userA.userId, token: tokA2, platform: 'IOS', appTarget: 'USER_MOBILE', provider: 'FCM', isActive: true },
    ]);

    const logoutSingle = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ pushToken: tokA1 });
    expect(logoutSingle.status).toBe(200);
    expect((await DevicePushTokenModel.findOne({ token: tokA1 }).lean())?.isActive).toBe(false);
    expect((await DevicePushTokenModel.findOne({ token: tokA2 }).lean())?.isActive).toBe(true);

    const loginAgain = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: userA.email, password: 'StrongPassword#2026' });
    expect(loginAgain.status).toBe(200);

    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${loginAgain.body.data.tokens.accessToken}`);
    expect(logoutAllRes.status).toBe(200);
    const docA2AfterAll = await DevicePushTokenModel.findOne({ token: tokA2 }).lean();
    expect(docA2AfterAll?.isActive).toBe(false);
    expect(docA2AfterAll?.lastErrorCode).toBe('LOGOUT_ALL_DEVICES');

    // B) Admin SUSPENDED status immediately deactivates push tokens and suppresses dispatches
    const userB = await createSyntheticUser('admin-suspend');
    const tokB = `fcm_${RUN_TAG}_B:APA91bAdminSuspend`;
    await DevicePushTokenModel.create({
      userId: userB.userId,
      token: tokB,
      platform: 'ANDROID',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
      isActive: true,
    });

    const suspendRes = await request(app)
      .patch(`/api/v1/admin/users/${userB.userId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'SUSPENDED', reason: 'Stage 17C.2 test suspension' });
    expect(suspendRes.status).toBe(200);
    const tokBDoc = await DevicePushTokenModel.findOne({ token: tokB }).lean();
    expect(tokBDoc?.isActive).toBe(false);
    expect(tokBDoc?.lastErrorCode).toBe('ADMIN_SUSPENDED');

    // C) DPDP self-deletion + scheduled anonymization deactivate active tokens
    const userC = await createSyntheticUser('dpdp-del');
    const tokC = `fcm_${RUN_TAG}_C:APA91bDpdpDelete`;
    await DevicePushTokenModel.create({
      userId: userC.userId,
      token: tokC,
      platform: 'IOS',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
      isActive: true,
    });

    const delRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${userC.accessToken}`)
      .send({ reason: 'Stage 17C.2 deletion push cleanup test' });
    expect(delRes.status).toBe(200);
    const tokCDoc = await DevicePushTokenModel.findOne({ token: tokC }).lean();
    expect(tokCDoc?.isActive).toBe(false);
    expect(tokCDoc?.lastErrorCode).toBe('ACCOUNT_DELETION_REQUESTED');

    // Even if a stale token somehow became active before cron runs, processDueAccountDeletions revokes it
    await DevicePushTokenModel.updateOne({ token: tokC }, { $set: { isActive: true } });
    await UserModel.updateOne(
      { _id: userC.userId },
      { $set: { deletionScheduledAt: new Date(Date.now() - 1000) } },
    );
    await privacyService.processDueAccountDeletions(10);
    const tokCAfterAnon = await DevicePushTokenModel.findOne({ token: tokC }).lean();
    expect(tokCAfterAnon?.isActive).toBe(false);
    expect(tokCAfterAnon?.lastErrorCode).toBe('DPDP_ANONYMIZED');
  });

  it('4. enforces DND suppression with mandatory exceptions and hideLockScreenPreviews privacy masking', async () => {
    const user = await createSyntheticUser('dnd-privacy');
    const objUserId = new mongoose.Types.ObjectId(user.userId);
    const tok = `fcm_${RUN_TAG}_DND:APA91bDndAndPrivacy`;
    await DevicePushTokenModel.create({
      userId: objUserId,
      token: tok,
      platform: 'IOS',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
      isActive: true,
    });

    const stubProvider = new StubFcmPushProvider((msg) => ({
      successCount: msg.tokens.length,
      failureCount: 0,
      responses: msg.tokens.map(() => ({ success: true, messageId: 'ok' })),
    }));
    setPushProviderOverride(stubProvider);

    // Enable DND on UserPresenceModel
    await UserPresenceModel.create({
      userId: objUserId,
      availability: 'DO_NOT_DISTURB',
      dndUntil: new Date(Date.now() + 3600_000),
    });

    // Optional social message during DND -> saved in-app, push skipped with DND_ACTIVE
    await notificationService.notify({
      recipientId: user.userId,
      type: 'NEW_DIRECT_MESSAGE',
      title: 'Private DM Title',
      message: 'Confidential message content during DND',
      entityType: 'CONVERSATION',
      entityId: 'conv_dnd_1',
    });

    const dndLog = await PushDispatchLogModel.findOne({
      recipientId: objUserId,
      skippedReason: 'DND_ACTIVE',
    }).lean();
    expect(dndLog).toBeTruthy();
    expect(stubProvider.capturedPayloads).toHaveLength(0);

    // Mandatory payment failure during DND -> NOT silenced
    await notificationService.notify({
      recipientId: user.userId,
      type: 'PAYMENT_FAILED',
      title: 'Payment Failed',
      message: 'Your subscription renewal requires action.',
      entityType: 'SUBSCRIPTION_PAYMENT',
    });
    await waitForCondition(async () => stubProvider.capturedPayloads.length === 1);
    expect(stubProvider.capturedPayloads[0]!.notification?.title).toBe('Payment Failed');

    // Clear DND and enable hideLockScreenPreviews via API
    await UserPresenceModel.updateOne(
      { userId: objUserId },
      { $set: { availability: 'AVAILABLE' }, $unset: { dndUntil: 1 } },
    );
    const prefRes = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ hideLockScreenPreviews: true });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.hideLockScreenPreviews).toBe(true);

    // Optional DM push is masked on external push payload while full text remains in DB
    const sensitiveBody = 'Sensitive salary quote: INR 95,000';
    await notificationService.notify({
      recipientId: user.userId,
      type: 'NEW_DIRECT_MESSAGE',
      title: 'Message from Alice',
      message: sensitiveBody,
      entityType: 'CONVERSATION',
      entityId: 'conv_mask_1',
    });
    await waitForCondition(async () => stubProvider.capturedPayloads.length === 2);

    const maskedPayload = stubProvider.capturedPayloads[1]!;
    expect(maskedPayload.notification?.title).toBe('FIC VYONEX');
    expect(maskedPayload.notification?.body).toBe(
      'You have a new notification. Open FIC VYONEX to view details.',
    );
    expect(JSON.stringify(maskedPayload)).not.toContain('Sensitive salary quote');

    const storedInApp = await NotificationModel.findOne({
      recipientId: objUserId,
      entityId: 'conv_mask_1',
    }).lean();
    expect(storedInApp?.message).toBe(sensitiveBody);

    // Mandatory alert still renders full unmasked details even with hideLockScreenPreviews enabled
    await notificationService.notify({
      recipientId: user.userId,
      type: 'POST_ADMIN_ACTION',
      title: 'Content Moderation Notice',
      message: 'Your post violated community standards.',
      entityType: 'POST',
    });
    await waitForCondition(async () => stubProvider.capturedPayloads.length === 3);
    expect(stubProvider.capturedPayloads[2]!.notification?.title).toBe('Content Moderation Notice');
    expect(stubProvider.capturedPayloads[2]!.notification?.body).toBe(
      'Your post violated community standards.',
    );
  });
});
