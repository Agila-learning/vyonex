import http from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as createSocketClient, Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SOCKET_EVENTS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { signLocalMediaToken } from '../src/common/storage/mediaAccessToken';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { getEnv, resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { CommentModel } from '../src/modules/interactions/comment.model';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { JobApplicationModel, JobPostingModel } from '../src/modules/jobs/job.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { initializeSocketServer } from '../src/modules/messaging/socket';
import { ConnectionModel, ConnectionRequestModel } from '../src/modules/network/connection.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ReportModel } from '../src/modules/reports/report.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { roleService } from '../src/modules/roles/role.service';
import { RoleVerificationModel } from '../src/modules/roleVerifications/roleVerification.model';
import { StoryModel } from '../src/modules/stories/story.model';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s17e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const TINY_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const TINY_M4A_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
]);

describe.sequential('Stage 17E Release Readiness & Privacy Hardening Integration Tests (vyonex_test)', () => {
  const app = createApp();
  let server: http.Server | null = null;
  let serverOrigin = '';

  const openSockets: ClientSocket[] = [];
  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdIdStrs: string[] = [];
  const createdJobIds: mongoose.Types.ObjectId[] = [];
  const createdJobAppIds: mongoose.Types.ObjectId[] = [];
  const createdConvIds: mongoose.Types.ObjectId[] = [];
  const createdStoryIds: mongoose.Types.ObjectId[] = [];
  const createdVideoIds: mongoose.Types.ObjectId[] = [];
  const createdCommentIds: mongoose.Types.ObjectId[] = [];
  const createdReportIds: mongoose.Types.ObjectId[] = [];
  const createdVerificationIds: mongoose.Types.ObjectId[] = [];
  const createdLocalKeys: string[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function connectUserSocket(token: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const s = createSocketClient(serverOrigin, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        auth: { token },
      });
      openSockets.push(s);
      const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 8000);
      s.once('connect', () => {
        clearTimeout(timer);
        resolve(s);
      });
      s.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  async function createSyntheticUser(
    label: string,
    extra?: { businessName?: string; industry?: string },
  ) {
    assertSafetyPreconditions();
    const email = `s17e.${label}.${RUN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `S17E ${label}`,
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

    if (extra?.businessName || extra?.industry) {
      await UserModel.updateOne(
        { _id: objId },
        {
          $set: {
            ...(extra.businessName ? { businessName: extra.businessName } : {}),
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

  async function createSyntheticSuperAdmin(label: string, opts?: { adminMfaEnabled?: boolean }) {
    assertSafetyPreconditions();
    await roleService.ensureDefaultRolesAndPermissions();

    const email = `s17e.admin.${label}.${RUN_TAG}@vyonex.test.local`;
    const passwordHash = await bcrypt.hash('AdminPass#2026!', 10);
    const adminDoc = await UserModel.create({
      fullName: `S17E Admin ${label}`,
      email,
      passwordHash,
      roles: ['SUPER_ADMIN'],
      activeRole: 'SUPER_ADMIN',
      scope: 'ADMIN',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      adminMfaEnabled: opts?.adminMfaEnabled ?? true,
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
        mfaVerified: opts?.adminMfaEnabled ?? true,
      },
      getEnv().JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    return { adminId: adminDoc._id.toString(), accessToken };
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertSafetyPreconditions();

    server = http.createServer(app);
    initializeSocketServer(server);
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

  afterAll(async () => {
    vi.restoreAllMocks();
    for (const s of openSockets) {
      s.disconnect();
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    try {
      for (const key of createdLocalKeys) {
        await getLocalStorageAdapter().deleteObject(key).catch(() => {});
      }
      if (createdReportIds.length > 0) {
        await ReportModel.deleteMany({ _id: { $in: createdReportIds } });
      }
      if (createdCommentIds.length > 0) {
        await CommentModel.deleteMany({ _id: { $in: createdCommentIds } });
      }
      if (createdVideoIds.length > 0) {
        await VideoModel.deleteMany({ _id: { $in: createdVideoIds } });
      }
      if (createdStoryIds.length > 0) {
        await StoryModel.deleteMany({ _id: { $in: createdStoryIds } });
      }
      if (createdVerificationIds.length > 0) {
        await RoleVerificationModel.deleteMany({ _id: { $in: createdVerificationIds } });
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
      if (createdConvIds.length > 0) {
        await MessageModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationMemberModel.deleteMany({ conversationId: { $in: createdConvIds } });
        await ConversationModel.deleteMany({ _id: { $in: createdConvIds } });
      }
      if (createdUserIds.length > 0) {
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
        await AdminAuditLogModel.deleteMany({
          $or: [
            { targetId: { $in: createdIdStrs } },
            { actorId: { $in: createdUserIds } },
          ],
        });
        await UserModel.deleteMany({ _id: { $in: createdUserIds } });
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('17E.2: enforces profile visibility, mutual connection vs follow distinction, bidirectional blocks, and disconnect safety on Socket.IO presence', async () => {
    const subject = await createSyntheticUser('pres-subj');
    const follower = await createSyntheticUser('pres-fol');
    const connection = await createSyntheticUser('pres-conn');
    const stranger = await createSyntheticUser('pres-stranger');
    const blockedBySubject = await createSyntheticUser('pres-blk-by');
    const blockerOfSubject = await createSyntheticUser('pres-blkr');

    // Relationships:
    // - follower follows subject (one-way only)
    // - connection is mutually connected with subject (does NOT follow subject)
    // - blockedBySubject is blocked by subject
    // - blockerOfSubject blocked subject
    await request(app)
      .post(`/api/v1/users/${subject.userId}/follow`)
      .set('Authorization', `Bearer ${follower.accessToken}`);
    const reqConn = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${connection.accessToken}`)
      .send({ recipientId: subject.userId });
    await request(app)
      .post(`/api/v1/network/connections/requests/${reqConn.body.data.id}/respond`)
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ action: 'ACCEPT' });
    await request(app)
      .post(`/api/v1/users/${blockedBySubject.userId}/block`)
      .set('Authorization', `Bearer ${subject.accessToken}`);
    await request(app)
      .post(`/api/v1/users/${subject.userId}/block`)
      .set('Authorization', `Bearer ${blockerOfSubject.accessToken}`);

    const sockFol = await connectUserSocket(follower.accessToken);
    const sockConn = await connectUserSocket(connection.accessToken);
    const sockStr = await connectUserSocket(stranger.accessToken);
    const sockBlkBy = await connectUserSocket(blockedBySubject.accessToken);
    const sockBlkr = await connectUserSocket(blockerOfSubject.accessToken);

    const eventsByViewer: Record<string, Array<{ userId: string; isOnline: boolean }>> = {
      fol: [],
      conn: [],
      str: [],
      blkBy: [],
      blkr: [],
    };
    const recordFor = (key: string) => (payload: { userId: string; isOnline: boolean }) => {
      if (payload.userId === subject.userId) {
        eventsByViewer[key].push(payload);
      }
    };
    sockFol.on(SOCKET_EVENTS.PRESENCE_UPDATE, recordFor('fol'));
    sockConn.on(SOCKET_EVENTS.PRESENCE_UPDATE, recordFor('conn'));
    sockStr.on(SOCKET_EVENTS.PRESENCE_UPDATE, recordFor('str'));
    sockBlkBy.on(SOCKET_EVENTS.PRESENCE_UPDATE, recordFor('blkBy'));
    sockBlkr.on(SOCKET_EVENTS.PRESENCE_UPDATE, recordFor('blkr'));

    const resetEvents = () => {
      for (const k of Object.keys(eventsByViewer)) eventsByViewer[k] = [];
    };
    const waitSettle = () => new Promise((r) => setTimeout(r, 350));

    // A) PUBLIC visibility: follower, connection, stranger receive connect + disconnect; blocked (both directions) receive nothing
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ privacy: { profileVisibility: 'PUBLIC', showAvailability: true } });
    resetEvents();
    let sockSubj = await connectUserSocket(subject.accessToken);
    await waitSettle();
    expect(eventsByViewer.fol.some((e) => e.isOnline === true)).toBe(true);
    expect(eventsByViewer.conn.some((e) => e.isOnline === true)).toBe(true);
    expect(eventsByViewer.str.some((e) => e.isOnline === true)).toBe(true);
    expect(eventsByViewer.blkBy).toHaveLength(0);
    expect(eventsByViewer.blkr).toHaveLength(0);

    resetEvents();
    sockSubj.disconnect();
    await waitSettle();
    expect(eventsByViewer.fol.some((e) => e.isOnline === false)).toBe(true);
    expect(eventsByViewer.conn.some((e) => e.isOnline === false)).toBe(true);
    expect(eventsByViewer.str.some((e) => e.isOnline === false)).toBe(true);
    expect(eventsByViewer.blkBy).toHaveLength(0);
    expect(eventsByViewer.blkr).toHaveLength(0);

    // B) FOLLOWERS_ONLY: follower receives connect + disconnect; connection & stranger receive nothing
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ privacy: { profileVisibility: 'FOLLOWERS_ONLY', showAvailability: true } });
    resetEvents();
    sockSubj = await connectUserSocket(subject.accessToken);
    await waitSettle();
    expect(eventsByViewer.fol.some((e) => e.isOnline === true)).toBe(true);
    expect(eventsByViewer.conn).toHaveLength(0);
    expect(eventsByViewer.str).toHaveLength(0);

    resetEvents();
    sockSubj.disconnect();
    await waitSettle();
    expect(eventsByViewer.fol.some((e) => e.isOnline === false)).toBe(true);
    expect(eventsByViewer.conn).toHaveLength(0);
    expect(eventsByViewer.str).toHaveLength(0);

    // C) CONNECTIONS_ONLY: mutual connection receives connect + disconnect; one-way follower & stranger receive nothing
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ privacy: { profileVisibility: 'CONNECTIONS_ONLY', showAvailability: true } });
    resetEvents();
    sockSubj = await connectUserSocket(subject.accessToken);
    await waitSettle();
    expect(eventsByViewer.conn.some((e) => e.isOnline === true)).toBe(true);
    expect(eventsByViewer.fol).toHaveLength(0);
    expect(eventsByViewer.str).toHaveLength(0);

    // D) Visibility changes to PRIVATE and block creation WHILE sockets are connected -> disconnect does NOT leak!
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ privacy: { profileVisibility: 'PRIVATE' } });
    resetEvents();
    sockSubj.disconnect();
    await waitSettle();
    expect(eventsByViewer.conn).toHaveLength(0);
    expect(eventsByViewer.fol).toHaveLength(0);
    expect(eventsByViewer.str).toHaveLength(0);

    // E) PRIVATE profile on connect/disconnect -> nobody else receives any presence transitions
    resetEvents();
    sockSubj = await connectUserSocket(subject.accessToken);
    await waitSettle();
    expect(eventsByViewer.conn).toHaveLength(0);
    expect(eventsByViewer.fol).toHaveLength(0);
    expect(eventsByViewer.str).toHaveLength(0);
    sockSubj.disconnect();
    await waitSettle();

    // F) PUBLIC profile where a new block is created while connected -> newly blocked user receives no disconnect event
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${subject.accessToken}`)
      .send({ privacy: { profileVisibility: 'PUBLIC', showAvailability: true } });
    resetEvents();
    sockSubj = await connectUserSocket(subject.accessToken);
    await waitSettle();
    expect(eventsByViewer.str.some((e) => e.isOnline === true)).toBe(true);

    // Stranger blocks subject while both are connected
    await request(app)
      .post(`/api/v1/users/${subject.userId}/block`)
      .set('Authorization', `Bearer ${stranger.accessToken}`);
    resetEvents();
    sockSubj.disconnect();
    await waitSettle();
    expect(eventsByViewer.str).toHaveLength(0);
    expect(eventsByViewer.conn.some((e) => e.isOnline === false)).toBe(true);

    sockFol.disconnect();
    sockConn.disconnect();
    sockStr.disconnect();
    sockBlkBy.disconnect();
    sockBlkr.disconnect();
  });

  it('17E.3: enforces all 4 profile visibility modes, businessName/industry redaction, block isolation, and owner/admin access in follow lists', async () => {
    const hub = await createSyntheticUser('fl-hub', {
      businessName: 'Hub Ventures Pvt Ltd',
      industry: 'Fintech',
    });
    const privUser = await createSyntheticUser('fl-priv', {
      businessName: 'Secret Holdings',
      industry: 'Defense Tech',
    });
    const folOnlyUser = await createSyntheticUser('fl-folonly', {
      businessName: 'Creator Guild LLP',
      industry: 'Media',
    });
    const connOnlyUser = await createSyntheticUser('fl-connonly', {
      businessName: 'Board Advisory Co',
      industry: 'Consulting',
    });
    const publicUser = await createSyntheticUser('fl-pub', {
      businessName: 'Open Studio',
      industry: 'Design',
    });
    const blockedItemUser = await createSyntheticUser('fl-blkitem', {
      businessName: 'Blocked Co',
      industry: 'Spam',
    });
    const viewer = await createSyntheticUser('fl-viewer');
    const admin = await createSyntheticSuperAdmin('fl');

    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${privUser.accessToken}`)
      .send({ privacy: { profileVisibility: 'PRIVATE' } });
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${folOnlyUser.accessToken}`)
      .send({ privacy: { profileVisibility: 'FOLLOWERS_ONLY' } });
    await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${connOnlyUser.accessToken}`)
      .send({ privacy: { profileVisibility: 'CONNECTIONS_ONLY' } });

    // All 5 follow hub so hub's followers list contains them
    for (const u of [privUser, folOnlyUser, connOnlyUser, publicUser, blockedItemUser]) {
      await request(app)
        .post(`/api/v1/users/${hub.userId}/follow`)
        .set('Authorization', `Bearer ${u.accessToken}`);
    }

    // Viewer follows folOnlyUser AND connOnlyUser (one-way follow only!), NOT connected to connOnlyUser!
    await request(app)
      .post(`/api/v1/users/${folOnlyUser.userId}/follow`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    await request(app)
      .post(`/api/v1/users/${connOnlyUser.userId}/follow`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    // Viewer blocks blockedItemUser
    await request(app)
      .post(`/api/v1/users/${blockedItemUser.userId}/block`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);

    // Viewer queries hub's followers list (hub is PUBLIC)
    const listRes = await request(app)
      .get(`/api/v1/users/${hub.userId}/followers?limit=20`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(listRes.status).toBe(200);
    const items = listRes.body.data.items as Array<{
      userId: string;
      businessName?: string;
      industry?: string;
      privacyRestricted?: boolean;
    }>;

    // Blocked item excluded completely
    expect(items.some((i) => i.userId === blockedItemUser.userId)).toBe(false);

    // PRIVATE item has businessName & industry redacted
    const privRow = items.find((i) => i.userId === privUser.userId);
    expect(privRow).toBeDefined();
    expect(privRow?.businessName).toBeUndefined();
    expect(privRow?.industry).toBeUndefined();
    expect(privRow?.privacyRestricted).toBe(true);

    // FOLLOWERS_ONLY item IS visible to viewer because viewer follows folOnlyUser
    const folRow = items.find((i) => i.userId === folOnlyUser.userId);
    expect(folRow?.businessName).toBe('Creator Guild LLP');
    expect(folRow?.industry).toBe('Media');
    expect(folRow?.privacyRestricted).toBeUndefined();

    // CONNECTIONS_ONLY item is REDACTED for viewer because viewer only follows (not mutually connected!)
    const connRow = items.find((i) => i.userId === connOnlyUser.userId);
    expect(connRow?.businessName).toBeUndefined();
    expect(connRow?.industry).toBeUndefined();
    expect(connRow?.privacyRestricted).toBe(true);

    // PUBLIC item exposes businessName & industry
    const pubRow = items.find((i) => i.userId === publicUser.userId);
    expect(pubRow?.businessName).toBe('Open Studio');
    expect(pubRow?.industry).toBe('Design');

    // Now connect viewer <-> connOnlyUser mutually -> connOnlyUser discloses businessName & industry
    const connReq = await request(app)
      .post('/api/v1/network/connections/requests')
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ recipientId: connOnlyUser.userId });
    await request(app)
      .post(`/api/v1/network/connections/requests/${connReq.body.data.id}/respond`)
      .set('Authorization', `Bearer ${connOnlyUser.accessToken}`)
      .send({ action: 'ACCEPT' });

    const listAfterConn = await request(app)
      .get(`/api/v1/users/${hub.userId}/followers?limit=20`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    const connRowAfter = (listAfterConn.body.data.items as typeof items).find(
      (i) => i.userId === connOnlyUser.userId,
    );
    expect(connRowAfter?.businessName).toBe('Board Advisory Co');
    expect(connRowAfter?.industry).toBe('Consulting');

    // Target-level visibility & block enforcement on follow-list endpoints:
    // privUser's followers/following list is blocked for viewer (403), allowed for owner & Super Admin (200)
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${privUser.userId}/following`)
          .set('Authorization', `Bearer ${viewer.accessToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${privUser.userId}/following`)
          .set('Authorization', `Bearer ${privUser.accessToken}`)
      ).status,
    ).toBe(200);
    const adminPrivList = await request(app)
      .get(`/api/v1/users/${privUser.userId}/following`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(adminPrivList.status).toBe(200);

    // Super Admin sees unredacted businessName/industry in hub's followers list too
    const adminHubList = await request(app)
      .get(`/api/v1/users/${hub.userId}/followers?limit=20`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(adminHubList.status).toBe(200);
    const adminPrivRow = (adminHubList.body.data.items as typeof items).find(
      (i) => i.userId === privUser.userId,
    );
    expect(adminPrivRow?.businessName).toBe('Secret Holdings');
    expect(adminHubList.body.data.items.some((i: { userId: string }) => i.userId === blockedItemUser.userId)).toBe(true);

    // Target-level FOLLOWERS_ONLY vs CONNECTIONS_ONLY vs BLOCKED
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${folOnlyUser.userId}/followers`)
          .set('Authorization', `Bearer ${publicUser.accessToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${folOnlyUser.userId}/followers`)
          .set('Authorization', `Bearer ${viewer.accessToken}`)
      ).status,
    ).toBe(200);

    // Blocked user cannot view blocker's follow list
    expect(
      (
        await request(app)
          .get(`/api/v1/users/${viewer.userId}/followers`)
          .set('Authorization', `Bearer ${blockedItemUser.accessToken}`)
      ).status,
    ).toBe(403);
  });

  it('17E.4 & 17E.7: revokes single-device media tokens on logout without affecting other active devices, enforces logout-all/expired/tampered/suspended/deleted, and eliminates private media existence oracle', async () => {
    const employer = await createSyntheticUser('med-emp');
    const applicant = await createSyntheticUser('med-app');
    const outsider = await createSyntheticUser('med-out');

    // Log applicant in on Device 1 and Device 2 (two distinct tokenFamilies)
    const dev1Login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: applicant.email, password: 'StrongPassword#2026' });
    const dev2Login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: applicant.email, password: 'StrongPassword#2026' });
    expect(dev1Login.status).toBe(200);
    expect(dev2Login.status).toBe(200);
    const dev1Access = dev1Login.body.data.tokens.accessToken as string;
    const dev1Refresh = dev1Login.body.data.tokens.refreshToken as string;
    const dev2Access = dev2Login.body.data.tokens.accessToken as string;

    // Upload resume & apply
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${employer.accessToken}`)
      .send({
        companyName: 'Media Sec Corp',
        title: `Security Lead ${RUN_TAG}`,
        description: 'Verify single-device private media revocation.',
        workMode: 'REMOTE',
      });
    const jobId = jobRes.body.data.id as string;
    createdJobIds.push(new mongoose.Types.ObjectId(jobId));

    const upRes = await request(app)
      .post('/api/v1/jobs/resume/upload')
      .set('Authorization', `Bearer ${dev1Access}`)
      .attach('file', TINY_PDF_BUFFER, 'device-session-cv.pdf');
    expect(upRes.status).toBe(201);
    const resumeKey = upRes.body.data.resumeStorageKey as string;
    createdLocalKeys.push(resumeKey);

    const applyRes = await request(app)
      .post(`/api/v1/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${dev1Access}`)
      .send({
        resumeFileName: upRes.body.data.resumeFileName,
        resumeMimeType: upRes.body.data.resumeMimeType,
        resumeSizeBytes: upRes.body.data.resumeSizeBytes,
        resumeStorageKey: resumeKey,
      });
    expect(applyRes.status).toBe(201);
    createdJobAppIds.push(new mongoose.Types.ObjectId(applyRes.body.data.id as string));

    // Fetch resumeDownloadUrl separately on Device 1 and Device 2
    const appsDev1 = await request(app)
      .get('/api/v1/jobs/me/applied')
      .set('Authorization', `Bearer ${dev1Access}`);
    const appsDev2 = await request(app)
      .get('/api/v1/jobs/me/applied')
      .set('Authorization', `Bearer ${dev2Access}`);
    const dev1Url = new URL(appsDev1.body.data.items[0].resumeDownloadUrl as string);
    const dev2Url = new URL(appsDev2.body.data.items[0].resumeDownloadUrl as string);

    // Also test message attachment & role-verification evidence on Device 1 vs Device 2
    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .send({ participantId: employer.userId });
    const convId = convRes.body.data.id as string;
    createdConvIds.push(new mongoose.Types.ObjectId(convId));

    const voiceUpDev1 = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${dev1Access}`)
      .field('durationSeconds', '5')
      .attach('file', TINY_M4A_BUFFER, 'dev1-voice.m4a');
    expect(voiceUpDev1.status).toBe(201);
    const voiceKey = voiceUpDev1.body.data.storageKey as string;
    createdLocalKeys.push(voiceKey);
    const dev1VoiceUrl = new URL(voiceUpDev1.body.data.url as string);

    await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${dev1Access}`)
      .send({ content: '', attachments: [voiceUpDev1.body.data] });
    const msgsDev2 = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${dev2Access}`);
    const dev2VoiceUrl = new URL(msgsDev2.body.data.items[0].attachments[0].url as string);

    // Role verification evidence
    const rvUp = await request(app)
      .post('/api/v1/role-verifications/evidence/upload')
      .set('Authorization', `Bearer ${dev1Access}`)
      .attach('file', TINY_PNG_BUFFER, 'evidence.png');
    expect(rvUp.status).toBe(201);
    const rvKey = rvUp.body.data.storageKey as string;
    createdLocalKeys.push(rvKey);

    const rvSub = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${dev1Access}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'PORTFOLIO_SAMPLE',
        summary: 'Synthetic portfolio verification for media token revocation check.',
        evidenceReferences: [rvUp.body.data],
        submitForReview: true,
      });
    expect(rvSub.status).toBe(200);
    const rvId = rvSub.body.data.id as string;
    createdVerificationIds.push(new mongoose.Types.ObjectId(rvId));

    const rvLinksDev1 = await request(app)
      .post(`/api/v1/role-verifications/${rvId}/evidence-links`)
      .set('Authorization', `Bearer ${dev1Access}`);
    const rvLinksDev2 = await request(app)
      .post(`/api/v1/role-verifications/${rvId}/evidence-links`)
      .set('Authorization', `Bearer ${dev2Access}`);
    const dev1RvUrl = new URL(rvLinksDev1.body.data[0].downloadUrl as string);
    const dev2RvUrl = new URL(rvLinksDev2.body.data[0].downloadUrl as string);

    // Both devices work before logout
    expect((await request(app).get(dev1Url.pathname + dev1Url.search)).status).toBe(200);
    expect((await request(app).get(dev2Url.pathname + dev2Url.search)).status).toBe(200);
    expect((await request(app).get(dev1VoiceUrl.pathname + dev1VoiceUrl.search)).status).toBe(200);
    expect((await request(app).get(dev2VoiceUrl.pathname + dev2VoiceUrl.search)).status).toBe(200);
    expect((await request(app).get(dev1RvUrl.pathname + dev1RvUrl.search)).status).toBe(200);
    expect((await request(app).get(dev2RvUrl.pathname + dev2RvUrl.search)).status).toBe(200);

    // Single-device logout on Device 1 ONLY
    const logoutDev1 = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${dev1Access}`)
      .send({ refreshToken: dev1Refresh });
    expect(logoutDev1.status).toBe(200);

    // Device 1's media tokens AND Device 1's Bearer access token are immediately revoked (401 MEDIA_TOKEN_REVOKED)
    for (const u of [dev1Url, dev1VoiceUrl, dev1RvUrl]) {
      const r = await request(app).get(u.pathname + u.search);
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('MEDIA_TOKEN_REVOKED');
    }
    const dev1BearerRes = await request(app)
      .get(`/api/v1/media/${resumeKey}`)
      .set('Authorization', `Bearer ${dev1Access}`);
    expect(dev1BearerRes.status).toBe(401);
    expect(dev1BearerRes.body.code).toBe('MEDIA_TOKEN_REVOKED');

    // Device 2 remains completely valid (200)!
    expect((await request(app).get(dev2Url.pathname + dev2Url.search)).status).toBe(200);
    expect((await request(app).get(dev2VoiceUrl.pathname + dev2VoiceUrl.search)).status).toBe(200);
    expect((await request(app).get(dev2RvUrl.pathname + dev2RvUrl.search)).status).toBe(200);

    // Expired & tampered tokens -> 401
    const expiredTok = signLocalMediaToken({
      key: resumeKey,
      uid: applicant.userId,
      scope: 'USER',
      expiresInSeconds: -30,
    });
    const expRes = await request(app).get(`/api/v1/media/${resumeKey}?token=${expiredTok}`);
    expect(expRes.status).toBe(401);
    expect(expRes.body.code).toBe('EXPIRED_MEDIA_TOKEN');

    const rawTok = dev2Url.searchParams.get('token')!;
    const tamperedTok = `${rawTok.slice(0, -4)}XXXX`;
    const tampRes = await request(app).get(`/api/v1/media/${resumeKey}?token=${tamperedTok}`);
    expect(tampRes.status).toBe(401);
    expect(tampRes.body.code).toBe('INVALID_MEDIA_TOKEN');

    // Logout-all-devices revokes Device 2 too
    await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${dev2Access}`);
    const afterAllRes = await request(app).get(dev2Url.pathname + dev2Url.search);
    expect(afterAllRes.status).toBe(401);
    expect(afterAllRes.body.code).toBe('MEDIA_TOKEN_REVOKED');

    // Deleted / suspended account revokes employer's active media token too
    const empApps = await request(app)
      .get(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${employer.accessToken}`);
    const empUrl = new URL(empApps.body.data.items[0].resumeDownloadUrl as string);
    expect((await request(app).get(empUrl.pathname + empUrl.search)).status).toBe(200);

    await UserModel.updateOne({ _id: employer.userId }, { $set: { status: 'SUSPENDED' } });
    const suspendedRes = await request(app).get(empUrl.pathname + empUrl.search);
    expect(suspendedRes.status).toBe(401);
    expect(suspendedRes.body.code).toBe('MEDIA_TOKEN_REVOKED');

    await UserModel.updateOne(
      { _id: employer.userId },
      { $set: { status: 'BLOCKED', deletionRequestedAt: new Date() } },
    );
    const deletedRes = await request(app).get(empUrl.pathname + empUrl.search);
    expect(deletedRes.status).toBe(401);
    expect(deletedRes.body.code).toBe('MEDIA_TOKEN_REVOKED');

    // Existence oracle hardening (17E.7):
    // Unauthorized & nonexistent private resources return identical 404 MEDIA_NOT_FOUND externally
    const storyDoc = await StoryModel.create({
      creatorId: applicant.userId,
      mediaType: 'IMAGE',
      storageKey: `stories/priv-${RUN_TAG}.png`,
      storageProvider: 'local',
      mediaUrl: `http://127.0.0.1:5000/api/v1/media/stories/priv-${RUN_TAG}.png`,
      privacy: 'FOLLOWERS',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 24 * 3600_000),
    });
    createdStoryIds.push(storyDoc._id);

    const oraclePairs: Array<[string, string]> = [
      [`/api/v1/media/${resumeKey}`, `/api/v1/media/job-resumes/nonexistent-${RUN_TAG}.pdf`],
      [`/api/v1/media/${voiceKey}`, `/api/v1/media/messages/nonexistent-${RUN_TAG}.m4a`],
      [`/api/v1/media/${rvKey}`, `/api/v1/media/role-verifications/nonexistent-${RUN_TAG}.png`],
      [
        `/api/v1/media/stories/priv-${RUN_TAG}.png`,
        `/api/v1/media/stories/nonexistent-${RUN_TAG}.png`,
      ],
    ];
    for (const [existingPath, missingPath] of oraclePairs) {
      const anonExisting = await request(app).get(existingPath);
      const anonMissing = await request(app).get(missingPath);
      expect(anonExisting.status).toBe(404);
      expect(anonMissing.status).toBe(404);
      expect(anonExisting.body).toEqual(anonMissing.body);

      const authExisting = await request(app)
        .get(existingPath)
        .set('Authorization', `Bearer ${outsider.accessToken}`);
      const authMissing = await request(app)
        .get(missingPath)
        .set('Authorization', `Bearer ${outsider.accessToken}`);
      expect(authExisting.status).toBe(404);
      expect(authMissing.status).toBe(404);
      expect(authExisting.body).toEqual(authMissing.body);
    }
  });

  it('17E.6: enforces Super Admin + MFA + permission + reason >= 5 chars + duplicate protection + audit logs + notifications on reported comment moderation and report resolution', async () => {
    const creator = await createSyntheticUser('cm-creator');
    const commenter = await createSyntheticUser('cm-author');
    const reporter = await createSyntheticUser('cm-reporter');
    const admin = await createSyntheticSuperAdmin('cm', { adminMfaEnabled: true });
    const noMfaAdmin = await createSyntheticSuperAdmin('cm-nomfa', { adminMfaEnabled: false });

    const video = await VideoModel.create({
      creatorId: creator.userId,
      title: `Comment Moderation Video ${RUN_TAG}`,
      description: 'Video hosting reported comment for Stage 17E verification.',
      category: 'Technology',
      originalLanguage: 'English',
      status: 'PUBLISHED',
      commentsCount: 1,
      publishedAt: new Date(),
    });
    createdVideoIds.push(video._id);

    const comment = await CommentModel.create({
      videoId: video._id,
      authorId: commenter.userId,
      content: 'Unwanted spam link posted on pitch video.',
    });
    createdCommentIds.push(comment._id);
    createdIdStrs.push(comment._id.toString());

    const repRes = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${reporter.accessToken}`)
      .send({
        targetType: 'COMMENT',
        targetId: comment._id.toString(),
        reason: 'Spam solicitation in comments',
      });
    expect(repRes.status).toBe(201);
    const commentReportId = repRes.body.data.id as string;
    createdReportIds.push(new mongoose.Types.ObjectId(commentReportId));
    createdIdStrs.push(commentReportId);

    // Non-admin rejected (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/comments/${comment._id}/remove`)
          .set('Authorization', `Bearer ${reporter.accessToken}`)
          .send({ reason: 'Unauthorized attempt' })
      ).status,
    ).toBe(403);

    // Mandatory MFA check when ADMIN_MFA_REQUIRED=true
    const prevMfa = process.env.ADMIN_MFA_REQUIRED;
    process.env.ADMIN_MFA_REQUIRED = 'true';
    resetEnvCache();
    try {
      const noMfaRes = await request(app)
        .post(`/api/v1/admin/comments/${comment._id}/remove`)
        .set('Authorization', `Bearer ${noMfaAdmin.accessToken}`)
        .send({ reason: 'Spam policy violation' });
      expect(noMfaRes.status).toBe(403);
      expect(noMfaRes.body.code).toBe('MFA_ENROLLMENT_REQUIRED');
    } finally {
      if (prevMfa === undefined) delete process.env.ADMIN_MFA_REQUIRED;
      else process.env.ADMIN_MFA_REQUIRED = prevMfa;
      resetEnvCache();
    }

    // Admin without VIDEO_MODERATE permission rejected (403)
    await RoleModel.updateOne(
      { key: 'SUPER_ADMIN' },
      { $pull: { permissions: 'video:moderate' } },
    );
    try {
      const noPermRes = await request(app)
        .post(`/api/v1/admin/comments/${comment._id}/remove`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ reason: 'Spam policy violation' });
      expect(noPermRes.status).toBe(403);
    } finally {
      await RoleModel.updateOne(
        { key: 'SUPER_ADMIN' },
        { $addToSet: { permissions: 'video:moderate' } },
      );
    }

    // Invalid short reason (< 5 chars) rejected (400)
    const shortReasonRes = await request(app)
      .post(`/api/v1/admin/comments/${comment._id}/remove`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'bad' });
    expect(shortReasonRes.status).toBe(400);

    // Valid removal removes comment, updates video commentsCount, resolves report, creates audit log, and notifies both author & reporter
    const rmRes = await request(app)
      .post(`/api/v1/admin/comments/${comment._id}/remove`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        reason: 'Removed spam comment violating community guidelines',
        reportId: commentReportId,
      });
    expect(rmRes.status).toBe(200);
    expect(rmRes.body.data.isDeleted).toBe(true);
    expect(rmRes.body.data.resolvedReportIds).toContain(commentReportId);

    const updatedComment = await CommentModel.findById(comment._id).lean();
    expect(updatedComment?.isDeleted).toBe(true);
    expect(updatedComment?.moderationReason).toBe('Removed spam comment violating community guidelines');

    const updatedVideo = await VideoModel.findById(video._id).lean();
    expect(updatedVideo?.commentsCount).toBe(0);

    const updatedReport = await ReportModel.findById(commentReportId).lean();
    expect(updatedReport?.status).toBe('ACTION_TAKEN');
    expect(updatedReport?.resolutionNotes).toBe('Removed spam comment violating community guidelines');

    const auditDoc = await AdminAuditLogModel.findOne({
      actorId: admin.adminId,
      action: 'ADMIN_COMMENT_REMOVED',
      targetId: comment._id.toString(),
    }).lean();
    expect(auditDoc).toBeTruthy();

    const [authorNotif, reporterNotif] = await Promise.all([
      NotificationModel.findOne({
        recipientId: commenter.userId,
        entityType: 'COMMENT',
        entityId: comment._id.toString(),
      }).lean(),
      NotificationModel.findOne({
        recipientId: reporter.userId,
        entityType: 'REPORT',
        entityId: commentReportId,
      }).lean(),
    ]);
    expect(authorNotif).toBeTruthy();
    expect(reporterNotif).toBeTruthy();

    // Duplicate removal rejected (409)
    const dupRmRes = await request(app)
      .post(`/api/v1/admin/comments/${comment._id}/remove`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Duplicate removal submission attempt' });
    expect(dupRmRes.status).toBe(409);

    // Resolving a separate report does NOT silently delete unrelated content, and prevents duplicate resolution (409)
    const vidRepRes = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${reporter.accessToken}`)
      .send({
        targetType: 'VIDEO',
        targetId: video._id.toString(),
        reason: 'False positive report check',
      });
    expect(vidRepRes.status).toBe(201);
    const vidReportId = vidRepRes.body.data.id as string;
    createdReportIds.push(new mongoose.Types.ObjectId(vidReportId));
    createdIdStrs.push(vidReportId);

    const resolveVidRep = await request(app)
      .patch(`/api/v1/admin/reports/${vidReportId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'DISMISSED', resolutionNotes: 'Video complies with platform policy' });
    expect(resolveVidRep.status).toBe(200);
    expect(resolveVidRep.body.data.status).toBe('DISMISSED');

    const videoStillPublished = await VideoModel.findById(video._id).lean();
    expect(videoStillPublished?.status).toBe('PUBLISHED');

    const dupResolve = await request(app)
      .patch(`/api/v1/admin/reports/${vidReportId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'ACTION_TAKEN', resolutionNotes: 'Duplicate resolution attempt' });
    expect(dupResolve.status).toBe(409);
    expect(dupResolve.body.code).toBe('REPORT_ALREADY_RESOLVED');
  });
});
