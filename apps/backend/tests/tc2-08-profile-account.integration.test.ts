import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import {
  RewardFraudCaseModel,
  UserRewardAchievementModel,
} from '../src/modules/rewards/models/rewardAchievementsReferralsFraud.model';
import {
  RewardEventClaimModel,
  RewardTransactionModel,
  RewardWalletModel,
} from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase();
const PHONE_SEED = String(Date.now()).slice(-7);

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isTc208SyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('tc208.') && lower.endsWith('@vyonex.test.local');
}

function makeMinimalPngBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('IHDR_TC208_AVATAR_PNG'),
  ]);
}

function makeMinimalJpegBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    Buffer.from('TC208_COVER_JPEG'),
  ]);
}

describe('TC2-08: User Profile & Account Management (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedVideoIds: mongoose.Types.ObjectId[] = [];
  const trackedBlockIds: mongoose.Types.ObjectId[] = [];
  const trackedUploadFiles: string[] = [];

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

  function resolveLocalMediaFile(mediaUrl: string, expectedFolder: 'avatars' | 'covers'): string {
    const storageRoot =
      process.env.LOCAL_STORAGE_DIR || path.resolve(process.cwd(), '.test-uploads');
    const filename = path.basename(mediaUrl.split('?')[0]);
    const fullPath = path.resolve(storageRoot, expectedFolder, filename);
    const resolvedRoot = path.resolve(storageRoot, expectedFolder);
    if (!fullPath.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Unsafe tracked upload path computed: ${fullPath}`);
    }
    return fullPath;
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
    for (const filePath of trackedUploadFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    if (mongoose.connection.readyState !== 1) {
      return;
    }
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Refusing cleanup on unexpected database "${mongoose.connection.name}" (expected "vyonex_test")`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 250));

    if (trackedVideoIds.length > 0) {
      await VideoModel.deleteMany({ _id: { $in: trackedVideoIds } });
    }
    if (trackedBlockIds.length > 0) {
      await UserBlockModel.deleteMany({ _id: { $in: trackedBlockIds } });
    }

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isTc208SyntheticEmail(u.email)) {
          throw new Error(
            `Safety abort: tracked user ${u._id.toString()} has non-synthetic email and will not be deleted`,
          );
        }
      }

      await UserBlockModel.deleteMany({
        $or: [{ blockerId: { $in: trackedUserIds } }, { blockedId: { $in: trackedUserIds } }],
      });
      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } });
      await RewardEventClaimModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardTransactionModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardFraudCaseModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserRewardAchievementModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await AdminAuditLogModel.deleteMany({
        targetId: { $in: Array.from(trackedUserIdStrings) },
      });
      await ProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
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

      for (const filePath of trackedUploadFiles) {
        expect(fs.existsSync(filePath)).toBe(false);
      }

      if (mongoose.connection.readyState === 1) {
        if (trackedVideoIds.length > 0) {
          expect(await VideoModel.countDocuments({ _id: { $in: trackedVideoIds } })).toBe(0);
        }
        if (trackedUserIds.length > 0) {
          expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
          expect(await ProfileModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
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
          expect(
            await RewardTransactionModel.countDocuments({ userId: { $in: trackedUserIds } }),
          ).toBe(0);
          expect(
            await RewardEventClaimModel.countDocuments({ userId: { $in: trackedUserIds } }),
          ).toBe(0);
          expect(
            await AdminAuditLogModel.countDocuments({
              targetId: { $in: Array.from(trackedUserIdStrings) },
            }),
          ).toBe(0);
          expect(
            await UserBlockModel.countDocuments({
              $or: [
                { blockerId: { $in: trackedUserIds } },
                { blockedId: { $in: trackedUserIds } },
              ],
            }),
          ).toBe(0);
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

  it('1. checks GET/PATCH /users/me, privileged-field stripping, website SSRF, and confirms district/pinCode drop defect', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const email = `tc208.userme.${RUN_TAG}@vyonex.test.local`;

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC208 User Me',
        email,
        phoneNumber: `+91983${PHONE_SEED}`,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    const token = regRes.body.data.tokens.accessToken as string;
    const userObjId = trackUser(userId, email);

    // Seed initial district & pinCode via /profiles/me
    const initProfRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        location: {
          country: 'India',
          state: 'Karnataka',
          district: 'Bengaluru Urban',
          city: 'Bengaluru',
          pinCode: '560001',
        },
      });
    expect(initProfRes.status).toBe(200);
    expect(initProfRes.body.data.location.district).toBe('Bengaluru Urban');
    expect(initProfRes.body.data.location.pinCode).toBe('560001');

    // GET /users/me omits credential/secret hashes
    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.id).toBe(userId);
    expect(meRes.body.data.location.pinCode).toBe('560001');
    expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');
    expect(JSON.stringify(meRes.body)).not.toContain('emailVerificationTokenHash');

    // Website SSRF & unsafe scheme blocks (zero outbound HTTP made)
    const ssrfRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ website: 'http://127.0.0.1:8080/internal-admin' });
    expect(ssrfRes.status).toBe(400);
    expect(ssrfRes.body.code).toBe('SSRF_BLOCKED');

    const jsUrlRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ website: 'javascript:alert(1)' });
    expect(jsUrlRes.status).toBe(400);
    expect(jsUrlRes.body.code).toBe('VALIDATION_ERROR');

    // PATCH /users/me strips privileged fields and reproduces the district/pinCode drop defect
    const patchRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'TC208 Updated Name',
        location: {
          country: 'India',
          state: 'Maharashtra',
          district: 'Pune',
          city: 'Pune',
          pinCode: '411001',
        },
        roles: [ACCOUNT_ROLES.SUPER_ADMIN],
        activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
        status: 'BLOCKED',
        isVerified: true,
        passwordHash: 'tampered',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.fullName).toBe('TC208 Updated Name');
    expect(patchRes.body.data.roles).toEqual([ACCOUNT_ROLES.FREELANCER]);
    expect(patchRes.body.data.activeRole).toBe(ACCOUNT_ROLES.FREELANCER);
    expect(patchRes.body.data.status).toBe('ACTIVE');
    expect(patchRes.body.data.isVerified).toBe(false);

    // TC2-08-LOC: district and pinCode must be saved and preserved on PATCH /users/me
    expect(patchRes.body.data.location.country).toBe('India');
    expect(patchRes.body.data.location.state).toBe('Maharashtra');
    expect(patchRes.body.data.location.district).toBe('Pune');
    expect(patchRes.body.data.location.city).toBe('Pune');
    expect(patchRes.body.data.location.pinCode).toBe('411001');

    // Partial location update preserves existing district and pinCode
    const partialLocRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ location: { city: 'Pimpri-Chinchwad' } });
    expect(partialLocRes.status).toBe(200);
    expect(partialLocRes.body.data.location.state).toBe('Maharashtra');
    expect(partialLocRes.body.data.location.district).toBe('Pune');
    expect(partialLocRes.body.data.location.city).toBe('Pimpri-Chinchwad');
    expect(partialLocRes.body.data.location.pinCode).toBe('411001');

    const dbUser = await UserModel.findById(userObjId).select('+passwordHash').lean();
    expect(dbUser?.passwordHash).not.toBe('tampered');
  });

  it('2. exercises /profiles/me lifecycle, username checks, companyDetails, portfolio, rewards, verification, and documents SSRF/intro-video gaps', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const ownerEmail = `tc208.owner.${RUN_TAG}@vyonex.test.local`;
    const peerEmail = `tc208.peer.${RUN_TAG}@vyonex.test.local`;

    const [ownerReg, peerReg] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Owner Profile User',
          email: ownerEmail,
          phoneNumber: `+91984${PHONE_SEED}`,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.COMPANY_OWNER],
        }),
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Peer Profile User',
          email: peerEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.FREELANCER],
        }),
    ]);
    expect(ownerReg.status).toBe(201);
    expect(peerReg.status).toBe(201);

    const ownerId = ownerReg.body.data.user.id as string;
    const ownerToken = ownerReg.body.data.tokens.accessToken as string;
    const ownerObjId = trackUser(ownerId, ownerEmail);

    const peerId = peerReg.body.data.user.id as string;
    const peerToken = peerReg.body.data.tokens.accessToken as string;
    const peerObjId = trackUser(peerId, peerEmail);

    const peerUsername = `tc208p_${CLEAN_TAG}`;
    const ownerUsername = `tc208o_${CLEAN_TAG}`;

    const peerProfSetup = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ username: peerUsername });
    expect(peerProfSetup.status).toBe(200);

    // Invalid username characters (hyphen) rejected by usernameSchema
    const badUsernameRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ username: `tc208-${CLEAN_TAG}` });
    expect(badUsernameRes.status).toBe(400);
    expect(badUsernameRes.body.code).toBe('VALIDATION_ERROR');

    // Create a DRAFT video belonging to peer to test businessIntroVideoId ownership check
    const peerVideo = await VideoModel.create({
      creatorId: peerObjId,
      title: 'TC208 Peer Draft Intro Video',
      description: 'Synthetic draft video owned by peer user.',
      category: 'Technology',
      originalLanguage: 'English',
      status: 'DRAFT',
    });
    trackedVideoIds.push(peerVideo._id as mongoose.Types.ObjectId);

    // Verification fails before Indian state + 6-digit PIN code exist
    const missingLocVerify = await request(app)
      .post('/api/v1/profiles/me/request-verification')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ notes: 'Should fail before location' });
    expect(missingLocVerify.status).toBe(400);
    expect(missingLocVerify.body.code).toBe('INDIA_LOCATION_REQUIRED');

    // /profiles/check-username validations
    const shortUsername = await request(app)
      .get('/api/v1/profiles/check-username?username=ab');
    expect(shortUsername.status).toBe(400);
    expect(shortUsername.body.code).toBe('INVALID_USERNAME');

    const takenCheck = await request(app)
      .get(`/api/v1/profiles/check-username?username=${peerUsername}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(takenCheck.status).toBe(200);
    expect(takenCheck.body.data.available).toBe(false);

    const freeCheck = await request(app)
      .get(`/api/v1/profiles/check-username?username=${ownerUsername}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(freeCheck.status).toBe(200);
    expect(freeCheck.body.data.available).toBe(true);

    // Conflict when attempting to claim peer's username
    const conflictRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ username: peerUsername });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('USERNAME_TAKEN');

    // Valid comprehensive business profile update
    const fullPatchRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        username: ownerUsername,
        professionalCategory: 'Enterprise SaaS',
        industry: 'Information Technology',
        bio: 'Building regulated B2B enterprise workflows across India.',
        skills: ['TypeScript', 'Node.js', 'MongoDB'],
        operatingAddress: {
          addressLine: '42 Residency Road',
          country: 'India',
          state: 'Karnataka',
          district: 'Bengaluru Urban',
          city: 'Bengaluru',
          pinCode: '560001',
        },
        serviceAreas: {
          scope: 'STATE',
          states: ['Karnataka', 'Maharashtra'],
          districts: ['Bengaluru Urban'],
          cities: ['Bengaluru'],
        },
        companyDetails: {
          companyName: 'TC208 Enterprise Solutions Pvt Ltd',
          registrationType: 'Private Limited',
          teamSize: '11-50',
          foundedYear: 2024,
          headquarters: 'Bengaluru',
          gstOrTaxId: '29AABCT1234Z1Z5',
        },
        socialLinks: { linkedin: 'https://linkedin.com/company/vyonex-test' },
        portfolio: [
          {
            title: 'VYONEX Workflow Engine',
            description: 'Synthetic portfolio project entry.',
            url: 'https://vyonex.in/case-study',
            category: 'B2B',
            year: 2025,
          },
        ],
        privacy: { showEmail: false, showPhone: false, allowMessagesFrom: 'FOLLOWERS' },
      });
    expect(fullPatchRes.status).toBe(200);
    expect(fullPatchRes.body.data.username).toBe(ownerUsername);
    expect(fullPatchRes.body.data.companyDetails.companyName).toBe(
      'TC208 Enterprise Solutions Pvt Ltd',
    );
    expect(fullPatchRes.body.data.portfolio[0]?.id).toBeTruthy();
    expect(fullPatchRes.body.data.indiaEligibilityStatus).toBe('ELIGIBLE');

    const dbOwner = await UserModel.findById(ownerObjId).lean();
    expect(dbOwner?.businessName).toBe('TC208 Enterprise Solutions Pvt Ltd');
    expect(dbOwner?.onboardingCompleted).toBe(true);

    // Check own username availability returns true for caller's current username
    const selfAvailable = await request(app)
      .get(`/api/v1/profiles/check-username?username=${ownerUsername}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(selfAvailable.status).toBe(200);
    expect(selfAvailable.body.data.available).toBe(true);

    // PROFILE_COMPLETED reward claim is idempotent across repeated updates
    const claimsBeforeSecondSave = await RewardEventClaimModel.countDocuments({
      userId: ownerObjId,
      activitySource: 'PROFILE_COMPLETED',
    });
    expect(claimsBeforeSecondSave).toBeLessThanOrEqual(1);

    // Request business verification succeeds now that state + PIN exist
    const verifyReqRes = await request(app)
      .post('/api/v1/profiles/me/request-verification')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ notes: 'TC208 verification submission' });
    expect(verifyReqRes.status).toBe(200);
    expect(verifyReqRes.body.data.businessVerificationStatus).toBe('PENDING');

    // SSRF on socialLinks blocked (zero outbound calls)
    const socialSsrf = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ socialLinks: { github: 'http://169.254.169.254/latest/meta-data/' } });
    expect(socialSsrf.status).toBe(400);
    expect(socialSsrf.body.code).toBe('SSRF_BLOCKED');

    // TC2-08-SSRF: Enforce assertSafeExternalUrl across avatarUrl, coverImageUrl, and portfolio URLs (zero outbound fetch)
    const avatarLoopback = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ avatarUrl: 'http://127.0.0.1:8080/internal-avatar.png' });
    expect(avatarLoopback.status).toBe(400);
    expect(avatarLoopback.body.code).toBe('SSRF_BLOCKED');

    const coverMetadata = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ coverImageUrl: 'http://169.254.169.254/latest/meta-data/' });
    expect(coverMetadata.status).toBe(400);
    expect(coverMetadata.body.code).toBe('SSRF_BLOCKED');

    const portfolioLoopbackUrl = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        portfolio: [
          {
            title: 'Internal Loopback Portfolio URL',
            url: 'http://127.0.0.1:8080/internal-port',
          },
        ],
      });
    expect(portfolioLoopbackUrl.status).toBe(400);
    expect(portfolioLoopbackUrl.body.code).toBe('SSRF_BLOCKED');

    const portfolioPrivateImg = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        portfolio: [
          {
            title: 'Private Portfolio Image URL',
            imageUrl: 'http://10.0.0.1/private-img.png',
          },
        ],
      });
    expect(portfolioPrivateImg.status).toBe(400);
    expect(portfolioPrivateImg.body.code).toBe('SSRF_BLOCKED');

    // Safe external HTTPS URLs succeed
    const safeExternalRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        avatarUrl: 'https://cdn.vyonex.in/avatars/owner.png',
        coverImageUrl: 'https://cdn.vyonex.in/covers/owner.png',
        portfolio: [
          {
            title: 'Public Safe Case Study',
            url: 'https://vyonex.in/case-study',
            imageUrl: 'https://cdn.vyonex.in/portfolio/case.png',
          },
        ],
      });
    expect(safeExternalRes.status).toBe(200);
    expect(safeExternalRes.body.data.avatarUrl).toBe('https://cdn.vyonex.in/avatars/owner.png');
    expect(safeExternalRes.body.data.coverImageUrl).toBe('https://cdn.vyonex.in/covers/owner.png');
    expect(safeExternalRes.body.data.portfolio[0]?.url).toBe('https://vyonex.in/case-study');

    // Item 6: Validate businessIntroVideoId ownership and existence
    const peerVideoBindRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ businessIntroVideoId: peerVideo._id.toString() });
    expect(peerVideoBindRes.status).toBe(403);
    expect(peerVideoBindRes.body.code).toBe('VIDEO_OWNERSHIP_REQUIRED');

    const nonexistentVideoId = new mongoose.Types.ObjectId().toString();
    const missingVideoBindRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ businessIntroVideoId: nonexistentVideoId });
    expect(missingVideoBindRes.status).toBe(404);
    expect(missingVideoBindRes.body.code).toBe('VIDEO_NOT_FOUND');

    const ownerVideo = await VideoModel.create({
      creatorId: ownerObjId,
      title: 'TC208 Owner Intro Pitch Video',
      description: 'Valid creator intro pitch for profile linking',
      category: 'Startup Ideas',
      originalLanguage: 'English',
      status: 'PUBLISHED',
      durationSeconds: 30,
      fileSizeBytes: 2048,
      storageProvider: 'local',
    });
    trackedVideoIds.push(ownerVideo._id as mongoose.Types.ObjectId);

    const ownerVideoBindRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ businessIntroVideoId: ownerVideo._id.toString() });
    expect(ownerVideoBindRes.status).toBe(200);
    expect(ownerVideoBindRes.body.data.businessIntroVideoId).toBe(ownerVideo._id.toString());

    const claimsAfterRepeatedSaves = await RewardEventClaimModel.countDocuments({
      userId: ownerObjId,
      activitySource: 'PROFILE_COMPLETED',
    });
    expect(claimsAfterRepeatedSaves).toBe(claimsBeforeSecondSave);
  });

  it('3. checks public profile lookup by ID and username, privacy toggles, UserBlockModel (403), 404, and BLOCKED profile exposure', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const ownerEmail = `tc208.pubowner.${RUN_TAG}@vyonex.test.local`;
    const viewerEmail = `tc208.pubviewer.${RUN_TAG}@vyonex.test.local`;
    const ownerPhone = `+91985${PHONE_SEED}`;

    const [ownerReg, viewerReg] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Public Owner',
          email: ownerEmail,
          phoneNumber: ownerPhone,
          password: 'Password123',
        }),
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Public Viewer',
          email: viewerEmail,
          password: 'Password123',
        }),
    ]);
    expect(ownerReg.status).toBe(201);
    expect(viewerReg.status).toBe(201);

    const ownerId = ownerReg.body.data.user.id as string;
    const ownerToken = ownerReg.body.data.tokens.accessToken as string;
    const ownerObjId = trackUser(ownerId, ownerEmail);

    const viewerId = viewerReg.body.data.user.id as string;
    const viewerToken = viewerReg.body.data.tokens.accessToken as string;
    const viewerObjId = trackUser(viewerId, viewerEmail);

    const username = `tc208pub_${CLEAN_TAG}`;
    const ownerSetupRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        username,
        privacy: { showEmail: false, showPhone: false, allowMessagesFrom: 'FOLLOWERS' },
      });
    expect(ownerSetupRes.status).toBe(200);

    // Hidden email/phone for viewer (both by ObjectId and username), visible to owner
    const pubByIdHidden = await request(app)
      .get(`/api/v1/users/${ownerId}/profile`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(pubByIdHidden.status).toBe(200);
    expect(pubByIdHidden.body.data.email).toBeUndefined();
    expect(pubByIdHidden.body.data.phoneNumber).toBeUndefined();

    const pubByUsernameHidden = await request(app).get(`/api/v1/users/${username}/profile`);
    expect(pubByUsernameHidden.status).toBe(200);
    expect(pubByUsernameHidden.body.data.userId).toBe(ownerId);
    expect(pubByUsernameHidden.body.data.email).toBeUndefined();
    expect(pubByUsernameHidden.body.data.phoneNumber).toBeUndefined();

    const pubAsOwner = await request(app)
      .get(`/api/v1/users/${ownerId}/profile`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pubAsOwner.status).toBe(200);
    expect(pubAsOwner.body.data.email).toBe(ownerEmail);
    expect(pubAsOwner.body.data.phoneNumber).toBe(ownerPhone);

    // Toggle showEmail & showPhone on -> viewer can now see them
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ privacy: { showEmail: true, showPhone: true } });

    const pubVisible = await request(app)
      .get(`/api/v1/users/${ownerId}/profile`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(pubVisible.status).toBe(200);
    expect(pubVisible.body.data.email).toBe(ownerEmail);
    expect(pubVisible.body.data.phoneNumber).toBe(ownerPhone);

    // Nonexistent profile -> 404
    const missingProf = await request(app).get(
      `/api/v1/users/${new mongoose.Types.ObjectId().toString()}/profile`,
    );
    expect(missingProf.status).toBe(404);
    expect(missingProf.body.code).toBe('PROFILE_NOT_FOUND');

    // UserBlockModel blocks viewer -> 403 USER_BLOCKED
    const blockDoc = await UserBlockModel.create({
      blockerId: ownerObjId,
      blockedId: viewerObjId,
      reason: 'TC208 block check',
    });
    trackedBlockIds.push(blockDoc._id as mongoose.Types.ObjectId);

    const blockedViewerRes = await request(app)
      .get(`/api/v1/users/${ownerId}/profile`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(blockedViewerRes.status).toBe(403);
    expect(blockedViewerRes.body.code).toBe('USER_BLOCKED');

    // DEF-021: account deletion (status = BLOCKED) blocks public profile access (404 PROFILE_NOT_FOUND)
    const delOwnerRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'TC208 DEF-021 verification' });
    expect(delOwnerRes.status).toBe(200);

    const anonPublicRead = await request(app).get(`/api/v1/users/${ownerId}/profile`);
    expect(anonPublicRead.status).toBe(404);
    expect(anonPublicRead.body.code).toBe('PROFILE_NOT_FOUND');

    const anonPublicByUsername = await request(app).get(`/api/v1/users/${username}/profile`);
    expect(anonPublicByUsername.status).toBe(404);
    expect(anonPublicByUsername.body.code).toBe('PROFILE_NOT_FOUND');
  });

  it('4. enforces profile avatar/cover upload validation, magic-byte checks, and local media retrieval with tracked file cleanup', async () => {
    assertSafeDatabaseAndEmailProvider();

    const prevEnforceMagic = process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
    process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';

    try {
      const app = createApp();
      const email = `tc208.media.${RUN_TAG}@vyonex.test.local`;

      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'TC208 Media User',
          email,
          password: 'Password123',
        });
      expect(regRes.status).toBe(201);
      const token = regRes.body.data.tokens.accessToken as string;
      trackUser(regRes.body.data.user.id as string, email);

      // No file provided
      const noMedia = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`);
      expect(noMedia.status).toBe(400);
      expect(noMedia.body.code).toBe('NO_MEDIA_PROVIDED');

      // Empty 0-byte upload
      const emptyUpload = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', Buffer.alloc(0), { filename: 'empty.png', contentType: 'image/png' });
      expect(emptyUpload.status).toBe(400);
      expect(emptyUpload.body.code).toBe('EMPTY_UPLOAD');

      // Unsupported extension / MIME
      const badExt = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', Buffer.from('GIF89a'), { filename: 'anim.gif', contentType: 'image/gif' });
      expect(badExt.status).toBe(400);

      // PE executable spoofed as PNG
      const peSpoof = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', Buffer.from([0x4d, 0x5a, 0x90, 0x00]), {
          filename: 'malware.png',
          contentType: 'image/png',
        });
      expect(peSpoof.status).toBe(400);
      expect(peSpoof.body.code).toBe('MALICIOUS_FILE_BLOCKED');

      // Plain text disguised as JPEG cover
      const fakeJpeg = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`)
        .attach('cover', Buffer.from('not-a-real-jpeg'), {
          filename: 'cover.jpg',
          contentType: 'image/jpeg',
        });
      expect(fakeJpeg.status).toBe(400);
      expect(fakeJpeg.body.code).toBe('INVALID_IMAGE_SIGNATURE');

      // Valid PNG avatar + JPEG cover
      const validUpload = await request(app)
        .post('/api/v1/profiles/me/media')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', makeMinimalPngBuffer(), {
          filename: 'avatar.png',
          contentType: 'image/png',
        })
        .attach('cover', makeMinimalJpegBuffer(), {
          filename: 'cover.jpg',
          contentType: 'image/jpeg',
        });
      expect(validUpload.status).toBe(200);

      const avatarUrl = validUpload.body.data.avatarUrl as string;
      const coverUrl = validUpload.body.data.coverImageUrl as string;
      expect(avatarUrl).toContain('/api/v1/media/avatars/');
      expect(coverUrl).toContain('/api/v1/media/covers/');

      const avatarPath = resolveLocalMediaFile(avatarUrl, 'avatars');
      const coverPath = resolveLocalMediaFile(coverUrl, 'covers');
      trackedUploadFiles.push(avatarPath, coverPath);
      expect(fs.existsSync(avatarPath)).toBe(true);
      expect(fs.existsSync(coverPath)).toBe(true);

      // Media endpoints serve uploaded avatar & cover
      const avatarPathname = avatarUrl.startsWith('http') ? new URL(avatarUrl).pathname : avatarUrl;
      const coverPathname = coverUrl.startsWith('http') ? new URL(coverUrl).pathname : coverUrl;
      const getAvatar = await request(app).get(avatarPathname);
      expect(getAvatar.status).toBe(200);
      const getCover = await request(app).get(coverPathname);
      expect(getCover.status).toBe(200);
    } finally {
      if (prevEnforceMagic === undefined) {
        delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
      } else {
        process.env.ENFORCE_MAGIC_BYTES_IN_TEST = prevEnforceMagic;
      }
    }
  });

  it('5. verifies role switching, self-assign activeRole fallback, escalation rejections, SUPER_ADMIN preservation, and /roles/permissions', async () => {
    assertSafeDatabaseAndEmailProvider();

    const app = createApp();
    const userEmail = `tc208.roles.${RUN_TAG}@vyonex.test.local`;
    const adminEmail = `tc208.adminroles.${RUN_TAG}@vyonex.test.local`;

    // /roles/permissions requires authentication
    const unauthPerms = await request(app).get('/api/v1/roles/permissions');
    expect(unauthPerms.status).toBe(401);

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'TC208 Role User',
        email: userEmail,
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
      });
    expect(regRes.status).toBe(201);
    const token = regRes.body.data.tokens.accessToken as string;
    trackUser(regRes.body.data.user.id as string, userEmail);

    const authPerms = await request(app)
      .get('/api/v1/roles/permissions')
      .set('Authorization', `Bearer ${token}`);
    expect(authPerms.status).toBe(200);
    expect(Array.isArray(authPerms.body.data)).toBe(true);
    expect(authPerms.body.data.length).toBeGreaterThanOrEqual(22);

    // Switch to assigned role succeeds
    const okSwitch = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${token}`)
      .send({ activeRole: ACCOUNT_ROLES.PROJECT_OWNER });
    expect(okSwitch.status).toBe(200);
    expect(okSwitch.body.data.activeRole).toBe(ACCOUNT_ROLES.PROJECT_OWNER);

    // Switch to unassigned valid role -> 403 ROLE_NOT_ASSIGNED
    const unassignedSwitch = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${token}`)
      .send({ activeRole: ACCOUNT_ROLES.SPONSOR });
    expect(unassignedSwitch.status).toBe(403);
    expect(unassignedSwitch.body.code).toBe('ROLE_NOT_ASSIGNED');

    // Switch to invalid/participation-only role -> 400 VALIDATION_ERROR
    const invalidSwitch = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${token}`)
      .send({ activeRole: 'DEVELOPER' });
    expect(invalidSwitch.status).toBe(400);
    expect(invalidSwitch.body.code).toBe('VALIDATION_ERROR');

    // Self-assign rejects SUPER_ADMIN & participation-only roles
    for (const forbiddenRole of [ACCOUNT_ROLES.SUPER_ADMIN, 'INVESTOR']) {
      const badAssign = await request(app)
        .post('/api/v1/roles/self-assign')
        .set('Authorization', `Bearer ${token}`)
        .send({ roles: [ACCOUNT_ROLES.FREELANCER, forbiddenRole] });
      expect(badAssign.status).toBe(400);
      expect(badAssign.body.code).toBe('VALIDATION_ERROR');
    }

    // Valid self-assign replacing activeRole falls back cleanly to first newly assigned role
    const okAssign = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ roles: [ACCOUNT_ROLES.BRAND_ADVERTISER, ACCOUNT_ROLES.MARKETING_PARTNER] });
    expect(okAssign.status).toBe(200);
    expect(okAssign.body.data.roles).toEqual([
      ACCOUNT_ROLES.BRAND_ADVERTISER,
      ACCOUNT_ROLES.MARKETING_PARTNER,
    ]);
    expect(okAssign.body.data.activeRole).toBe(ACCOUNT_ROLES.BRAND_ADVERTISER);

    // Self-assign on synthetic SUPER_ADMIN preserves SUPER_ADMIN in roles
    const adminPassHash = await bcrypt.hash('Tc208Admin!99', 10);
    const syntheticAdmin = await UserModel.create({
      fullName: 'TC208 Admin Role Check',
      email: adminEmail,
      passwordHash: adminPassHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
    });
    trackUser(syntheticAdmin._id, adminEmail);

    const adminUserLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: 'Tc208Admin!99' });
    expect(adminUserLogin.status).toBe(200);

    const adminSelfAssign = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${adminUserLogin.body.data.tokens.accessToken as string}`)
      .send({ roles: [ACCOUNT_ROLES.COMPANY_OWNER] });
    expect(adminSelfAssign.status).toBe(200);
    expect(adminSelfAssign.body.data.roles).toEqual([
      ACCOUNT_ROLES.COMPANY_OWNER,
      ACCOUNT_ROLES.SUPER_ADMIN,
    ]);
  });
});
