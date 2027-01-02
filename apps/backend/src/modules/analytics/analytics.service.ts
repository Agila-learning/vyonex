import {
  PlatformVideoAnalyticsSummary,
  UserAnalyticsOverviewResponse,
  VideoAnalyticsEventType,
  VideoAnalyticsSummary,
} from '@vyonex/shared-types';
import { ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { hashToken } from '../../common/utils/crypto';
import { CommentModel } from '../interactions/comment.model';
import { LikeModel } from '../interactions/like.model';
import { BusinessLeadModel } from '../leads/models/businessLead.model';
import { ProfileModel } from '../profiles/profile.model';
import { ProjectModel } from '../projects/models/project.model';
import { RewardWalletModel } from '../rewards/models/rewardWalletLedger.model';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { CampaignCollaborationModel } from '../sponsorships/models/collaboration.model';
import { StoryModel } from '../stories/story.model';
import { VideoModel } from '../videos/video.model';
import { UserVideoHistoryModel } from './userVideoHistory.model';
import { VideoAnalyticsModel, VideoDailyStatModel } from './videoAnalytics.model';
import { VideoViewSessionModel } from './videoViewSession.model';

const QUALIFIED_VIEW_MIN_SECONDS = 3;
const DEFAULT_IMPRESSION_COOLDOWN_HOURS = 24;
const QUALIFIED_VIEW_COOLDOWN_HOURS = 48;
const COMPLETED_VIEW_COOLDOWN_HOURS = 72;

function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export const analyticsService = {
  async recordEvent(params: {
    videoId: string;
    eventType: VideoAnalyticsEventType;
    watchDurationSeconds: number;
    sessionKey: string;
    userId?: string;
    ipAddress?: string;
  }): Promise<{ recorded: boolean; qualifiedViewCounted: boolean }> {
    const video = await VideoModel.findById(params.videoId);
    if (!video || video.status !== 'PUBLISHED') {
      throw new NotFoundError('Published video not found', 'VIDEO_NOT_FOUND');
    }

    const viewerKey = params.userId
      ? `u:${params.userId}`
      : `ip:${hashToken(params.ipAddress || 'unknown')}`;

    const session = await VideoViewSessionModel.findOneAndUpdate(
      {
        videoId: video._id,
        viewerKey,
        sessionKey: params.sessionKey,
      },
      {
        $setOnInsert: {
          videoId: video._id,
          viewerKey,
          sessionKey: params.sessionKey,
          impressionCounted: false,
          qualifiedCounted: false,
          completedCounted: false,
          maxWatchSeconds: 0,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      },
      { upsert: true, new: true },
    );

    const incAnalytics: Record<string, number> = {};
    let qualifiedViewCounted = false;
    let shouldWriteUserHistory = false;
    const historyInc: Record<string, number> = {};
    const historySet: Record<string, unknown> = {};
    const now = new Date();
    const todayKey = getUtcDayKey(now);

    if (params.eventType === 'IMPRESSION') {
      incAnalytics.impressions = 1;
      await VideoModel.updateOne({ _id: video._id }, { $inc: { impressionsCount: 1 } });

      // Gate UserVideoHistory impression writes to once per playback session to avoid rapid-swipe write amplification
      if (params.userId && !session.impressionCounted) {
        session.impressionCounted = true;
        shouldWriteUserHistory = true;
        historyInc.impressionCount = 1;
        historySet.lastShownAt = now;
        historySet.lastShownDayKey = todayKey;
        historySet.lastInteractionType = 'IMPRESSION';
        historySet.cooldownUntil = new Date(
          now.getTime() + DEFAULT_IMPRESSION_COOLDOWN_HOURS * 60 * 60 * 1000,
        );
      }
    } else if (params.eventType === 'START') {
      incAnalytics.starts = 1;
      if (params.userId && !session.impressionCounted) {
        session.impressionCounted = true;
        shouldWriteUserHistory = true;
        historyInc.impressionCount = 1;
        historySet.lastShownAt = now;
        historySet.lastShownDayKey = todayKey;
        historySet.lastViewedAt = now;
        historySet.lastInteractionType = 'START';
        historySet.cooldownUntil = new Date(
          now.getTime() + DEFAULT_IMPRESSION_COOLDOWN_HOURS * 60 * 60 * 1000,
        );
      }
    } else if (params.eventType === 'QUALIFIED_VIEW') {
      const minThreshold =
        video.durationSeconds > 0
          ? Math.min(QUALIFIED_VIEW_MIN_SECONDS, video.durationSeconds)
          : QUALIFIED_VIEW_MIN_SECONDS;

      if (!session.qualifiedCounted && params.watchDurationSeconds >= minThreshold) {
        session.qualifiedCounted = true;
        incAnalytics.qualifiedViews = 1;
        qualifiedViewCounted = true;
        await VideoModel.updateOne({ _id: video._id }, { $inc: { viewsCount: 1 } });

        if (params.userId) {
          shouldWriteUserHistory = true;
          historyInc.viewCount = 1;
          historySet.lastShownAt = now;
          historySet.lastShownDayKey = todayKey;
          historySet.lastViewedAt = now;
          historySet.lastInteractionType = 'QUALIFIED_VIEW';
          historySet.cooldownUntil = new Date(
            now.getTime() + QUALIFIED_VIEW_COOLDOWN_HOURS * 60 * 60 * 1000,
          );
        }

        // Prevent self-view reward farming
        if (params.userId && params.userId !== video.creatorId.toString()) {
          const newCount = (video.viewsCount || 0) + 1;
          const bucket = Math.floor(newCount / 100);
          if (bucket >= 1) {
            await rewardPointsService
              .awardActivityPoints({
                userId: video.creatorId.toString(),
                activitySource: 'VIDEO_QUALIFIED_VIEWS',
                entityType: 'VIDEO',
                entityId: video._id.toString(),
                claimKey: `views100:${video._id.toString()}:${bucket}`,
                description: `Video "${video.title}" reached ${bucket * 100} qualified views`,
                achievementCondition: 'QUALIFIED_VIEWS',
                achievementAbsoluteValue: newCount,
              })
              .catch(() => {});
          }
        }
      }
    } else if (params.eventType === 'COMPLETE') {
      if (!session.completedCounted) {
        session.completedCounted = true;
        incAnalytics.completions = 1;
        if (params.userId) {
          shouldWriteUserHistory = true;
          historyInc.completedViewCount = 1;
          historySet.lastShownAt = now;
          historySet.lastShownDayKey = todayKey;
          historySet.lastViewedAt = now;
          historySet.lastInteractionType = 'COMPLETE';
          historySet.cooldownUntil = new Date(
            now.getTime() + COMPLETED_VIEW_COOLDOWN_HOURS * 60 * 60 * 1000,
          );
        }
      }
    }

    if (params.watchDurationSeconds > session.maxWatchSeconds) {
      const delta = Math.min(120, params.watchDurationSeconds - session.maxWatchSeconds);
      session.maxWatchSeconds = params.watchDurationSeconds;
      if (delta > 0) {
        incAnalytics.totalWatchDurationSeconds = delta;
      }
    }

    await session.save();

    if (shouldWriteUserHistory && params.userId) {
      await UserVideoHistoryModel.findOneAndUpdate(
        { userId: params.userId, videoId: video._id },
        {
          $setOnInsert: {
            userId: params.userId,
            videoId: video._id,
            firstShownAt: now,
          },
          $set: historySet,
          ...(Object.keys(historyInc).length > 0 ? { $inc: historyInc } : {}),
        },
        { upsert: true },
      ).catch(() => {});
    }

    if (Object.keys(incAnalytics).length > 0) {
      await VideoAnalyticsModel.updateOne(
        { videoId: video._id },
        {
          $setOnInsert: { videoId: video._id },
          $inc: incAnalytics,
        },
        { upsert: true },
      );

      const dailyInc: Record<string, number> = {};
      if (incAnalytics.impressions) dailyInc.impressions = incAnalytics.impressions;
      if (incAnalytics.starts) dailyInc.starts = incAnalytics.starts;
      if (incAnalytics.qualifiedViews) {
        dailyInc.qualifiedViews = incAnalytics.qualifiedViews;
        if (params.userId) {
          dailyInc.authenticatedQualifiedViews = incAnalytics.qualifiedViews;
        } else {
          dailyInc.anonymousQualifiedViews = incAnalytics.qualifiedViews;
        }
      }
      if (incAnalytics.completions) dailyInc.completions = incAnalytics.completions;

      if (Object.keys(dailyInc).length > 0) {
        await VideoDailyStatModel.updateOne(
          { videoId: video._id, dayKey: todayKey },
          {
            $setOnInsert: { videoId: video._id, dayKey: todayKey },
            $inc: dailyInc,
          },
          { upsert: true },
        ).catch(() => {});
      }
    }

    return { recorded: true, qualifiedViewCounted };
  },

  async getVideoAnalytics(
    videoId: string,
    requesterId: string,
    isAdmin: boolean,
  ): Promise<VideoAnalyticsSummary> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (video.creatorId.toString() !== requesterId && !isAdmin) {
      throw new ForbiddenError('Only the video owner or admin can view analytics', 'FORBIDDEN');
    }

    const doc = await VideoAnalyticsModel.findOne({ videoId: video._id }).lean();
    const impressions = doc?.impressions ?? video.impressionsCount ?? 0;
    const starts = doc?.starts ?? 0;
    const qualifiedViews = doc?.qualifiedViews ?? video.viewsCount ?? 0;
    const completions = doc?.completions ?? 0;
    const totalWatch = doc?.totalWatchDurationSeconds ?? 0;

    return {
      videoId: video._id.toString(),
      impressions,
      starts,
      qualifiedViews,
      totalWatchDurationSeconds: Math.round(totalWatch),
      avgWatchDurationSeconds:
        starts > 0 ? Math.round((totalWatch / starts) * 10) / 10 : 0,
      completionRate:
        starts > 0 ? Math.min(100, Math.round((completions / starts) * 1000) / 10) : 0,
      likesCount: video.likesCount,
      commentsCount: video.commentsCount,
      sharesCount: video.sharesCount,
      savesCount: video.savesCount,
    };
  },

  async getPlatformAnalyticsOverview(): Promise<PlatformVideoAnalyticsSummary> {
    const [
      totalVideos,
      pendingReviewCount,
      publishedCount,
      rejectedCount,
      removedCount,
      videoAgg,
      analyticsAgg,
      categoryAgg,
    ] = await Promise.all([
      VideoModel.countDocuments(),
      VideoModel.countDocuments({ status: 'PENDING_REVIEW' }),
      VideoModel.countDocuments({ status: 'PUBLISHED' }),
      VideoModel.countDocuments({ status: 'REJECTED' }),
      VideoModel.countDocuments({ status: 'REMOVED' }),
      VideoModel.aggregate<{
        totalLikes: number;
        totalComments: number;
        totalShares: number;
      }>([
        {
          $group: {
            _id: null,
            totalLikes: { $sum: '$likesCount' },
            totalComments: { $sum: '$commentsCount' },
            totalShares: { $sum: '$sharesCount' },
          },
        },
      ]),
      VideoAnalyticsModel.aggregate<{
        totalImpressions: number;
        totalQualifiedViews: number;
        totalStarts: number;
        totalCompletions: number;
      }>([
        {
          $group: {
            _id: null,
            totalImpressions: { $sum: '$impressions' },
            totalQualifiedViews: { $sum: '$qualifiedViews' },
            totalStarts: { $sum: '$starts' },
            totalCompletions: { $sum: '$completions' },
          },
        },
      ]),
      VideoModel.aggregate<{ _id: string; count: number; views: number }>([
        { $match: { status: 'PUBLISHED' } },
        { $group: { _id: '$category', count: { $sum: 1 }, views: { $sum: '$viewsCount' } } },
        { $sort: { views: -1, count: -1 } },
        { $limit: 8 },
      ]),
    ]);

    const vTotals = videoAgg[0] ?? { totalLikes: 0, totalComments: 0, totalShares: 0 };
    const aTotals = analyticsAgg[0] ?? {
      totalImpressions: 0,
      totalQualifiedViews: 0,
      totalStarts: 0,
      totalCompletions: 0,
    };

    const avgCompletionRate =
      aTotals.totalStarts > 0
        ? Math.min(100, Math.round((aTotals.totalCompletions / aTotals.totalStarts) * 1000) / 10)
        : 0;

    return {
      totalVideos,
      pendingReviewCount,
      publishedCount,
      rejectedCount,
      removedCount,
      totalImpressions: aTotals.totalImpressions,
      totalQualifiedViews: aTotals.totalQualifiedViews,
      totalLikes: vTotals.totalLikes,
      totalComments: vTotals.totalComments,
      totalShares: vTotals.totalShares,
      avgCompletionRate,
      topCategories: categoryAgg.map((c) => ({
        category: c._id,
        count: c.count,
        views: c.views,
      })),
    };
  },

  async getUserAnalyticsOverview(
    userId: string,
    periodDays = 14,
  ): Promise<UserAnalyticsOverviewResponse> {
    const safePeriod = Math.min(90, Math.max(7, Math.floor(periodDays || 14)));
    const now = new Date();
    const startDate = new Date(now.getTime() - (safePeriod - 1) * 24 * 60 * 60 * 1000);
    startDate.setUTCHours(0, 0, 0, 0);

    const [
      videos,
      stories,
      profile,
      leadsReceived,
      projectsPublished,
      sponsorshipsCompleted,
      wallet,
    ] = await Promise.all([
      VideoModel.find({ creatorId: userId, status: 'PUBLISHED' })
        .select(
          'title category originalLanguage likesCount commentsCount sharesCount savesCount viewsCount impressionsCount',
        )
        .lean(),
      StoryModel.find({ creatorId: userId, status: { $ne: 'DELETED' } })
        .select('viewsCount likesCount')
        .lean(),
      ProfileModel.findOne({ userId }).select('followersCount').lean(),
      BusinessLeadModel.countDocuments({ businessUserId: userId }),
      ProjectModel.countDocuments({ ownerId: userId, status: { $ne: 'DRAFT' } }),
      CampaignCollaborationModel.countDocuments({
        $or: [{ brandUserId: userId }, { creatorUserId: userId }],
        status: 'COMPLETED',
      }),
      RewardWalletModel.findOne({ userId })
        .select('availablePoints lifetimeEarnedPoints')
        .lean(),
    ]);

    const videoIds = videos.map((v) => v._id);
    const analyticsDocs =
      videoIds.length > 0
        ? await VideoAnalyticsModel.find({ videoId: { $in: videoIds } }).lean()
        : [];
    const analyticsMap = new Map(
      analyticsDocs.map((a) => [a.videoId.toString(), a]),
    );

    let impressions = 0;
    let qualifiedViews = 0;
    let totalWatchSeconds = 0;
    let likes = 0;
    let comments = 0;
    let shares = 0;
    let saves = 0;

    const langMap = new Map<string, { videoCount: number; viewsCount: number }>();
    const catMap = new Map<
      string,
      { videoCount: number; viewsCount: number; engagementCount: number }
    >();

    const scoredVideos = videos.map((v) => {
      const a = analyticsMap.get(v._id.toString());
      const vImp = Math.max(v.impressionsCount ?? 0, a?.impressions ?? 0);
      const vViews = Math.max(v.viewsCount ?? 0, a?.qualifiedViews ?? 0);
      const vLikes = v.likesCount ?? 0;
      const vComments = v.commentsCount ?? 0;
      const vShares = v.sharesCount ?? 0;
      const vSaves = v.savesCount ?? 0;
      const vStarts = a?.starts ?? vViews;
      const vComp = a?.completions ?? 0;

      impressions += vImp;
      qualifiedViews += vViews;
      totalWatchSeconds += a?.totalWatchDurationSeconds ?? 0;
      likes += vLikes;
      comments += vComments;
      shares += vShares;
      saves += vSaves;

      const langKey = (v.originalLanguage || 'en').toLowerCase();
      const lStat = langMap.get(langKey) ?? { videoCount: 0, viewsCount: 0 };
      lStat.videoCount += 1;
      lStat.viewsCount += vViews;
      langMap.set(langKey, lStat);

      const catKey = v.category || 'Business Ideas';
      const cStat = catMap.get(catKey) ?? {
        videoCount: 0,
        viewsCount: 0,
        engagementCount: 0,
      };
      cStat.videoCount += 1;
      cStat.viewsCount += vViews;
      cStat.engagementCount += vLikes + vComments + vShares + vSaves;
      catMap.set(catKey, cStat);

      const completionRate =
        vStarts > 0 ? Math.min(100, Math.round((vComp / vStarts) * 1000) / 10) : 0;

      return {
        id: v._id.toString(),
        title: v.title,
        category: catKey,
        originalLanguage: langKey,
        viewsCount: vViews,
        likesCount: vLikes,
        commentsCount: vComments,
        sharesCount: vShares,
        impressionsCount: vImp,
        completionRate,
      };
    });

    const storyViews = stories.reduce((sum, s) => sum + (s.viewsCount ?? 0), 0);
    const storyLikes = stories.reduce((sum, s) => sum + (s.likesCount ?? 0), 0);

    // Initialize day buckets cleanly across full period window
    const dayKeys: string[] = [];
    const dayBuckets = new Map<
      string,
      { impressions: number; views: number; likes: number; comments: number }
    >();
    for (let i = 0; i < safePeriod; i += 1) {
      const d = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const key = getUtcDayKey(d);
      dayKeys.push(key);
      dayBuckets.set(key, { impressions: 0, views: 0, likes: 0, comments: 0 });
    }

    if (videoIds.length > 0) {
      const [dailyStatsAgg, likesAgg, commentsAgg] = await Promise.all([
        VideoDailyStatModel.aggregate<{
          _id: string;
          impressions: number;
          views: number;
        }>([
          {
            $match: {
              videoId: { $in: videoIds },
              dayKey: { $gte: dayKeys[0], $lte: dayKeys[dayKeys.length - 1] },
            },
          },
          {
            $group: {
              _id: '$dayKey',
              impressions: { $sum: '$impressions' },
              views: { $sum: '$qualifiedViews' },
            },
          },
        ]),
        LikeModel.aggregate<{ _id: string; count: number }>([
          {
            $match: {
              targetType: 'VIDEO',
              targetId: { $in: videoIds },
              createdAt: { $gte: startDate },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              count: { $sum: 1 },
            },
          },
        ]),
        CommentModel.aggregate<{ _id: string; count: number }>([
          {
            $match: {
              videoId: { $in: videoIds },
              isDeleted: false,
              createdAt: { $gte: startDate },
            },
          },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              count: { $sum: 1 },
            },
          },
        ]),
      ]);

      for (const row of dailyStatsAgg) {
        const b = dayBuckets.get(row._id);
        if (b) {
          b.impressions += row.impressions;
          b.views += row.views;
        }
      }
      for (const row of likesAgg) {
        const b = dayBuckets.get(row._id);
        if (b) b.likes += row.count;
      }
      for (const row of commentsAgg) {
        const b = dayBuckets.get(row._id);
        if (b) b.comments += row.count;
      }
    }

    const engagementTotal = likes + comments + shares + saves;
    const engagementRatePercent =
      qualifiedViews > 0
        ? Math.min(100, Math.round((engagementTotal / qualifiedViews) * 1000) / 10)
        : 0;
    const avgWatchDurationSeconds =
      qualifiedViews > 0
        ? Math.round((totalWatchSeconds / qualifiedViews) * 10) / 10
        : 0;

    return {
      periodDays: safePeriod,
      totals: {
        publishedVideos: videos.length,
        totalStories: stories.length,
        storyViews,
        storyLikes,
        impressions,
        qualifiedViews,
        likes,
        comments,
        shares,
        saves,
        engagementRatePercent,
        avgWatchDurationSeconds,
        followersCount: profile?.followersCount ?? 0,
        leadsReceived,
        projectsPublished,
        sponsorshipsCompleted,
        rewardPointsAvailable: wallet?.availablePoints ?? 0,
        rewardPointsLifetime: wallet?.lifetimeEarnedPoints ?? 0,
      },
      dailyTrend: dayKeys.map((date) => ({
        date,
        ...(dayBuckets.get(date) ?? { impressions: 0, views: 0, likes: 0, comments: 0 }),
      })),
      topVideos: scoredVideos
        .sort((a, b) => b.viewsCount - a.viewsCount || b.likesCount - a.likesCount)
        .slice(0, 6),
      languageBreakdown: Array.from(langMap.entries())
        .map(([language, s]) => ({
          language,
          videoCount: s.videoCount,
          viewsCount: s.viewsCount,
        }))
        .sort((a, b) => b.viewsCount - a.viewsCount || b.videoCount - a.videoCount),
      categoryBreakdown: Array.from(catMap.entries())
        .map(([category, s]) => ({
          category,
          videoCount: s.videoCount,
          viewsCount: s.viewsCount,
          engagementCount: s.engagementCount,
        }))
        .sort((a, b) => b.viewsCount - a.viewsCount || b.engagementCount - a.engagementCount),
    };
  },
};
