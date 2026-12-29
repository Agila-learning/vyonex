import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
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

function isTc204SyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('tc204.') && lower.endsWith('@vyonex.test.local');
}

function assertNoCredentialLeak(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  const env = getEnv();
  expect(serialized).not.toContain('passwordHash');
  expect(serialized).not.toContain('tokenHash');
  expect(serialized).not.toContain('emailVerificationTokenHash');
  expect(serialized).not.toContain('passwordResetTokenHash');
  expect(serialized).not.toContain('adminMfaSecretEncrypted');
  expect(serialized).not.toContain('adminMfaPendingSecretEncrypted');
  expect(serialized).not.toContain(env.JWT_ACCESS_SECRET);
  expect(serialized).not.toContain(env.JWT_REFRESH_SECRET);
  expect(serialized).not.toMatch(/\$2[aby]\$/);
}

describe('TC2-04: Login & Authentication Integration Tests (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();

  let initialRoleCount = 0;
  let initialPermissionCount = 0;
  let initialUserCount = 0;

  function trackEmail(email: string): void {
    trackedEmailHashes.add(sha256Email(email));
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
        if (!isTc204SyntheticEmail(u.email)) {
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

  it('A & B & G: logs in an active synthetic user with email normalization, verifies session, and leaks no credentials', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const email = `tc204.valid.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Meera Nair',
        email,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    trackUser(userId, email);

    // Exact email login
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.scope).toBe('USER');
    expect(loginRes.body.data.tokens.accessToken).toBeTruthy();
    expect(loginRes.body.data.tokens.refreshToken).toBeTruthy();
    expect(loginRes.body.data.tokens.expiresIn).toBeTruthy();
    expect(loginRes.body.data.user.id).toBe(userId);
    expect(loginRes.body.data.user.email).toBe(email);
    expect(loginRes.body.data.user.roles).toEqual([
      ACCOUNT_ROLES.FREELANCER,
      ACCOUNT_ROLES.PROJECT_OWNER,
    ]);
    expect(loginRes.body.data.user.activeRole).toBe(ACCOUNT_ROLES.FREELANCER);
    assertNoCredentialLeak(loginRes.body);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.tokens.accessToken as string}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.id).toBe(userId);
    assertNoCredentialLeak(meRes.body);

    // B: Mixed-case email with leading/trailing whitespace
    const normalizedLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: `   TC204.Valid.${RUN_TAG.toUpperCase()}@VYONEX.TEST.LOCAL   `,
        password: 'Password123',
      });
    expect(normalizedLoginRes.status).toBe(200);
    expect(normalizedLoginRes.body.data.scope).toBe('USER');
    expect(normalizedLoginRes.body.data.user.id).toBe(userId);
    expect(normalizedLoginRes.body.data.user.email).toBe(email);
    expect(normalizedLoginRes.body.data.tokens.accessToken).toBeTruthy();
    expect(normalizedLoginRes.body.data.tokens.refreshToken).toBeTruthy();
    assertNoCredentialLeak(normalizedLoginRes.body);
  });

  it('C & G: rejects invalid password and unknown email with identical 401 INVALID_CREDENTIALS and zero side-effect writes', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const knownEmail = `tc204.creds.${RUN_TAG}@vyonex.test.local`;
    const unknownEmail = `tc204.unknown.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Credential Check User',
        email: knownEmail,
        password: 'Password123',
      });
    expect(regRes.status).toBe(201);
    const knownUserObjId = trackUser(regRes.body.data.user.id as string, knownEmail);

    const beforeCounts = {
      users: await UserModel.countDocuments(),
      tokensForKnown: await RefreshTokenModel.countDocuments({ userId: knownUserObjId }),
      wallets: await RewardWalletModel.countDocuments(),
      trials: await SubscriptionTrialModel.countDocuments(),
      notifications: await NotificationModel.countDocuments(),
    };

    const badPassRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: knownEmail, password: 'WrongPassword99!' });
    const unknownRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: unknownEmail, password: 'WrongPassword99!' });

    expect(badPassRes.status).toBe(401);
    expect(unknownRes.status).toBe(401);
    expect(badPassRes.body).toMatchObject({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password',
    });
    expect(unknownRes.body).toMatchObject({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password',
    });
    expect(badPassRes.body.data).toBeUndefined();
    expect(unknownRes.body.data).toBeUndefined();
    expect(typeof badPassRes.body.timestamp).toBe('string');
    expect(typeof unknownRes.body.timestamp).toBe('string');
    assertNoCredentialLeak(badPassRes.body);
    assertNoCredentialLeak(unknownRes.body);

    // Confirm failed logins created no unintended records
    expect(await UserModel.countDocuments()).toBe(beforeCounts.users);
    expect(await RefreshTokenModel.countDocuments({ userId: knownUserObjId })).toBe(
      beforeCounts.tokensForKnown,
    );
    expect(await RewardWalletModel.countDocuments()).toBe(beforeCounts.wallets);
    expect(await SubscriptionTrialModel.countDocuments()).toBe(beforeCounts.trials);
    expect(await NotificationModel.countDocuments()).toBe(beforeCounts.notifications);
  });

  it('D: enforces BLOCKED and SUSPENDED restrictions while verifying PENDING_VERIFICATION matches current assertAccountActive contract', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const passwordHash = await bcrypt.hash('StatusPass123!', 10);

    const blockedEmail = `tc204.blocked.${RUN_TAG}@vyonex.test.local`;
    const suspendedEmail = `tc204.suspended.${RUN_TAG}@vyonex.test.local`;
    const pendingEmail = `tc204.pending.${RUN_TAG}@vyonex.test.local`;

    const [blockedUser, suspendedUser, pendingUser] = await UserModel.create([
      {
        fullName: 'Blocked Synthetic',
        email: blockedEmail,
        passwordHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'BLOCKED',
      },
      {
        fullName: 'Suspended Synthetic',
        email: suspendedEmail,
        passwordHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'SUSPENDED',
      },
      {
        fullName: 'Pending Verification Synthetic',
        email: pendingEmail,
        passwordHash,
        roles: [ACCOUNT_ROLES.FREELANCER],
        activeRole: ACCOUNT_ROLES.FREELANCER,
        status: 'PENDING_VERIFICATION',
      },
    ]);

    const blockedObjId = trackUser(blockedUser._id, blockedEmail);
    const suspendedObjId = trackUser(suspendedUser._id, suspendedEmail);
    const pendingObjId = trackUser(pendingUser._id, pendingEmail);

    const blockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: blockedEmail, password: 'StatusPass123!' });
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body).toMatchObject({
      success: false,
      code: 'ACCOUNT_BLOCKED',
    });
    expect(blockedRes.body.data).toBeUndefined();
    expect(await RefreshTokenModel.countDocuments({ userId: blockedObjId })).toBe(0);

    const suspendedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: suspendedEmail, password: 'StatusPass123!' });
    expect(suspendedRes.status).toBe(403);
    expect(suspendedRes.body).toMatchObject({
      success: false,
      code: 'ACCOUNT_SUSPENDED',
    });
    expect(suspendedRes.body.data).toBeUndefined();
    expect(await RefreshTokenModel.countDocuments({ userId: suspendedObjId })).toBe(0);

    // Current application contract (auth.service.ts assertAccountActive) only blocks SUSPENDED & BLOCKED
    const pendingRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: pendingEmail, password: 'StatusPass123!' });
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.user.status).toBe('PENDING_VERIFICATION');
    expect(pendingRes.body.data.tokens.accessToken).toBeTruthy();
    expect(await RefreshTokenModel.countDocuments({ userId: pendingObjId })).toBe(1);
  });

  it('E & G: verifies refresh-token rotation, reuse detection revoking token family, and malformed/invalid token rejections', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const email = `tc204.refresh.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Refresh Lifecycle User',
        email,
        password: 'Password123',
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const userObjId = trackUser(userId, email);
    const initialRefreshToken = regRes.body.data.tokens.refreshToken as string;

    // 1. Valid refresh rotates token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initialRefreshToken });
    expect(refreshRes.status).toBe(200);
    const rotatedRefreshToken = refreshRes.body.data.refreshToken as string;
    expect(rotatedRefreshToken).toBeTruthy();
    expect(rotatedRefreshToken).not.toBe(initialRefreshToken);
    assertNoCredentialLeak(refreshRes.body);

    const oldTokenDoc = await RefreshTokenModel.findOne({
      tokenHash: hashToken(initialRefreshToken),
    }).lean();
    expect(oldTokenDoc?.revokedAt).toBeInstanceOf(Date);
    expect(oldTokenDoc?.revokedReason).toBe('ROTATED');
    expect(oldTokenDoc?.replacedByTokenHash).toBe(hashToken(rotatedRefreshToken));

    // 2. Reusing rotated token triggers TOKEN_REUSE_DETECTED and invalidates active family tokens
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initialRefreshToken });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body).toMatchObject({
      success: false,
      code: 'TOKEN_REUSE_DETECTED',
    });

    const compromisedRotatedDoc = await RefreshTokenModel.findOne({
      tokenHash: hashToken(rotatedRefreshToken),
    }).lean();
    expect(compromisedRotatedDoc?.revokedAt).toBeInstanceOf(Date);
    expect(compromisedRotatedDoc?.revokedReason).toBe('TOKEN_REUSE_DETECTED');

    const postCompromiseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotatedRefreshToken });
    expect(postCompromiseRes.status).toBe(401);
    expect(postCompromiseRes.body.code).toBe('TOKEN_REUSE_DETECTED');

    // 3. Invalid / malformed / unrecognized refresh tokens
    const shortRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'too-short' });
    expect(shortRes.status).toBe(400);
    expect(shortRes.body.code).toBe('VALIDATION_ERROR');

    const malformedJwtRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'malformed.refresh.token.value.over.20.chars' });
    expect(malformedJwtRes.status).toBe(401);
    expect(malformedJwtRes.body.code).toBe('INVALID_REFRESH_TOKEN');

    const unrecognizedJwt = jwt.sign(
      {
        sub: userObjId.toString(),
        family: crypto.randomUUID(),
        scope: 'USER',
        jti: crypto.randomUUID(),
        type: 'refresh',
      },
      getEnv().JWT_REFRESH_SECRET,
      { expiresIn: '1h' },
    );
    const unknownDbTokenRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: unrecognizedJwt });
    expect(unknownDbTokenRes.status).toBe(401);
    expect(unknownDbTokenRes.body.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('F: revokes logged-out refresh token cleanly without disrupting unrelated synthetic user sessions', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const emailA = `tc204.logout.a.${RUN_TAG}@vyonex.test.local`;
    const emailB = `tc204.logout.b.${RUN_TAG}@vyonex.test.local`;

    const regA = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'Logout User A', email: emailA, password: 'Password123' });
    expect(regA.status).toBe(201);
    const userAObjId = trackUser(regA.body.data.user.id as string, emailA);
    const accessA = regA.body.data.tokens.accessToken as string;
    const refreshA = regA.body.data.tokens.refreshToken as string;

    const regB = await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'Active User B', email: emailB, password: 'Password123' });
    expect(regB.status).toBe(201);
    const userBObjId = trackUser(regB.body.data.user.id as string, emailB);
    const refreshB = regB.body.data.tokens.refreshToken as string;

    // Logout User A
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessA}`)
      .send({ refreshToken: refreshA });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.data.loggedOut).toBe(true);

    const revokedDocA = await RefreshTokenModel.findOne({
      userId: userAObjId,
      tokenHash: hashToken(refreshA),
    }).lean();
    expect(revokedDocA?.revokedAt).toBeInstanceOf(Date);
    expect(revokedDocA?.revokedReason).toBe('USER_LOGOUT');

    // User A cannot refresh again
    const retryRefreshA = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshA });
    expect(retryRefreshA.status).toBe(401);
    expect(retryRefreshA.body.code).toBe('TOKEN_REUSE_DETECTED');

    // User B remains unaffected and can refresh cleanly
    const activeDocB = await RefreshTokenModel.findOne({
      userId: userBObjId,
      tokenHash: hashToken(refreshB),
    }).lean();
    expect(activeDocB?.revokedAt).toBeUndefined();

    const refreshBRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshB });
    expect(refreshBRes.status).toBe(200);
    expect(refreshBRes.body.data.accessToken).toBeTruthy();
    expect(refreshBRes.body.data.refreshToken).not.toBe(refreshB);

    // Multi-session logout-all revokes all active tokens for User B only after an extra login
    const secondLoginB = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailB, password: 'Password123' });
    expect(secondLoginB.status).toBe(200);

    const logoutAllB = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${secondLoginB.body.data.tokens.accessToken as string}`);
    expect(logoutAllB.status).toBe(200);
    expect(logoutAllB.body.data.revokedSessions).toBe(2);
    expect(
      await RefreshTokenModel.countDocuments({ userId: userBObjId, revokedAt: { $exists: false } }),
    ).toBe(0);
  });
});
