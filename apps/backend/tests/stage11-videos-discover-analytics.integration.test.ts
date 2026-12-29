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
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { VideoAnalyticsModel } from '../src/modules/analytics/videoAnalytics.model';
import { VideoViewSessionModel } from '../src/modules/analytics/videoViewSession.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { CommentModel } from '../src/modules/interactions/comment.model';
import { LikeModel } from '../src/modules/interactions/like.model';
import { SavedVideoModel } from '../src/modules/interactions/savedVideo.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ReportModel } from '../src/modules/reports/report.model';
import {
  UserReferralCodeModel,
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
import { HashtagModel } from '../src/modules/videos/hashtag.model';
import { ModerationHistoryModel } from '../src/modules/videos/moderationHistory.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').toLowerCase();

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('st11a.') && lower.endsWith('@vyonex.test.local');
}

function makeMinimalMp4Buffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
    Buffer.from('STAGE11_MP4_STREAM'),
  ]);
}

function makeMinimalPngBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('STAGE11_PNG_THUMB'),
  ]);
}

function resolveLocalFile(mediaUrl: string, folder: 'videos' | 'thumbnails'): string {
  const storageRoot =
    process.env.LOCAL_STORAGE_DIR || path.resolve(process.cwd(), '.test-uploads');
  const filename = path.basename(mediaUrl.split('?')[0]);
  const fullPath = path.resolve(storageRoot, folder, filename);
  const resolvedRoot = path.resolve(storageRoot, folder);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`Unsafe media path computed: ${fullPath}`);
  }
  return fullPath;
}

describe('Stage 11 Suite A: Videos, Moderation, Discover, Interactions, Reports, Analytics & Rewards (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedVideoIds: mongoose.Types.ObjectId[] = [];
  const trackedVideoIdStrings = new Set<string>();
  const trackedHashtags = new Set<string>();
  const trackedReportIds: mongoose.Types.ObjectId[] = [];
  const trackedUploadFiles: string[] = [];

  let initialRoleCount = 0;
  let initialPermissionCount = 0;
  let initialUserCount = 0;
  let initialVideoCount = 0;
  let adminSeq = 0;

  function assertSafeEnv(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Safety abort: connected DB is "${mongoose.connection.name}", expected "vyonex_test"`,
      );
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `Safety abort: email provider is "${getActiveEmailProvider().providerName}", expected "noop"`,
      );
    }
  }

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

  function trackVideo(id: string | mongoose.Types.ObjectId): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedVideoIdStrings.has(hex)) {
      trackedVideoIdStrings.add(hex);
      trackedVideoIds.push(objId);
    }
    return objId;
  }

  async function createAuthenticatedAdmin(app: ReturnType<typeof createApp>) {
    adminSeq += 1;
    const adminEmail = `st11a.admin.${adminSeq}.${RUN_TAG}@vyonex.test.local`;
    const password = `St11Admin!${CLEAN_TAG.slice(-4)}`;
    const passwordHash = await bcrypt.hash(password, 10);

    const adminDoc = await UserModel.create({
      fullName: 'Stage11 SuiteA Admin',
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
    const adminObjId = trackUser(adminDoc._id, adminEmail);

    const bootLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: adminEmail, password });
    expect(bootLogin.status).toBe(200);
    const bootToken = bootLogin.body.data.tokens.accessToken as string;

    const setupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;

    const enableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootToken}`)
      .send({ code: generateTotpCode(secret, 0) });
    expect(enableRes.status).toBe(200);

    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: adminEmail, password, mfaCode: generateTotpCode(secret, 1) });
    expect(loginRes.status).toBe(200);

    return {
      adminId: adminObjId.toString(),
      adminObjId,
      adminToken: loginRes.body.data.tokens.accessToken as string,
    };
  }

  async function cleanupTrackedRecords(): Promise<void> {
    for (const filePath of trackedUploadFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    if (mongoose.connection.readyState !== 1) return;
    assertSafeEnv();

    if (trackedUserIds.length > 0) {
      const users = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of users) {
        if (!isSyntheticEmail(u.email)) {
          throw new Error(`Refusing deletion of non-synthetic user ${u._id.toString()}`);
        }
      }
    }

    if (trackedVideoIds.length > 0) {
      await ModerationHistoryModel.deleteMany({ videoId: { $in: trackedVideoIds } });
      await CommentModel.deleteMany({ videoId: { $in: trackedVideoIds } });
      await LikeModel.deleteMany({
        $or: [
          { targetId: { $in: trackedVideoIds } },
          ...(trackedUserIds.length ? [{ userId: { $in: trackedUserIds } }] : []),
        ],
      });
      await SavedVideoModel.deleteMany({ videoId: { $in: trackedVideoIds } });
      await VideoAnalyticsModel.deleteMany({ videoId: { $in: trackedVideoIds } });
      await VideoViewSessionModel.deleteMany({ videoId: { $in: trackedVideoIds } });
      await VideoModel.deleteMany({ _id: { $in: trackedVideoIds } });
    }

    if (trackedHashtags.size > 0) {
      await HashtagModel.deleteMany({ tag: { $in: Array.from(trackedHashtags) } });
    }

    if (trackedReportIds.length > 0 || trackedUserIds.length > 0) {
      await ReportModel.deleteMany({
        $or: [
          ...(trackedReportIds.length ? [{ _id: { $in: trackedReportIds } }] : []),
          ...(trackedUserIds.length ? [{ reporterId: { $in: trackedUserIds } }] : []),
        ],
      });
    }

    if (trackedUserIds.length > 0) {
      const userIdStrs = Array.from(trackedUserIdStrings);
      const videoIdStrs = Array.from(trackedVideoIdStrings);
      await UserBlockModel.deleteMany({
        $or: [{ blockerId: { $in: trackedUserIds } }, { blockedId: { $in: trackedUserIds } }],
      });
      await NotificationModel.deleteMany({
        $or: [{ recipientId: { $in: trackedUserIds } }, { actorId: { $in: trackedUserIds } }],
      });
      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserReferralCodeModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardEventClaimModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardTransactionModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserRewardAchievementModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await ProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
      await AdminAuditLogModel.deleteMany({
        $or: [
          { actorId: { $in: trackedUserIds } },
          { targetId: { $in: [...userIdStrs, ...videoIdStrs] } },
        ],
      });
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
    assertSafeEnv();
    initialRoleCount = await RoleModel.countDocuments();
    initialPermissionCount = await PermissionModel.countDocuments();
    initialUserCount = await UserModel.countDocuments();
    initialVideoCount = await VideoModel.countDocuments();
  });

  afterAll(async () => {
    try {
      await cleanupTrackedRecords();

      for (const filePath of trackedUploadFiles) {
        expect(fs.existsSync(filePath)).toBe(false);
      }

      if (mongoose.connection.readyState === 1) {
        if (trackedUserIds.length > 0) {
          expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
          expect(await RefreshTokenModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
          expect(await ProfileModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
          expect(await RewardWalletModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        }
        if (trackedVideoIds.length > 0) {
          expect(await VideoModel.countDocuments({ _id: { $in: trackedVideoIds } })).toBe(0);
          expect(
            await ModerationHistoryModel.countDocuments({ videoId: { $in: trackedVideoIds } }),
          ).toBe(0);
        }
        expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);
        expect(await UserModel.countDocuments()).toBe(initialUserCount);
        expect(await VideoModel.countDocuments()).toBe(initialVideoCount);
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. validates video creation, magic-byte media upload, moderation rejection/appeal/approval, feed visibility & pagination', async () => {
    assertSafeEnv();

    const prevMagic = process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
    process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';

    try {
      const app = createApp();
      const creatorEmail = `st11a.creator.${RUN_TAG}@vyonex.test.local`;
      const viewerEmail = `st11a.viewer.${RUN_TAG}@vyonex.test.local`;

      const [creatorReg, viewerReg, admin] = await Promise.all([
        request(app)
          .post('/api/v1/auth/register')
          .send({
            fullName: `St11aCreator${CLEAN_TAG.slice(-5)}`,
            email: creatorEmail,
            password: 'Password123',
            roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
          }),
        request(app)
          .post('/api/v1/auth/register')
          .send({
            fullName: `St11aViewer${CLEAN_TAG.slice(-5)}`,
            email: viewerEmail,
            password: 'Password123',
            roles: [ACCOUNT_ROLES.FREELANCER],
          }),
        createAuthenticatedAdmin(app),
      ]);
      expect(creatorReg.status).toBe(201);
      expect(viewerReg.status).toBe(201);

      const creatorId = creatorReg.body.data.user.id as string;
      const creatorToken = creatorReg.body.data.tokens.accessToken as string;
      trackUser(creatorId, creatorEmail);

      const viewerId = viewerReg.body.data.user.id as string;
      const viewerToken = viewerReg.body.data.tokens.accessToken as string;
      trackUser(viewerId, viewerEmail);

      // Validation errors
      const unauthDraft = await request(app).post('/api/v1/videos').send({ title: 'Test' });
      expect(unauthDraft.status).toBe(401);

      const badDraft = await request(app)
        .post('/api/v1/videos')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          title: 'Hi',
          description: 'Bad',
          category: 'Invalid Category Value',
        });
      expect(badDraft.status).toBe(400);
      expect(badDraft.body.code).toBe('VALIDATION_ERROR');

      // Create valid draft
      const uniqueTag = `st11tag${CLEAN_TAG.slice(-8)}`;
      trackedHashtags.add(uniqueTag.toLowerCase());
      const videoTitle = `Stage11 B2B Growth Pitch ${CLEAN_TAG}`;

      const draftRes = await request(app)
        .post('/api/v1/videos')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          title: videoTitle,
          description: 'Detailed SaaS startup growth playbook for Stage 11 integration verification.',
          category: 'Startup Ideas',
          hashtags: [uniqueTag],
          originalLanguage: 'English',
          durationSeconds: 45,
        });
      expect(draftRes.status).toBe(201);
      const videoId = draftRes.body.data.id as string;
      trackVideo(videoId);
      expect(draftRes.body.data.status).toBe('DRAFT');

      // Non-owner upload blocked (403)
      const peerUploadRes = await request(app)
        .post(`/api/v1/videos/${videoId}/upload`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .attach('video', makeMinimalMp4Buffer(), { filename: 'pitch.mp4', contentType: 'video/mp4' });
      expect(peerUploadRes.status).toBe(403);

      // Spoofed executable header blocked (400 MALICIOUS_FILE_BLOCKED)
      const spoofedRes = await request(app)
        .post(`/api/v1/videos/${videoId}/upload`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .attach('video', Buffer.from([0x4d, 0x5a, 0x90, 0x00]), {
          filename: 'bad.mp4',
          contentType: 'video/mp4',
        });
      expect(spoofedRes.status).toBe(400);
      expect(spoofedRes.body.code).toBe('MALICIOUS_FILE_BLOCKED');

      // Valid MP4 + PNG upload submits to PENDING_REVIEW
      const uploadRes = await request(app)
        .post(`/api/v1/videos/${videoId}/upload`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .attach('video', makeMinimalMp4Buffer(), { filename: 'pitch.mp4', contentType: 'video/mp4' })
        .attach('thumbnail', makeMinimalPngBuffer(), {
          filename: 'thumb.png',
          contentType: 'image/png',
        });
      expect(uploadRes.status).toBe(200);
      expect(uploadRes.body.data.status).toBe('PENDING_REVIEW');
      expect(uploadRes.body.data.videoUrl).toContain('/api/v1/media/videos/');
      expect(uploadRes.body.data.thumbnailUrl).toContain('/api/v1/media/thumbnails/');
      trackedUploadFiles.push(resolveLocalFile(uploadRes.body.data.videoUrl as string, 'videos'));
      trackedUploadFiles.push(
        resolveLocalFile(uploadRes.body.data.thumbnailUrl as string, 'thumbnails'),
      );

      // Unpublished video MUST NOT appear in public feed, discover, or peer lookup
      const feedBeforeApproval = await request(app).get('/api/v1/videos/feed?tab=for_you&limit=20');
      expect(feedBeforeApproval.status).toBe(200);
      expect(
        (feedBeforeApproval.body.data.items as Array<{ id: string }>).some((v) => v.id === videoId),
      ).toBe(false);

      const peerGetPending = await request(app)
        .get(`/api/v1/videos/${videoId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect([403, 404]).toContain(peerGetPending.status);

      // Normal user blocked from admin moderation routes
      const nonAdminPending = await request(app)
        .get('/api/v1/admin/videos/pending')
        .set('Authorization', `Bearer ${creatorToken}`);
      expect(nonAdminPending.status).toBe(403);

      // Admin sees video in /admin/videos/pending, rejects, creator appeals, admin approves
      const pendingListRes = await request(app)
        .get('/api/v1/admin/videos/pending')
        .set('Authorization', `Bearer ${admin.adminToken}`);
      expect(pendingListRes.status).toBe(200);
      expect(
        (pendingListRes.body.data.items as Array<{ id: string }>).some((v) => v.id === videoId),
      ).toBe(true);

      const rejectRes = await request(app)
        .post(`/api/v1/admin/videos/${videoId}/reject`)
        .set('Authorization', `Bearer ${admin.adminToken}`)
        .send({ reason: 'Stage11 synthetic moderation check requires metadata update' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('REJECTED');

      const appealRes = await request(app)
        .post(`/api/v1/videos/${videoId}/appeal`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ appealMessage: 'Updated metadata and verified business pitch compliance details.' });
      expect(appealRes.status).toBe(200);
      expect(appealRes.body.data.status).toBe('PENDING_REVIEW');

      const approveRes = await request(app)
        .post(`/api/v1/admin/videos/${videoId}/approve`)
        .set('Authorization', `Bearer ${admin.adminToken}`)
        .send({ notes: 'Approved in Stage 11 moderation test', publishImmediately: true });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('PUBLISHED');

      // Audit logs & Moderation history & Notification verified
      const modHistRes = await request(app)
        .get(`/api/v1/admin/videos/${videoId}/history`)
        .set('Authorization', `Bearer ${admin.adminToken}`);
      expect(modHistRes.status).toBe(200);
      expect((modHistRes.body.data as unknown[]).length).toBeGreaterThanOrEqual(4);
      expect(
        await AdminAuditLogModel.countDocuments({
          targetId: videoId,
          action: { $in: ['ADMIN_VIDEO_REJECTED', 'ADMIN_VIDEO_APPROVED'] },
        }),
      ).toBeGreaterThanOrEqual(2);

      // Creator feed & public feed visibility + pagination
      const feedAfterApproval = await request(app).get(
        '/api/v1/videos/feed?tab=business_ideas&limit=10',
      );
      expect(feedAfterApproval.status).toBe(200);
      expect(
        (feedAfterApproval.body.data.items as Array<{ id: string }>).some((v) => v.id === videoId),
      ).toBe(true);

      const page1 = await request(app).get('/api/v1/videos/feed?tab=for_you&limit=1');
      expect(page1.status).toBe(200);
      expect((page1.body.data.items as unknown[]).length).toBeLessThanOrEqual(1);
    } finally {
      if (prevMagic === undefined) delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
      else process.env.ENFORCE_MAGIC_BYTES_IN_TEST = prevMagic;
    }
  });

  it('2. tests video interactions (like/save/share/comments), content reporting, admin report resolution, and cross-module user blocking', async () => {
    assertSafeEnv();
    const app = createApp();

    const ownerEmail = `st11a.intowner.${RUN_TAG}@vyonex.test.local`;
    const peerEmail = `st11a.intpeer.${RUN_TAG}@vyonex.test.local`;
    const thirdEmail = `st11a.intthird.${RUN_TAG}@vyonex.test.local`;

    const [ownerReg, peerReg, thirdReg, admin] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Int Owner', email: ownerEmail, password: 'Password123' }),
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Int Peer', email: peerEmail, password: 'Password123' }),
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Int Third', email: thirdEmail, password: 'Password123' }),
      createAuthenticatedAdmin(app),
    ]);

    const ownerId = ownerReg.body.data.user.id as string;
    const ownerToken = ownerReg.body.data.tokens.accessToken as string;
    const ownerObjId = trackUser(ownerId, ownerEmail);

    const peerId = peerReg.body.data.user.id as string;
    const peerToken = peerReg.body.data.tokens.accessToken as string;
    trackUser(peerId, peerEmail);

    const thirdId = thirdReg.body.data.user.id as string;
    const thirdToken = thirdReg.body.data.tokens.accessToken as string;
    trackUser(thirdId, thirdEmail);

    const videoDoc = await VideoModel.create({
      creatorId: ownerObjId,
      title: `Stage11 Interactions Video ${CLEAN_TAG}`,
      description: 'Published synthetic video for interaction and reporting verification.',
      category: 'Technology',
      hashtags: [`st11tech${CLEAN_TAG.slice(-6)}`],
      originalLanguage: 'English',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      durationSeconds: 30,
      fileSizeBytes: 1024,
      storageProvider: 'local',
    });
    const videoId = videoDoc._id.toString();
    trackVideo(videoId);
    trackedHashtags.add(`st11tech${CLEAN_TAG.slice(-6)}`);

    // Like & idempotent re-like & unlike
    const like1 = await request(app)
      .post(`/api/v1/videos/${videoId}/like`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(like1.status).toBe(200);
    expect(like1.body.data.likesCount).toBe(1);

    const like2 = await request(app)
      .post(`/api/v1/videos/${videoId}/like`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(like2.status).toBe(200);
    expect(like2.body.data.likesCount).toBe(1);

    const saveRes = await request(app)
      .post(`/api/v1/videos/${videoId}/save`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(saveRes.status).toBe(200);

    const savedList = await request(app)
      .get('/api/v1/videos/saved')
      .set('Authorization', `Bearer ${peerToken}`);
    expect(savedList.status).toBe(200);
    expect(
      (savedList.body.data.items as Array<{ id: string }>).some((v) => v.id === videoId),
    ).toBe(true);

    const unlikeRes = await request(app)
      .delete(`/api/v1/videos/${videoId}/like`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(unlikeRes.status).toBe(200);
    expect(unlikeRes.body.data.likesCount).toBe(0);

    const shareRes = await request(app).post(`/api/v1/videos/${videoId}/share`);
    expect(shareRes.status).toBe(200);

    // Comment CRUD & ownership enforcement
    const commentRes = await request(app)
      .post(`/api/v1/videos/${videoId}/comments`)
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ content: 'Great technical breakdown for SaaS teams!' });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.data.id as string;

    const thirdEditRes = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${thirdToken}`)
      .send({ content: 'Hijacked comment edit' });
    expect(thirdEditRes.status).toBe(403);

    const ownerEditRes = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ content: 'Updated SaaS comment text' });
    expect(ownerEditRes.status).toBe(200);
    expect(ownerEditRes.body.data.content).toBe('Updated SaaS comment text');

    const likeCommentRes = await request(app)
      .post(`/api/v1/comments/${commentId}/like`)
      .set('Authorization', `Bearer ${thirdToken}`);
    expect(likeCommentRes.status).toBe(200);

    // Content report + admin report resolution
    const reportRes = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({
        targetType: 'VIDEO',
        targetId: videoId,
        reason: 'Synthetic Stage 11 moderation report test',
        details: 'Testing end-to-end report pipeline.',
      });
    expect(reportRes.status).toBe(201);
    const reportId = reportRes.body.data.id as string;
    trackedReportIds.push(new mongoose.Types.ObjectId(reportId));

    const resolveRes = await request(app)
      .patch(`/api/v1/admin/reports/${reportId}/resolve`)
      .set('Authorization', `Bearer ${admin.adminToken}`)
      .send({ status: 'REVIEWED', resolutionNotes: 'Verified synthetic report cleanly' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('REVIEWED');

    // Cross-module block enforcement: owner blocks peer -> peer cannot comment or see owner's videos in feed
    const blockRes = await request(app)
      .post(`/api/v1/users/${peerId}/block`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(blockRes.status).toBe(200);

    const blockedCommentRes = await request(app)
      .post(`/api/v1/videos/${videoId}/comments`)
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ content: 'Should be blocked from commenting' });
    expect(blockedCommentRes.status).toBe(403);

    const feedForBlockedPeer = await request(app)
      .get('/api/v1/videos/feed?tab=for_you&limit=25')
      .set('Authorization', `Bearer ${peerToken}`);
    expect(feedForBlockedPeer.status).toBe(200);
    expect(
      (feedForBlockedPeer.body.data.items as Array<{ id: string }>).some((v) => v.id === videoId),
    ).toBe(false);

    const unblockRes = await request(app)
      .delete(`/api/v1/users/${peerId}/block`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(unblockRes.status).toBe(200);

    const delCommentRes = await request(app)
      .delete(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(delCommentRes.status).toBe(200);
  });

  it('3. verifies Discover search filtering, regex metacharacter safety, and exclusion of BLOCKED and SUPER_ADMIN accounts', async () => {
    assertSafeEnv();
    const app = createApp();

    const searchToken = `St11Disc${CLEAN_TAG.slice(-8)}`;
    const activeEmail = `st11a.discactive.${RUN_TAG}@vyonex.test.local`;
    const blockedEmail = `st11a.discblocked.${RUN_TAG}@vyonex.test.local`;

    const [activeReg, admin] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: `${searchToken} Active Biz`,
          email: activeEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.COMPANY_OWNER],
        }),
      createAuthenticatedAdmin(app),
    ]);
    const activeId = activeReg.body.data.user.id as string;
    const activeToken = activeReg.body.data.tokens.accessToken as string;
    const activeObjId = trackUser(activeId, activeEmail);

    // Ensure ProfileModel exists (discover hydrates from ProfileModel)
    const activeProfInit = await request(app)
      .get('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${activeToken}`);
    expect(activeProfInit.status).toBe(200);

    const blockedDoc = await UserModel.create({
      fullName: `${searchToken} Blocked User`,
      email: blockedEmail,
      passwordHash: await bcrypt.hash('BlockedPass123', 10),
      roles: [ACCOUNT_ROLES.FREELANCER],
      activeRole: ACCOUNT_ROLES.FREELANCER,
      status: 'BLOCKED',
    });
    const blockedObjId = trackUser(blockedDoc._id, blockedEmail);

    await UserModel.updateOne(
      { _id: admin.adminObjId },
      { $set: { fullName: `${searchToken} SuperAdmin` } },
    );

    const pubVideo = await VideoModel.create({
      creatorId: activeObjId,
      title: `${searchToken} Logistics Platform`,
      description: 'India supply chain automation video.',
      category: 'Business Opportunities',
      hashtags: [searchToken.toLowerCase()],
      originalLanguage: 'English',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      durationSeconds: 40,
      fileSizeBytes: 512,
      storageProvider: 'local',
    });
    trackVideo(pubVideo._id as mongoose.Types.ObjectId);
    trackedHashtags.add(searchToken.toLowerCase());

    const discAll = await request(app).get(
      `/api/v1/discover?type=all&q=${encodeURIComponent(searchToken)}&limit=10`,
    );
    expect(discAll.status).toBe(200);
    const videos = (discAll.body.data.videos ?? []) as Array<{ id: string }>;
    const matchedPeople = [
      ...((discAll.body.data.popularCreators ?? []) as Array<{ userId: string }>),
      ...((discAll.body.data.matchedBusinesses ?? []) as Array<{ userId: string }>),
    ];
    expect(videos.some((v) => v.id === pubVideo._id.toString())).toBe(true);
    expect(matchedPeople.some((p) => p.userId === activeId)).toBe(true);
    expect(matchedPeople.some((p) => p.userId === blockedObjId.toString())).toBe(false);
    expect(matchedPeople.some((p) => p.userId === admin.adminId)).toBe(false);

    // Regex metacharacters must not crash or throw 500
    const regexRes = await request(app).get(
      `/api/v1/discover?type=all&q=${encodeURIComponent('.*+?^$()[]{}|\\')}`,
    );
    expect(regexRes.status).toBe(200);
  });

  it('4. verifies video analytics deduplication, 402/403 entitlement & ownership gating, and rewards dashboard/wallet/referrals', async () => {
    assertSafeEnv();
    const app = createApp();

    const creatorEmail = `st11a.anacreator.${RUN_TAG}@vyonex.test.local`;
    const viewerEmail = `st11a.anaviewer.${RUN_TAG}@vyonex.test.local`;

    const [creatorReg, viewerReg] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Analytics Creator',
          email: creatorEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
        }),
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Analytics Viewer',
          email: viewerEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.FREELANCER],
        }),
    ]);

    const creatorId = creatorReg.body.data.user.id as string;
    const creatorToken = creatorReg.body.data.tokens.accessToken as string;
    const creatorObjId = trackUser(creatorId, creatorEmail);

    const viewerId = viewerReg.body.data.user.id as string;
    const viewerToken = viewerReg.body.data.tokens.accessToken as string;
    trackUser(viewerId, viewerEmail);

    const pubVideo = await VideoModel.create({
      creatorId: creatorObjId,
      title: `Stage11 Analytics Pitch ${CLEAN_TAG}`,
      description: 'Published video for analytics deduplication and entitlement verification.',
      category: 'Finance',
      originalLanguage: 'English',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      durationSeconds: 20,
      fileSizeBytes: 512,
      storageProvider: 'local',
    });
    const videoId = pubVideo._id.toString();
    trackVideo(videoId);

    // Record impression + duplicate qualified view on same sessionKey -> counted once
    const sessionKey = `sess-${CLEAN_TAG}`;
    const impRes = await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'IMPRESSION', watchDurationSeconds: 0, sessionKey });
    expect(impRes.status).toBe(200);

    const qv1 = await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'QUALIFIED_VIEW', watchDurationSeconds: 8, sessionKey });
    expect(qv1.status).toBe(200);
    expect(qv1.body.data.qualifiedViewCounted).toBe(true);

    const qv2 = await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'QUALIFIED_VIEW', watchDurationSeconds: 12, sessionKey });
    expect(qv2.status).toBe(200);
    expect(qv2.body.data.qualifiedViewCounted).toBe(false);

    // Active trial creator -> 200 with exact counts
    const creatorStats = await request(app)
      .get(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(creatorStats.status).toBe(200);
    expect(creatorStats.body.data.qualifiedViews).toBe(1);
    expect(creatorStats.body.data.impressions).toBe(1);

    // Active trial peer non-owner -> 403
    const peerStats = await request(app)
      .get(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(peerStats.status).toBe(403);

    // Expired trial creator -> 402 SUBSCRIPTION_REQUIRED
    await SubscriptionTrialModel.updateOne(
      { userId: creatorObjId },
      { $set: { status: 'EXPIRED', trialEndsAt: new Date(Date.now() - 60_000) } },
    );
    const expiredStats = await request(app)
      .get(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(expiredStats.status).toBe(402);

    // Rewards endpoints check
    const unauthWallet = await request(app).get('/api/v1/rewards/wallet');
    expect(unauthWallet.status).toBe(401);

    const [levelsRes, dashRes, walletRes, txRes, refGenRes] = await Promise.all([
      request(app).get('/api/v1/rewards/levels'),
      request(app).get('/api/v1/rewards/dashboard').set('Authorization', `Bearer ${creatorToken}`),
      request(app).get('/api/v1/rewards/wallet').set('Authorization', `Bearer ${creatorToken}`),
      request(app)
        .get('/api/v1/rewards/transactions')
        .set('Authorization', `Bearer ${creatorToken}`),
      request(app)
        .post('/api/v1/rewards/referrals/generate')
        .set('Authorization', `Bearer ${creatorToken}`),
    ]);
    expect(levelsRes.status).toBe(200);
    expect((levelsRes.body.data as unknown[]).length).toBeGreaterThanOrEqual(5);
    expect(dashRes.status).toBe(200);
    expect(walletRes.status).toBe(200);
    expect(walletRes.body.data.currentLevel).toBeTruthy();
    expect(txRes.status).toBe(200);
    expect(refGenRes.status).toBe(200);
    expect(refGenRes.body.data.referralCode).toBeTruthy();
  });
});
