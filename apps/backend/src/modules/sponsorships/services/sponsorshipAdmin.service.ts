import mongoose from 'mongoose';
import {
  AdminSponsorshipAnalyticsSummary,
  AffiliateCommissionItem,
  BrandProfileItem,
  CampaignPaymentItem,
  CampaignReportItem,
  CampaignStatus,
  CampaignSubmissionItem,
  CommissionStatus,
  CreatorProfileItem,
  PaginatedResponse,
  SponsorshipCampaignItem,
  SponsorshipPlatformConfigItem,
  UserProfile,
} from '@vyonex/shared-types';
import { NotFoundError } from '../../../common/errors/AppError';
import {
  adminService,
  assertNotSelfTargetedPrivilegeChange,
  AuditActor,
} from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import { toUserProfileDTO } from '../../users/user.types';
import { AffiliateCommissionModel } from '../models/affiliate.model';
import {
  CampaignReportModel,
  SponsorshipCampaignModel,
  SponsorshipPlatformConfigModel,
} from '../models/campaign.model';
import {
  CampaignCollaborationModel,
  CampaignSubmissionModel,
} from '../models/collaboration.model';
import { CampaignPaymentModel } from '../models/payment.model';
import { BrandProfileModel, CreatorProfileModel } from '../models/profiles.model';
import { getOrCreateSponsorshipConfig, hydrateCampaigns } from './campaign.service';
import { hydrateSubmissions } from './campaignCollaboration.service';
import {
  campaignPaymentAffiliateService,
  toCommissionDTO,
  toPaymentDTO,
} from './campaignPaymentAffiliate.service';
import { toBrandProfileDTO, toCreatorProfileDTO } from './sponsorshipProfile.service';

export const sponsorshipAdminService = {
  async getAnalytics(): Promise<AdminSponsorshipAnalyticsSummary> {
    const [
      totalCampaigns,
      pendingReviewCampaigns,
      activeCampaigns,
      completedCampaigns,
      totalCreators,
      verifiedCreators,
      totalBrands,
      verifiedBrands,
      activeCollaborations,
      openReports,
      disputedPayments,
      disputedCommissions,
      volumeAgg,
    ] = await Promise.all([
      SponsorshipCampaignModel.countDocuments(),
      SponsorshipCampaignModel.countDocuments({ status: 'PENDING_REVIEW' }),
      SponsorshipCampaignModel.countDocuments({ status: { $in: ['APPROVED', 'ACTIVE'] } }),
      SponsorshipCampaignModel.countDocuments({ status: 'COMPLETED' }),
      CreatorProfileModel.countDocuments(),
      CreatorProfileModel.countDocuments({ isVerified: true }),
      BrandProfileModel.countDocuments(),
      BrandProfileModel.countDocuments({ isVerified: true }),
      CampaignCollaborationModel.countDocuments({ status: 'ACTIVE' }),
      CampaignReportModel.countDocuments({ status: 'OPEN' }),
      CampaignPaymentModel.countDocuments({ status: 'DISPUTED' }),
      AffiliateCommissionModel.countDocuments({ status: 'DISPUTED' }),
      CampaignPaymentModel.aggregate([
        { $group: { _id: null, total: { $sum: '$agreedAmount' } } },
      ]),
    ]);

    return {
      totalCampaigns,
      pendingReviewCampaigns,
      activeCampaigns,
      completedCampaigns,
      totalCreators,
      verifiedCreators,
      totalBrands,
      verifiedBrands,
      activeCollaborations,
      openReports,
      disputedPayments,
      disputedCommissions,
      totalRecordedCampaignVolume: volumeAgg[0]?.total ?? 0,
    };
  },

  async listCampaigns(query: {
    page: number;
    limit: number;
    search?: string;
    status?: CampaignStatus;
    category?: string;
  }): Promise<PaginatedResponse<SponsorshipCampaignItem>> {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.category) filter.category = query.category;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim(), 'i');
      filter.$or = [{ title: rx }, { description: rx }, { category: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      SponsorshipCampaignModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      SponsorshipCampaignModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateCampaigns(docs),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async moderateCampaign(
    actor: AuditActor,
    campaignId: string,
    action: 'APPROVE' | 'REJECT' | 'REMOVE' | 'FEATURE' | 'UNFEATURE',
    reason?: string,
  ): Promise<SponsorshipCampaignItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

    const now = new Date();
    if (action === 'APPROVE') {
      campaign.status = 'ACTIVE';
      campaign.approvedAt = now;
      campaign.publishedAt = campaign.publishedAt ?? now;
      campaign.moderationReason = reason;
    } else if (action === 'REJECT') {
      campaign.status = 'REJECTED';
      campaign.moderationReason = reason || 'Did not meet sponsorship marketplace guidelines';
    } else if (action === 'REMOVE') {
      campaign.status = 'CANCELLED';
      campaign.closedAt = now;
      campaign.moderationReason = reason || 'Removed by Super Admin moderation';
    } else if (action === 'FEATURE') {
      campaign.isFeatured = true;
    } else if (action === 'UNFEATURE') {
      campaign.isFeatured = false;
    }

    campaign.moderatedBy = new mongoose.Types.ObjectId(actor.userId);
    if (['APPROVE', 'REJECT', 'REMOVE'].includes(action)) {
      campaign.statusHistory = campaign.statusHistory ?? [];
      campaign.statusHistory.push({
        status: campaign.status,
        note: campaign.moderationReason ?? `Admin moderation action: ${action}`,
        changedBy: new mongoose.Types.ObjectId(actor.userId),
        changedAt: now,
      });
    }
    await campaign.save();

    await adminService.recordAuditLog({
      actor,
      action: `ADMIN_CAMPAIGN_${action}`,
      targetType: 'SPONSORSHIP_CAMPAIGN',
      targetId: campaign._id.toString(),
      metadata: { reason, status: campaign.status },
    });

    if (['APPROVE', 'REJECT', 'REMOVE'].includes(action)) {
      await notificationService.notify({
        recipientId: campaign.brandUserId.toString(),
        actorId: actor.userId,
        actorName: 'VYONEX Admin',
        type: action === 'APPROVE' ? 'CAMPAIGN_APPROVED' : 'CAMPAIGN_REJECTED',
        title:
          action === 'APPROVE'
            ? 'Campaign Approved & Active'
            : action === 'REJECT'
              ? 'Campaign Rejected'
              : 'Campaign Removed',
        message:
          action === 'APPROVE'
            ? `Your campaign "${campaign.title}" is approved and live in the marketplace.`
            : `Your campaign "${campaign.title}" was updated: ${campaign.moderationReason}`,
        entityType: 'CAMPAIGN',
        entityId: campaign._id.toString(),
      });
    }

    const [hydrated] = await hydrateCampaigns([campaign]);
    return hydrated;
  },

  async listCreatorsForAdmin(page = 1, limit = 25): Promise<PaginatedResponse<CreatorProfileItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CreatorProfileModel.find()
        .sort({ verificationRequested: -1, isVerified: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      CreatorProfileModel.countDocuments(),
    ]);
    return {
      items: docs.map(toCreatorProfileDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async verifyCreatorProfile(
    actor: AuditActor,
    creatorUserId: string,
    input: {
      verified: boolean;
      verifiedFollowers?: number;
      verifiedAvgViews?: number;
      verifiedEngagementRate?: number;
      notes?: string;
    },
  ): Promise<CreatorProfileItem> {
    const doc = await CreatorProfileModel.findOne({
      $or: [{ userId: creatorUserId }, { _id: creatorUserId }],
    });
    if (!doc) throw new NotFoundError('Creator profile not found', 'CREATOR_PROFILE_NOT_FOUND');

    doc.isVerified = input.verified;
    doc.verificationRequested = false;
    doc.verifiedMetrics = {
      verifiedFollowers: input.verifiedFollowers ?? doc.verifiedMetrics?.verifiedFollowers,
      verifiedAvgViews: input.verifiedAvgViews ?? doc.verifiedMetrics?.verifiedAvgViews,
      verifiedEngagementRate:
        input.verifiedEngagementRate ?? doc.verifiedMetrics?.verifiedEngagementRate,
      verifiedByAdminId: new mongoose.Types.ObjectId(actor.userId),
      verifiedAt: new Date(),
      verificationNotes: input.notes,
    };
    if (input.verified && doc.audienceDemographics) {
      doc.audienceDemographics.source = 'ADMIN_VERIFIED';
    }
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: input.verified ? 'ADMIN_CREATOR_VERIFIED' : 'ADMIN_CREATOR_UNVERIFIED',
      targetType: 'CREATOR_PROFILE',
      targetId: doc._id.toString(),
      metadata: {
        verifiedFollowers: doc.verifiedMetrics.verifiedFollowers,
        notes: input.notes,
      },
    });

    await notificationService.notify({
      recipientId: doc.userId.toString(),
      actorId: actor.userId,
      type: 'CAMPAIGN_ADMIN_ACTION',
      title: input.verified ? 'Creator Profile Verified' : 'Creator Verification Updated',
      message: input.verified
        ? 'Your creator profile and verified stats badge are now active.'
        : `Creator verification updated: ${input.notes ?? 'Reviewed by admin.'}`,
      entityType: 'PROFILE',
      entityId: doc.userId.toString(),
    });

    return toCreatorProfileDTO(doc);
  },

  async listBrandsForAdmin(page = 1, limit = 25): Promise<PaginatedResponse<BrandProfileItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      BrandProfileModel.find()
        .sort({ verificationRequested: -1, isVerified: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      BrandProfileModel.countDocuments(),
    ]);
    return {
      items: await Promise.all(docs.map(toBrandProfileDTO)),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async verifyBrandProfile(
    actor: AuditActor,
    brandUserId: string,
    input: { verified: boolean; notes?: string },
  ): Promise<BrandProfileItem> {
    const doc = await BrandProfileModel.findOne({
      $or: [{ userId: brandUserId }, { _id: brandUserId }],
    });
    if (!doc) throw new NotFoundError('Brand profile not found', 'BRAND_PROFILE_NOT_FOUND');

    doc.isVerified = input.verified;
    doc.verificationRequested = false;
    doc.verifiedByAdminId = new mongoose.Types.ObjectId(actor.userId);
    doc.verifiedAt = new Date();
    doc.verificationNotes = input.notes;
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: input.verified ? 'ADMIN_BRAND_VERIFIED' : 'ADMIN_BRAND_UNVERIFIED',
      targetType: 'BRAND_PROFILE',
      targetId: doc._id.toString(),
      metadata: { notes: input.notes },
    });

    await notificationService.notify({
      recipientId: doc.userId.toString(),
      actorId: actor.userId,
      type: 'CAMPAIGN_ADMIN_ACTION',
      title: input.verified ? 'Brand Account Verified' : 'Brand Verification Updated',
      message: input.verified
        ? `Brand "${doc.companyName}" is now verified on VYONEX.`
        : `Brand verification updated: ${input.notes ?? 'Reviewed by admin.'}`,
      entityType: 'PROFILE',
      entityId: doc.userId.toString(),
    });

    return toBrandProfileDTO(doc);
  },

  async listPaymentsForAdmin(page = 1, limit = 25): Promise<PaginatedResponse<CampaignPaymentItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CampaignPaymentModel.find().sort({ updatedAt: -1 }).skip(skip).limit(limit),
      CampaignPaymentModel.countDocuments(),
    ]);
    return {
      items: docs.map(toPaymentDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listCommissionsForAdmin(
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<AffiliateCommissionItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      AffiliateCommissionModel.find().sort({ fraudFlagged: -1, createdAt: -1 }).skip(skip).limit(limit),
      AffiliateCommissionModel.countDocuments(),
    ]);
    return {
      items: docs.map(toCommissionDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async resolveCommission(
    actor: AuditActor,
    commissionId: string,
    status: CommissionStatus,
    resolutionNotes?: string,
  ): Promise<AffiliateCommissionItem> {
    const commission = await AffiliateCommissionModel.findById(commissionId);
    if (!commission) throw new NotFoundError('Commission not found', 'COMMISSION_NOT_FOUND');

    commission.status = status;
    commission.reviewedByAdminId = new mongoose.Types.ObjectId(actor.userId);
    commission.resolutionNotes = resolutionNotes;
    if (status === 'APPROVED' || status === 'PAID') {
      commission.fraudFlagged = false;
    }
    await commission.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_AFFILIATE_COMMISSION_RESOLVED',
      targetType: 'AFFILIATE_COMMISSION',
      targetId: commission._id.toString(),
      metadata: { status, resolutionNotes },
    });

    await notificationService.notify({
      recipientId: commission.creatorUserId.toString(),
      actorId: actor.userId,
      type: 'AFFILIATE_COMMISSION_UPDATED',
      title: `Commission ${status}`,
      message: resolutionNotes || `Your affiliate commission was updated to ${status}.`,
      entityType: 'AFFILIATE_COMMISSION',
      entityId: commission._id.toString(),
    });

    return toCommissionDTO(commission);
  },

  async listReports(
    status?: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN',
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<CampaignReportItem>> {
    const filter = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CampaignReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      CampaignReportModel.countDocuments(filter),
    ]);
    const reporterIds = Array.from(new Set(docs.map((d) => d.reporterId)));
    const reporters = await UserModel.find({ _id: { $in: reporterIds } }).select('email').lean();
    const emailMap = new Map(reporters.map((u) => [u._id.toString(), u.email]));

    return {
      items: docs.map((d) => ({
        id: d._id.toString(),
        reporterId: d.reporterId.toString(),
        reporterEmail: emailMap.get(d.reporterId.toString()),
        targetType: d.targetType,
        targetId: d.targetId.toString(),
        reason: d.reason,
        details: d.details,
        status: d.status,
        resolutionNotes: d.resolutionNotes,
        createdAt: d.createdAt.toISOString(),
      })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async resolveReport(
    actor: AuditActor,
    reportId: string,
    status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN',
    resolutionNotes?: string,
  ): Promise<CampaignReportItem> {
    const report = await CampaignReportModel.findByIdAndUpdate(
      reportId,
      { $set: { status, reviewedBy: actor.userId, resolutionNotes } },
      { new: true },
    );
    if (!report) throw new NotFoundError('Report not found', 'REPORT_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_CAMPAIGN_REPORT_RESOLVED',
      targetType: 'CAMPAIGN_REPORT',
      targetId: report._id.toString(),
      metadata: { status, resolutionNotes },
    });

    return {
      id: report._id.toString(),
      reporterId: report.reporterId.toString(),
      targetType: report.targetType,
      targetId: report.targetId.toString(),
      reason: report.reason,
      details: report.details,
      status: report.status,
      resolutionNotes: report.resolutionNotes,
      createdAt: report.createdAt.toISOString(),
    };
  },

  async setCampaignPublishingPrivilege(
    actor: AuditActor,
    userId: string,
    suspended: boolean,
    reason?: string,
  ): Promise<UserProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    assertNotSelfTargetedPrivilegeChange(
      actor,
      user._id.toString(),
      suspended,
      'campaign publishing privileges',
    );

    user.campaignPublishingSuspended = suspended;
    await user.save();

    await adminService.recordAuditLog({
      actor,
      action: suspended
        ? 'ADMIN_CAMPAIGN_PUBLISHING_SUSPENDED'
        : 'ADMIN_CAMPAIGN_PUBLISHING_RESTORED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: { suspended, reason },
    });

    await notificationService.notify({
      recipientId: user._id.toString(),
      actorId: actor.userId,
      type: 'CAMPAIGN_ADMIN_ACTION',
      title: suspended
        ? 'Campaign Publishing Privileges Suspended'
        : 'Campaign Publishing Restored',
      message: suspended
        ? `Your campaign publishing privileges were suspended${reason ? `: ${reason}` : '.'}`
        : 'Your campaign publishing privileges have been restored.',
      entityType: 'PROFILE',
      entityId: user._id.toString(),
    });

    return toUserProfileDTO(user);
  },

  async getConfig(): Promise<SponsorshipPlatformConfigItem> {
    return getOrCreateSponsorshipConfig();
  },

  async updateConfig(
    actor: AuditActor,
    input: Partial<SponsorshipPlatformConfigItem>,
  ): Promise<SponsorshipPlatformConfigItem> {
    const doc = await SponsorshipPlatformConfigModel.findOneAndUpdate(
      { singletonKey: 'GLOBAL' },
      {
        $set: {
          ...input,
          updatedBy: new mongoose.Types.ObjectId(actor.userId),
        },
      },
      { upsert: true, new: true },
    );

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SPONSORSHIP_CONFIG_UPDATED',
      targetType: 'SPONSORSHIP_CONFIG',
      targetId: doc._id.toString(),
      metadata: input as Record<string, unknown>,
    });

    return getOrCreateSponsorshipConfig();
  },

  async listSubmissionsForAdmin(
    page = 1,
    limit = 25,
    status?: 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REMOVED',
  ): Promise<PaginatedResponse<CampaignSubmissionItem>> {
    const filter = status ? { adminModerationStatus: status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CampaignSubmissionModel.find(filter)
        .sort({ adminFlagged: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      CampaignSubmissionModel.countDocuments(filter),
    ]);
    return {
      items: await hydrateSubmissions(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async moderateSubmission(
    actor: AuditActor,
    submissionId: string,
    input: { adminModerationStatus: 'APPROVED' | 'FLAGGED' | 'REMOVED'; adminNotes: string },
  ): Promise<CampaignSubmissionItem> {
    const submission = await CampaignSubmissionModel.findById(submissionId);
    if (!submission) throw new NotFoundError('Campaign submission not found', 'SUBMISSION_NOT_FOUND');

    submission.adminModerationStatus = input.adminModerationStatus;
    submission.adminFlagged = input.adminModerationStatus === 'FLAGGED' || input.adminModerationStatus === 'REMOVED';
    submission.adminNotes = input.adminNotes;
    submission.moderatedByAdminId = new mongoose.Types.ObjectId(actor.userId);
    submission.moderatedAt = new Date();
    if (input.adminModerationStatus === 'REMOVED') {
      submission.reviewStatus = 'REJECTED';
      submission.publishedToPlatformAt = undefined;
    }
    await submission.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_CAMPAIGN_SUBMISSION_MODERATED',
      targetType: 'CAMPAIGN_SUBMISSION',
      targetId: submission._id.toString(),
      metadata: {
        adminModerationStatus: input.adminModerationStatus,
        adminNotes: input.adminNotes,
      },
    });

    await notificationService.notify({
      recipientId: submission.creatorUserId.toString(),
      actorId: actor.userId,
      type: 'CAMPAIGN_ADMIN_ACTION',
      title: `Deliverable Moderation: ${input.adminModerationStatus}`,
      message: input.adminNotes,
      entityType: 'CAMPAIGN_SUBMISSION',
      entityId: submission._id.toString(),
    });

    const [hydrated] = await hydrateSubmissions([submission]);
    return hydrated;
  },

  async reconcilePaymentAsAdmin(
    actor: AuditActor,
    paymentId: string,
    body: Parameters<typeof campaignPaymentAffiliateService.updatePaymentRecord>[2],
  ): Promise<CampaignPaymentItem> {
    const res = await campaignPaymentAffiliateService.updatePaymentRecord(
      paymentId,
      actor.userId,
      body,
      true,
    );
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_CAMPAIGN_PAYMENT_RECONCILED',
      targetType: 'CAMPAIGN_PAYMENT',
      targetId: paymentId,
      metadata: {
        status: body.status,
        verificationSource: body.verificationSource,
        refundedAmount: body.refundedAmount,
        refundReason: body.refundReason,
      },
    });
    return res;
  },
};
