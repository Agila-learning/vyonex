import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, VideoCategory } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { UserVideoHistoryModel } from '../src/modules/analytics/userVideoHistory.model';
import { VideoAnalyticsModel } from '../src/modules/analytics/videoAnalytics.model';
import { VideoViewSessionModel } from '../src/modules/analytics/videoViewSession.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { SavedVideoModel } from '../src/modules/interactions/savedVideo.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase();

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

describe('Stage 13 Phase B: Daily Video Recommendations & Cooldown Uniqueness (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedVideoIds: mongoose.Types.ObjectId[] = [];
  const trackedEmailHashes = new Set<string>();
  let app: ReturnType<typeof createApp>;

  function assertIsolatedGuards(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`SAFETY ABORT: Expected vyonex_test, got ${mongoose.connection.name}`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `SAFETY ABORT: Expected noop email provider, got ${getActiveEmailProvider().providerName}`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    if (!trackedUserIds.some((u) => u.equals(objId))) {
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Email(email));
    return objId;
  }

  async function registerSynthetic(suffix: string) {
    assertIsolatedGuards();
    const email = `s13pb.${suffix}.${CLEAN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `PhaseB ${suffix}`,
        email,
        password: 'Stage13!PhaseB9',
        phoneNumber: `+9194${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        preferredLanguage: 'Tamil',
        roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
      });
    expect(res.status).toBe(201);
    const id = trackUser(res.body.data.user.id, email);
    return {
      userId: id.toString(),
      email,
      accessToken: res.body.data.tokens.accessToken as string,
    };
  }

  async function createSyntheticVideo(params: {
    creatorId: string;
    title: string;
    category?: VideoCategory;
    status?: 'PUBLISHED' | 'REJECTED' | 'REMOVED';
    hoursAgo?: number;
  }) {
    const publishedAt = new Date(Date.now() - (params.hoursAgo ?? 1) * 60 * 60 * 1000);
    const doc = await VideoModel.create({
      creatorId: params.creatorId,
      title: params.title,
      description: `${params.title} recommendation business test`,
      category: params.category ?? 'Franchise Opportunities',
      hashtags: ['business', 'growth', CLEAN_TAG],
      originalLanguage: 'Tamil',
      durationSeconds: 20,
      videoUrl: '/uploads/videos/mock-phaseb.mp4',
      status: params.status ?? 'PUBLISHED',
      publishedAt,
    });
    trackedVideoIds.push(doc._id);
    return doc;
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertIsolatedGuards();
    await UserVideoHistoryModel.syncIndexes();
    app = createApp();
  });

  afterAll(async () => {
    assertIsolatedGuards();

    if (trackedVideoIds.length > 0) {
      await Promise.all([
        SavedVideoModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoAnalyticsModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoViewSessionModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        UserVideoHistoryModel.deleteMany({ videoId: { $in: trackedVideoIds } }),
        VideoModel.deleteMany({ _id: { $in: trackedVideoIds } }),
      ]);
    }
    if (trackedUserIds.length > 0) {
      await Promise.all([
        UserVideoHistoryModel.deleteMany({ userId: { $in: trackedUserIds } }),
        NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } }),
        SubscriptionEntitlementModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: trackedUserIds } }),
        UserModel.deleteMany({ _id: { $in: trackedUserIds } }),
      ]);
    }
    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }

    await teardownAtlasTestEnvironment();
  });

  it('prioritises fresh unseen videos, applies cooldown per user, prevents session write amplification, falls back on limited pool, and leaves Discover search unrestricted', async () => {
    assertIsolatedGuards();
    const creator = await registerSynthetic('creator');
    const viewer1 = await registerSynthetic('viewer1');
    const viewer2 = await registerSynthetic('viewer2');

    const vNew1 = await createSyntheticVideo({
      creatorId: creator.userId,
      title: `Fresh Unseen One ${CLEAN_TAG}`,
      hoursAgo: 1,
    });
    const vNew2 = await createSyntheticVideo({
      creatorId: creator.userId,
      title: `Fresh Unseen Two ${CLEAN_TAG}`,
      hoursAgo: 2,
    });
    const vShownEarlier = await createSyntheticVideo({
      creatorId: creator.userId,
      title: `Shown Yesterday Business ${CLEAN_TAG}`,
      hoursAgo: 1,
    });
    const vRejected = await createSyntheticVideo({
      creatorId: creator.userId,
      title: `Rejected Video ${CLEAN_TAG}`,
      status: 'REJECTED',
      hoursAgo: 0.5,
    });
    const vRemoved = await createSyntheticVideo({
      creatorId: creator.userId,
      title: `Removed Video ${CLEAN_TAG}`,
      status: 'REMOVED',
      hoursAgo: 0.5,
    });

    // 1. Viewer 1 saves vShownEarlier so we verify Saved remains unaffected too
    const saveRes = await request(app)
      .post(`/api/v1/videos/${vShownEarlier._id.toString()}/save`)
      .set('Authorization', `Bearer ${viewer1.accessToken}`);
    expect(saveRes.status).toBe(200);

    // 2. Record repeated IMPRESSION events for Viewer 1 in same session -> writes single UserVideoHistory record with impressionCount = 1
    const sessKey = `sess-${CLEAN_TAG}`;
    for (let i = 0; i < 3; i++) {
      const impRes = await request(app)
        .post(`/api/v1/videos/${vShownEarlier._id.toString()}/analytics`)
        .set('Authorization', `Bearer ${viewer1.accessToken}`)
        .send({ eventType: 'IMPRESSION', watchDurationSeconds: 0, sessionKey: sessKey });
      expect(impRes.status).toBe(200);
    }

    const histDoc = await UserVideoHistoryModel.findOne({
      userId: viewer1.userId,
      videoId: vShownEarlier._id,
    }).lean();
    expect(histDoc).toBeTruthy();
    expect(histDoc?.impressionCount).toBe(1);
    expect(histDoc?.cooldownUntil.getTime()).toBeGreaterThan(Date.now());

    // 3. Pagination across For You for Viewer 1:
    // vNew1 & vNew2 appear first, zero duplicates, REJECTED/REMOVED excluded, cooldown video excluded while fresh items exist
    const page1 = await request(app)
      .get(`/api/v1/videos/feed?tab=for_you&limit=2&category=${encodeURIComponent('Franchise Opportunities')}`)
      .set('Authorization', `Bearer ${viewer1.accessToken}`);
    expect(page1.status).toBe(200);
    const page1Ids = (page1.body.data.items as Array<{ id: string }>).map((v) => v.id);
    expect(page1Ids).toHaveLength(2);
    expect(new Set(page1Ids).size).toBe(2);
    expect(page1Ids).toContain(vNew1._id.toString());
    expect(page1Ids).toContain(vNew2._id.toString());
    expect(page1Ids).not.toContain(vShownEarlier._id.toString());
    expect(page1Ids).not.toContain(vRejected._id.toString());
    expect(page1Ids).not.toContain(vRemoved._id.toString());

    // Viewer 1's cooldown video vShownEarlier re-surfaces only in fallback cursor after fresh items, never duplicated
    const allFreshIds: string[] = [...page1Ids];
    const cursor = page1.body.data.nextCursor as string | null;
    if (cursor) {
      const page2 = await request(app)
        .get(
          `/api/v1/videos/feed?tab=for_you&limit=2&category=${encodeURIComponent('Franchise Opportunities')}&cursor=${encodeURIComponent(cursor)}`,
        )
        .set('Authorization', `Bearer ${viewer1.accessToken}`);
      expect(page2.status).toBe(200);
      const page2Ids = (page2.body.data.items as Array<{ id: string }>).map((v) => v.id);
      for (const id of page2Ids) {
        expect(allFreshIds).not.toContain(id);
        allFreshIds.push(id);
      }
    }

    // 4. Viewer 2 has NO cooldown history -> sees vShownEarlier in fresh recommendations (per-user isolation)
    const viewer2Feed = await request(app)
      .get(`/api/v1/videos/feed?tab=for_you&limit=30&category=${encodeURIComponent('Franchise Opportunities')}`)
      .set('Authorization', `Bearer ${viewer2.accessToken}`);
    expect(viewer2Feed.status).toBe(200);
    const v2Ids = (viewer2Feed.body.data.items as Array<{ id: string }>).map((v) => v.id);
    expect(v2Ids).toContain(vShownEarlier._id.toString());
    expect(v2Ids).toContain(vNew1._id.toString());
    expect(v2Ids).toContain(vNew2._id.toString());
    expect(v2Ids).not.toContain(vRejected._id.toString());
    expect(v2Ids).not.toContain(vRemoved._id.toString());

    // 5. Critical Check: Explicit Discover search (`?q=...`) ALWAYS returns vShownEarlier regardless of active cooldown!
    const discoverRes = await request(app)
      .get(`/api/v1/discover?q=${encodeURIComponent(`Shown Yesterday Business ${CLEAN_TAG}`)}`)
      .set('Authorization', `Bearer ${viewer1.accessToken}`);
    expect(discoverRes.status).toBe(200);
    const discoveredIds = (discoverRes.body.data.videos as Array<{ id: string }>).map((v) => v.id);
    expect(discoveredIds).toContain(vShownEarlier._id.toString());

    // 6. Saved & Creator profile feeds remain unaffected by recommendation cooldown
    const [savedRes, creatorFeedRes] = await Promise.all([
      request(app)
        .get('/api/v1/videos/saved')
        .set('Authorization', `Bearer ${viewer1.accessToken}`),
      request(app)
        .get(`/api/v1/videos/creator/${creator.userId}`)
        .set('Authorization', `Bearer ${viewer1.accessToken}`),
    ]);
    expect(savedRes.status).toBe(200);
    expect((savedRes.body.data.items as Array<{ id: string }>).map((v) => v.id)).toContain(
      vShownEarlier._id.toString(),
    );
    expect(creatorFeedRes.status).toBe(200);
    expect((creatorFeedRes.body.data.items as Array<{ id: string }>).map((v) => v.id)).toContain(
      vShownEarlier._id.toString(),
    );

    // 7. Fallback re-appearance test: put all 3 published videos on cooldown from yesterday -> repeat stage serves them oldest-first
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const yesterdayKey = yesterday.toISOString().slice(0, 10);
    const futureCooldown = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await Promise.all(
      [vNew1._id, vNew2._id, vShownEarlier._id].map((vid, idx) =>
        UserVideoHistoryModel.updateOne(
          { userId: viewer1.userId, videoId: vid },
          {
            $set: {
              lastShownAt: new Date(yesterday.getTime() + idx * 60_000),
              lastShownDayKey: yesterdayKey,
              cooldownUntil: futureCooldown,
              lastInteractionType: 'IMPRESSION',
            },
          },
          { upsert: true },
        ),
      ),
    );

    const repeatFeed = await request(app)
      .get(`/api/v1/videos/feed?tab=for_you&limit=20&category=${encodeURIComponent('Franchise Opportunities')}`)
      .set('Authorization', `Bearer ${viewer1.accessToken}`);
    expect(repeatFeed.status).toBe(200);
    const repeatIds = (repeatFeed.body.data.items as Array<{ id: string }>).map((v) => v.id);
    expect(repeatIds.length).toBeGreaterThanOrEqual(3);
    expect(repeatIds.indexOf(vNew1._id.toString())).toBeLessThan(
      repeatIds.indexOf(vShownEarlier._id.toString()),
    );
    expect(repeatIds).not.toContain(vRejected._id.toString());
  });
});
