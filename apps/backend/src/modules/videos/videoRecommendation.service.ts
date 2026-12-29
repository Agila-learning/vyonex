import mongoose from 'mongoose';
import { AccountRole, VideoCategory } from '@vyonex/shared-types';
import { UserVideoHistoryModel } from '../analytics/userVideoHistory.model';
import { FollowModel } from '../interactions/follow.model';
import { UserModel } from '../users/user.model';
import { VideoDocument, VideoModel } from './video.model';

const MAX_ACTIVE_COOLDOWN_EXCLUSION = 500;
const MAX_CANDIDATE_WINDOW = 120;

const ROLE_CATEGORY_AFFINITY: Partial<Record<AccountRole, readonly VideoCategory[]>> = {
  COMPANY_OWNER: ['Business Opportunities', 'Entrepreneurship', 'Business Case Studies'],
  PROJECT_OWNER: ['IT Projects', 'Technology', 'Product Innovation'],
  FREELANCER: ['Freelancing', 'IT Projects', 'Career Development'],
  INFLUENCER: ['Digital Marketing', 'Startup Ideas', 'Product Innovation'],
  SPONSOR: ['Startup Ideas', 'Business Opportunities', 'Business Case Studies'],
  CONTENT_CREATOR: ['Digital Marketing', 'Education', 'Product Innovation'],
  BRAND_ADVERTISER: ['Digital Marketing', 'Business Opportunities', 'Franchise Opportunities'],
  SPONSORSHIP_MANAGER: ['Digital Marketing', 'Business Opportunities', 'Entrepreneurship'],
  MARKETING_PARTNER: ['Digital Marketing', 'Business Opportunities', 'Franchise Opportunities'],
  CAMPAIGN_MANAGER: ['Digital Marketing', 'Business Case Studies', 'Entrepreneurship'],
};

interface ViewerContext {
  interestsLower: string[];
  roles: AccountRole[];
  preferredLanguage?: string;
  followedCreatorIds: Set<string>;
}

interface ParsedForYouCursor {
  stage: 'fresh' | 'repeat';
  lastScore?: number;
  lastTimeMs?: number;
  lastId?: string;
  lastShownAtMs?: number;
  repeatIncludeToday?: boolean;
}

function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function fnv1aHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function parseForYouCursor(cursor?: string): ParsedForYouCursor {
  if (!cursor || !cursor.startsWith('fy2|')) {
    return { stage: 'fresh' };
  }
  const parts = cursor.split('|');
  if (parts[1] === 'fresh') {
    if (parts.length >= 5) {
      const score = Number(parts[2]);
      const timeMs = Number(parts[3]);
      const id = parts[4];
      if (Number.isFinite(score) && Number.isFinite(timeMs) && mongoose.isValidObjectId(id)) {
        return { stage: 'fresh', lastScore: score, lastTimeMs: timeMs, lastId: id };
      }
    } else {
      const score = Number(parts[2]);
      const id = parts[3];
      if (Number.isFinite(score) && mongoose.isValidObjectId(id)) {
        return { stage: 'fresh', lastScore: score, lastId: id };
      }
    }
  } else if (parts[1] === 'repeat') {
    const shownMs = Number(parts[2]);
    const id = parts[3];
    const incToday = parts[4] === '1';
    if (shownMs === 0 && id === '0') {
      return { stage: 'repeat', repeatIncludeToday: incToday };
    }
    if (Number.isFinite(shownMs) && mongoose.isValidObjectId(id)) {
      return {
        stage: 'repeat',
        lastShownAtMs: shownMs,
        lastId: id,
        repeatIncludeToday: incToday,
      };
    }
  }
  return { stage: 'fresh' };
}

async function loadViewerContext(viewerUserId?: string): Promise<ViewerContext> {
  if (!viewerUserId) {
    return { interestsLower: [], roles: [], followedCreatorIds: new Set() };
  }
  const [viewer, follows] = await Promise.all([
    UserModel.findById(viewerUserId)
      .select('interests industry roles preferredLanguage')
      .lean(),
    FollowModel.find({ followerId: viewerUserId })
      .limit(200)
      .select('followingId')
      .lean(),
  ]);

  const rawInterests = [
    ...(viewer?.interests ?? []),
    ...(viewer?.industry ? [viewer.industry] : []),
  ];

  return {
    interestsLower: rawInterests.map((i) => i.trim().toLowerCase()).filter(Boolean),
    roles: (viewer?.roles ?? []) as AccountRole[],
    preferredLanguage: viewer?.preferredLanguage,
    followedCreatorIds: new Set(follows.map((f) => f.followingId.toString())),
  };
}

export function scoreVideoForRecommendation(params: {
  video: Pick<
    VideoDocument,
    | '_id'
    | 'creatorId'
    | 'title'
    | 'description'
    | 'category'
    | 'hashtags'
    | 'originalLanguage'
    | 'viewsCount'
    | 'likesCount'
    | 'commentsCount'
    | 'sharesCount'
    | 'publishedAt'
    | 'createdAt'
  >;
  viewerUserId?: string;
  ctx: ViewerContext;
  hasExpiredHistory?: boolean;
  now?: Date;
}): number {
  const { video, viewerUserId, ctx } = params;
  const now = params.now ?? new Date();
  const publishedTime = (video.publishedAt ?? video.createdAt).getTime();
  const ageHours = Math.max(0, (now.getTime() - publishedTime) / (1000 * 60 * 60));

  // 1. Freshness tier
  let score = 3;
  if (ageHours <= 24) score = 45;
  else if (ageHours <= 72) score = 32;
  else if (ageHours <= 168) score = 20;
  else if (ageHours <= 720) score = 10;

  // 2. Previously unseen priority over older off-cooldown videos
  if (!params.hasExpiredHistory) {
    score += 25;
  }

  // 3. Followed creator & language & role/interest relevance
  if (ctx.followedCreatorIds.has(video.creatorId.toString())) {
    score += 22;
  }
  if (
    ctx.preferredLanguage &&
    video.originalLanguage.toLowerCase() === ctx.preferredLanguage.toLowerCase()
  ) {
    score += 10;
  }

  const catLower = video.category.toLowerCase();
  const titleLower = video.title.toLowerCase();
  const tagsLower = (video.hashtags ?? []).map((t) => t.toLowerCase());
  const interestMatched = ctx.interestsLower.some(
    (kw) =>
      catLower.includes(kw) ||
      titleLower.includes(kw) ||
      tagsLower.some((tag) => tag.includes(kw)),
  );
  if (interestMatched) {
    score += 20;
  }

  const roleMatched = ctx.roles.some((r) => ROLE_CATEGORY_AFFINITY[r]?.includes(video.category));
  if (roleMatched) {
    score += 8;
  }

  // 4. Engagement quality
  const engagement =
    Math.log1p(video.viewsCount ?? 0) * 2.5 +
    Math.log1p(video.likesCount ?? 0) * 3.5 +
    Math.log1p(video.commentsCount ?? 0) * 3.0 +
    Math.log1p(video.sharesCount ?? 0) * 2.0;
  score += Math.min(18, engagement);

  // 5. Daily rotation jitter (stable within same UTC day, varied across consecutive days)
  const dayKey = getUtcDayKey(now);
  const jitter = (fnv1aHash32(`${dayKey}:${viewerUserId ?? 'anon'}:${video._id.toString()}`) % 100) / 25;
  score += jitter;

  return Math.round(score * 100);
}

export const videoRecommendationService = {
  /**
   * Builds personalized daily recommendations for For You feed while enforcing:
   * - PUBLISHED-only visibility + block exclusions from baseFilter
   * - Cooldown exclusion via bounded indexed UserVideoHistoryModel query
   * - Graceful fallback to oldest-shown videos when fresh inventory is limited
   * - Zero-duplicate keyset cursor pagination
   */
  async getForYouPage(params: {
    baseFilter: Record<string, unknown>;
    viewerUserId?: string;
    cursor?: string;
    limit: number;
  }): Promise<{ docs: VideoDocument[]; nextCursor: string | null; hasMore: boolean }> {
    const now = new Date();
    const todayKey = getUtcDayKey(now);
    const parsedCursor = parseForYouCursor(params.cursor);
    const ctx = await loadViewerContext(params.viewerUserId);

    // Query bounded recent history without loading unlimited collections into memory
    const [activeCooldownRows, expiredHistoryRows] = params.viewerUserId
      ? await Promise.all([
          UserVideoHistoryModel.find({
            userId: params.viewerUserId,
            cooldownUntil: { $gt: now },
          })
            .sort({ lastShownAt: -1 })
            .limit(MAX_ACTIVE_COOLDOWN_EXCLUSION)
            .select('videoId')
            .lean(),
          UserVideoHistoryModel.find({
            userId: params.viewerUserId,
            cooldownUntil: { $lte: now },
          })
            .sort({ lastShownAt: -1 })
            .limit(MAX_ACTIVE_COOLDOWN_EXCLUSION)
            .select('videoId')
            .lean(),
        ])
      : [[], []];

    const activeCooldownIds = activeCooldownRows.map((r) => r.videoId);
    const expiredHistoryIdSet = new Set(expiredHistoryRows.map((r) => r.videoId.toString()));

    const selectedDocs: VideoDocument[] = [];
    const selectedIdStrings = new Set<string>();
    let nextCursor: string | null = null;
    let hasMore = false;

    if (parsedCursor.stage === 'fresh') {
      const freshFilter: Record<string, unknown> = { ...params.baseFilter };
      if (activeCooldownIds.length > 0) {
        freshFilter._id = { $nin: activeCooldownIds };
      }

      const candidateLimit = Math.min(
        MAX_CANDIDATE_WINDOW,
        Math.max(48, params.limit * 5),
      );

      // Load top recent candidates from index; if cursor goes beyond window, score all matching batch
      const candidates = await VideoModel.find(freshFilter)
        .sort({ publishedAt: -1, _id: -1 })
        .limit(candidateLimit);

      const scored = candidates
        .map((video) => ({
          video,
          timeMs: (video.publishedAt ?? video.createdAt).getTime(),
          idStr: video._id.toString(),
          score: scoreVideoForRecommendation({
            video,
            viewerUserId: params.viewerUserId,
            ctx,
            hasExpiredHistory: expiredHistoryIdSet.has(video._id.toString()),
            now,
          }),
        }))
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (b.timeMs !== a.timeMs) return b.timeMs - a.timeMs;
          return b.idStr < a.idStr ? -1 : b.idStr > a.idStr ? 1 : 0;
        });

      const afterCursor =
        parsedCursor.lastScore !== undefined && parsedCursor.lastId
          ? scored.filter((entry) => {
              if (entry.score < parsedCursor.lastScore!) return true;
              if (entry.score > parsedCursor.lastScore!) return false;
              if (parsedCursor.lastTimeMs !== undefined) {
                if (entry.timeMs < parsedCursor.lastTimeMs) return true;
                if (entry.timeMs > parsedCursor.lastTimeMs) return false;
              }
              return entry.idStr < parsedCursor.lastId!;
            })
          : scored;

      const freshSlice = afterCursor.slice(0, params.limit);
      for (const entry of freshSlice) {
        selectedDocs.push(entry.video);
        selectedIdStrings.add(entry.idStr);
      }

      const freshRemaining = afterCursor.length - freshSlice.length;
      if (freshSlice.length === params.limit) {
        if (freshRemaining > 0) {
          const last = freshSlice[freshSlice.length - 1];
          nextCursor = `fy2|fresh|${last.score}|${last.timeMs}|${last.idStr}`;
          hasMore = true;
          return { docs: selectedDocs, nextCursor, hasMore };
        }
        if (params.viewerUserId) {
          const olderExists = await UserVideoHistoryModel.exists({
            userId: params.viewerUserId,
            videoId: { $nin: Array.from(selectedIdStrings) },
          });
          if (olderExists) {
            nextCursor = 'fy2|repeat|0|0|0';
            hasMore = true;
            return { docs: selectedDocs, nextCursor, hasMore };
          }
        }
      }
    }

    // Small-inventory fallback: re-surface previously shown published videos oldest-first when fresh pool runs dry
    if (params.viewerUserId && selectedDocs.length < params.limit) {
      const needed = params.limit - selectedDocs.length;
      const includeToday = Boolean(parsedCursor.repeatIncludeToday);

      const buildHistoryQuery = (allowToday: boolean) => {
        const q: Record<string, unknown> = { userId: params.viewerUserId };
        if (!allowToday) {
          q.lastShownDayKey = { $ne: todayKey };
        }
        if (parsedCursor.stage === 'repeat' && parsedCursor.lastShownAtMs && parsedCursor.lastId) {
          const cursorDate = new Date(parsedCursor.lastShownAtMs);
          const cursorObjId = new mongoose.Types.ObjectId(parsedCursor.lastId);
          q.$or = [
            { lastShownAt: { $gt: cursorDate } },
            { lastShownAt: cursorDate, _id: { $gt: cursorObjId } },
          ];
        }
        return q;
      };

      let historyRows = await UserVideoHistoryModel.find(buildHistoryQuery(includeToday))
        .sort({ lastShownAt: 1, _id: 1 })
        .limit(needed * 3 + 1);

      // If catalog is smaller than a single day's viewing (all videos were seen today) and nothing selected yet, fall back cleanly
      let usedTodayFallback = includeToday;
      if (historyRows.length === 0 && !includeToday && selectedDocs.length === 0 && parsedCursor.stage === 'fresh') {
        usedTodayFallback = true;
        historyRows = await UserVideoHistoryModel.find({ userId: params.viewerUserId })
          .sort({ lastShownAt: 1, _id: 1 })
          .limit(needed * 3 + 1);
      }

      if (historyRows.length > 0) {
        const candidateVideoIds = historyRows
          .map((h) => h.videoId)
          .filter((id) => !selectedIdStrings.has(id.toString()));

        const matchingVideos = await VideoModel.find({
          ...params.baseFilter,
          _id: { $in: candidateVideoIds },
        });
        const videoMap = new Map(matchingVideos.map((v) => [v._id.toString(), v]));

        let lastConsumedHistory: (typeof historyRows)[number] | null = null;
        let moreAvailableAfterBatch = false;

        for (let i = 0; i < historyRows.length; i++) {
          const h = historyRows[i];
          const vid = videoMap.get(h.videoId.toString());
          if (!vid || selectedIdStrings.has(vid._id.toString())) continue;
          if (selectedDocs.length < params.limit) {
            selectedDocs.push(vid);
            selectedIdStrings.add(vid._id.toString());
            lastConsumedHistory = h;
          } else {
            moreAvailableAfterBatch = true;
            break;
          }
        }

        if (moreAvailableAfterBatch && lastConsumedHistory) {
          hasMore = true;
          nextCursor = `fy2|repeat|${lastConsumedHistory.lastShownAt.getTime()}|${lastConsumedHistory._id.toString()}|${usedTodayFallback ? '1' : '0'}`;
        }
      }
    }

    return { docs: selectedDocs, nextCursor, hasMore };
  },

  /**
   * Recommends fresh/relevant videos for Discover landing (ONLY when no search query `q` is provided).
   */
  async getDiscoverRecommended(params: {
    baseFilter: Record<string, unknown>;
    preferredOrClauses: Record<string, unknown>[];
    viewerUserId?: string;
    limit: number;
  }): Promise<VideoDocument[]> {
    const now = new Date();
    const ctx = await loadViewerContext(params.viewerUserId);

    const cooldownRows = params.viewerUserId
      ? await UserVideoHistoryModel.find({
          userId: params.viewerUserId,
          cooldownUntil: { $gt: now },
        })
          .sort({ lastShownAt: -1 })
          .limit(MAX_ACTIVE_COOLDOWN_EXCLUSION)
          .select('videoId')
          .lean()
      : [];
    const cooldownIds = cooldownRows.map((r) => r.videoId);

    const freshFilter: Record<string, unknown> = {
      ...params.baseFilter,
      ...(params.preferredOrClauses.length > 0 ? { $or: params.preferredOrClauses } : {}),
      ...(cooldownIds.length > 0 ? { _id: { $nin: cooldownIds } } : {}),
    };

    const freshDocs = await VideoModel.find(freshFilter)
      .sort({ publishedAt: -1, likesCount: -1 })
      .limit(Math.max(params.limit * 2, 16));

    const rankedFresh = freshDocs
      .map((video) => ({
        video,
        score: scoreVideoForRecommendation({ video, viewerUserId: params.viewerUserId, ctx, now }),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, params.limit)
      .map((e) => e.video);

    if (rankedFresh.length >= params.limit) {
      return rankedFresh;
    }

    // Backfill remaining slots cleanly when fresh pool is small
    const existingIds = rankedFresh.map((v) => v._id);
    const fallbackDocs = await VideoModel.find({
      ...params.baseFilter,
      ...(existingIds.length > 0 ? { _id: { $nin: existingIds } } : {}),
    })
      .sort({ publishedAt: -1, likesCount: -1 })
      .limit(params.limit - rankedFresh.length);

    return [...rankedFresh, ...fallbackDocs];
  },
};
