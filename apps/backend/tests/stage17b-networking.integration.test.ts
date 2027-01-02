import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { JobApplicationModel, JobPostingModel } from '../src/modules/jobs/job.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { ConnectionModel, ConnectionRequestModel } from '../src/modules/network/connection.model';
import { ProfileViewModel } from '../src/modules/network/profileView.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { FeedPostCommentModel, FeedPostLikeModel, FeedPostModel } from '../src/modules/posts/feedPost.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ReportModel } from '../src/modules/reports/report.model';
import { roleService } from '../src/modules/roles/role.service';
import { UserModel } from '../src/modules/users/user.model';
import { privacyService } from '../src/modules/users/privacy.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s17b-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const TINY_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
const TINY_M4A_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
]);

describe.sequential('Stage 17B Professional Networking Ecosystem (vyonex_test)', () => {
  const app = createApp();

  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdJobIds: mongoose.Types.ObjectId[] = [];
  const createdJobAppIds: mongoose.Types.ObjectId[] = [];
  const createdPostIds: mongoose.Types.ObjectId[] = [];
  const createdConvIds: mongoose.Types.ObjectId[] = [];
  const createdReportIds: mongoose.Types.ObjectId[] = [];
  const createdLocalKeys: string[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function createSyntheticUser(label: string) {
    assertSafetyPreconditions();
    const email = `s17.${label}.${RUN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `S17 ${label}`,
        email,
        password: 'StrongPassword#2026',
        preferredLanguage: 'English',
        roles: ['FREELANCER', 'COMPANY_OWNER'],
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    createdUserIds.push(new mongoose.Types.ObjectId(userId));
    return {
      userId,
      email,
      accessToken: res.body.data.tokens.accessToken as string,
    };
  }

  async function createSyntheticSuperAdmin(label: string) {
    assertSafetyPreconditions();
    await roleService.ensureDefaultRolesAndPermissions();

    const email = `s17.admin.${label}.${RUN_TAG}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('AdminPass#2026!', 10);
    const adminUser = await UserModel.create({
      fullName: `Stage17 Admin ${label}`,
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
    createdUserIds.push(adminUser._id);

    const token = jwt.sign(
      {
        sub: adminUser._id.toString(),
        email: adminUser.email,
        scope: 'ADMIN',
        roles: adminUser.roles,
        activeRole: 'SUPER_ADMIN',
        type: 'access',
        mfaVerified: true,
      },
      getEnv().JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    return { adminId: adminUser._id.toString(), accessToken: token };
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
      if (createdReportIds.length > 0) {
        await ReportModel.deleteMany({ _id: { $in: createdReportIds } });
      }
      if (createdConvIds.length > 0) {
        await MessageModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationMemberModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationModel.deleteMany({ _id: { $in: createdConvIds } });
      }
      if (createdPostIds.length > 0) {
        await FeedPostCommentModel.deleteMany({ postId: { $in: createdPostIds } });
        await FeedPostLikeModel.deleteMany({ postId: { $in: createdPostIds } });
        await FeedPostModel.deleteMany({ _id: { $in: createdPostIds } });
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
      if (createdUserIds.length > 0) {
        await ConnectionRequestModel.deleteMany({
          $or: [{ senderId: { $in: createdUserIds } }, { recipientId: { $in: createdUserIds } }],
        });
        await ConnectionModel.deleteMany({
          $or: [{ userAId: { $in: createdUserIds } }, { userBId: { $in: createdUserIds } }],
        });
        await ProfileViewModel.deleteMany({
          $or: [{ profileOwnerId: { $in: createdUserIds } }, { viewerId: { $in: createdUserIds } }],
        });
        await FollowModel.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
        });
        await UserBlockModel.deleteMany({
          $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }],
        });
        await UserPresenceModel.deleteMany({ userId: { $in: createdUserIds } });
        await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
        await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
        await ProfileModel.deleteMany({ userId: { $in: createdUserIds } });
        await AdminAuditLogModel.deleteMany({ actorId: { $in: createdUserIds } });
        await UserModel.deleteMany({ _id: { $in: createdUserIds } });
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. updates headline/about/servicesOffered/banner, expanded availability (DND/ON_LEAVE), and About status note', async () => {
    const u = await createSyntheticUser('prof1');

    const patchRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        headline: 'Principal Cloud Architect | SaaS',
        about: 'Building scalable Indian B2B infrastructure across cloud and AI workflows.',
        servicesOffered: ['Cloud Audit', 'Kubernetes Migration'],
        openToWork: true,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.headline).toBe('Principal Cloud Architect | SaaS');
    expect(patchRes.body.data.openToWork).toBe(true);
    expect(patchRes.body.data.servicesOffered).toEqual(['Cloud Audit', 'Kubernetes Migration']);

    const coverRes = await request(app)
      .post('/api/v1/profiles/me/media')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .attach('cover', TINY_PNG_BUFFER, { filename: 'banner.png', contentType: 'image/png' });
    expect(coverRes.status).toBe(200);
    expect(coverRes.body.data.coverImageUrl).toContain('/media/covers/');

    const coverUrl = coverRes.body.data.coverImageUrl as string;
    const coverKey = coverUrl.split('/media/')[1]?.split('?')[0];
    if (coverKey) createdLocalKeys.push(coverKey);

    const statusRes = await request(app)
      .patch('/api/v1/profiles/me/status-note')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({ statusMessage: 'In client architecture workshop', statusEmoji: '💼', expiresInHours: 12 });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.statusMessage).toBe('In client architecture workshop');

    const dndRes = await request(app)
      .patch('/api/v1/messages/presence')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        availability: 'DO_NOT_DISTURB',
        dndUntil: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(dndRes.status).toBe(200);
    expect(dndRes.body.data.availability).toBe('DO_NOT_DISTURB');

    const leaveRes = await request(app)
      .patch('/api/v1/messages/presence')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({ availability: 'ON_LEAVE' });
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data.availability).toBe('ON_LEAVE');
  });

  it('2. manages mutual Connection Requests independently of one-way Follows with ownership & duplicate guards', async () => {
    const alice = await createSyntheticUser('alice');
    const bob = await createSyntheticUser('bob');
    const charlie = await createSyntheticUser('charlie');

    // Follow stays independent of mutual Connection
    const fRes = await request(app)
      .post(`/api/v1/users/${bob.userId}/follow`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(fRes.status).toBe(200);

    // Self-connection rejected
    const selfReq = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ recipientId: alice.userId });
    expect(selfReq.status).toBe(400);

    // Alice sends connection request to Bob
    const sendRes = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ recipientId: bob.userId, note: 'Let us collaborate!' });
    expect(sendRes.status).toBe(201);
    const reqId = sendRes.body.data.id as string;

    // Duplicate same-direction request rejected (409)
    const dupRes = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ recipientId: bob.userId });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('CONNECTION_REQUEST_EXISTS');

    // Charlie (unrelated) & Alice (sender) cannot ACCEPT the request
    const outsiderAccept = await request(app)
      .post(`/api/v1/network/connections/requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .send({ action: 'ACCEPT' });
    expect(outsiderAccept.status).toBe(403);

    const senderAccept = await request(app)
      .post(`/api/v1/network/connections/requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ action: 'ACCEPT' });
    expect(senderAccept.status).toBe(403);

    // Bob accepts
    const bobAccept = await request(app)
      .post(`/api/v1/network/connections/requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ action: 'ACCEPT' });
    expect(bobAccept.status).toBe(200);
    expect(bobAccept.body.data.status).toBe('CONNECTED');

    // List Connections & Followers shows clear separation
    const connsRes = await request(app)
      .get('/api/v1/network/connections')
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(connsRes.status).toBe(200);
    expect(connsRes.body.data.items.some((u: { userId: string }) => u.userId === bob.userId)).toBe(true);

    // Disconnecting removes mutual Connection while keeping one-way Follow intact
    const delConn = await request(app)
      .delete(`/api/v1/network/connections/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(delConn.status).toBe(200);
    expect(delConn.body.data.removed).toBe(true);

    const statusAfter = await request(app)
      .get(`/api/v1/network/status/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(statusAfter.status).toBe(200);
    expect(statusAfter.body.data.connectionStatus).toBe('NONE');
    expect(statusAfter.body.data.isFollowing).toBe(true);
  });

  it('3. tracks Profile Views with privacy modes (FULL, ROLE_SUMMARY, PRIVATE) & block suppression', async () => {
    const owner = await createSyntheticUser('viewowner');
    const fullViewer = await createSyntheticUser('fullview');
    const summaryViewer = await createSyntheticUser('sumview');
    const privateViewer = await createSyntheticUser('privview');
    const blockedViewer = await createSyntheticUser('blkview');

    await request(app)
      .patch('/api/v1/profiles/me/view-privacy')
      .set('Authorization', `Bearer ${summaryViewer.accessToken}`)
      .send({ profileViewVisibility: 'ROLE_SUMMARY' });

    await request(app)
      .patch('/api/v1/profiles/me/view-privacy')
      .set('Authorization', `Bearer ${privateViewer.accessToken}`)
      .send({ profileViewVisibility: 'PRIVATE' });

    await UserBlockModel.create({ blockerId: owner.userId, blockedId: blockedViewer.userId });

    for (const v of [fullViewer, summaryViewer, privateViewer, blockedViewer, fullViewer]) {
      const r = await request(app)
        .post(`/api/v1/network/profiles/${owner.userId}/view`)
        .set('Authorization', `Bearer ${v.accessToken}`);
      expect(r.status).toBe(200);
    }

    const listRes = await request(app)
      .get('/api/v1/network/profiles/me/views')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(listRes.status).toBe(200);
    const items = listRes.body.data.items as Array<{
      viewerId?: string;
      viewerVisibilityMode: string;
      viewerName: string;
    }>;
    // Blocked viewer suppressed, fullViewer deduplicated to 1 day-bucket
    expect(items).toHaveLength(3);
    expect(items.find((i) => i.viewerId === fullViewer.userId)?.viewerVisibilityMode).toBe('FULL');
    const sumEntry = items.find((i) => i.viewerVisibilityMode === 'ROLE_SUMMARY');
    expect(sumEntry?.viewerId).toBeUndefined();
    const privEntry = items.find((i) => i.viewerVisibilityMode === 'PRIVATE');
    expect(privEntry?.viewerId).toBeUndefined();
    expect(privEntry?.viewerName).toContain('Anonymous');
  });

  it('4. enforces Jobs lifecycle, duplicate application guard, private resume authorization & Admin moderation', async () => {
    const employer = await createSyntheticUser('employer');
    const applicant = await createSyntheticUser('applicant');
    const outsider = await createSyntheticUser('joboutsider');
    const admin = await createSyntheticSuperAdmin('jobmod');

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${employer.accessToken}`)
      .send({
        companyName: 'FIC Tech Labs',
        title: 'Founding TypeScript Architect',
        description: 'Lead distributed Node.js and React Native engineering across India.',
        workMode: 'REMOTE',
        employmentType: 'FULL_TIME',
        requiredSkills: ['TypeScript', 'MongoDB'],
        salaryMin: 180000,
        salaryMax: 240000,
      });
    expect(jobRes.status).toBe(201);
    const jobId = jobRes.body.data.id as string;
    createdJobIds.push(new mongoose.Types.ObjectId(jobId));

    // Owner cannot apply to own job
    const ownApply = await request(app)
      .post(`/api/v1/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${employer.accessToken}`)
      .send({ coverNote: 'Self apply' });
    expect(ownApply.status).toBe(400);
    expect(ownApply.body.code).toBe('CANNOT_APPLY_OWN_JOB');

    // Upload private PDF resume
    const upRes = await request(app)
      .post('/api/v1/jobs/resume/upload')
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .attach('file', TINY_PDF_BUFFER, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(upRes.status).toBe(201);
    const resumeKey = upRes.body.data.resumeStorageKey as string;
    expect(resumeKey.startsWith('job-resumes/')).toBe(true);
    createdLocalKeys.push(resumeKey);

    // Concurrent duplicate application attempt -> only 1 succeeds, other gets 409 ALREADY_APPLIED
    const [a1, a2] = await Promise.all([
      request(app)
        .post(`/api/v1/jobs/${jobId}/apply`)
        .set('Authorization', `Bearer ${applicant.accessToken}`)
        .send({
          coverNote: 'Strong match on TypeScript & MongoDB',
          ...upRes.body.data,
        }),
      request(app)
        .post(`/api/v1/jobs/${jobId}/apply`)
        .set('Authorization', `Bearer ${applicant.accessToken}`)
        .send({
          coverNote: 'Duplicate concurrent apply',
          ...upRes.body.data,
        }),
    ]);
    const statuses = [a1.status, a2.status].sort((x, y) => x - y);
    expect(statuses).toEqual([201, 409]);
    const appDoc = a1.status === 201 ? a1.body.data : a2.body.data;
    createdJobAppIds.push(new mongoose.Types.ObjectId(appDoc.id));

    // Outsider cannot list applications
    const outApps = await request(app)
      .get(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outApps.status).toBe(403);

    // Employer lists applications and checks signed resume download URL
    const empApps = await request(app)
      .get(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${employer.accessToken}`);
    expect(empApps.status).toBe(200);
    expect(empApps.body.data.items).toHaveLength(1);

    const mediaPath = `/api/v1/media/${resumeKey}`;
    expect((await request(app).get(mediaPath)).status).toBe(404);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${outsider.accessToken}`)).status,
    ).toBe(404);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${applicant.accessToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${employer.accessToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${admin.accessToken}`)).status,
    ).toBe(200);

    // Employer shortlists applicant -> applicant notified
    const stRes = await request(app)
      .patch(`/api/v1/jobs/applications/${appDoc.id}/status`)
      .set('Authorization', `Bearer ${employer.accessToken}`)
      .send({ status: 'SHORTLISTED' });
    expect(stRes.status).toBe(200);
    expect(stRes.body.data.status).toBe('SHORTLISTED');

    // Admin moderates (REMOVE) job -> audit log created & hidden from public listing
    const modRes = await request(app)
      .patch(`/api/v1/admin/jobs/${jobId}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'REMOVE', reason: 'Duplicate spam job test' });
    expect(modRes.status).toBe(200);
    expect(modRes.body.data.status).toBe('REMOVED_BY_ADMIN');
  });

  it('5. supports Dual-Format Posts (TEXT & MEDIA), secured post media, recommendations, and admin moderation', async () => {
    const author = await createSyntheticUser('postauth');
    const reader = await createSyntheticUser('postread');
    const admin = await createSyntheticSuperAdmin('postmod');

    const textPostRes = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${author.accessToken}`)
      .send({
        format: 'TEXT',
        title: 'Why DPDP Readiness Matters',
        content: 'Building privacy-first workflows across SaaS apps.',
        hashtags: ['#Privacy', 'IndiaSaaS'],
      });
    expect(textPostRes.status).toBe(201);
    createdPostIds.push(new mongoose.Types.ObjectId(textPostRes.body.data.id));

    const upMedia = await request(app)
      .post('/api/v1/posts/media')
      .set('Authorization', `Bearer ${author.accessToken}`)
      .attach('file', TINY_PNG_BUFFER, { filename: 'showcase.png', contentType: 'image/png' });
    expect(upMedia.status).toBe(201);
    const mediaAtt = upMedia.body.data;
    createdLocalKeys.push(mediaAtt.storageKey);

    const mediaPostRes = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${author.accessToken}`)
      .send({
        format: 'MEDIA',
        content: 'Product architecture diagram showcase',
        attachments: [mediaAtt],
      });
    expect(mediaPostRes.status).toBe(201);
    const mediaPostId = mediaPostRes.body.data.id as string;
    createdPostIds.push(new mongoose.Types.ObjectId(mediaPostId));

    // Reader likes, comments, and fetches recommendations overview
    const likeRes = await request(app)
      .post(`/api/v1/posts/${mediaPostId}/like`)
      .set('Authorization', `Bearer ${reader.accessToken}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.likesCount).toBe(1);

    const comRes = await request(app)
      .post(`/api/v1/posts/${mediaPostId}/comments`)
      .set('Authorization', `Bearer ${reader.accessToken}`)
      .send({ content: 'Great architecture!' });
    expect(comRes.status).toBe(201);

    const recRes = await request(app)
      .get('/api/v1/recommendations/overview?limit=5')
      .set('Authorization', `Bearer ${reader.accessToken}`);
    expect(recRes.status).toBe(200);
    expect(Array.isArray(recRes.body.data.profiles)).toBe(true);
    expect(Array.isArray(recRes.body.data.posts)).toBe(true);

    // Report post & verify Admin removal hides post media too
    const repRes = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${reader.accessToken}`)
      .send({ targetType: 'POST', targetId: mediaPostId, reason: 'Moderation check test' });
    expect(repRes.status).toBe(201);
    createdReportIds.push(new mongoose.Types.ObjectId(repRes.body.data.id));

    expect(
      (await request(app).get(`/api/v1/media/${mediaAtt.storageKey}`).set('Authorization', `Bearer ${reader.accessToken}`)).status,
    ).toBe(200);

    const modPost = await request(app)
      .patch(`/api/v1/admin/posts/${mediaPostId}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'REMOVE', reason: 'Confirmed moderation takedown' });
    expect(modPost.status).toBe(200);
    expect(modPost.body.data.status).toBe('REMOVED_BY_ADMIN');

    expect(
      (await request(app).get(`/api/v1/media/${mediaAtt.storageKey}`).set('Authorization', `Bearer ${reader.accessToken}`)).status,
    ).toBe(404);
  });

  it('6. enforces CONNECTIONS_ONLY direct messaging privacy and secures VOICE note uploads & playback auth', async () => {
    const sender = await createSyntheticUser('dmsender');
    const recipient = await createSyntheticUser('dmrecip');
    const outsider = await createSyntheticUser('dmoutsider');

    // Recipient restricts direct messages to mutual connections only
    const privRes = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${recipient.accessToken}`)
      .send({ privacy: { allowMessagesFrom: 'CONNECTIONS_ONLY' } });
    expect(privRes.status).toBe(200);

    // Sender is NOT connected -> DM creation blocked (403)
    const blockedDm = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ participantId: recipient.userId });
    expect(blockedDm.status).toBe(403);
    expect(blockedDm.body.code).toBe('CONNECTIONS_ONLY_MESSAGING');

    // Mutual connection established -> DM allowed
    const connReq = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ recipientId: recipient.userId });
    expect(connReq.status).toBe(201);
    await request(app)
      .post(`/api/v1/network/connections/requests/${connReq.body.data.id}/respond`)
      .set('Authorization', `Bearer ${recipient.accessToken}`)
      .send({ action: 'ACCEPT' });

    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ participantId: recipient.userId });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id as string;
    createdConvIds.push(new mongoose.Types.ObjectId(convId));

    // Upload VOICE note attachment
    const voiceUp = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .field('durationSeconds', '14')
      .attach('file', TINY_M4A_BUFFER, { filename: 'note.m4a', contentType: 'audio/m4a' });
    expect(voiceUp.status).toBe(201);
    expect(voiceUp.body.data.kind).toBe('VOICE');
    expect(voiceUp.body.data.durationSeconds).toBe(14);
    createdLocalKeys.push(voiceUp.body.data.storageKey);

    const msgRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ content: '', attachments: [voiceUp.body.data] });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.data.attachments[0].kind).toBe('VOICE');

    // Participant can stream voice note; outsider cannot
    const voicePath = `/api/v1/media/${voiceUp.body.data.storageKey}`;
    expect(
      (await request(app).get(voicePath).set('Authorization', `Bearer ${recipient.accessToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get(voicePath).set('Authorization', `Bearer ${outsider.accessToken}`)).status,
    ).toBe(404);

    // Removing mutual connection immediately enforces CONNECTIONS_ONLY on future standalone messages
    const disconnectRes = await request(app)
      .delete(`/api/v1/network/connections/${sender.userId}`)
      .set('Authorization', `Bearer ${recipient.accessToken}`);
    expect(disconnectRes.status).toBe(200);
    expect(disconnectRes.body.data.removed).toBe(true);

    const gatedMsg = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ content: 'After disconnect' });
    expect(gatedMsg.status).toBe(403);
    expect(gatedMsg.body.code).toBe('CONNECTIONS_ONLY_MESSAGING');

    // Populate sender profile fields before testing DPDP anonymization cleanup
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${sender.accessToken}`)
      .send({ headline: 'Test DPDP Headline', about: 'Test DPDP About' });

    // Verify DPDP anonymization scrubs networking artifacts when due
    await UserModel.updateOne(
      { _id: sender.userId },
      { $set: { status: 'BLOCKED', deletionScheduledAt: new Date(Date.now() - 1000) } },
    );
    const anonCount = await privacyService.processDueAccountDeletions(10);
    expect(anonCount).toBeGreaterThanOrEqual(1);
    const anonProf = await ProfileModel.findOne({ userId: sender.userId }).lean();
    expect(anonProf).toBeTruthy();
    expect(anonProf?.headline).toBeUndefined();
    expect(anonProf?.about).toBeUndefined();
    expect(anonProf?.connectionsCount).toBe(0);
  });

  it('7. synchronizes indexes cleanly across all new Stage 17B Mongoose collections in vyonex_test', async () => {
    assertSafetyPreconditions();
    const models = [
      ConnectionModel,
      ConnectionRequestModel,
      ProfileViewModel,
      JobPostingModel,
      JobApplicationModel,
      FeedPostModel,
      FeedPostLikeModel,
      FeedPostCommentModel,
    ];
    for (const model of models) {
      await model.syncIndexes();
      const idx = await model.collection.indexes();
      expect(idx.length).toBeGreaterThanOrEqual(2);
    }
  });
});
