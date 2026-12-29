import {
  AccountRole,
  AdminAnalyticsRange,
  AdminVisualAnalyticsResponse,
  AdminVisualAnalyticsSeriesPoint,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { BadRequestError } from '../../common/errors/AppError';
import { VideoAnalyticsModel } from '../analytics/videoAnalytics.model';
import { ProjectModel } from '../projects/models/project.model';
import { SponsorshipCampaignModel } from '../sponsorships/models/campaign.model';
import { SubscriptionPaymentModel } from '../subscriptions/models/billingAndEvents.model';
import {
  SubscriptionModel,
  SubscriptionTrialModel,
} from '../subscriptions/models/subscriptionCore.model';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';

interface ResolvedPeriod {
  range: AdminAnalyticsRange;
  startDate: Date;
  endDate: Date;
  previousStartDate: Date;
  previousEndDate: Date;
  granularity: 'hour' | 'day' | 'week';
  buckets: Array<{ key: string; label: string; startMs: number; endMs: number }>;
}

const MAX_CUSTOM_SPAN_DAYS = 366;

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

function endOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
}

function formatDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
}

function buildPeriodBuckets(
  startDate: Date,
  endDate: Date,
  granularity: 'hour' | 'day' | 'week',
): Array<{ key: string; label: string; startMs: number; endMs: number }> {
  const buckets: Array<{ key: string; label: string; startMs: number; endMs: number }> = [];

  if (granularity === 'hour') {
    const dayStart = startOfUtcDay(startDate);
    const maxHour = Math.min(23, endDate.getUTCHours());
    for (let h = 0; h <= maxHour; h += 1) {
      const bStart = dayStart.getTime() + h * 3600_000;
      const bEnd = bStart + 3600_000 - 1;
      const hh = String(h).padStart(2, '0');
      buckets.push({
        key: `${formatDayKey(dayStart)}T${hh}`,
        label: `${hh}:00`,
        startMs: bStart,
        endMs: bEnd,
      });
    }
    return buckets;
  }

  if (granularity === 'day') {
    let cursor = startOfUtcDay(startDate);
    const endMs = endDate.getTime();
    while (cursor.getTime() <= endMs) {
      const bStart = cursor.getTime();
      const bEnd = bStart + 86400_000 - 1;
      buckets.push({
        key: formatDayKey(cursor),
        label: formatShortDate(cursor),
        startMs: bStart,
        endMs: bEnd,
      });
      cursor = new Date(bStart + 86400_000);
    }
    return buckets;
  }

  // Week granularity: contiguous 7-day windows
  let cursor = startOfUtcDay(startDate);
  const endMs = endDate.getTime();
  while (cursor.getTime() <= endMs) {
    const bStart = cursor.getTime();
    const bEnd = Math.min(endMs, bStart + 7 * 86400_000 - 1);
    buckets.push({
      key: formatDayKey(cursor),
      label: formatShortDate(cursor),
      startMs: bStart,
      endMs: bEnd,
    });
    cursor = new Date(bStart + 7 * 86400_000);
  }
  return buckets;
}

export function resolveAnalyticsPeriod(
  params: {
    range?: AdminAnalyticsRange;
    startDate?: string;
    endDate?: string;
  },
  now = new Date(),
): ResolvedPeriod {
  const range: AdminAnalyticsRange = params.range ?? '30d';

  if (range === 'custom') {
    if (!params.startDate || !params.endDate) {
      throw new BadRequestError(
        'Both startDate and endDate are required when range is custom',
        'INVALID_DATE_RANGE',
      );
    }
    const parsedStart = new Date(params.startDate);
    const parsedEnd = new Date(params.endDate);
    if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
      throw new BadRequestError('Invalid custom date range format', 'INVALID_DATE_RANGE');
    }
    const startDate = startOfUtcDay(parsedStart);
    const endDate = endOfUtcDay(parsedEnd);
    if (endDate.getTime() < startDate.getTime()) {
      throw new BadRequestError('endDate cannot be earlier than startDate', 'INVALID_DATE_RANGE');
    }
    const spanDays = Math.ceil((endDate.getTime() - startDate.getTime()) / 86400_000);
    if (spanDays > MAX_CUSTOM_SPAN_DAYS) {
      throw new BadRequestError(
        `Custom date range cannot exceed ${MAX_CUSTOM_SPAN_DAYS} days`,
        'INVALID_DATE_RANGE',
      );
    }

    const durationMs = endDate.getTime() - startDate.getTime();
    const previousEndDate = new Date(startDate.getTime() - 1);
    const previousStartDate = new Date(previousEndDate.getTime() - durationMs);
    const granularity = spanDays <= 1 ? 'hour' : spanDays <= 45 ? 'day' : 'week';
    return {
      range,
      startDate,
      endDate,
      previousStartDate,
      previousEndDate,
      granularity,
      buckets: buildPeriodBuckets(startDate, endDate, granularity),
    };
  }

  const todayStart = startOfUtcDay(now);
  if (range === 'today') {
    const startDate = todayStart;
    const endDate = now;
    const elapsedMs = Math.max(1000, endDate.getTime() - startDate.getTime());
    const previousStartDate = new Date(todayStart.getTime() - 86400_000);
    const previousEndDate = new Date(previousStartDate.getTime() + elapsedMs);
    return {
      range,
      startDate,
      endDate,
      previousStartDate,
      previousEndDate,
      granularity: 'hour',
      buckets: buildPeriodBuckets(startDate, endDate, 'hour'),
    };
  }

  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const startDate = new Date(todayStart.getTime() - (days - 1) * 86400_000);
  const endDate = now;
  const durationMs = endDate.getTime() - startDate.getTime();
  const previousEndDate = new Date(startDate.getTime() - 1);
  const previousStartDate = new Date(previousEndDate.getTime() - durationMs);
  const granularity = days > 45 ? 'week' : 'day';

  return {
    range,
    startDate,
    endDate,
    previousStartDate,
    previousEndDate,
    granularity,
    buckets: buildPeriodBuckets(startDate, endDate, granularity),
  };
}

function getBucketExpression(fieldPath: string, granularity: 'hour' | 'day' | 'week') {
  if (granularity === 'hour') {
    return { $dateToString: { format: '%Y-%m-%dT%H', date: fieldPath, timezone: 'UTC' } };
  }
  return { $dateToString: { format: '%Y-%m-%d', date: fieldPath, timezone: 'UTC' } };
}

function findBucketIndexForDateKey(
  dateKey: string,
  period: ResolvedPeriod,
): number {
  if (period.granularity === 'hour') {
    return period.buckets.findIndex((b) => b.key === dateKey);
  }
  if (period.granularity === 'day') {
    return period.buckets.findIndex((b) => b.key === dateKey);
  }
  const ts = Date.parse(`${dateKey}T12:00:00.000Z`);
  return period.buckets.findIndex((b) => ts >= b.startMs && ts <= b.endMs);
}

export const adminAnalyticsService = {
  async getVisualAnalyticsOverview(query: {
    range?: AdminAnalyticsRange;
    startDate?: string;
    endDate?: string;
  }): Promise<AdminVisualAnalyticsResponse> {
    const period = resolveAnalyticsPeriod(query);
    const { startDate, endDate, previousStartDate, previousEndDate, granularity } = period;
    const inPeriodMatch = { $gte: startDate, $lte: endDate };
    const prevPeriodMatch = { $gte: previousStartDate, $lte: previousEndDate };

    const capturedPaymentMatch = {
      status: { $in: ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'] },
      isAuthorizationCharge: false,
    };

    const [
      totalUsersAllTime,
      activeUsersAllTime,
      newUsersInPeriod,
      newUsersPrevPeriod,
      activeLoggedInPeriod,
      activeLoggedInPrev,
      roleAgg,
      userSeriesAgg,

      publishedVideosAllTime,
      publishedVideosInPeriod,
      publishedVideosPrevPeriod,
      videoStatusAgg,
      videoAnalyticsTotals,
      videoCohortPeriodAgg,
      videoCohortPrevAgg,
      topCategoriesAgg,
      videoPublishedSeriesAgg,
      videoUploadedSeriesAgg,

      totalProjectsAllTime,
      projectsCreatedPeriod,
      projectsCreatedPrev,
      openProjectsAllTime,
      projectStatusAgg,
      projectSeriesAgg,

      activeCampaignsAllTime,
      campaignsLaunchedPeriod,
      campaignsLaunchedPrev,
      campaignSeriesAgg,

      activePaidSubsAllTime,
      trialingSubsAllTime,
      subStatusAgg,
      subActivatedPeriod,
      subActivatedPrev,
      subSeriesAgg,
      trialSeriesAgg,

      revenueAllTimeAgg,
      revenuePeriodAgg,
      revenuePrevPeriodAgg,
      failedPaymentsAgg,
      pendingOrAuthCount,
      revenueSeriesAgg,
    ] = await Promise.all([
      UserModel.countDocuments(),
      UserModel.countDocuments({ status: 'ACTIVE' }),
      UserModel.countDocuments({ createdAt: inPeriodMatch }),
      UserModel.countDocuments({ createdAt: prevPeriodMatch }),
      UserModel.countDocuments({ lastLoginAt: inPeriodMatch }),
      UserModel.countDocuments({ lastLoginAt: prevPeriodMatch }),
      UserModel.aggregate<{ _id: AccountRole; count: number }>([
        { $unwind: '$roles' },
        { $group: { _id: '$roles', count: { $sum: 1 } } },
      ]),
      UserModel.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: inPeriodMatch } },
        { $group: { _id: getBucketExpression('$createdAt', granularity), count: { $sum: 1 } } },
      ]),

      VideoModel.countDocuments({ status: 'PUBLISHED' }),
      VideoModel.countDocuments({
        status: 'PUBLISHED',
        $or: [
          { publishedAt: inPeriodMatch },
          { publishedAt: { $exists: false }, createdAt: inPeriodMatch },
        ],
      }),
      VideoModel.countDocuments({
        status: 'PUBLISHED',
        $or: [
          { publishedAt: prevPeriodMatch },
          { publishedAt: { $exists: false }, createdAt: prevPeriodMatch },
        ],
      }),
      VideoModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      VideoAnalyticsModel.aggregate<{ qualifiedViews: number; impressions: number }>([
        {
          $group: {
            _id: null,
            qualifiedViews: { $sum: '$qualifiedViews' },
            impressions: { $sum: '$impressions' },
          },
        },
      ]),
      VideoModel.aggregate<{ views: number }>([
        {
          $match: {
            status: 'PUBLISHED',
            $or: [
              { publishedAt: inPeriodMatch },
              { publishedAt: { $exists: false }, createdAt: inPeriodMatch },
            ],
          },
        },
        { $group: { _id: null, views: { $sum: '$viewsCount' } } },
      ]),
      VideoModel.aggregate<{ views: number }>([
        {
          $match: {
            status: 'PUBLISHED',
            $or: [
              { publishedAt: prevPeriodMatch },
              { publishedAt: { $exists: false }, createdAt: prevPeriodMatch },
            ],
          },
        },
        { $group: { _id: null, views: { $sum: '$viewsCount' } } },
      ]),
      VideoModel.aggregate<{ _id: string; count: number; views: number }>([
        { $match: { status: 'PUBLISHED' } },
        { $group: { _id: '$category', count: { $sum: 1 }, views: { $sum: '$viewsCount' } } },
        { $sort: { views: -1, count: -1 } },
        { $limit: 8 },
      ]),
      VideoModel.aggregate<{
        _id: string;
        count: number;
        views: number;
        engagement: number;
      }>([
        {
          $match: {
            status: 'PUBLISHED',
            $or: [
              { publishedAt: inPeriodMatch },
              { publishedAt: { $exists: false }, createdAt: inPeriodMatch },
            ],
          },
        },
        {
          $addFields: {
            effectivePublishedAt: { $ifNull: ['$publishedAt', '$createdAt'] },
          },
        },
        {
          $group: {
            _id: getBucketExpression('$effectivePublishedAt', granularity),
            count: { $sum: 1 },
            views: { $sum: '$viewsCount' },
            engagement: { $sum: { $add: ['$likesCount', '$commentsCount', '$sharesCount'] } },
          },
        },
      ]),
      VideoModel.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: inPeriodMatch } },
        { $group: { _id: getBucketExpression('$createdAt', granularity), count: { $sum: 1 } } },
      ]),

      ProjectModel.countDocuments({ status: { $ne: 'REMOVED' } }),
      ProjectModel.countDocuments({ status: { $ne: 'REMOVED' }, createdAt: inPeriodMatch }),
      ProjectModel.countDocuments({ status: { $ne: 'REMOVED' }, createdAt: prevPeriodMatch }),
      ProjectModel.countDocuments({ status: 'PUBLISHED' }),
      ProjectModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      ProjectModel.aggregate<{ _id: string; count: number }>([
        { $match: { status: { $ne: 'REMOVED' }, createdAt: inPeriodMatch } },
        { $group: { _id: getBucketExpression('$createdAt', granularity), count: { $sum: 1 } } },
      ]),

      SponsorshipCampaignModel.countDocuments({ status: { $in: ['APPROVED', 'ACTIVE'] } }),
      SponsorshipCampaignModel.countDocuments({
        status: { $in: ['APPROVED', 'ACTIVE', 'COMPLETED'] },
        createdAt: inPeriodMatch,
      }),
      SponsorshipCampaignModel.countDocuments({
        status: { $in: ['APPROVED', 'ACTIVE', 'COMPLETED'] },
        createdAt: prevPeriodMatch,
      }),
      SponsorshipCampaignModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            status: { $in: ['APPROVED', 'ACTIVE', 'COMPLETED'] },
            createdAt: inPeriodMatch,
          },
        },
        { $group: { _id: getBucketExpression('$createdAt', granularity), count: { $sum: 1 } } },
      ]),

      SubscriptionModel.countDocuments({ status: 'ACTIVE' }),
      SubscriptionModel.countDocuments({ status: 'TRIALING' }),
      SubscriptionModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      SubscriptionModel.countDocuments({
        status: { $in: ['ACTIVE', 'CANCEL_PENDING', 'CANCELLED', 'EXPIRED'] },
        firstPaymentAt: inPeriodMatch,
      }),
      SubscriptionModel.countDocuments({
        status: { $in: ['ACTIVE', 'CANCEL_PENDING', 'CANCELLED', 'EXPIRED'] },
        firstPaymentAt: prevPeriodMatch,
      }),
      SubscriptionModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            status: { $in: ['ACTIVE', 'CANCEL_PENDING', 'CANCELLED', 'EXPIRED'] },
            firstPaymentAt: inPeriodMatch,
          },
        },
        { $group: { _id: getBucketExpression('$firstPaymentAt', granularity), count: { $sum: 1 } } },
      ]),
      SubscriptionTrialModel.aggregate<{ _id: string; count: number }>([
        { $match: { startedAt: inPeriodMatch } },
        { $group: { _id: getBucketExpression('$startedAt', granularity), count: { $sum: 1 } } },
      ]),

      SubscriptionPaymentModel.aggregate<{ gross: number; refunded: number }>([
        { $match: capturedPaymentMatch },
        {
          $group: {
            _id: null,
            gross: { $sum: '$amountPaise' },
            refunded: { $sum: '$refundedAmountPaise' },
          },
        },
      ]),
      SubscriptionPaymentModel.aggregate<{ gross: number; refunded: number; count: number }>([
        { $match: { ...capturedPaymentMatch, transactionDate: inPeriodMatch } },
        {
          $group: {
            _id: null,
            gross: { $sum: '$amountPaise' },
            refunded: { $sum: '$refundedAmountPaise' },
            count: { $sum: 1 },
          },
        },
      ]),
      SubscriptionPaymentModel.aggregate<{ gross: number; refunded: number }>([
        { $match: { ...capturedPaymentMatch, transactionDate: prevPeriodMatch } },
        {
          $group: {
            _id: null,
            gross: { $sum: '$amountPaise' },
            refunded: { $sum: '$refundedAmountPaise' },
          },
        },
      ]),
      SubscriptionPaymentModel.aggregate<{ count: number; totalPaise: number }>([
        {
          $match: {
            status: 'FAILED',
            isAuthorizationCharge: false,
            transactionDate: inPeriodMatch,
          },
        },
        { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: '$amountPaise' } } },
      ]),
      SubscriptionPaymentModel.countDocuments({
        status: { $in: ['CREATED', 'AUTHORIZED'] },
        transactionDate: inPeriodMatch,
      }),
      SubscriptionPaymentModel.aggregate<{
        _id: string;
        grossPaise: number;
        refundedPaise: number;
        count: number;
      }>([
        { $match: { ...capturedPaymentMatch, transactionDate: inPeriodMatch } },
        {
          $group: {
            _id: getBucketExpression('$transactionDate', granularity),
            grossPaise: { $sum: '$amountPaise' },
            refundedPaise: { $sum: '$refundedAmountPaise' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const series: AdminVisualAnalyticsSeriesPoint[] = period.buckets.map((b) => ({
      bucketKey: b.key,
      label: b.label,
      registrations: 0,
      publishedVideos: 0,
      uploadedVideos: 0,
      videoViewsOnCohort: 0,
      videoEngagementOnCohort: 0,
      projectsCreated: 0,
      campaignsLaunched: 0,
      newSubscriptions: 0,
      newTrials: 0,
      grossRevenuePaise: 0,
      refundedPaise: 0,
      netRevenuePaise: 0,
      capturedPaymentsCount: 0,
    }));

    for (const row of userSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].registrations += row.count;
    }
    for (const row of videoPublishedSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) {
        series[idx].publishedVideos += row.count;
        series[idx].videoViewsOnCohort += row.views;
        series[idx].videoEngagementOnCohort += row.engagement;
      }
    }
    for (const row of videoUploadedSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].uploadedVideos += row.count;
    }
    for (const row of projectSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].projectsCreated += row.count;
    }
    for (const row of campaignSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].campaignsLaunched += row.count;
    }
    for (const row of subSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].newSubscriptions += row.count;
    }
    for (const row of trialSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) series[idx].newTrials += row.count;
    }
    for (const row of revenueSeriesAgg) {
      const idx = findBucketIndexForDateKey(row._id, period);
      if (idx >= 0) {
        series[idx].grossRevenuePaise += row.grossPaise;
        series[idx].refundedPaise += row.refundedPaise;
        series[idx].netRevenuePaise = Math.max(
          0,
          series[idx].grossRevenuePaise - series[idx].refundedPaise,
        );
        series[idx].capturedPaymentsCount += row.count;
      }
    }

    const toStatusMap = (rows: Array<{ _id: string; count: number }>) => {
      const map: Record<string, number> = {};
      for (const r of rows) map[r._id] = r.count;
      return map;
    };
    const vMap = toStatusMap(videoStatusAgg);
    const pMap = toStatusMap(projectStatusAgg);
    const sMap = toStatusMap(subStatusAgg);

    const revAll = revenueAllTimeAgg[0] ?? { gross: 0, refunded: 0 };
    const revPer = revenuePeriodAgg[0] ?? { gross: 0, refunded: 0, count: 0 };
    const revPrev = revenuePrevPeriodAgg[0] ?? { gross: 0, refunded: 0 };

    const grossAllTime = revAll.gross;
    const refundedAllTime = revAll.refunded;
    const netAllTime = Math.max(0, grossAllTime - refundedAllTime);

    const grossPeriod = revPer.gross;
    const refundedPeriod = revPer.refunded;
    const netPeriod = Math.max(0, grossPeriod - refundedPeriod);
    const netPrevPeriod = Math.max(0, revPrev.gross - revPrev.refunded);

    return {
      period: {
        range: period.range,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        previousStartDate: previousStartDate.toISOString(),
        previousEndDate: previousEndDate.toISOString(),
        granularity,
      },
      kpis: {
        totalUsers: {
          allTime: totalUsersAllTime,
          inPeriod: newUsersInPeriod,
          previousPeriod: newUsersPrevPeriod,
        },
        activeUsers: {
          allTime: activeUsersAllTime,
          inPeriod: activeLoggedInPeriod,
          previousPeriod: activeLoggedInPrev,
        },
        publishedVideos: {
          allTime: publishedVideosAllTime,
          inPeriod: publishedVideosInPeriod,
          previousPeriod: publishedVideosPrevPeriod,
        },
        videoViews: {
          allTimeQualifiedViews: videoAnalyticsTotals[0]?.qualifiedViews ?? 0,
          allTimeImpressions: videoAnalyticsTotals[0]?.impressions ?? 0,
          cohortViewsInPeriod: videoCohortPeriodAgg[0]?.views ?? 0,
          cohortViewsPrevPeriod: videoCohortPrevAgg[0]?.views ?? 0,
          cohortLabel: 'Views on videos published in period',
        },
        totalProjects: {
          allTime: totalProjectsAllTime,
          inPeriod: projectsCreatedPeriod,
          previousPeriod: projectsCreatedPrev,
        },
        activeOpportunities: {
          totalAllTime: openProjectsAllTime + activeCampaignsAllTime,
          openProjectsAllTime,
          activeCampaignsAllTime,
          launchedInPeriod: projectsCreatedPeriod + campaignsLaunchedPeriod,
          launchedPrevPeriod: projectsCreatedPrev + campaignsLaunchedPrev,
        },
        activeSubscriptions: {
          activePaidAllTime: activePaidSubsAllTime,
          trialingAllTime: trialingSubsAllTime,
          activatedInPeriod: subActivatedPeriod,
          activatedPrevPeriod: subActivatedPrev,
        },
        subscriptionRevenue: {
          grossCollectedAllTimePaise: grossAllTime,
          refundedAllTimePaise: refundedAllTime,
          netRevenueAllTimePaise: netAllTime,
          grossPeriodPaise: grossPeriod,
          refundedPeriodPaise: refundedPeriod,
          netPeriodPaise: netPeriod,
          netPrevPeriodPaise: netPrevPeriod,
          capturedPaymentsPeriodCount: revPer.count,
          excludedFailedCount: failedPaymentsAgg[0]?.count ?? 0,
          excludedFailedPaise: failedPaymentsAgg[0]?.totalPaise ?? 0,
          excludedPendingOrAuthCount: pendingOrAuthCount,
        },
      },
      series,
      distributions: {
        roles: roleAgg
          .map((r) => ({
            role: r._id,
            label: getRoleLabel(r._id),
            count: r.count,
          }))
          .sort((a, b) => b.count - a.count),
        videoStatus: {
          published: vMap.PUBLISHED ?? 0,
          pendingReview: vMap.PENDING_REVIEW ?? 0,
          rejected: vMap.REJECTED ?? 0,
          removed: vMap.REMOVED ?? 0,
        },
        projectStatus: {
          published: pMap.PUBLISHED ?? 0,
          inProgress: pMap.IN_PROGRESS ?? 0,
          completed: pMap.COMPLETED ?? 0,
          draft: pMap.DRAFT ?? 0,
        },
        subscriptionStatus: {
          active: sMap.ACTIVE ?? 0,
          trialing: sMap.TRIALING ?? 0,
          cancelPending: sMap.CANCEL_PENDING ?? 0,
          cancelled: sMap.CANCELLED ?? 0,
          pastDue: (sMap.PAST_DUE ?? 0) + (sMap.PAYMENT_FAILED ?? 0),
          expired: sMap.EXPIRED ?? 0,
        },
        topVideoCategories: topCategoriesAgg.map((c) => ({
          category: c._id,
          count: c.count,
          views: c.views,
        })),
      },
    };
  },
};
