import crypto from 'crypto';
import http from 'http';
import type { MulticastMessage } from 'firebase-admin/messaging';
import mongoose from 'mongoose';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, NotificationItem, SOCKET_EVENTS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import { EmailDeliveryResult, SendEmailPayload } from '../src/common/email/email.types';
import {
  getActiveEmailProvider,
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { resetEnvCache } from '../src/config/env';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { initializeSocketServer } from '../src/modules/messaging/socket';
import { setSocketServer } from '../src/modules/messaging/socketBus';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import {
  FcmPushProvider,
  getActivePushProvider,
  isFirebaseConfigured,
  setPushProviderOverride,
} from '../src/modules/notifications/fcmPushProvider';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { notificationService } from '../src/modules/notifications/notification.service';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { parseVerificationDeepLink } from '../../user-mobile/src/lib/notificationRouting';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase();
const ORIGINAL_ENV = { ...process.env };

interface CapturedEmail {
  toEmail: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
}

class CaptureNoopEmailProvider extends NoopEmailProvider {
  public readonly sent: CapturedEmail[] = [];

  override async sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult> {
    this.sent.push({
      toEmail: payload.to.email,
      subject: payload.subject,
      htmlContent: payload.htmlContent,
      textContent: payload.textContent,
    });
    return super.sendEmail(payload);
  }
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

describe('Stage 12 Batch 2: Socket.IO Push Notifications & Email Verification (Isolated vyonex_test)', () => {
  const captureEmailProvider = new CaptureNoopEmailProvider();
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedEmailHashes = new Set<string>();
  const trackedPushTokens: string[] = [];
  const openSockets: ClientSocket[] = [];

  let server: http.Server | null = null;
  let serverOrigin = '';
  let ioServer: ReturnType<typeof initializeSocketServer> | null = null;

  function assertIsolatedGuards(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`SAFETY ABORT: Expected vyonex_test, got ${mongoose.connection.name}`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `SAFETY ABORT: Expected noop email provider, got ${getActiveEmailProvider().providerName}`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): void {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    if (!trackedUserIds.some((u) => u.equals(objId))) {
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Hex(email.trim().toLowerCase()));
  }

  function connectSocket(token: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const sock = createSocketClient(serverOrigin, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        auth: { token },
      });
      openSockets.push(sock);
      const timer = setTimeout(() => reject(new Error('Socket connection timed out')), 8000);
      sock.once('connect', () => {
        clearTimeout(timer);
        resolve(sock);
      });
      sock.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    setEmailProviderOverride(captureEmailProvider);
    assertIsolatedGuards();

    const app = createApp();
    server = http.createServer(app);
    ioServer = initializeSocketServer(server);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverOrigin = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(() => {
    setPushProviderOverride(null);
    process.env = { ...ORIGINAL_ENV };
    process.env.NODE_ENV = 'test';
    resetEnvCache();
  });

  afterAll(async () => {
    for (const sock of openSockets) {
      sock.disconnect();
    }
    if (ioServer) {
      await new Promise<void>((resolve) => ioServer!.close(() => resolve()));
      setSocketServer(null);
    } else if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }

    assertIsolatedGuards();

    if (trackedPushTokens.length > 0) {
      await DevicePushTokenModel.deleteMany({ token: { $in: trackedPushTokens } });
    }
    if (trackedUserIds.length > 0) {
      await Promise.all([
        NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } }),
        UserPresenceModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionEntitlementModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: trackedUserIds } }),
        DevicePushTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        UserModel.deleteMany({ _id: { $in: trackedUserIds } }),
      ]);
    }
    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }

    setEmailProviderOverride(null);
    await teardownAtlasTestEnvironment();
  });

  async function registerSynthetic(suffix: string) {
    assertIsolatedGuards();
    const email = `s12b2.${suffix}.${CLEAN_TAG}@vyonex.test.local`;
    const phoneNumber = `+9197${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const res = await request(serverOrigin)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Batch2 Synthetic ${suffix}`,
        email,
        password: 'Batch2!Password9',
        phoneNumber,
        preferredLanguage: 'Tamil',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(res.status).toBe(201);
    trackUser(res.body.data.user.id, email);
    return {
      userId: res.body.data.user.id as string,
      email,
      accessToken: res.body.data.tokens.accessToken as string,
    };
  }

  it('DEF-S12-05: emits notification:new strictly to authenticated target user, updates unread/read counts, and handles missing Firebase safely', async () => {
    // Missing Firebase credentials -> safe Noop fallback
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    resetEnvCache();
    expect(isFirebaseConfigured()).toBe(false);
    expect(getActivePushProvider().providerName).toBe('noop');

    const sentFcm: MulticastMessage[] = [];
    setPushProviderOverride(
      new FcmPushProvider(async (msg) => {
        sentFcm.push(msg);
        return {
          successCount: msg.tokens.length,
          failureCount: 0,
          responses: msg.tokens.map(() => ({ success: true, messageId: 's12b2_msg' })),
        };
      }),
    );

    const userA = await registerSynthetic('socka');
    const userB = await registerSynthetic('sockb');

    const fcmTok = `fcm_b2_${CLEAN_TAG}`;
    trackedPushTokens.push(fcmTok);
    const devRes = await request(serverOrigin)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        token: fcmTok,
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
      });
    expect(devRes.status).toBe(201);

    const unreadBefore = await request(serverOrigin)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(unreadBefore.status).toBe(200);
    const baselineUnread = unreadBefore.body.data.unreadCount as number;

    const sockA = await connectSocket(userA.accessToken);
    const sockB = await connectSocket(userB.accessToken);

    const receivedA: NotificationItem[] = [];
    const receivedB: NotificationItem[] = [];
    sockA.on(SOCKET_EVENTS.NOTIFICATION_NEW, (item: NotificationItem) => receivedA.push(item));
    sockB.on(SOCKET_EVENTS.NOTIFICATION_NEW, (item: NotificationItem) => receivedB.push(item));

    const created = await notificationService.notify({
      recipientId: userA.userId,
      actorId: userB.userId,
      actorName: 'User B',
      type: 'NEW_DIRECT_MESSAGE',
      title: 'Socket Scoping Alert',
      message: 'Message for User A only',
      entityType: 'CONVERSATION',
      entityId: '65f001122334455667788990',
    });
    expect(created).toBeTruthy();

    await new Promise((r) => setTimeout(r, 250));

    // Delivered to User A only, never User B
    expect(receivedA.some((n) => n.id === created!.id && n.recipientId === userA.userId)).toBe(true);
    expect(receivedB.some((n) => n.id === created!.id)).toBe(false);

    // Push mock received notification payload
    expect(sentFcm.length).toBeGreaterThanOrEqual(1);
    expect(sentFcm[0].data?.entityType).toBe('CONVERSATION');

    // Unread count incremented & mark-read decrements cleanly
    const unreadAfterCreate = await request(serverOrigin)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(unreadAfterCreate.body.data.unreadCount).toBe(baselineUnread + 1);

    const markRes = await request(serverOrigin)
      .patch(`/api/v1/notifications/${created!.id}/read`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(markRes.status).toBe(200);

    const unreadAfterRead = await request(serverOrigin)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(unreadAfterRead.body.data.unreadCount).toBe(baselineUnread);
  });

  it('DEF-S12-06: validates email verification deep link, token expiry/invalid/reuse, and authenticated rate-limited resend without enumeration', async () => {
    // 1. Unauthenticated resend rejected (401)
    const unauthResend = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .send({});
    expect(unauthResend.status).toBe(401);

    const initialSentCount = captureEmailProvider.sent.length;
    const member = await registerSynthetic('verifyflow');
    await new Promise((r) => setTimeout(r, 120));

    // Initial verification email includes clickable vyonex:// deep link + token
    const regMail = captureEmailProvider.sent
      .slice(initialSentCount)
      .find((m) => m.toEmail === member.email);
    expect(regMail).toBeTruthy();
    const linkMatch = regMail!.htmlContent.match(/vyonex:\/\/verify-email\?token=[^"<\s]+/);
    expect(linkMatch).toBeTruthy();
    const firstToken = parseVerificationDeepLink(linkMatch![0]);
    expect(firstToken).toBeTruthy();

    // Token stored strictly hashed in DB
    const dbUserBefore = await UserModel.findById(member.userId)
      .select('+emailVerificationTokenHash')
      .lean();
    expect(dbUserBefore?.emailVerificationTokenHash).toBe(sha256Hex(firstToken!));

    // 2. Rapid resend within 60s returns cooldownActive without dispatching duplicate email
    const countBeforeCooldownResend = captureEmailProvider.sent.length;
    const cooldownResend = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(cooldownResend.status).toBe(200);
    expect(cooldownResend.body.data.cooldownActive).toBe(true);
    expect(captureEmailProvider.sent.length).toBe(countBeforeCooldownResend);

    // 3. Resend passing another email does NOT expose whether that email exists or send mail
    const otherEmail = `other.unknown.${CLEAN_TAG}@vyonex.test.local`;
    const otherAttempt = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ email: otherEmail });
    expect(otherAttempt.status).toBe(200);
    expect(otherAttempt.body.data.accepted).toBe(true);
    expect(otherAttempt.body.data.alreadyVerified).toBe(false);
    expect(captureEmailProvider.sent.some((m) => m.toEmail === otherEmail)).toBe(false);

    // 4. Bypass cooldown (>60s old token) -> resend issues new token & invalidates old one
    await UserModel.updateOne(
      { _id: member.userId },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() + 23 * 60 * 60 * 1000) } },
    );
    const freshResend = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(freshResend.status).toBe(200);
    expect(freshResend.body.data.cooldownActive).toBeUndefined();

    const latestMail = captureEmailProvider.sent
      .slice()
      .reverse()
      .find((m) => m.toEmail === member.email);
    const latestLink = latestMail!.htmlContent.match(/vyonex:\/\/verify-email\?token=[^"<\s]+/);
    const secondToken = parseVerificationDeepLink(latestLink![0]);
    expect(secondToken).toBeTruthy();
    expect(secondToken).not.toBe(firstToken);

    // Old token invalidated -> 400
    const staleTokenAttempt = await request(serverOrigin)
      .post('/api/v1/auth/verify-email')
      .send({ token: firstToken });
    expect(staleTokenAttempt.status).toBe(400);

    // Expired token -> 400 INVALID_VERIFICATION_TOKEN
    await UserModel.updateOne(
      { _id: member.userId },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() - 60_000) } },
    );
    const expiredAttempt = await request(serverOrigin)
      .post('/api/v1/auth/verify-email')
      .send({ token: secondToken });
    expect(expiredAttempt.status).toBe(400);
    expect(expiredAttempt.body.code).toBe('INVALID_VERIFICATION_TOKEN');

    // Restore valid expiry & verify cleanly -> 200
    await UserModel.updateOne(
      { _id: member.userId },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() + 60 * 60 * 1000) } },
    );
    const verifySuccess = await request(serverOrigin)
      .post('/api/v1/auth/verify-email')
      .send({ token: secondToken });
    expect(verifySuccess.status).toBe(200);
    expect(verifySuccess.body.data.verified).toBe(true);

    // Reuse rejected -> 400
    const reuseAttempt = await request(serverOrigin)
      .post('/api/v1/auth/verify-email')
      .send({ token: secondToken });
    expect(reuseAttempt.status).toBe(400);

    // Resend when already verified -> alreadyVerified: true and no extra email
    const countBeforeVerifiedResend = captureEmailProvider.sent.length;
    const verifiedResend = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(verifiedResend.status).toBe(200);
    expect(verifiedResend.body.data.alreadyVerified).toBe(true);
    expect(captureEmailProvider.sent.length).toBe(countBeforeVerifiedResend);

    // 5. Rate-limit check (limiter allows max 5 requests per user per window; 4 calls made above)
    const fifth = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(fifth.status).toBe(200);
    const sixthRateLimited = await request(serverOrigin)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(sixthRateLimited.status).toBe(429);
    expect(sixthRateLimited.body.code).toBe('VERIFICATION_RESEND_RATE_LIMITED');
  });
});
