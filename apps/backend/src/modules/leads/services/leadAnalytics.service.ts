import mongoose from 'mongoose';
import {
  LEAD_SOURCES,
  LeadAnalyticsOverviewResponse,
  LeadSource,
} from '@vyonex/shared-types';
import { ForbiddenError } from '../../../common/errors/AppError';
import { BusinessLeadModel } from '../models/businessLead.model';
import { leadService } from './lead.service';

function periodToSinceDate(period: string): Date | null {
  const now = Date.now();
  if (period === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000);
  if (period === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000);
  if (period === '90d') return new Date(now - 90 * 24 * 60 * 60 * 1000);
  return null;
}

export const leadAnalyticsService = {
  async getBusinessAnalytics(
    requesterId: string,
    params: { businessUserId?: string; period?: '7d' | '30d' | '90d' | 'all' } = {},
  ): Promise<LeadAnalyticsOverviewResponse> {
    const targetBusinessId = params.businessUserId || requesterId;
    const access = await leadService.resolveBusinessAccess(requesterId, targetBusinessId);
    if (!access.isOwner && !access.canViewAnalytics) {
      throw new ForbiddenError(
        'Your team role does not permit viewing CRM analytics',
        'CRM_ANALYTICS_DENIED',
      );
    }

    const period = params.period ?? '30d';
    const since = periodToSinceDate(period);
    const match: Record<string, unknown> = {
      businessUserId: new mongoose.Types.ObjectId(targetBusinessId),
      ...(since ? { createdAt: { $gte: since } } : {}),
    };

    const [
      statusBuckets,
      sourceBuckets,
      productBuckets,
      locationBuckets,
      dailyBuckets,
      overdueFollowUps,
    ] = await Promise.all([
      BusinessLeadModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            estimatedPipelinePaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'ON_HOLD']] },
                  { $ifNull: ['$estimatedDealValuePaise', 0] },
                  0,
                ],
              },
            },
            convertedValuePaise: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'CONVERTED'] },
                  { $ifNull: ['$actualConvertedValuePaise', 0] },
                  0,
                ],
              },
            },
          },
        },
      ]),
      BusinessLeadModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$source',
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
            estimatedValuePaise: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'ON_HOLD']] },
                  { $ifNull: ['$estimatedDealValuePaise', 0] },
                  0,
                ],
              },
            },
            convertedValuePaise: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'CONVERTED'] },
                  { $ifNull: ['$actualConvertedValuePaise', 0] },
                  0,
                ],
              },
            },
          },
        },
      ]),
      BusinessLeadModel.aggregate([
        { $match: { ...match, productOrService: { $exists: true, $ne: '' } } },
        {
          $group: {
            _id: '$productOrService',
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
            convertedValuePaise: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'CONVERTED'] },
                  { $ifNull: ['$actualConvertedValuePaise', 0] },
                  0,
                ],
              },
            },
          },
        },
        { $sort: { total: -1 } },
        { $limit: 12 },
      ]),
      BusinessLeadModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $ifNull: ['$location.state', 'Unspecified'] },
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
          },
        },
        { $sort: { total: -1 } },
        { $limit: 15 },
      ]),
      BusinessLeadModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
            convertedValuePaise: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'CONVERTED'] },
                  { $ifNull: ['$actualConvertedValuePaise', 0] },
                  0,
                ],
              },
            },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 90 },
      ]),
      BusinessLeadModel.countDocuments({
        businessUserId: new mongoose.Types.ObjectId(targetBusinessId),
        nextFollowUpAt: { $lte: new Date() },
        status: { $nin: ['CONVERTED', 'LOST', 'SPAM', 'ARCHIVED'] },
      }),
    ]);

    const counts: Record<string, number> = {};
    let estimatedPipelineValuePaise = 0;
    let convertedDealValuePaise = 0;
    for (const row of statusBuckets) {
      counts[row._id as string] = row.count;
      estimatedPipelineValuePaise += row.estimatedPipelinePaise ?? 0;
      convertedDealValuePaise += row.convertedValuePaise ?? 0;
    }

    const totalLeads = Object.values(counts).reduce((a, b) => a + b, 0);
    const convertedLeads = counts.CONVERTED ?? 0;
    const spamOrArchivedLeads = (counts.SPAM ?? 0) + (counts.ARCHIVED ?? 0);
    const eligibleTotal = Math.max(0, totalLeads - (counts.SPAM ?? 0));
    const conversionRatePercent =
      eligibleTotal > 0 ? Math.round((convertedLeads / eligibleTotal) * 10000) / 100 : 0;

    const sourceMap = new Map(sourceBuckets.map((s) => [s._id as LeadSource, s]));
    const bySource = LEAD_SOURCES.map((source) => {
      const row = sourceMap.get(source);
      const total = row?.total ?? 0;
      const converted = row?.converted ?? 0;
      return {
        source,
        total,
        converted,
        conversionRatePercent: total > 0 ? Math.round((converted / total) * 10000) / 100 : 0,
        estimatedValuePaise: row?.estimatedValuePaise ?? 0,
        convertedValuePaise: row?.convertedValuePaise ?? 0,
      };
    });

    return {
      period,
      overview: {
        totalLeads,
        newLeads: counts.NEW ?? 0,
        contactedLeads: counts.CONTACTED ?? 0,
        qualifiedLeads: counts.QUALIFIED ?? 0,
        proposalsSent: counts.PROPOSAL_SENT ?? 0,
        convertedLeads,
        lostLeads: counts.LOST ?? 0,
        spamOrArchivedLeads,
        overdueFollowUps,
      },
      conversionRatePercent,
      revenue: {
        estimatedPipelineValuePaise,
        convertedDealValuePaise,
        averageConvertedDealPaise:
          convertedLeads > 0 ? Math.round(convertedDealValuePaise / convertedLeads) : 0,
      },
      bySource,
      byProductOrService: productBuckets.map((b) => ({
        productOrService: String(b._id),
        total: b.total,
        converted: b.converted,
        convertedValuePaise: b.convertedValuePaise ?? 0,
      })),
      byLocation: locationBuckets.map((b) => ({
        state: String(b._id || 'Unspecified'),
        total: b.total,
        converted: b.converted,
      })),
      byPeriod: dailyBuckets.map((b) => ({
        date: String(b._id),
        total: b.total,
        converted: b.converted,
        convertedValuePaise: b.convertedValuePaise ?? 0,
      })),
    };
  },
};
