import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { hashToken } from '../src/common/utils/crypto';
import { getEnv } from '../src/config/env';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isTc207SyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('tc207.') && lower.endsWith('@vyonex.test.local');
}

function assertNoSecretLeak(payload: unknown, rawSecrets: string[] = []): void {
  const serialized = JSON.stringify(payload);
  const env = getEnv();
  expect(serialized).not.toContain('passwordHash');
  expect(serialized).not.toContain('tokenHash');
  expect(serialized).not.toContain('passwordResetTokenHash');
  expect(serialized).not.toContain('emailVerificationTokenHash');
  expect(serialized).not.toContain(env.JWT_ACCESS_SECRET);
  expect(serialized).not.toContain(env.JWT_REFRESH_SECRET);
  expect(serialized).not.toMatch(/\$2[aby]\$/);
  for (const s of rawSecrets) {
    if (s) expect(serialized).not.toContain(s);
  }
}

describe('TC2-07: Password Reset & Account Recovery (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();

  let initialRoleCount = 0;
  let initialPermissionCount = 0;
  let initialUserCount = 0;

  function trackEmail(email: string): string {
    const hash = sha256Email(email);
    trackedEmailHashes.add(hash);
    return hash;
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedUserIdStrings.has(hex)) {
      trackedUserIdStrings.add(hex);
      trackedUserIds.push(objId);
    }
    trackEmail(email);
    return objId;
  }

  function assertSafeDatabaseAndEmailProvider(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Safety abort: connected database is "${mongoose.connection.name}", expected "vyonex_test"`,
      );
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `Safety abort: active email provider is "${getActiveEmailProvider().providerName}", expected "noop"`,
      );
    }
  }

  async function cleanupTrackedSyntheticRecords(): Promise<void> {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Refusing cleanup on unexpected database "${mongoose.connection.name}" (expected "vyonex_test")`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 250));

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isTc207SyntheticEmail(u.email)) {
          throw new Error(
            `Safety abort: tracked user ${u._id.toString()} has non-synthetic email and will not be deleted`,
          );
        }
      }

      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserModel.deleteMany({ _id: { $in: trackedUserIds } });
    }

    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();

    try {
      assertSafeDatabaseAndEmailProvider();
    } catch (err) {
      await teardownAtlasTestEnvironment();
      throw err;
    }

    initialRoleCount = await RoleModel.countDocuments();
    initialPermissionCount = await PermissionModel.countDocuments();
    initialUserCount = await UserModel.countDocuments();
  });

  afterAll(async () => {
    try {
      await cleanupTrackedSyntheticRecords();

      if (mongoose.connection.readyState === 1) {
        if (trackedUserIds.length > 0) {
          expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
          expect(await RefreshTokenModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(
            0,
          );
          expect(
            await SubscriptionTrialModel.countDocuments({ userId: { $in: trackedUserIds } }),
          ).toBe(0);
          expect(
            await NotificationModel.countDocuments({ recipientId: { $in: trackedUserIds } }),
          ).toBe(0);
          expect(await RewardWalletModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(
            0,
          );
        }
        if (trackedEmailHashes.size > 0) {
          expect(
            await EmailDispatchLogModel.countDocuments({
              recipientHash: { $in: Array.from(trackedEmailHashes) },
            }),
          ).toBe(0);
        }
        expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);
        expect(await UserModel.countDocuments()).toBe(initialUserCount);
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. validates forgot-password input, handles unknown emails, normalizes emails, hashes/expires tokens, and supersedes older tokens', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const knownEmail = `tc207.forgot.${RUN_TAG}@vyonex.test.local`;
    const unknownEmail = `tc207.unknown.${RUN_TAG}@vyonex.test.local`;
    const unknownHash = trackEmail(unknownEmail);

    // Invalid email validation
    const invalidEmailRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'not-an-email' });
    expect(invalidEmailRes.status).toBe(400);
    expect(invalidEmailRes.body.code).toBe('VALIDATION_ERROR');

    // Unknown email returns 200 accepted: true with no emailDelivered key and zero DB writes
    const unknownBeforeUsers = await UserModel.countDocuments();
    const unknownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: unknownEmail });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data).toEqual({ accepted: true });
    expect('emailDelivered' in unknownRes.body.data).toBe(false);
    expect(await UserModel.countDocuments()).toBe(unknownBeforeUsers);
    expect(await EmailDispatchLogModel.countDocuments({ recipientHash: unknownHash })).toBe(0);

    // Register synthetic user
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC207 Forgot User',
        email: knownEmail,
        password: 'InitialPass123',
      });
    expect(regRes.status).toBe(201);
    const userObjId = trackUser(regRes.body.data.user.id as string, knownEmail);
    const knownHash = sha256Email(knownEmail);

    // TC2-07-ENUM: Known active user returns identical public shape (no emailDelivered leakage)
    const req1Before = Date.now();
    const forgot1Res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: `  TC207.Forgot.${RUN_TAG.toUpperCase()}@VYONEX.TEST.LOCAL  ` });
    expect(forgot1Res.status).toBe(200);
    expect(forgot1Res.body.data.accepted).toBe(true);
    expect('emailDelivered' in forgot1Res.body.data).toBe(false);
    expect(
      Object.keys(forgot1Res.body.data).filter((k) => k !== 'resetTokenPreview'),
    ).toEqual(Object.keys(unknownRes.body.data));
    const firstToken = forgot1Res.body.data.resetTokenPreview as string;
    expect(firstToken).toMatch(/^[a-f\d]{64}$/i);

    const dbAfterFirst = await UserModel.findById(userObjId)
      .select('+passwordResetTokenHash +passwordResetExpiresAt')
      .lean();
    expect(dbAfterFirst?.passwordResetTokenHash).toBe(hashToken(firstToken));
    expect(dbAfterFirst?.passwordResetTokenHash).not.toBe(firstToken);
    expect(dbAfterFirst?.passwordResetExpiresAt).toBeInstanceOf(Date);
    const expiryDeltaMs = dbAfterFirst!.passwordResetExpiresAt!.getTime() - req1Before;
    expect(expiryDeltaMs).toBeGreaterThanOrEqual(55 * 60 * 1000);
    expect(expiryDeltaMs).toBeLessThanOrEqual(65 * 60 * 1000);

    const resetLog = await EmailDispatchLogModel.findOne({
      recipientHash: knownHash,
      templateType: 'AUTH_PASSWORD_RESET',
    }).lean();
    expect(resetLog?.provider).toBe('noop');
    expect(resetLog?.status).toBe('SKIPPED');

    // Second forgot-password request replaces/supersedes the first unused token
    const forgot2Res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: knownEmail });
    expect(forgot2Res.status).toBe(200);
    const secondToken = forgot2Res.body.data.resetTokenPreview as string;
    expect(secondToken).toMatch(/^[a-f\d]{64}$/i);
    expect(secondToken).not.toBe(firstToken);

    const staleTokenAttempt = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: firstToken, newPassword: 'ReplacedPass123' });
    expect(staleTokenAttempt.status).toBe(400);
    expect(staleTokenAttempt.body.code).toBe('INVALID_RESET_TOKEN');
  });

  it('2. enforces reset validation, single-use consumption, LOGOUT_ALL_DEVICES revocation, and post-reset login', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const targetEmail = `tc207.reset.${RUN_TAG}@vyonex.test.local`;
    const otherEmail = `tc207.unrelated.${RUN_TAG}@vyonex.test.local`;
    const oldPassword = 'OldPassword123';
    const newPassword = 'NewStrongPass456';

    const regTarget = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'TC207 Reset Target', email: targetEmail, password: oldPassword });
    expect(regTarget.status).toBe(201);
    const targetObjId = trackUser(regTarget.body.data.user.id as string, targetEmail);
    const refreshSession1 = regTarget.body.data.tokens.refreshToken as string;

    const secondLoginTarget = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: oldPassword });
    expect(secondLoginTarget.status).toBe(200);
    const refreshSession2 = secondLoginTarget.body.data.tokens.refreshToken as string;

    const regOther = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'TC207 Unrelated User', email: otherEmail, password: 'OtherPass123' });
    expect(regOther.status).toBe(201);
    trackUser(regOther.body.data.user.id as string, otherEmail);
    const otherRefresh = regOther.body.data.tokens.refreshToken as string;

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: targetEmail });
    expect(forgotRes.status).toBe(200);
    const validToken = forgotRes.body.data.resetTokenPreview as string;

    // Validation failures must not consume the valid token
    const invalidInputs: Array<Record<string, unknown>> = [
      { token: 'short', newPassword },
      { token: validToken, newPassword: 'weak' },
      { token: validToken, newPassword: 'nouppercase123' },
      { token: validToken, newPassword: 'NOLOWERCASE123' },
      { token: validToken, newPassword: 'NoNumbersHere' },
      { token: validToken, newPassword: `${'A'.repeat(127)}1a` },
    ];
    for (const payload of invalidInputs) {
      const badRes = await request(app).post('/api/v1/auth/reset-password').send(payload);
      expect(badRes.status).toBe(400);
      expect(badRes.body.code).toBe('VALIDATION_ERROR');
    }

    // Wrong 64-char token rejected
    const wrongTokenRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: '0'.repeat(64), newPassword });
    expect(wrongTokenRes.status).toBe(400);
    expect(wrongTokenRes.body.code).toBe('INVALID_RESET_TOKEN');

    // Valid reset succeeds
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: validToken, newPassword });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.reset).toBe(true);
    assertNoSecretLeak(resetRes.body, [validToken, oldPassword, newPassword]);

    const afterResetUser = await UserModel.findById(targetObjId)
      .select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt')
      .lean();
    expect(afterResetUser?.passwordResetTokenHash).toBeUndefined();
    expect(afterResetUser?.passwordResetExpiresAt).toBeUndefined();

    // Single-use enforcement
    const reuseRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: validToken, newPassword: 'AnotherPass789' });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.code).toBe('INVALID_RESET_TOKEN');

    // All refresh tokens of target user revoked with LOGOUT_ALL_DEVICES
    expect(
      await RefreshTokenModel.countDocuments({
        userId: targetObjId,
        revokedAt: { $exists: false },
      }),
    ).toBe(0);
    const revokedDocs = await RefreshTokenModel.find({ userId: targetObjId }).lean();
    expect(revokedDocs.length).toBe(2);
    for (const doc of revokedDocs) {
      expect(doc.revokedReason).toBe('LOGOUT_ALL_DEVICES');
    }

    for (const oldRefresh of [refreshSession1, refreshSession2]) {
      const refreshAttempt = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldRefresh });
      expect(refreshAttempt.status).toBe(401);
      expect(refreshAttempt.body.code).toBe('TOKEN_REUSE_DETECTED');
    }

    // Unrelated user's refresh session remains active
    const otherRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: otherRefresh });
    expect(otherRefreshRes.status).toBe(200);
    expect(otherRefreshRes.body.data.accessToken).toBeTruthy();

    // Post-reset login: old password rejected, new password succeeds without leaking secrets
    const oldPassLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: oldPassword });
    expect(oldPassLogin.status).toBe(401);
    expect(oldPassLogin.body.code).toBe('INVALID_CREDENTIALS');

    const newPassLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: newPassword });
    expect(newPassLogin.status).toBe(200);
    expect(newPassLogin.body.data.tokens.accessToken).toBeTruthy();
    assertNoSecretLeak(newPassLogin.body, [validToken, oldPassword, newPassword]);
  });

  it('3. rejects expired password reset tokens without altering passwordHash', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const email = `tc207.expired.${RUN_TAG}@vyonex.test.local`;
    const originalPassword = 'OriginalPass123';

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'TC207 Expired Token User', email, password: originalPassword });
    expect(regRes.status).toBe(201);
    const userObjId = trackUser(regRes.body.data.user.id as string, email);

    const beforeDoc = await UserModel.findById(userObjId).select('+passwordHash').lean();

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);
    const resetToken = forgotRes.body.data.resetTokenPreview as string;

    // Force token expiration in the past
    await UserModel.updateOne(
      { _id: userObjId },
      { $set: { passwordResetExpiresAt: new Date(Date.now() - 5_000) } },
    );

    const expiredResetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'ShouldNotApply123' });
    expect(expiredResetRes.status).toBe(400);
    expect(expiredResetRes.body.code).toBe('INVALID_RESET_TOKEN');

    const afterDoc = await UserModel.findById(userObjId).select('+passwordHash').lean();
    expect(afterDoc?.passwordHash).toBe(beforeDoc?.passwordHash);

    // Original password still authenticates
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: originalPassword });
    expect(loginRes.status).toBe(200);
  });

  it('4. blocks forgot/reset-password for BLOCKED, SUSPENDED, and deletion-requested accounts while allowing PENDING_VERIFICATION', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const initialHash = await bcrypt.hash('StatusInitial123', 10);

    const blockedEmail = `tc207.blocked.${RUN_TAG}@vyonex.test.local`;
    const suspendedEmail = `tc207.suspended.${RUN_TAG}@vyonex.test.local`;
    const deletionReqEmail = `tc207.delreq.${RUN_TAG}@vyonex.test.local`;
    const pendingEmail = `tc207.pending.${RUN_TAG}@vyonex.test.local`;

    const [blockedUser, suspendedUser, deletionReqUser, pendingUser] = await UserModel.create([
      {
        fullName: 'TC207 Blocked User',
        email: blockedEmail,
        passwordHash: initialHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'BLOCKED',
      },
      {
        fullName: 'TC207 Suspended User',
        email: suspendedEmail,
        passwordHash: initialHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'SUSPENDED',
      },
      {
        fullName: 'TC207 Deletion Requested User',
        email: deletionReqEmail,
        passwordHash: initialHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'ACTIVE',
        deletionRequestedAt: new Date(),
        deletionScheduledAt: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000),
      },
      {
        fullName: 'TC207 Pending User',
        email: pendingEmail,
        passwordHash: initialHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'PENDING_VERIFICATION',
      },
    ]);

    trackUser(blockedUser._id, blockedEmail);
    trackUser(suspendedUser._id, suspendedEmail);
    trackUser(deletionReqUser._id, deletionReqEmail);
    trackUser(pendingUser._id, pendingEmail);

    // DEF-023: BLOCKED, SUSPENDED, and deletion-requested accounts must NOT get reset tokens or reset passwords
    const restrictedAccounts = [
      { doc: blockedUser, email: blockedEmail, expectedResetCode: 'ACCOUNT_BLOCKED' },
      { doc: suspendedUser, email: suspendedEmail, expectedResetCode: 'ACCOUNT_SUSPENDED' },
      { doc: deletionReqUser, email: deletionReqEmail, expectedResetCode: 'ACCOUNT_BLOCKED' },
    ];

    for (const entry of restrictedAccounts) {
      const forgotRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: entry.email });
      expect(forgotRes.status).toBe(200);
      expect(forgotRes.body.data).toEqual({ accepted: true });
      expect('emailDelivered' in forgotRes.body.data).toBe(false);
      expect('resetTokenPreview' in forgotRes.body.data).toBe(false);

      const dbAfterForgot = await UserModel.findById(entry.doc._id)
        .select('+passwordResetTokenHash +passwordResetExpiresAt')
        .lean();
      expect(dbAfterForgot?.passwordResetTokenHash).toBeUndefined();
      expect(
        await EmailDispatchLogModel.countDocuments({ recipientHash: sha256Email(entry.email) }),
      ).toBe(0);

      // Even if a token existed prior to restriction, reset-password must reject and clear it
      const preExistingToken = `pre_existing_${entry.doc._id.toString()}_token_value`;
      await UserModel.updateOne(
        { _id: entry.doc._id },
        {
          $set: {
            passwordResetTokenHash: hashToken(preExistingToken),
            passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
          },
        },
      );

      const resetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: preExistingToken, newPassword: 'ResetStatusPass99' });
      expect(resetRes.status).toBe(403);
      expect(resetRes.body.code).toBe(entry.expectedResetCode);

      const dbAfterReset = await UserModel.findById(entry.doc._id)
        .select('+passwordHash +passwordResetTokenHash')
        .lean();
      expect(dbAfterReset?.passwordHash).toBe(initialHash);
      expect(dbAfterReset?.passwordResetTokenHash).toBeUndefined();
    }

    // Active PENDING_VERIFICATION user can reset and log in
    const pendingForgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: pendingEmail });
    expect(pendingForgot.status).toBe(200);
    expect(pendingForgot.body.data.accepted).toBe(true);
    const pendingToken = pendingForgot.body.data.resetTokenPreview as string;
    expect(pendingToken).toMatch(/^[a-f\d]{64}$/i);

    const pendingNewPass = 'ResetStatusPass99';
    const pendingReset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: pendingToken, newPassword: pendingNewPass });
    expect(pendingReset.status).toBe(200);

    const pendingLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: pendingEmail, password: pendingNewPass });
    expect(pendingLogin.status).toBe(200);
    expect(pendingLogin.body.data.user.status).toBe('PENDING_VERIFICATION');
  });
});
