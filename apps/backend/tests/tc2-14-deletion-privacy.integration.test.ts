import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { SubscriptionPaymentModel } from '../src/modules/subscriptions/models/billingAndEvents.model';
import {
  SubscriptionModel,
  SubscriptionTrialModel,
} from '../src/modules/subscriptions/models/subscriptionCore.model';
import { privacyService } from '../src/modules/users/privacy.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticTestEmail(email: string, trackedUserIdStrings: Set<string>): boolean {
  const lower = email.trim().toLowerCase();
  if (lower.endsWith('@vyonex.test.local') && lower.startsWith('tc214.')) {
    return true;
  }
  const match = /^deleted-([a-f\d]{24})@anonymized\.vyonex\.local$/.exec(lower);
  return Boolean(match && trackedUserIdStrings.has(match[1]));
}

describe('TC2-14: User Account Deletion and Privacy (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedProfileIds: mongoose.Types.ObjectId[] = [];
  const trackedPaymentIds: mongoose.Types.ObjectId[] = [];
  const trackedEmailHashes = new Set<string>();

  let initialRoleCount = 0;
  let initialPermissionCount = 0;

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedUserIdStrings.has(hex)) {
      trackedUserIdStrings.add(hex);
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Email(email));
    return objId;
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

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isSyntheticTestEmail(u.email, trackedUserIdStrings)) {
          throw new Error(
            `Safety abort: tracked user ${u._id.toString()} has non-synthetic email and will not be deleted`,
          );
        }
      }

      const idStrList = Array.from(trackedUserIdStrings);
      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await ProfileModel.deleteMany({
        $or: [{ userId: { $in: trackedUserIds } }, { _id: { $in: trackedProfileIds } }],
      });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionPaymentModel.deleteMany({
        $or: [{ userId: { $in: trackedUserIds } }, { _id: { $in: trackedPaymentIds } }],
      });
      await AdminAuditLogModel.deleteMany({ targetId: { $in: idStrList } });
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

    if (mongoose.connection.name !== 'vyonex_test') {
      await teardownAtlasTestEnvironment();
      throw new Error(
        `Pre-test safety abort: connected database is "${mongoose.connection.name}", expected "vyonex_test"`,
      );
    }

    const activeProvider = getActiveEmailProvider();
    if (activeProvider.providerName !== 'noop') {
      await teardownAtlasTestEnvironment();
      throw new Error(
        `Pre-test safety abort: active email provider is "${activeProvider.providerName}", expected "noop"`,
      );
    }

    initialRoleCount = await RoleModel.countDocuments();
    initialPermissionCount = await PermissionModel.countDocuments();
  });

  afterAll(async () => {
    try {
      await cleanupTrackedSyntheticRecords();

      if (mongoose.connection.readyState === 1 && trackedUserIds.length > 0) {
        expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
        expect(await RefreshTokenModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await ProfileModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await RewardWalletModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(
          await SubscriptionTrialModel.countDocuments({ userId: { $in: trackedUserIds } }),
        ).toBe(0);
        expect(
          await SubscriptionPaymentModel.countDocuments({ _id: { $in: trackedPaymentIds } }),
        ).toBe(0);
        expect(
          await AdminAuditLogModel.countDocuments({
            targetId: { $in: Array.from(trackedUserIdStrings) },
          }),
        ).toBe(0);
        expect(
          await EmailDispatchLogModel.countDocuments({
            recipientHash: { $in: Array.from(trackedEmailHashes) },
          }),
        ).toBe(0);
        expect(await RoleModel.countDocuments()).toBeGreaterThanOrEqual(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBeGreaterThanOrEqual(
          initialPermissionCount,
        );
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('handles normal synthetic USER deletion, token revocation, login blocking, duplicate calls, and audit behavior', async () => {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');

    const app = createApp();
    const email = `tc214.normal.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC214 Normal User',
        email,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const accessToken = regRes.body.data.tokens.accessToken as string;
    const refreshToken = regRes.body.data.tokens.refreshToken as string;
    const userObjId = trackUser(userId, email);

    const beforeDelTime = Date.now();
    const delRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Closing synthetic TC2-14 test account' });

    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);
    expect(delRes.body.data.requested).toBe(true);
    expect(delRes.body.data.deletionRequestedAt).toBeTruthy();
    expect(delRes.body.data.deletionScheduledAt).toBeTruthy();

    const scheduledMs = new Date(delRes.body.data.deletionScheduledAt).getTime();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    expect(scheduledMs - beforeDelTime).toBeGreaterThanOrEqual(thirtyDaysMs - 10_000);

    const dbUser = await UserModel.findById(userObjId).lean();
    expect(dbUser?.status).toBe('BLOCKED');
    expect(dbUser?.bio).toBe('[Account deletion requested]');
    expect(dbUser?.website).toBeUndefined();
    expect(dbUser?.deletionRequestedAt).toBeInstanceOf(Date);
    expect(dbUser?.deletionScheduledAt).toBeInstanceOf(Date);

    // Refresh tokens immediately revoked
    expect(
      await RefreshTokenModel.countDocuments({
        userId: userObjId,
        revokedAt: { $exists: false },
      }),
    ).toBe(0);
    const revokedTokenDoc = await RefreshTokenModel.findOne({ userId: userObjId }).lean();
    expect(revokedTokenDoc?.revokedReason).toBe('ACCOUNT_DELETION_REQUESTED');

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(401);
    expect(refreshRes.body.code).toBe('TOKEN_REUSE_DETECTED');

    // Existing access token rejected immediately
    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(403);
    expect(meRes.body.code).toBe('ACCOUNT_RESTRICTED');

    // Login rejected after deletion
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123' });
    expect(loginRes.status).toBe(403);
    expect(loginRes.body.code).toBe('ACCOUNT_BLOCKED');

    // Duplicate deletion API request rejected by auth middleware because status is BLOCKED
    const dupDelRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Duplicate request' });
    expect(dupDelRes.status).toBe(403);
    expect(dupDelRes.body.code).toBe('ACCOUNT_RESTRICTED');

      // DEF-022: Verify non-PII compliance audit record was created on deletion request
      const reqAudit = await AdminAuditLogModel.findOne({
        targetId: userId,
        action: 'USER_ACCOUNT_DELETION_REQUESTED',
      }).lean();
      expect(reqAudit).toBeTruthy();
      expect(reqAudit?.actorId.toString()).toBe(userId);
      expect(reqAudit?.targetType).toBe('USER');
      expect(reqAudit?.actorEmail).not.toBe(email);
      expect((reqAudit?.metadata as { deletionScheduledAt?: string } | undefined)?.deletionScheduledAt).toBeTruthy();
  });

  it('rejects synthetic SUPER_ADMIN self-deletion while leaving status and tokens intact', async () => {
    const app = createApp();
    const adminEmail = `tc214.admin.${RUN_TAG}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('Tc214Admin!99', 10);

    const adminUser = await UserModel.create({
      fullName: 'TC214 Synthetic Admin',
      email: adminEmail,
      passwordHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });
    const adminObjId = trackUser(adminUser._id, adminEmail);

    const bootstrapLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: adminEmail, password: 'Tc214Admin!99' });
    expect(bootstrapLogin.status).toBe(200);
    const bootstrapToken = bootstrapLogin.body.data.tokens.accessToken as string;

    const setupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootstrapToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;

    const enableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootstrapToken}`)
      .send({ code: generateTotpCode(secret, 0) });
    expect(enableRes.status).toBe(200);

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        email: adminEmail,
        password: 'Tc214Admin!99',
        mfaCode: generateTotpCode(secret, 1),
      });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.tokens.accessToken as string;

    const userLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: 'Tc214Admin!99' });
    expect(userLogin.status).toBe(200);
    const userScopeToken = userLogin.body.data.tokens.accessToken as string;

    for (const token of [adminToken, userScopeToken]) {
      const delRes = await request(app)
        .post('/api/v1/users/me/delete-account')
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'TC2-14 SUPER_ADMIN block test' });
      expect(delRes.status).toBe(400);
      expect(delRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');
    }

    const persistedAdmin = await UserModel.findById(adminObjId).lean();
    expect(persistedAdmin?.status).toBe('ACTIVE');
    expect(persistedAdmin?.deletionRequestedAt).toBeUndefined();
    expect(
      await RefreshTokenModel.countDocuments({
        userId: adminObjId,
        revokedAt: { $exists: false },
      }),
    ).toBeGreaterThanOrEqual(2);
  });

  it('documents password-reset and missing-user error handling for deleted accounts', async () => {
    const app = createApp();
    const email = `tc214.pwreset.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC214 Password Reset Check',
        email,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const accessToken = regRes.body.data.tokens.accessToken as string;
    const userObjId = trackUser(userId, email);

    const delRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Pre-anonymization reset check' });
    expect(delRes.status).toBe(200);

    // DEF-023: Blocked / deletion-requested accounts cannot obtain reset tokens via forgot-password
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.data).toEqual({ accepted: true });
    expect('emailDelivered' in forgotRes.body.data).toBe(false);
    expect('resetTokenPreview' in forgotRes.body.data).toBe(false);

    const dbBlockedAfterForgot = await UserModel.findById(userObjId)
      .select('+passwordResetTokenHash +passwordResetExpiresAt')
      .lean();
    expect(dbBlockedAfterForgot?.passwordResetTokenHash).toBeUndefined();
    expect(dbBlockedAfterForgot?.passwordResetExpiresAt).toBeUndefined();

    // DEF-023: Pre-existing reset token issued prior to blocking/deletion must also be rejected on reset-password
    const preIssuedRawToken = 'pre_issued_reset_token_over_20_chars_for_tc214_def023';
    const preIssuedHash = crypto.createHash('sha256').update(preIssuedRawToken).digest('hex');
    const hashBeforeAttempt = (
      await UserModel.findById(userObjId).select('+passwordHash').lean()
    )?.passwordHash;
    await UserModel.updateOne(
      { _id: userObjId },
      {
        $set: {
          passwordResetTokenHash: preIssuedHash,
          passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      },
    );

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: preIssuedRawToken, newPassword: 'NewPassword123' });
    expect(resetRes.status).toBe(403);
    expect(resetRes.body.code).toBe('ACCOUNT_BLOCKED');

    const dbBlockedAfterReset = await UserModel.findById(userObjId)
      .select('+passwordHash +passwordResetTokenHash')
      .lean();
    expect(dbBlockedAfterReset?.passwordHash).toBe(hashBeforeAttempt);
    expect(dbBlockedAfterReset?.passwordResetTokenHash).toBeUndefined();

    const blockedNewPassLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewPassword123' });
    expect(blockedNewPassLoginRes.status).toBe(401);
    expect(blockedNewPassLoginRes.body.code).toBe('INVALID_CREDENTIALS');

    const blockedOrigPassLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123' });
    expect(blockedOrigPassLoginRes.status).toBe(403);
    expect(blockedOrigPassLoginRes.body.code).toBe('ACCOUNT_BLOCKED');

    // Unauthenticated missing user check
    const unauthRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .send({});
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.code).toBe('UNAUTHORIZED');

    // Deleted DB record with valid JWT -> 401 USER_NOT_FOUND in authenticate middleware
    const ghostEmail = `tc214.ghost.${RUN_TAG}@vyonex.test.local`;
    const ghostReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC214 Ghost User',
        email: ghostEmail,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(ghostReg.status).toBe(201);
    const ghostId = ghostReg.body.data.user.id as string;
    const ghostToken = ghostReg.body.data.tokens.accessToken as string;
    const ghostObjId = trackUser(ghostId, ghostEmail);
    await UserModel.deleteOne({ _id: ghostObjId });

    const missingAuthRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${ghostToken}`)
      .send({});
    expect(missingAuthRes.status).toBe(401);
    expect(missingAuthRes.body.code).toBe('USER_NOT_FOUND');

    // Direct service call on nonexistent ObjectId throws NotFoundError (404 USER_NOT_FOUND)
    await expect(
      privacyService.requestAccountDeletion(new mongoose.Types.ObjectId().toString()),
    ).rejects.toMatchObject({ statusCode: 404, code: 'USER_NOT_FOUND' });

    // Confirm original deleted userObjId remains cleanly tracked for afterAll cleanup
    expect(await UserModel.countDocuments({ _id: userObjId })).toBe(1);
  });

  it('executes scheduled PII and profile anonymization, checks location & financial retention, idempotency, visibility, and post-anonymization re-registration', async () => {
    const app = createApp();
    const email = `tc214.full.${RUN_TAG}@vyonex.test.local`;
    const uniqueSuffix = String(Date.now()).slice(-8);
    const phoneNumber = `+9198${uniqueSuffix}`;
    const searchTag = `Tc214Unique${RUN_TAG.replace(/[^a-zA-Z0-9]/g, '')}`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `${searchTag} Founder`,
        email,
        phoneNumber,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.COMPANY_OWNER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const token = regRes.body.data.tokens.accessToken as string;
    const userObjId = trackUser(userId, email);

    const profileUpdateRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        businessName: 'TC214 Synthetic Labs',
        bio: 'Synthetic business bio before deletion',
        website: 'https://vyonex.in',
        location: {
          country: 'India',
          state: 'Karnataka',
          district: 'Bengaluru Urban',
          city: 'Bengaluru',
          pinCode: '560001',
        },
        skills: ['TypeScript', 'Architecture'],
        interests: ['B2B SaaS'],
      });
    expect(profileUpdateRes.status).toBe(200);

    const createdProfile = await ProfileModel.create({
      userId: userObjId,
      username: `tc214_${RUN_TAG.slice(-10).toLowerCase()}`,
      coverImageUrl: 'https://cdn.example.com/tc214-cover.png',
      operatingAddress: {
        addressLine: '100 MG Road',
        country: 'India',
        state: 'Karnataka',
        district: 'Bengaluru Urban',
        city: 'Bengaluru',
        pinCode: '560001',
      },
      companyDetails: {
        companyName: 'TC214 Synthetic Labs',
        tagline: 'Where Ideas Meet Opportunities',
      },
      socialLinks: {
        linkedin: 'https://linkedin.com/in/tc214-synthetic',
      },
      portfolio: [
        {
          id: 'p1',
          title: 'TC214 Case Study',
          description: 'Synthetic portfolio item',
        },
      ],
    });
    trackedProfileIds.push(createdProfile._id as mongoose.Types.ObjectId);

    const createdPayment = await SubscriptionPaymentModel.create({
      internalPaymentRef: `TC214-PAY-${RUN_TAG}`,
      userId: userObjId,
      subscriptionId: new mongoose.Types.ObjectId(),
      amountPaise: 14900,
      currency: 'INR',
      status: 'CAPTURED',
      paymentMethodCategory: 'UPI_AUTOPAY',
    });
    trackedPaymentIds.push(createdPayment._id as mongoose.Types.ObjectId);

    // Baseline before deletion: Discover includes the active synthetic user
    const discoverBeforeDel = await request(app)
      .get(`/api/v1/discover?type=users&q=${encodeURIComponent(searchTag)}`);
    expect(discoverBeforeDel.status).toBe(200);
    const creatorsBefore = (discoverBeforeDel.body.data.popularCreators ?? []) as Array<{
      userId: string;
    }>;
    const matchedBefore = (discoverBeforeDel.body.data.matchedBusinesses ?? []) as Array<{
      userId: string;
    }>;
    expect(
      [...creatorsBefore, ...matchedBefore].some((p) => p.userId === userId),
    ).toBe(true);

    // Request deletion
    const delRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'TC2-14 full anonymization test' });
    expect(delRes.status).toBe(200);

    // During 30-day window: excluded from Discover, still accessible on public profile (exposed gap), and cannot re-register
    const discoverRes = await request(app)
      .get(`/api/v1/discover?type=users&q=${encodeURIComponent(searchTag)}`);
    expect(discoverRes.status).toBe(200);
    const creatorsAfter = (discoverRes.body.data.popularCreators ?? []) as Array<{
      userId: string;
    }>;
    const matchedAfter = (discoverRes.body.data.matchedBusinesses ?? []) as Array<{
      userId: string;
    }>;
    expect(
      [...creatorsAfter, ...matchedAfter].some((p) => p.userId === userId),
    ).toBe(false);

    // DEF-021: During 30-day grace window after deletion request, public profile must return 404
    const publicBeforeAnon = await request(app).get(`/api/v1/users/${userId}/profile`);
    expect(publicBeforeAnon.status).toBe(404);
    expect(publicBeforeAnon.body.code).toBe('PROFILE_NOT_FOUND');

    const publicByUsernameBeforeAnon = await request(app).get(
      `/api/v1/users/${createdProfile.username}/profile`,
    );
    expect(publicByUsernameBeforeAnon.status).toBe(404);
    expect(publicByUsernameBeforeAnon.body.code).toBe('PROFILE_NOT_FOUND');

    const reregBeforeAnon = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC214 Re-register Too Early',
        email,
        password: 'Password123',
      });
    expect(reregBeforeAnon.status).toBe(409);
    expect(reregBeforeAnon.body.code).toBe('EMAIL_ALREADY_EXISTS');

    // Backdate deletionScheduledAt and run scheduled anonymization
    await UserModel.updateOne(
      { _id: userObjId },
      { $set: { deletionScheduledAt: new Date(Date.now() - 5_000) } },
    );

    const firstAnonCount = await privacyService.processDueAccountDeletions(50);
    expect(firstAnonCount).toBeGreaterThanOrEqual(1);

    const anonymizedUser = await UserModel.findById(userObjId).lean();
    expect(anonymizedUser?.fullName).toBe('Deleted VYONEX User');
    expect(anonymizedUser?.email).toBe(`deleted-${userId}@anonymized.vyonex.local`);
    expect(anonymizedUser?.bio).toBe('[Anonymized after DPDP deletion period]');
    expect(anonymizedUser?.skills).toEqual([]);
    expect(anonymizedUser?.interests).toEqual([]);
    expect(anonymizedUser?.privacyAnonymizedAt).toBeInstanceOf(Date);
    expect(anonymizedUser?.phoneNumber).toBeUndefined();
    expect(anonymizedUser?.avatarUrl).toBeUndefined();
    expect(anonymizedUser?.website).toBeUndefined();
    expect(anonymizedUser?.businessName).toBeUndefined();

    // DEF-020: All personal location fields (country, state, district, city, pinCode) are removed
    expect(anonymizedUser?.location).toBeUndefined();
    expect(anonymizedUser?.location?.country).toBeUndefined();
    expect(anonymizedUser?.location?.state).toBeUndefined();
    expect(anonymizedUser?.location?.district).toBeUndefined();
    expect(anonymizedUser?.location?.city).toBeUndefined();
    expect(anonymizedUser?.location?.pinCode).toBeUndefined();

    // DEF-022: Verify non-PII compliance audit log created for scheduled anonymization
    const anonAudit = await AdminAuditLogModel.findOne({
      targetId: userId,
      action: 'USER_ACCOUNT_ANONYMIZED',
    }).lean();
    expect(anonAudit).toBeTruthy();
    expect(anonAudit?.actorId.toString()).toBe(userId);
    expect(anonAudit?.targetType).toBe('USER');
    expect(anonAudit?.actorEmail).not.toBe(email);
    expect((anonAudit?.metadata as { locationCleared?: boolean } | undefined)?.locationCleared).toBe(
      true,
    );

    // Verify ProfileModel anonymization
    const anonymizedProfile = await ProfileModel.findById(createdProfile._id).lean();
    expect(anonymizedProfile?.username).toBe(`deleted_${userId.slice(-10)}`);
    expect(anonymizedProfile?.portfolio).toEqual([]);
    expect(anonymizedProfile?.coverImageUrl).toBeUndefined();
    expect(anonymizedProfile?.operatingAddress).toBeUndefined();
    expect(anonymizedProfile?.companyDetails?.companyName).toBeUndefined();
    expect(anonymizedProfile?.socialLinks?.linkedin).toBeUndefined();

    // Anonymization idempotency check
    const firstAnonAt = anonymizedUser?.privacyAnonymizedAt?.getTime();
    const secondAnonCount = await privacyService.processDueAccountDeletions(50);
    expect(secondAnonCount).toBe(0);
    const afterSecondAnon = await UserModel.findById(userObjId).lean();
    expect(afterSecondAnon?.privacyAnonymizedAt?.getTime()).toBe(firstAnonAt);

    // Statutory payment and reward wallet records retained
    expect(await SubscriptionPaymentModel.countDocuments({ _id: createdPayment._id })).toBe(1);
    expect(await RewardWalletModel.countDocuments({ userId: userObjId })).toBe(1);

    // DEF-021: Public profile must return 404 after scheduled anonymization (by ID and anonymized username)
    const publicAfterAnon = await request(app).get(`/api/v1/users/${userId}/profile`);
    expect(publicAfterAnon.status).toBe(404);
    expect(publicAfterAnon.body.code).toBe('PROFILE_NOT_FOUND');

    const publicAfterAnonByUsername = await request(app).get(
      `/api/v1/users/deleted_${userId.slice(-10)}/profile`,
    );
    expect(publicAfterAnonByUsername.status).toBe(404);
    expect(publicAfterAnonByUsername.body.code).toBe('PROFILE_NOT_FOUND');

    // Original email and phoneNumber can now register a brand-new account cleanly
    const reregAfterAnon = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC214 Fresh Account',
        email,
        phoneNumber,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(reregAfterAnon.status).toBe(201);
    const freshUserId = reregAfterAnon.body.data.user.id as string;
    expect(freshUserId).not.toBe(userId);
    trackUser(freshUserId, email);
  });
});
