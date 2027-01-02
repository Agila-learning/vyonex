import fs from 'fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { signLocalMediaToken } from '../src/common/storage/mediaAccessToken';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { runMediaCleanupSweep } from '../src/common/workers/workerCoordinator';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { UserVideoHistoryModel } from '../src/modules/analytics/userVideoHistory.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { RecommendationFeedbackModel } from '../src/modules/discover/recommendationFeedback.model';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { JobApplicationModel, JobPostingModel } from '../src/modules/jobs/job.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { ConnectionModel, ConnectionRequestModel } from '../src/modules/network/connection.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { FeedPostModel } from '../src/modules/posts/feedPost.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { roleService } from '../src/modules/roles/role.service';
import { StoryModel } from '../src/modules/stories/story.model';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s17d-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const TINY_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const TINY_M4A_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
]);

describe.sequential('Stage 17D Integrated Completion Tests (vyonex_test)', () => {
  const app = createApp();

  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdIdStrs: string[] = [];
  const createdJobIds: mongoose.Types.ObjectId[] = [];
  const createdJobAppIds: mongoose.Types.ObjectId[] = [];
  const createdPostIds: mongoose.Types.ObjectId[] = [];
  const createdStoryIds: mongoose.Types.ObjectId[] = [];
  const createdVideoIds: mongoose.Types.ObjectId[] = [];
  const createdConvIds: mongoose.Types.ObjectId[] = [];
  const createdLocalKeys: string[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function createSyntheticUser(label: string, extra?: { skills?: string[]; industry?: string }) {
    assertSafetyPreconditions();
    const email = `s17d.${label}.${RUN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `S17D ${label}`,
        email,
        password: 'StrongPassword#2026',
        preferredLanguage: 'English',
        roles: ['FREELANCER', 'COMPANY_OWNER'],
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    const objId = new mongoose.Types.ObjectId(userId);
    createdUserIds.push(objId);
    createdIdStrs.push(userId);

    if (extra?.skills || extra?.industry) {
      await UserModel.updateOne(
        { _id: objId },
        {
          $set: {
            ...(extra.skills ? { skills: extra.skills } : {}),
            ...(extra.industry ? { industry: extra.industry } : {}),
          },
        },
      );
    }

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

    const email = `s17d.admin.${label}.${RUN_TAG}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('AdminPass#2026!', 10);
    const adminDoc = await UserModel.create({
      fullName: `S17D Admin ${label}`,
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

  afterAll(async () => {
    vi.restoreAllMocks();
    try {
      for (const key of createdLocalKeys) {
        await getLocalStorageAdapter().deleteObject(key).catch(() => {});
      }
      if (createdJobAppIds.length > 0 || createdJobIds.length > 0) {
        await JobApplicationModel.deleteMany({
          $or: [
            ...(createdJobAppIds.length > 0 ? [{ _id: { $in: createdJobAppIds } }] : []),
            ...(createdJobIds.length > 0 ? [{ jobId: { $in: createdJobIds } }] : []),
          ],
        });
      }
      if (createdJobIds.length > 0) {
        await JobPostingModel.deleteMany({ _id: { $in: createdJobIds } });
      }
      if (createdPostIds.length > 0) {
        await FeedPostModel.deleteMany({ _id: { $in: createdPostIds } });
      }
      if (createdStoryIds.length > 0) {
        await StoryModel.deleteMany({ _id: { $in: createdStoryIds } });
      }
      if (createdVideoIds.length > 0) {
        await VideoModel.deleteMany({ _id: { $in: createdVideoIds } });
      }
      if (createdConvIds.length > 0) {
        await MessageModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationMemberModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationModel.deleteMany({ _id: { $in: createdConvIds } });
      }
      if (createdUserIds.length > 0) {
        await RecommendationFeedbackModel.deleteMany({ userId: { $in: createdUserIds } });
        await UserVideoHistoryModel.deleteMany({ userId: { $in: createdUserIds } });
        await ConnectionRequestModel.deleteMany({
          $or: [{ senderId: { $in: createdUserIds } }, { recipientId: { $in: createdUserIds } }],
        });
        await ConnectionModel.deleteMany({
          $or: [{ userAId: { $in: createdUserIds } }, { userBId: { $in: createdUserIds } }],
        });
        await FollowModel.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
        });
        await UserBlockModel.deleteMany({
          $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }],
        });
        await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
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

  it('1. enforces resume authorization, withdrawal revocation, token expiry, logout-all token invalidation, and orphan file cleanup', async () => {
    const employer = await createSyntheticUser('job-emp');
    const applicant = await createSyntheticUser('job-app');
    const outsider = await createSyntheticUser('job-out');

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${employer.accessToken}`)
      .send({
        companyName: 'FIC Synthetic Corp',
        title: `Platform Engineer ${RUN_TAG}`,
        description: 'Build secure backend APIs and cloud infrastructure across India.',
        workMode: 'REMOTE',
      });
    expect(jobRes.status).toBe(201);
    const jobId = jobRes.body.data.id as string;
    createdJobIds.push(new mongoose.Types.ObjectId(jobId));

    const upRes = await request(app)
      .post('/api/v1/jobs/resume/upload')
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .attach('file', TINY_PDF_BUFFER, 'candidate-resume.pdf');
    expect(upRes.status).toBe(201);
    const resumeKey = upRes.body.data.resumeStorageKey as string;
    createdLocalKeys.push(resumeKey);

    const applyRes = await request(app)
      .post(`/api/v1/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .send({
        coverNote: 'Strong experience in backend security.',
        resumeFileName: upRes.body.data.resumeFileName,
        resumeMimeType: upRes.body.data.resumeMimeType,
        resumeSizeBytes: upRes.body.data.resumeSizeBytes,
        resumeStorageKey: resumeKey,
      });
    expect(applyRes.status).toBe(201);
    const applicationId = applyRes.body.data.id as string;
    createdJobAppIds.push(new mongoose.Types.ObjectId(applicationId));

    const appsList = await request(app)
      .get(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${employer.accessToken}`);
    expect(appsList.status).toBe(200);
    const signedUrl = appsList.body.data.items[0].resumeDownloadUrl as string;
    const mediaPath = signedUrl.replace(/^https?:\/\/[^/]+/, '');

    // Employer downloads via signed token -> 200 with no-store Cache-Control
    const empDownload = await request(app).get(mediaPath);
    expect(empDownload.status).toBe(200);
    expect(empDownload.headers['cache-control']).toBe('no-store, private');

    // Outsider & unauthenticated without token -> uniform 404 (no existence oracle)
    expect(
      (await request(app).get(`/api/v1/media/${resumeKey}`).set('Authorization', `Bearer ${outsider.accessToken}`))
        .status,
    ).toBe(404);
    expect((await request(app).get(`/api/v1/media/${resumeKey}`)).status).toBe(404);

    // Expired signed token -> 401
    const expiredTok = signLocalMediaToken({
      key: resumeKey,
      uid: employer.userId,
      scope: 'USER',
      expiresInSeconds: -5,
    });
    expect((await request(app).get(`/api/v1/media/${resumeKey}?token=${expiredTok}`)).status).toBe(401);

    // Applicant withdraws -> employer's previous signed URL is immediately revoked (404)
    const withdrawRes = await request(app)
      .patch(`/api/v1/jobs/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .send({ status: 'WITHDRAWN' });
    expect(withdrawRes.status).toBe(200);
    expect((await request(app).get(mediaPath)).status).toBe(404);

    // Applicant logs out all devices -> applicant's own old signed URL revoked (401 MEDIA_TOKEN_REVOKED)
    const oldAppTok = signLocalMediaToken({
      key: resumeKey,
      uid: applicant.userId,
      scope: 'USER',
      expiresInSeconds: 900,
    });
    await new Promise((r) => setTimeout(r, 1100));
    await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${applicant.accessToken}`);
    const afterLogoutRes = await request(app).get(`/api/v1/media/${resumeKey}?token=${oldAppTok}`);
    expect(afterLogoutRes.status).toBe(401);
    expect(afterLogoutRes.body.code).toBe('MEDIA_TOKEN_REVOKED');

    // Orphan cleanup removes stale (>24h) unreferenced file while keeping active referenced file
    const orphanRes = await getLocalStorageAdapter().saveFile({
      folder: 'job-resumes',
      originalName: `orphan-${RUN_TAG}.pdf`,
      mimeType: 'application/pdf',
      buffer: TINY_PDF_BUFFER,
    });
    createdLocalKeys.push(orphanRes.key);
    const orphanPath = getLocalStorageAdapter().getAbsoluteFilePath(orphanRes.key);
    const oldTime = new Date(Date.now() - 26 * 60 * 60 * 1000);
    fs.utimesSync(orphanPath, oldTime, oldTime);

    await runMediaCleanupSweep();
    expect(fs.existsSync(orphanPath)).toBe(false);
    expect(fs.existsSync(getLocalStorageAdapter().getAbsoluteFilePath(resumeKey))).toBe(true);
  });

  it('2. enforces RBAC and dedicated moderation workflows across posts, jobs, and stories with audit logs', async () => {
    const creator = await createSyntheticUser('mod-creator');
    const admin = await createSyntheticSuperAdmin('mod');

    const postDoc = await FeedPostModel.create({
      authorId: creator.userId,
      format: 'TEXT',
      title: `Moderation Target Post ${RUN_TAG}`,
      content: 'Synthetic professional update awaiting moderation review.',
      status: 'PUBLISHED',
    });
    createdPostIds.push(postDoc._id);
    createdIdStrs.push(postDoc._id.toString());

    const jobDoc = await JobPostingModel.create({
      posterId: creator.userId,
      companyName: 'Moderation Test Co',
      title: `Moderation Target Job ${RUN_TAG}`,
      description: 'Synthetic role listing awaiting moderation validation.',
      category: 'Technology',
      status: 'OPEN',
    });
    createdJobIds.push(jobDoc._id);
    createdIdStrs.push(jobDoc._id.toString());

    const storyDoc = await StoryModel.create({
      creatorId: creator.userId,
      mediaType: 'IMAGE',
      mediaUrl: 'https://cdn.example.com/story.png',
      caption: `Moderation Story ${RUN_TAG}`,
      privacy: 'PUBLIC',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 24 * 3600_000),
    });
    createdStoryIds.push(storyDoc._id);
    createdIdStrs.push(storyDoc._id.toString());

    // Non-admin user blocked cleanly
    expect(
      (await request(app).get('/api/v1/admin/posts').set('Authorization', `Bearer ${creator.accessToken}`))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/jobs/${jobDoc._id}/moderate`)
          .set('Authorization', `Bearer ${creator.accessToken}`)
          .send({ action: 'REMOVE', reason: 'Unauthorized attempt' })
      ).status,
    ).toBe(403);

    // Search + short reason validation + remove & restore for Post, Job, Story
    const postSearch = await request(app)
      .get(`/api/v1/admin/posts?q=${encodeURIComponent(RUN_TAG)}`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(postSearch.status).toBe(200);
    expect(postSearch.body.data.items.some((p: { id: string }) => p.id === postDoc._id.toString())).toBe(true);

    const shortReason = await request(app)
      .patch(`/api/v1/admin/posts/${postDoc._id}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'REMOVE', reason: 'bad' });
    expect(shortReason.status).toBe(400);

    const rmPost = await request(app)
      .patch(`/api/v1/admin/posts/${postDoc._id}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'REMOVE', reason: 'Policy violation during Stage 17D check' });
    expect(rmPost.status).toBe(200);
    expect(rmPost.body.data.status).toBe('REMOVED_BY_ADMIN');

    const restorePost = await request(app)
      .patch(`/api/v1/admin/posts/${postDoc._id}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'RESTORE', reason: 'Cleared after compliance verification' });
    expect(restorePost.status).toBe(200);
    expect(restorePost.body.data.status).toBe('PUBLISHED');

    const rmJob = await request(app)
      .patch(`/api/v1/admin/jobs/${jobDoc._id}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'REMOVE', reason: 'Misleading job terms test reason' });
    expect(rmJob.status).toBe(200);
    expect(rmJob.body.data.status).toBe('REMOVED_BY_ADMIN');

    const hideStory = await request(app)
      .patch(`/api/v1/admin/stories/${storyDoc._id}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'HIDDEN_BY_ADMIN', reason: 'Story moderation test reason' });
    expect(hideStory.status).toBe(200);
    expect(hideStory.body.data.status).toBe('HIDDEN_BY_ADMIN');

    const auditCount = await AdminAuditLogModel.countDocuments({
      actorId: admin.adminId,
      targetId: { $in: [postDoc._id.toString(), jobDoc._id.toString(), storyDoc._id.toString()] },
    });
    expect(auditCount).toBe(4);
  });

  it('3. enforces complete 7-persona profile privacy matrix across public API, discover, presence, and connections vs followers', async () => {
    const owner = await createSyntheticUser('priv-owner');
    const follower = await createSyntheticUser('priv-fol');
    const connection = await createSyntheticUser('priv-conn');
    const stranger = await createSyntheticUser('priv-stranger');
    const blocked = await createSyntheticUser('priv-blocked');
    const admin = await createSyntheticSuperAdmin('priv-admin');

    // Populate owner profile fields
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        headline: `Confidential Founder ${RUN_TAG}`,
        about: 'Detailed company roadmap and private strategy.',
        servicesOffered: ['Enterprise Cloud', 'Fintech Audit'],
        portfolio: [{ title: 'Private Case Study', description: 'Internal KPI breakdown' }],
        location: { state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pinCode: '600001' },
        privacy: {
          profileVisibility: 'CONNECTIONS_ONLY',
          showEmail: false,
          showPhone: false,
          showPortfolio: false,
          showServices: false,
          showAvailability: false,
          showLocationDetails: false,
        },
      });
    await UserModel.updateOne({ _id: owner.userId }, { $set: { phoneNumber: '+919999988888' } });
    await UserPresenceModel.create({
      userId: owner.userId,
      isOnline: true,
      availability: 'BUSY',
      showOnlineStatus: true,
    });
    await request(app)
      .patch('/api/v1/profiles/me/status-note')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ statusMessage: 'In private board meeting', statusEmoji: '🔒' });

    // Relations: follower (one-way only!), connection (mutual!), blocked (blocked by owner!)
    await request(app)
      .post(`/api/v1/users/${owner.userId}/follow`)
      .set('Authorization', `Bearer ${follower.accessToken}`);
    const reqConn = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${connection.accessToken}`)
      .send({ recipientId: owner.userId });
    await request(app)
      .post(`/api/v1/network/connections/requests/${reqConn.body.data.id}/respond`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ action: 'ACCEPT' });
    await request(app)
      .post(`/api/v1/users/${blocked.userId}/block`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    // Blocked user -> 403
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${owner.userId}/profile`)
          .set('Authorization', `Bearer ${blocked.accessToken}`)
      ).status,
    ).toBe(403);

    // One-way follower & non-connected stranger CANNOT bypass CONNECTIONS_ONLY
    for (const tok of [follower.accessToken, stranger.accessToken]) {
      const res = await request(app)
        .get(`/api/v1/users/${owner.userId}/profile`)
        .set('Authorization', `Bearer ${tok}`);
      expect(res.status).toBe(200);
      expect(res.body.data.privacyRestricted).toBe(true);
      expect(res.body.data.headline).toBeUndefined();
      expect(res.body.data.servicesOffered).toEqual([]);
      expect(res.body.data.portfolio).toEqual([]);
      expect(res.body.data.email).toBeUndefined();
      expect(res.body.data.phoneNumber).toBeUndefined();
      expect(res.body.data.availability).toBeUndefined();
      expect(res.body.data.statusMessage).toBeUndefined();
      expect(res.body.data.location.city).toBeUndefined();
    }

    // Mutual connection CAN view profile body, while field-level hides email/phone/portfolio/services/availability/city!
    const connRes = await request(app)
      .get(`/api/v1/users/${owner.userId}/profile`)
      .set('Authorization', `Bearer ${connection.accessToken}`);
    expect(connRes.status).toBe(200);
    expect(connRes.body.data.privacyRestricted).toBeUndefined();
    expect(connRes.body.data.headline).toContain(RUN_TAG);
    expect(connRes.body.data.servicesOffered).toEqual([]);
    expect(connRes.body.data.portfolio).toEqual([]);
    expect(connRes.body.data.availability).toBeUndefined();
    expect(connRes.body.data.statusMessage).toBeUndefined();
    expect(connRes.body.data.email).toBeUndefined();
    expect(connRes.body.data.location.city).toBeUndefined();

    // Owner & Admin still see full profile
    const ownerRes = await request(app)
      .get('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerRes.body.data.email).toBe(owner.email);
    expect(ownerRes.body.data.portfolio).toHaveLength(1);

    const adminRes = await request(app)
      .get(`/api/v1/users/${owner.userId}/profile`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.privacyRestricted).toBeUndefined();
    expect(adminRes.body.data.email).toBe(owner.email);

    // Switch to FOLLOWERS_ONLY -> follower now sees headline, stranger still redacted
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ privacy: { profileVisibility: 'FOLLOWERS_ONLY' } });
    const folRes = await request(app)
      .get(`/api/v1/users/${owner.userId}/profile`)
      .set('Authorization', `Bearer ${follower.accessToken}`);
    expect(folRes.body.data.privacyRestricted).toBeUndefined();
    expect(folRes.body.data.headline).toContain(RUN_TAG);

    // Presence API redacts availability & statusMessage when showAvailability=false or blocked
    const presForStranger = await request(app)
      .get(`/api/v1/messages/presence?userIds=${owner.userId}`)
      .set('Authorization', `Bearer ${stranger.accessToken}`);
    expect(presForStranger.status).toBe(200);
    expect(presForStranger.body.data[0].availability).toBe('OFFLINE');
    expect(presForStranger.body.data[0].statusMessage).toBeUndefined();

    // Switch to PRIVATE -> omitted from Discover search & redacted for non-owners
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ privacy: { profileVisibility: 'PRIVATE' } });
    const discRes = await request(app)
      .get(`/api/v1/discover?q=${encodeURIComponent(`S17D priv-owner`)}`)
      .set('Authorization', `Bearer ${stranger.accessToken}`);
    expect(
      discRes.body.data.matchedBusinesses.some((p: { userId: string }) => p.userId === owner.userId),
    ).toBe(false);
  });

  it('4. cleans up voice attachment media immediately when voice message is deleted', async () => {
    const alice = await createSyntheticUser('voice-a');
    const bob = await createSyntheticUser('voice-b');
    const outsider = await createSyntheticUser('voice-out');

    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ participantId: bob.userId });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id as string;
    createdConvIds.push(new mongoose.Types.ObjectId(convId));

    const upVoice = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .field('durationSeconds', '7')
      .attach('file', TINY_M4A_BUFFER, 'voice-note.m4a');
    expect(upVoice.status).toBe(201);
    const voiceKey = upVoice.body.data.storageKey as string;
    createdLocalKeys.push(voiceKey);

    const sendRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ content: '', attachments: [upVoice.body.data] });
    expect(sendRes.status).toBe(201);
    const msgId = sendRes.body.data.id as string;

    // Recipient streams 200; outsider gets uniform 404
    expect(
      (await request(app).get(`/api/v1/media/${voiceKey}`).set('Authorization', `Bearer ${bob.accessToken}`))
        .status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/media/${voiceKey}`)
          .set('Authorization', `Bearer ${outsider.accessToken}`)
      ).status,
    ).toBe(404);

    // Delete message -> storage file and attachments cleared, media endpoint returns 404
    const delMsg = await request(app)
      .delete(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(delMsg.status).toBe(200);
    expect(fs.existsSync(getLocalStorageAdapter().getAbsoluteFilePath(voiceKey))).toBe(false);
    expect(
      (await request(app).get(`/api/v1/media/${voiceKey}`).set('Authorization', `Bearer ${bob.accessToken}`))
        .status,
    ).toBe(404);
  });

  it('5. excludes blocked/private/applied/recently-viewed items and supports deduplicated cursor pagination & dismiss in recommendations', async () => {
    const viewer = await createSyntheticUser('rec-viewer', {
      skills: ['TypeScript', 'NodeJS'],
      industry: 'Technology',
    });
    const peer1 = await createSyntheticUser('rec-p1', {
      skills: ['TypeScript', 'React'],
      industry: 'Technology',
    });
    const peer2 = await createSyntheticUser('rec-p2', { skills: ['NodeJS'], industry: 'Technology' });
    const blockedPeer = await createSyntheticUser('rec-blk', {
      skills: ['TypeScript', 'NodeJS'],
      industry: 'Technology',
    });
    const privatePeer = await createSyntheticUser('rec-priv', {
      skills: ['TypeScript', 'NodeJS'],
      industry: 'Technology',
    });

    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${privatePeer.accessToken}`)
      .send({ privacy: { profileVisibility: 'PRIVATE' } });
    await request(app)
      .post(`/api/v1/users/${blockedPeer.userId}/block`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);

    // Create 3 synthetic open jobs to test cursor pagination + applied/dismissed exclusion
    const job1 = await JobPostingModel.create({
      posterId: peer1.userId,
      companyName: 'Rec Co 1',
      title: `TypeScript Role 1 ${RUN_TAG}`,
      description: 'Build reliable backend microservices in TypeScript.',
      category: 'Technology',
      requiredSkills: ['TypeScript'],
      status: 'OPEN',
    });
    const job2 = await JobPostingModel.create({
      posterId: peer2.userId,
      companyName: 'Rec Co 2',
      title: `TypeScript Role 2 ${RUN_TAG}`,
      description: 'Scale API services using NodeJS and MongoDB.',
      category: 'Technology',
      requiredSkills: ['NodeJS'],
      status: 'OPEN',
    });
    const appliedJob = await JobPostingModel.create({
      posterId: peer1.userId,
      companyName: 'Rec Co Applied',
      title: `Already Applied Job ${RUN_TAG}`,
      description: 'Applicant already submitted to this listing.',
      category: 'Technology',
      requiredSkills: ['TypeScript', 'NodeJS'],
      status: 'OPEN',
    });
    const blockedJob = await JobPostingModel.create({
      posterId: blockedPeer.userId,
      companyName: 'Blocked Poster',
      title: `Blocked Poster Job ${RUN_TAG}`,
      description: 'Should never appear to viewer.',
      category: 'Technology',
      requiredSkills: ['TypeScript'],
      status: 'OPEN',
    });
    createdJobIds.push(job1._id, job2._id, appliedJob._id, blockedJob._id);

    const appDoc = await JobApplicationModel.create({
      jobId: appliedJob._id,
      applicantId: viewer.userId,
      status: 'APPLIED',
    });
    createdJobAppIds.push(appDoc._id);

    // Dismiss job1 before querying section
    const dismissRes = await request(app)
      .post('/api/v1/recommendations/dismiss')
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ targetType: 'JOB', targetId: job1._id.toString() });
    expect(dismissRes.status).toBe(200);
    expect(dismissRes.body.data.dismissed).toBe(true);

    // Section jobs excludes blockedJob, appliedJob, AND dismissed job1
    const jobsPage1 = await request(app)
      .get('/api/v1/recommendations/section?section=jobs&limit=1')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(jobsPage1.status).toBe(200);
    const page1Ids = jobsPage1.body.data.items.map((j: { id: string }) => j.id);
    expect(page1Ids).not.toContain(job1._id.toString());
    expect(page1Ids).not.toContain(appliedJob._id.toString());
    expect(page1Ids).not.toContain(blockedJob._id.toString());

    // Paginate professionals with limit=1 and verify zero duplicate users across pages + blocked/private excluded
    const profPage1 = await request(app)
      .get('/api/v1/recommendations/section?section=professionals&limit=1')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(profPage1.status).toBe(200);
    expect(profPage1.body.data.items).toHaveLength(1);
    const p1Uid = profPage1.body.data.items[0].userId as string;
    expect(p1Uid).not.toBe(blockedPeer.userId);
    expect(p1Uid).not.toBe(privatePeer.userId);

    if (profPage1.body.data.nextCursor) {
      const profPage2 = await request(app)
        .get(
          `/api/v1/recommendations/section?section=professionals&limit=1&cursor=${encodeURIComponent(profPage1.body.data.nextCursor)}`,
        )
        .set('Authorization', `Bearer ${viewer.accessToken}`);
      expect(profPage2.status).toBe(200);
      const p2Ids = profPage2.body.data.items.map((u: { userId: string }) => u.userId);
      expect(p2Ids).not.toContain(p1Uid);
      expect(p2Ids).not.toContain(blockedPeer.userId);
      expect(p2Ids).not.toContain(privatePeer.userId);
    }

    // Reels/Business Ideas exclude recently viewed video in UserVideoHistoryModel
    const vid = await VideoModel.create({
      creatorId: peer1.userId,
      title: `Viewed Business Idea ${RUN_TAG}`,
      description: 'Recently watched reel.',
      category: 'Startup Ideas',
      originalLanguage: 'English',
      durationSeconds: 30,
      status: 'PUBLISHED',
      publishedAt: new Date(),
    });
    createdVideoIds.push(vid._id);
    await UserVideoHistoryModel.create({
      userId: viewer.userId,
      videoId: vid._id,
      lastShownDayKey: new Date().toISOString().slice(0, 10),
      lastShownAt: new Date(),
      cooldownUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
      impressionCount: 1,
    });
    const ideasRes = await request(app)
      .get('/api/v1/recommendations/section?section=business_ideas&limit=15')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(ideasRes.status).toBe(200);
    expect(ideasRes.body.data.items.some((v: { id: string }) => v.id === vid._id.toString())).toBe(
      false,
    );
  });
});
