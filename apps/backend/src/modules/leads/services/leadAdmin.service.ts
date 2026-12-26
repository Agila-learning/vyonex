import mongoose from 'mongoose';
import {
  AdminLeadAnalyticsSummary,
  AdminLeadSummaryItem,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LeadReportItem,
  LeadSource,
  LeadStatus,
  PaginatedResponse,
} from '@vyonex/shared-types';
import { BadRequestError, NotFoundError } from '../../../common/errors/AppError';
import { AuditActor, adminService } from '../../admin/admin.service';
import { ProfileModel } from '../../profiles/profile.model';
import { UserModel } from '../../users/user.model';
import { BusinessLeadDocument, BusinessLeadModel } from '../models/businessLead.model';
import { LeadReportModel } from '../models/leadReport.model';
import { toLeadReportDTO } from './lead.service';

export function maskPhoneNumber(phone: string): string {
  if (!phone) return '******';
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}******${clean.slice(-4)}`;
}

export function maskEmailAddress(email?: string): string | undefined {
  if (!email) return undefined;
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const prefix = local.slice(0, 1) || '*';
  return `${prefix}***@${domain}`;
}

function toAdminLeadSummaryDTO(
  doc: BusinessLeadDocument,
  businessInfo?: { businessName: string; businessCategory?: string },
): AdminLeadSummaryItem {
  // Customer phone & email remain masked in general admin analytics and listings
  return {
    id: doc._id.toString(),
    leadNumber: doc.leadNumber,
    referenceNumber: doc.referenceNumber,
    businessUserId: doc.businessUserId.toString(),
    businessName: businessInfo?.businessName ?? 'VYONEX Business',
    businessCategory: businessInfo?.businessCategory ?? doc.enquiryCategory,
    customerName: doc.customerName,
    maskedPhone: maskPhoneNumber(doc.customerPhone),
    maskedEmail: maskEmailAddress(doc.customerEmail),
    location: {
      country: doc.location?.country ?? 'India',
      state: doc.location?.state,
      district: doc.location?.district,
      city: doc.location?.city,
      pinCode: doc.location?.pinCode,
    },
    source: doc.source,
    status: doc.status,
    priority: doc.priority,
    enquiryCategory: doc.enquiryCategory,
    productOrService: doc.productOrService,
    spamReportedCount: doc.spamReportedCount ?? 0,
    isDuplicateFlagged: doc.isDuplicateFlagged,
    createdAt: doc.createdAt.toISOString(),
  };
}

export const leadAdminService = {
  async getPlatformLeadAnalytics(): Promise<AdminLeadAnalyticsSummary> {
    const [
      totalLeads,
      convertedLeads,
      spamFlaggedLeads,
      openSpamReports,
      distinctBusinesses,
      sourceBuckets,
      statusBuckets,
      categoryBuckets,
      stateBuckets,
    ] = await Promise.all([
      BusinessLeadModel.countDocuments(),
      BusinessLeadModel.countDocuments({ status: 'CONVERTED' }),
      BusinessLeadModel.countDocuments({
        $or: [{ status: 'SPAM' }, { spamReportedCount: { $gt: 0 } }],
      }),
      LeadReportModel.countDocuments({ status: 'OPEN' }),
      BusinessLeadModel.distinct('businessUserId'),
      BusinessLeadModel.aggregate([
        {
          $group: {
            _id: '$source',
            count: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
          },
        },
      ]),
      BusinessLeadModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      BusinessLeadModel.aggregate([
        {
          $group: {
            _id: { $ifNull: ['$enquiryCategory', 'Uncategorized'] },
            count: { $sum: 1 },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'CONVERTED'] }, 1, 0] } },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ]),
      BusinessLeadModel.aggregate([
        {
          $group: {
            _id: { $ifNull: ['$location.state', 'Unspecified'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 15 },
      ]),
    ]);

    const sourceMap = new Map(sourceBuckets.map((s) => [s._id as LeadSource, s]));
    const statusMap = new Map(statusBuckets.map((s) => [s._id as LeadStatus, s.count as number]));

    return {
      totalLeads,
      convertedLeads,
      overallConversionRatePercent:
        totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 10000) / 100 : 0,
      spamFlaggedLeads,
      openSpamReports,
      activeBusinessesWithLeads: distinctBusinesses.length,
      bySource: LEAD_SOURCES.map((source) => ({
        source,
        count: sourceMap.get(source)?.count ?? 0,
        converted: sourceMap.get(source)?.converted ?? 0,
      })),
      byStatus: LEAD_STATUSES.map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      })),
      byCategory: categoryBuckets.map((c) => ({
        category: String(c._id),
        count: c.count,
        converted: c.converted,
      })),
      byState: stateBuckets.map((s) => ({
        state: String(s._id),
        count: s.count,
      })),
    };
  },

  async listAdminLeads(query: {
    page?: number;
    limit?: number;
    status?: LeadStatus;
    source?: LeadSource;
    state?: string;
    q?: string;
  }): Promise<PaginatedResponse<AdminLeadSummaryItem>> {
    const safePage = Math.max(1, query.page ?? 1);
    const safeLimit = Math.min(50, Math.max(1, query.limit ?? 20));
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.source) filter.source = query.source;
    if (query.state) filter['location.state'] = new RegExp(`^${query.state.trim()}$`, 'i');
    if (query.q && query.q.trim()) {
      const rx = new RegExp(query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ referenceNumber: rx }, { leadNumber: rx }, { customerName: rx }];
    }

    const [docs, total] = await Promise.all([
      BusinessLeadModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      BusinessLeadModel.countDocuments(filter),
    ]);

    const businessIds = Array.from(new Set(docs.map((d) => d.businessUserId.toString())));
    const [users, profiles] = await Promise.all([
      UserModel.find({ _id: { $in: businessIds } })
        .select('fullName businessName')
        .lean(),
      ProfileModel.find({ userId: { $in: businessIds } })
        .select('userId businessCategorySlug')
        .lean(),
    ]);
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    return {
      items: docs.map((d) => {
        const bid = d.businessUserId.toString();
        const u = userMap.get(bid);
        const p = profileMap.get(bid);
        return toAdminLeadSummaryDTO(d, {
          businessName: u?.businessName || u?.fullName || 'VYONEX Business',
          businessCategory: p?.businessCategorySlug,
        });
      }),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async getAdminLeadSummaryById(leadId: string): Promise<AdminLeadSummaryItem> {
    if (!mongoose.isValidObjectId(leadId)) {
      throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');
    }
    const doc = await BusinessLeadModel.findById(leadId);
    if (!doc) throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');

    const [u, p] = await Promise.all([
      UserModel.findById(doc.businessUserId).select('fullName businessName').lean(),
      ProfileModel.findOne({ userId: doc.businessUserId }).select('businessCategorySlug').lean(),
    ]);

    return toAdminLeadSummaryDTO(doc, {
      businessName: u?.businessName || u?.fullName || 'VYONEX Business',
      businessCategory: p?.businessCategorySlug,
    });
  },

  async revealCustomerContactWithAudit(
    leadId: string,
    actor: AuditActor,
    reason: string,
  ): Promise<{
    leadId: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
  }> {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestError(
        'Provide an audit reason (minimum 5 characters) to reveal customer contact details',
        'AUDIT_REASON_REQUIRED',
      );
    }
    if (!mongoose.isValidObjectId(leadId)) {
      throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');
    }
    const doc = await BusinessLeadModel.findById(leadId);
    if (!doc) throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_LEAD_CONTACT_REVEAL',
      targetType: 'BUSINESS_LEAD',
      targetId: doc._id.toString(),
      metadata: {
        referenceNumber: doc.referenceNumber,
        reason: reason.trim(),
      },
    });

    return {
      leadId: doc._id.toString(),
      customerName: doc.customerName,
      customerPhone: doc.customerPhone,
      customerEmail: doc.customerEmail,
    };
  },

  async listLeadReports(query: {
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<LeadReportItem>> {
    const safePage = Math.max(1, query.page ?? 1);
    const safeLimit = Math.min(50, Math.max(1, query.limit ?? 20));
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;

    const [docs, total] = await Promise.all([
      LeadReportModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      LeadReportModel.countDocuments(filter),
    ]);

    return {
      items: docs.map(toLeadReportDTO),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async resolveLeadReport(
    reportId: string,
    actor: AuditActor,
    payload: {
      status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
      resolutionNotes: string;
      markLeadAsSpam?: boolean;
    },
  ): Promise<LeadReportItem> {
    if (!mongoose.isValidObjectId(reportId)) {
      throw new NotFoundError('Lead report not found', 'REPORT_NOT_FOUND');
    }
    const report = await LeadReportModel.findById(reportId);
    if (!report) throw new NotFoundError('Lead report not found', 'REPORT_NOT_FOUND');

    report.status = payload.status;
    report.resolutionNotes = payload.resolutionNotes;
    report.resolvedByUserId = new mongoose.Types.ObjectId(actor.userId);
    report.resolvedAt = new Date();
    await report.save();

    if (payload.markLeadAsSpam) {
      await BusinessLeadModel.updateOne(
        { _id: report.leadId },
        { $set: { status: 'SPAM' } },
      );
    }

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_LEAD_REPORT_RESOLVED',
      targetType: 'LEAD_REPORT',
      targetId: report._id.toString(),
      metadata: {
        status: payload.status,
        markLeadAsSpam: Boolean(payload.markLeadAsSpam),
        resolutionNotes: payload.resolutionNotes,
      },
    });

    return toLeadReportDTO(report);
  },
};
