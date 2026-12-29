import {
  PlatformVideoAnalyticsSummary,
  VideoAnalyticsEventType,
  VideoAnalyticsSummary,
} from '@vyonex/shared-types';
import { ForbiddenError, NotFoundError } from '../../common/errors/AppError';
import { hashToken } from '../../common/utils/crypto';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { VideoModel } from '../videos/video.model';
import { UserVideoHistoryModel } from './userVideoHistory.model';
import { VideoAnalyticsModel } from './videoAnalytics.model';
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
};
