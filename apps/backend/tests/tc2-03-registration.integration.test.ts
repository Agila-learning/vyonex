import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { hashToken } from '../src/common/utils/crypto';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PHONE_SEED = String(Date.now()).slice(-7);

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isTc203SyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('tc203.') && lower.endsWith('@vyonex.test.local');
}

describe('TC2-03: Valid Multi-Role User Registration & Duplicate Rejection (Isolated vyonex_test)', () => {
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

    // Allow non-blocking fire-and-forget registration email logs to settle before cleanup
    await new Promise((resolve) => setTimeout(resolve, 250));

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isTc203SyntheticEmail(u.email)) {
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
          expect(await RefreshTokenModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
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

  it('creates an active multi-role user, normalizes email, hashes credentials, starts trial/wallet, and uses NoopEmailProvider', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const rawEmail = `  Tc203.Multi.${RUN_TAG}@VYONEX.TEST.LOCAL  `;
    const normalizedEmail = `tc203.multi.${RUN_TAG}@vyonex.test.local`.toLowerCase();
    const phoneNumber = `+91981${PHONE_SEED}`;
    const recipientHash = trackEmail(normalizedEmail);

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: '  Rohan Kulkarni  ',
        email: rawEmail,
        phoneNumber,
        password: 'Password123',
        preferredLanguage: 'Hindi',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.scope).toBe('USER');
    expect(regRes.body.data.tokens.accessToken).toBeTruthy();
    expect(regRes.body.data.tokens.refreshToken).toBeTruthy();

    const userDto = regRes.body.data.user;
    const userObjId = trackUser(userDto.id as string, normalizedEmail);

    expect(userDto.fullName).toBe('Rohan Kulkarni');
    expect(userDto.email).toBe(normalizedEmail);
    expect(userDto.phoneNumber).toBe(phoneNumber);
    expect(userDto.preferredLanguage).toBe('Hindi');
    expect(userDto.roles).toEqual([ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER]);
    expect(userDto.activeRole).toBe(ACCOUNT_ROLES.FREELANCER);
    expect(userDto.status).toBe('ACTIVE');
    expect(userDto.isEmailVerified).toBe(false);
    expect(JSON.stringify(regRes.body)).not.toContain('Password123');
    expect(JSON.stringify(regRes.body)).not.toContain('passwordHash');
    expect(JSON.stringify(regRes.body)).not.toContain('emailVerificationTokenHash');

    const dbUser = await UserModel.findById(userObjId)
      .select('+passwordHash +emailVerificationTokenHash +emailVerificationExpiresAt')
      .lean();
    expect(dbUser).toBeTruthy();
    expect(dbUser?.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(dbUser?.passwordHash).not.toBe('Password123');
    expect(dbUser?.emailVerificationTokenHash).toMatch(/^[a-f\d]{64}$/i);
    expect(dbUser?.emailVerificationExpiresAt).toBeInstanceOf(Date);

    // Trial, reward wallet, refresh token, and trial notification initialized
    const trial = await SubscriptionTrialModel.findOne({ userId: userObjId }).lean();
    expect(trial?.status).toBe('ACTIVE');
    expect(trial?.rolesAtGrant).toEqual([ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER]);

    const wallet = await RewardWalletModel.findOne({ userId: userObjId }).lean();
    expect(wallet).toBeTruthy();

    const tokenCount = await RefreshTokenModel.countDocuments({
      userId: userObjId,
      revokedAt: { $exists: false },
    });
    expect(tokenCount).toBe(1);

    const notif = await NotificationModel.findOne({
      recipientId: userObjId,
      type: 'TRIAL_STARTED',
    }).lean();
    expect(notif).toBeTruthy();

    // Non-blocking NoopEmailProvider dispatch log recorded as SKIPPED (zero real email sent)
    let dispatchLog = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      dispatchLog = await EmailDispatchLogModel.findOne({
        recipientHash,
        templateType: 'AUTH_EMAIL_VERIFICATION',
      }).lean();
      if (dispatchLog) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(dispatchLog?.provider).toBe('noop');
    expect(dispatchLog?.status).toBe('SKIPPED');
  });

  it('defaults omitted roles to FREELANCER and completes single-use email verification cleanly', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const email = `tc203.default.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Ananya Deshmukh',
        email,
        password: 'Password123',
      });

    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const userObjId = trackUser(userId, email);
    expect(regRes.body.data.user.roles).toEqual([ACCOUNT_ROLES.FREELANCER]);
    expect(regRes.body.data.user.activeRole).toBe(ACCOUNT_ROLES.FREELANCER);
    expect(regRes.body.data.user.isEmailVerified).toBe(false);

    // Seed a controlled SHA-256 verification token on the synthetic user to verify /auth/verify-email end-to-end
    const rawVerifyToken = `tc203-verify-${RUN_TAG}-${crypto.randomBytes(16).toString('hex')}`;
    await UserModel.updateOne(
      { _id: userObjId },
      {
        $set: {
          emailVerificationTokenHash: hashToken(rawVerifyToken),
          emailVerificationExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: rawVerifyToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);

    const verifiedUser = await UserModel.findById(userObjId)
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt')
      .lean();
    expect(verifiedUser?.isEmailVerified).toBe(true);
    expect(verifiedUser?.emailVerificationTokenHash).toBeUndefined();
    expect(verifiedUser?.emailVerificationExpiresAt).toBeUndefined();

    // Token cannot be reused
    const reuseRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: rawVerifyToken });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.code).toBe('INVALID_VERIFICATION_TOKEN');
  });

  it('rejects duplicate email (case-insensitive) and duplicate phoneNumber with HTTP 409', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const baseEmail = `tc203.dup.${RUN_TAG}@vyonex.test.local`;
    const phoneNumber = `+91982${PHONE_SEED}`;

    const firstRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate Check User',
        email: baseEmail,
        phoneNumber,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.COMPANY_OWNER],
      });
    expect(firstRes.status).toBe(201);
    trackUser(firstRes.body.data.user.id as string, baseEmail);

    // Duplicate email with uppercase variant
    const dupEmailRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate Email User',
        email: baseEmail.toUpperCase(),
        password: 'Password123',
      });
    expect(dupEmailRes.status).toBe(409);
    expect(dupEmailRes.body.code).toBe('EMAIL_ALREADY_EXISTS');

    // Distinct email with same phoneNumber
    const otherEmail = `tc203.dupphone.${RUN_TAG}@vyonex.test.local`;
    trackEmail(otherEmail);
    const dupPhoneRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate Phone User',
        email: otherEmail,
        phoneNumber,
        password: 'Password123',
      });
    expect(dupPhoneRes.status).toBe(409);
    expect(dupPhoneRes.body.code).toBe('PHONE_ALREADY_EXISTS');

    expect(await UserModel.countDocuments({ email: baseEmail.toLowerCase() })).toBe(1);
    expect(await UserModel.countDocuments({ email: otherEmail.toLowerCase() })).toBe(0);
  });

  it('rejects weak passwords, invalid email/phone formats, empty roles, SUPER_ADMIN, and participation-only roles without creating users', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const rejectedEmails: string[] = [];

    const invalidCases: Array<{ label: string; payload: Record<string, unknown> }> = [
      {
        label: 'short password',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.badpw1.${RUN_TAG}@vyonex.test.local`,
          password: 'Abc1',
        },
      },
      {
        label: 'password without uppercase',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.badpw2.${RUN_TAG}@vyonex.test.local`,
          password: 'password123',
        },
      },
      {
        label: 'password without number',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.badpw3.${RUN_TAG}@vyonex.test.local`,
          password: 'PasswordOnly',
        },
      },
      {
        label: 'malformed email',
        payload: {
          fullName: 'Invalid Case',
          email: 'not-an-email',
          password: 'Password123',
        },
      },
      {
        label: 'invalid phone number leading zero',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.badphone.${RUN_TAG}@vyonex.test.local`,
          phoneNumber: '09876543210',
          password: 'Password123',
        },
      },
      {
        label: 'empty roles array',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.emptyroles.${RUN_TAG}@vyonex.test.local`,
          password: 'Password123',
          roles: [],
        },
      },
      {
        label: 'SUPER_ADMIN escalation attempt',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.superadmin.${RUN_TAG}@vyonex.test.local`,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.SUPER_ADMIN],
        },
      },
      {
        label: 'participation-only role DEVELOPER',
        payload: {
          fullName: 'Invalid Case',
          email: `tc203.developer.${RUN_TAG}@vyonex.test.local`,
          password: 'Password123',
          roles: ['DEVELOPER'],
        },
      },
    ];

    for (const testCase of invalidCases) {
      if (typeof testCase.payload.email === 'string' && testCase.payload.email.includes('@')) {
        rejectedEmails.push(testCase.payload.email.toLowerCase());
        trackEmail(testCase.payload.email);
      }

      const res = await request(app).post('/api/v1/auth/register').send(testCase.payload);
      expect(res.status, testCase.label).toBe(400);
      expect(res.body.code, testCase.label).toBe('VALIDATION_ERROR');
    }

    expect(await UserModel.countDocuments({ email: { $in: rejectedEmails } })).toBe(0);
  });
});
