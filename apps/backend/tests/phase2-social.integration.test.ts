import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { VideoAnalyticsModel } from '../src/modules/analytics/videoAnalytics.model';
import { VideoViewSessionModel } from '../src/modules/analytics/videoViewSession.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { CommentModel } from '../src/modules/interactions/comment.model';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { LikeModel } from '../src/modules/interactions/like.model';
import { SavedVideoModel } from '../src/modules/interactions/savedVideo.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ReportModel } from '../src/modules/reports/report.model';
import { UserModel } from '../src/modules/users/user.model';
import { HashtagModel } from '../src/modules/videos/hashtag.model';
import { ModerationHistoryModel } from '../src/modules/videos/moderationHistory.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';

describe('VYONEX Backend Phase 2 Social & Video Integration Tests (MongoDB Atlas)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}/api/v1`;
          process.env.PUBLIC_BASE_URL = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
    const uploadTestDir = path.resolve(process.cwd(), '.test-uploads');
    if (fs.existsSync(uploadTestDir)) {
      fs.rmSync(uploadTestDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    const models = [
      UserModel,
      ProfileModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      VideoModel,
      HashtagModel,
      ModerationHistoryModel,
      LikeModel,
      CommentModel,
      FollowModel,
      SavedVideoModel,
      VideoAnalyticsModel,
      VideoViewSessionModel,
      ReportModel,
      NotificationModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
  });

  async function seedUsersAndAdmin() {
    const app = createApp();
    const creatorReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Ananya Verma',
        email: 'ananya@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.COMPANY_OWNER, ACCOUNT_ROLES.INFLUENCER],
      });

    const viewerReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Rohan Kapoor',
        email: 'rohan@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });

    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    await UserModel.create({
      fullName: 'Super Moderator',
      email: 'mod@vyonex.io',
      passwordHash: adminHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'mod@vyonex.io', password: 'AdminPass123!' });

    return {
      app,
      creatorId: creatorReg.body.data.user.id as string,
      creatorToken: creatorReg.body.data.tokens.accessToken as string,
      viewerId: viewerReg.body.data.user.id as string,
      viewerToken: viewerReg.body.data.tokens.accessToken as string,
      adminToken: adminLogin.body.data.tokens.accessToken as string,
    };
  }

  it('creates and updates professional profiles with unique username and privacy controls', async () => {
    const { app, creatorId, creatorToken, viewerToken } = await seedUsersAndAdmin();

    const myProf = await request(app)
      .get('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(myProf.status).toBe(200);
    expect(myProf.body.data.username).toBeTruthy();

    const updated = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        username: 'ananya_labs',
        professionalCategory: 'SaaS Founder',
        industry: 'Technology',
        bio: 'Building enterprise AI tooling',
        companyDetails: { companyName: 'Verma Cloud Labs', teamSize: '11-50' },
        socialLinks: { linkedin: 'https://linkedin.com/in/ananya' },
        portfolio: [{ title: 'Cloud ERP', description: 'Built for SMEs', year: 2025 }],
        privacy: { showEmail: false, showPhone: false, allowMessagesFrom: 'FOLLOWERS' },
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.username).toBe('ananya_labs');
    expect(updated.body.data.email).toBe('ananya@vyonex.io');

    // Viewer cannot take the same username
    const conflict = await request(app)
      .patch('/api/v1/profiles/me')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ username: 'ananya_labs' });
    expect(conflict.status).toBe(409);

    // Public view hides email due to privacy settings
    const pub = await request(app)
      .get(`/api/v1/users/${creatorId}/profile`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.username).toBe('ananya_labs');
    expect(pub.body.data.email).toBeUndefined();
  });

  it('enforces upload validation, moderation queue, admin approval/rejection, and keeps unapproved videos private', async () => {
    const { app, creatorToken, viewerToken, adminToken } = await seedUsersAndAdmin();

    // 1. Create video draft
    const draftRes = await request(app)
      .post('/api/v1/videos')
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        title: 'B2B SaaS Growth Playbook',
        description: 'Practical acquisition strategies for SaaS founders.',
        category: 'Startup Ideas',
        hashtags: ['#SaaS', 'b2b'],
        originalLanguage: 'English',
        durationSeconds: 45,
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.status).toBe('DRAFT');
    const videoId = draftRes.body.data.id as string;

    // 2. Reject invalid upload MIME type
    const badUpload = await request(app)
      .post(`/api/v1/videos/${videoId}/upload`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .attach('video', Buffer.from('not-a-video'), {
        filename: 'script.txt',
        contentType: 'text/plain',
      });
    expect(badUpload.status).toBe(400);

    // 3. Valid MP4 upload enters PENDING_REVIEW
    const fakeMp4 = Buffer.from('00000018ftypmp4200000000mp42isommockvideobytes');
    const uploadRes = await request(app)
      .post(`/api/v1/videos/${videoId}/upload`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .attach('video', fakeMp4, {
        filename: 'playbook.mp4',
        contentType: 'video/mp4',
      });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.status).toBe('PENDING_REVIEW');
    expect(uploadRes.body.data.videoUrl).toContain('/api/v1/media/videos/');

    // 4. Creator cannot self-publish via PATCH
    const bypassAttempt = await request(app)
      .patch(`/api/v1/videos/${videoId}`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ status: 'PUBLISHED' });
    expect(bypassAttempt.status).toBe(400);

    // 5. Pending video MUST NOT appear in public feed or be readable by other users
    const feedBefore = await request(app).get('/api/v1/videos/feed');
    expect(feedBefore.status).toBe(200);
    expect(feedBefore.body.data.items.length).toBe(0);

    const viewerDirect = await request(app)
      .get(`/api/v1/videos/${videoId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerDirect.status).toBe(403);

    // 6. Non-admin cannot approve video
    const viewerApprove = await request(app)
      .post(`/api/v1/admin/videos/${videoId}/approve`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({});
    expect(viewerApprove.status).toBe(403);

    // 7. Admin rejects first -> creator appeals -> admin approves & publishes
    const rejectRes = await request(app)
      .post(`/api/v1/admin/videos/${videoId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Please clarify SaaS metrics' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');

    // Rejected video still hidden from public feed
    const feedRejected = await request(app).get('/api/v1/videos/feed');
    expect(feedRejected.body.data.items.length).toBe(0);

    // Creator appeals
    const appealRes = await request(app)
      .post(`/api/v1/videos/${videoId}/appeal`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ appealMessage: 'Metrics are explained in the updated description.' });
    expect(appealRes.status).toBe(200);
    expect(appealRes.body.data.status).toBe('PENDING_REVIEW');

    // Admin approves & publishes
    const approveRes = await request(app)
      .post(`/api/v1/admin/videos/${videoId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Approved after appeal', publishImmediately: true });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('PUBLISHED');

    // 8. Published video appears in feed AND supports HTTP Range media streaming
    const feedAfter = await request(app).get('/api/v1/videos/feed?tab=for_you');
    expect(feedAfter.status).toBe(200);
    expect(feedAfter.body.data.items.length).toBe(1);
    expect(feedAfter.body.data.items[0].id).toBe(videoId);

    const mediaPath = new URL(uploadRes.body.data.videoUrl).pathname;
    const rangeRes = await request(app).get(mediaPath).set('Range', 'bytes=0-15');
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers['content-range']).toContain('bytes 0-15/');

    // 9. Creator received notifications for rejection + publication
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.items.length).toBeGreaterThanOrEqual(2);
  });

  it('supports likes, comments/replies, follows, saved videos, shares, discovery, pagination, and fraud-resistant analytics', async () => {
    const { app, creatorId, creatorToken, viewerId, viewerToken, adminToken } =
      await seedUsersAndAdmin();

    // Publish 2 videos so we can test cursor pagination too
    const createdIds: string[] = [];
    for (const title of ['Supply Chain Automation', 'Modern FinTech Architecture']) {
      const d = await request(app)
        .post('/api/v1/videos')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          title,
          description: `Deep dive into ${title} for business leaders.`,
          category: 'Technology',
          hashtags: ['fintech', 'automation'],
          originalLanguage: 'English',
          durationSeconds: 30,
        });
      const id = d.body.data.id as string;
      await request(app)
        .post(`/api/v1/videos/${id}/upload`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .attach('video', Buffer.from('00000018ftypmp42mockdata'), {
          filename: `${id}.mp4`,
          contentType: 'video/mp4',
        });
      await request(app)
        .post(`/api/v1/admin/videos/${id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ publishImmediately: true });
      createdIds.push(id);
    }

    const videoId = createdIds[0];

    // Cursor pagination (limit=1)
    const page1 = await request(app).get('/api/v1/videos/feed?tab=technology&limit=1');
    expect(page1.status).toBe(200);
    expect(page1.body.data.items.length).toBe(1);
    expect(page1.body.data.hasMore).toBe(true);
    const page2 = await request(app).get(
      `/api/v1/videos/feed?tab=technology&limit=1&cursor=${encodeURIComponent(page1.body.data.nextCursor)}`,
    );
    expect(page2.status).toBe(200);
    expect(page2.body.data.items.length).toBe(1);
    expect(page2.body.data.items[0].id).not.toBe(page1.body.data.items[0].id);

    // Likes (prevent duplicate likes)
    const like1 = await request(app)
      .post(`/api/v1/videos/${videoId}/like`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(like1.body.data.likesCount).toBe(1);
    const likeDup = await request(app)
      .post(`/api/v1/videos/${videoId}/like`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(likeDup.body.data.likesCount).toBe(1);

    // Comments + replies + edit + like
    const c1 = await request(app)
      .post(`/api/v1/videos/${videoId}/comments`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ content: 'Great breakdown on unit economics!' });
    expect(c1.status).toBe(201);
    const commentId = c1.body.data.id as string;

    const reply = await request(app)
      .post(`/api/v1/videos/${videoId}/comments`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ content: 'Thank you!', parentCommentId: commentId });
    expect(reply.status).toBe(201);

    const editComment = await request(app)
      .patch(`/api/v1/comments/${commentId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ content: 'Great breakdown on SaaS unit economics!' });
    expect(editComment.status).toBe(200);
    expect(editComment.body.data.isEdited).toBe(true);

    // Follow + duplicate prevention + followers list
    const follow1 = await request(app)
      .post(`/api/v1/users/${creatorId}/follow`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(follow1.body.data.followersCount).toBe(1);
    const followDup = await request(app)
      .post(`/api/v1/users/${creatorId}/follow`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(followDup.body.data.followersCount).toBe(1);

    const followersList = await request(app).get(`/api/v1/users/${creatorId}/followers`);
    expect(followersList.body.data.items.length).toBe(1);
    expect(followersList.body.data.items[0].userId).toBe(viewerId);

    // Following feed now shows creator's videos
    const followingFeed = await request(app)
      .get('/api/v1/videos/feed?tab=following')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(followingFeed.body.data.items.length).toBe(2);

    // Save & Share
    const saveRes = await request(app)
      .post(`/api/v1/videos/${videoId}/save`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(saveRes.body.data.saved).toBe(true);
    const savedList = await request(app)
      .get('/api/v1/videos/saved')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(savedList.body.data.items.length).toBe(1);

    const shareRes = await request(app).post(`/api/v1/videos/${videoId}/share`);
    expect(shareRes.body.data.sharesCount).toBe(1);

    // Discovery search (by specific title keyword vs shared hashtag)
    const discoverSpecific = await request(app)
      .get('/api/v1/discover?q=Architecture')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(discoverSpecific.status).toBe(200);
    expect(discoverSpecific.body.data.videos.length).toBe(1);

    const discoverByTag = await request(app)
      .get('/api/v1/discover?q=FinTech')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(discoverByTag.status).toBe(200);
    expect(discoverByTag.body.data.videos.length).toBe(2);
    expect(discoverByTag.body.data.trendingHashtags.length).toBeGreaterThanOrEqual(1);

    // Analytics: impressions do not inflate qualifiedViews; duplicate QUALIFIED_VIEW in same session ignored
    await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'IMPRESSION', watchDurationSeconds: 0, sessionKey: 'sess-1' });
    await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'START', watchDurationSeconds: 1, sessionKey: 'sess-1' });
    const qv1 = await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'QUALIFIED_VIEW', watchDurationSeconds: 5, sessionKey: 'sess-1' });
    expect(qv1.body.data.qualifiedViewCounted).toBe(true);

    const qvDup = await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'QUALIFIED_VIEW', watchDurationSeconds: 10, sessionKey: 'sess-1' });
    expect(qvDup.body.data.qualifiedViewCounted).toBe(false);

    await request(app)
      .post(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ eventType: 'COMPLETE', watchDurationSeconds: 30, sessionKey: 'sess-1' });

    const ownerAnalytics = await request(app)
      .get(`/api/v1/videos/${videoId}/analytics`)
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(ownerAnalytics.status).toBe(200);
    expect(ownerAnalytics.body.data.impressions).toBe(1);
    expect(ownerAnalytics.body.data.qualifiedViews).toBe(1);
    expect(ownerAnalytics.body.data.completionRate).toBe(100);

    // Shared @vyonex/api-client check
    const client = new VyonexApiClient({
      baseUrl: serverUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    await client.auth.login({ email: 'rohan@vyonex.io', password: 'Password123' });
    const feedViaClient = await client.videos.getFeed({ tab: 'for_you' });
    expect(feedViaClient.data.items.length).toBe(2);
    const notifViaClient = await client.notifications.unreadCount();
    expect(notifViaClient.success).toBe(true);
    expect(notifViaClient.data.unreadCount).toBeGreaterThanOrEqual(1);
  });
});
