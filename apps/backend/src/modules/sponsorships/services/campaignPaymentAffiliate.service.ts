import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  AffiliateCommissionItem,
  AffiliateLinkItem,
  AffiliateProgramItem,
  BrandAnalyticsDashboard,
  CampaignPaymentItem,
  CampaignPaymentStatus,
  CreatorAnalyticsDashboard,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { notificationService } from '../../notifications/notification.service';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import {
  AffiliateClickModel,
  AffiliateCommissionDocument,
  AffiliateCommissionModel,
  AffiliateConversionModel,
  AffiliateLinkDocument,
  AffiliateLinkModel,
  AffiliateProgramDocument,
  AffiliateProgramModel,
} from '../models/affiliate.model';
import { CampaignApplicationModel } from '../models/applicationNegotiation.model';
import { SponsorshipCampaignModel } from '../models/campaign.model';
import {
  CampaignCollaborationModel,
  CampaignDeliverableModel,
  CampaignSubmissionModel,
} from '../models/collaboration.model';
import { CampaignPaymentDocument, CampaignPaymentModel } from '../models/payment.model';
import { CreatorProfileModel } from '../models/profiles.model';
import { getOrCreateSponsorshipConfig } from './campaign.service';

export function toPaymentDTO(doc: CampaignPaymentDocument): CampaignPaymentItem {
  return {
    id: doc._id.toString(),
    campaignId: doc.campaignId.toString(),
    collaborationId: doc.collaborationId.toString(),
    brandUserId: doc.brandUserId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    agreedAmount: doc.agreedAmount,
    platformCommissionAmount: doc.platformCommissionAmount,
    netCreatorAmount: doc.netCreatorAmount,
    currency: doc.currency,
    status: doc.status,
    paymentProvider: doc.paymentProvider,
    verificationSource: doc.verificationSource,
    externalReference: doc.externalReference,
    disputeReason: doc.disputeReason,
    refundReason: doc.refundReason,
    paidAt: doc.paidAt?.toISOString(),
    history: (doc.history ?? []).map((h) => ({
      status: h.status,
      note: h.note,
      actorUserId: h.actorUserId.toString(),
      verificationSource: h.verificationSource,
      recordedAt: h.recordedAt.toISOString(),
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toProgramDTO(doc: AffiliateProgramDocument, title = 'Campaign'): AffiliateProgramItem {
  return {
    id: doc._id.toString(),
    campaignId: doc.campaignId.toString(),
    campaignTitle: title,
    brandUserId: doc.brandUserId.toString(),
    commissionModel: doc.commissionModel,
    commissionValue: doc.commissionValue,
    currency: doc.currency,
    eligibleProducts: doc.eligibleProducts ?? [],
    attributionWindowDays: doc.attributionWindowDays,
    conversionConditions: doc.conversionConditions,
    startDate: doc.startDate?.toISOString(),
    endDate: doc.endDate?.toISOString(),
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
  };
}

function toLinkDTO(doc: AffiliateLinkDocument): AffiliateLinkItem {
  return {
    id: doc._id.toString(),
    programId: doc.programId.toString(),
    campaignId: doc.campaignId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    code: doc.code,
    referralUrl: `/api/v1/sponsorships/affiliate/r/${doc.code}`,
    destinationUrl: doc.destinationUrl,
    clicksCount: doc.clicksCount,
    uniqueClicksCount: doc.uniqueClicksCount,
    conversionsCount: doc.conversionsCount,
    totalCommissionEarned: doc.totalCommissionEarned,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toCommissionDTO(doc: AffiliateCommissionDocument): AffiliateCommissionItem {
  return {
    id: doc._id.toString(),
    programId: doc.programId.toString(),
    campaignId: doc.campaignId.toString(),
    linkId: doc.linkId.toString(),
    conversionId: doc.conversionId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    amount: doc.amount,
    currency: doc.currency,
    status: doc.status,
    fraudFlagged: Boolean(doc.fraudFlagged),
    fraudReason: doc.fraudReason,
    disputeReason: doc.disputeReason,
    resolutionNotes: doc.resolutionNotes,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const campaignPaymentAffiliateService = {
  async listMyPayments(userId: string): Promise<CampaignPaymentItem[]> {
    const docs = await CampaignPaymentModel.find({
      $or: [{ brandUserId: userId }, { creatorUserId: userId }],
    }).sort({ updatedAt: -1 });
    return docs.map(toPaymentDTO);
  },

  async updatePaymentRecord(
    paymentId: string,
    actorUserId: string,
    input: {
      status: CampaignPaymentStatus;
      paymentProvider?: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
      verificationSource?:
        | 'UNVERIFIED'
        | 'MANUAL_EXTERNAL_RECORD'
        | 'RAZORPAY_WEBHOOK'
        | 'ADMIN_RECONCILED';
      externalReference?: string;
      note: string;
      disputeReason?: string;
      refundReason?: string;
    },
    isAdminActor = false,
  ): Promise<CampaignPaymentItem> {
    const payment = await CampaignPaymentModel.findById(paymentId);
    if (!payment) throw new NotFoundError('Payment record not found', 'PAYMENT_NOT_FOUND');

    const isBrand = payment.brandUserId.toString() === actorUserId;
    const isCreator = payment.creatorUserId.toString() === actorUserId;
    if (!isAdminActor && !isBrand && !isCreator) {
      throw new ForbiddenError('Unauthorized to access this payment record', 'FORBIDDEN');
    }

    if (!isAdminActor && isCreator && input.status !== 'DISPUTED') {
      throw new ForbiddenError(
        'Creators can only raise a payment dispute; verified settlement is brand/admin/gateway controlled',
        'FORBIDDEN',
      );
    }

    const verificationSource = input.verificationSource ?? payment.verificationSource;

    // Critical payment integrity guard: NEVER simulate or mark PAID without verified event / external reference / admin reconciliation
    if (input.status === 'PAID') {
      if (verificationSource === 'UNVERIFIED') {
        throw new BadRequestError(
          'Cannot mark payment PAID without a verified gateway event, manual external reference, or admin reconciliation',
          'UNVERIFIED_PAYMENT_STATUS',
        );
      }
      if (
        verificationSource === 'MANUAL_EXTERNAL_RECORD' &&
        (!input.externalReference || input.externalReference.trim().length < 4)
      ) {
        throw new BadRequestError(
          'External manual payment records require an external transaction reference',
          'MISSING_EXTERNAL_REFERENCE',
        );
      }
      if (verificationSource === 'RAZORPAY_WEBHOOK' && !isAdminActor) {
        throw new ForbiddenError(
          'Only verified Razorpay webhook handlers or Super Admin reconciliation can attest RAZORPAY_WEBHOOK settlement',
          'GATEWAY_ATTESTATION_REQUIRED',
        );
      }
      payment.paidAt = new Date();
    }

    payment.status = input.status;
    if (input.paymentProvider) payment.paymentProvider = input.paymentProvider;
    if (input.verificationSource) payment.verificationSource = input.verificationSource;
    if (input.externalReference !== undefined) payment.externalReference = input.externalReference;
    if (input.disputeReason !== undefined) payment.disputeReason = input.disputeReason;
    if (input.refundReason !== undefined) payment.refundReason = input.refundReason;

    payment.history.push({
      status: input.status,
      note: input.note,
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      verificationSource: payment.verificationSource,
      recordedAt: new Date(),
    });
    await payment.save();

    const notifyTarget =
      actorUserId === payment.brandUserId.toString()
        ? payment.creatorUserId.toString()
        : payment.brandUserId.toString();

    await notificationService.notify({
      recipientId: notifyTarget,
      actorId: actorUserId,
      type: 'CAMPAIGN_PAYMENT_UPDATED',
      title: `Payment Status: ${input.status}`,
      message: `${input.note} (${payment.verificationSource})`,
      entityType: 'CAMPAIGN_PAYMENT',
      entityId: payment._id.toString(),
    });

    return toPaymentDTO(payment);
  },

  async upsertAffiliateProgram(
    campaignId: string,
    brandUserId: string,
    input: {
      commissionModel: 'PERCENTAGE' | 'FIXED_PER_CONVERSION';
      commissionValue: number;
      currency?: string;
      eligibleProducts: string[];
      attributionWindowDays?: number;
      conversionConditions: string;
      startDate?: string;
      endDate?: string;
      isActive?: boolean;
    },
  ): Promise<AffiliateProgramItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (campaign.brandUserId.toString() !== brandUserId) {
      throw new ForbiddenError('Only campaign brand owner can configure affiliate program', 'FORBIDDEN');
    }

    if (input.commissionModel === 'PERCENTAGE' && input.commissionValue > 80) {
      throw new BadRequestError('Percentage commission cannot exceed 80%', 'INVALID_COMMISSION');
    }

    const doc = await AffiliateProgramModel.findOneAndUpdate(
      { campaignId: campaign._id },
      {
        $set: {
          campaignId: campaign._id,
          brandUserId,
          commissionModel: input.commissionModel,
          commissionValue: input.commissionValue,
          currency: input.currency ?? campaign.currency,
          eligibleProducts: input.eligibleProducts,
          attributionWindowDays: input.attributionWindowDays ?? 30,
          conversionConditions: input.conversionConditions,
          startDate: input.startDate ? new Date(input.startDate) : undefined,
          endDate: input.endDate ? new Date(input.endDate) : undefined,
          isActive: input.isActive ?? true,
        },
      },
      { upsert: true, new: true },
    );

    return toProgramDTO(doc, campaign.title);
  },

  async getAffiliateProgramByCampaign(campaignId: string): Promise<AffiliateProgramItem | null> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId).select('title').lean();
    if (!campaign) return null;
    const doc = await AffiliateProgramModel.findOne({ campaignId });
    return doc ? toProgramDTO(doc, campaign.title) : null;
  },

  async createOrGetCreatorAffiliateLink(
    campaignId: string,
    creatorUserId: string,
    destinationUrl: string,
  ): Promise<AffiliateLinkItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId).lean();
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    const program = await AffiliateProgramModel.findOne({ campaignId, isActive: true });
    if (!program) {
      throw new NotFoundError('Active affiliate program not found for campaign', 'PROGRAM_NOT_FOUND');
    }

    let link = await AffiliateLinkModel.findOne({ programId: program._id, creatorUserId });
    if (!link) {
      const code = `VX${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      link = await AffiliateLinkModel.create({
        programId: program._id,
        campaignId: program.campaignId,
        creatorUserId,
        code,
        destinationUrl,
      });
    }
    return toLinkDTO(link);
  },

  async trackReferralClick(
    code: string,
    visitorIp: string,
    referrerHost?: string,
  ): Promise<{ destinationUrl: string; suspiciousFlag: boolean }> {
    const link = await AffiliateLinkModel.findOne({ code });
    if (!link) throw new NotFoundError('Referral link not found', 'LINK_NOT_FOUND');

    const visitorHash = crypto
      .createHash('sha256')
      .update(`${visitorIp || 'unknown'}:${link._id.toString()}`)
      .digest('hex')
      .slice(0, 32);

    const config = await getOrCreateSponsorshipConfig();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [priorVisitor, recentHourClicks] = await Promise.all([
      AffiliateClickModel.exists({ linkId: link._id, visitorHash }),
      AffiliateClickModel.countDocuments({ linkId: link._id, createdAt: { $gte: oneHourAgo } }),
    ]);

    const suspiciousFlag = recentHourClicks >= config.autoFlagSuspiciousClicksPerHour;
    const isUniqueVisitor = !priorVisitor;

    await AffiliateClickModel.create({
      linkId: link._id,
      programId: link.programId,
      campaignId: link.campaignId,
      creatorUserId: link.creatorUserId,
      visitorHash,
      referrerHost,
      isUniqueVisitor,
      suspiciousFlag,
    });

    await AffiliateLinkModel.updateOne(
      { _id: link._id },
      {
        $inc: {
          clicksCount: 1,
          ...(isUniqueVisitor ? { uniqueClicksCount: 1 } : {}),
        },
      },
    );

    return { destinationUrl: link.destinationUrl, suspiciousFlag };
  },

  async recordAffiliateConversion(
    actorUserId: string,
    input: { referralCode: string; orderReference: string; saleAmount: number },
    isAdminActor = false,
  ): Promise<AffiliateCommissionItem> {
    const link = await AffiliateLinkModel.findOne({ code: input.referralCode });
    if (!link) throw new NotFoundError('Referral code not found', 'LINK_NOT_FOUND');

    const program = await AffiliateProgramModel.findById(link.programId);
    if (!program || !program.isActive) {
      throw new BadRequestError('Affiliate program is inactive', 'PROGRAM_INACTIVE');
    }

    if (!isAdminActor && program.brandUserId.toString() !== actorUserId) {
      throw new ForbiddenError(
        'Only the campaign brand sponsor or Super Admin can record verified affiliate conversions',
        'FORBIDDEN',
      );
    }

    // Prevent duplicate conversion for same order reference
    const dup = await AffiliateConversionModel.exists({
      programId: program._id,
      orderReference: input.orderReference,
    });
    if (dup) {
      throw new ConflictError(
        'Conversion already recorded for this order reference',
        'DUPLICATE_CONVERSION',
      );
    }

    // Self-referral & click-spike fraud checks
    const suspiciousClicks = await AffiliateClickModel.countDocuments({
      linkId: link._id,
      suspiciousFlag: true,
    });
    const isSelfReferral = actorUserId === link.creatorUserId.toString();
    const fraudFlagged = isSelfReferral || suspiciousClicks > 0;
    const fraudReason = isSelfReferral
      ? 'Actor matches creator userId (potential self-referral)'
      : suspiciousClicks > 0
        ? 'Suspicious click velocity detected on referral link'
        : undefined;

    const commissionAmount =
      program.commissionModel === 'PERCENTAGE'
        ? Math.round(input.saleAmount * (program.commissionValue / 100) * 100) / 100
        : program.commissionValue;

    const conversion = await AffiliateConversionModel.create({
      programId: program._id,
      campaignId: program.campaignId,
      linkId: link._id,
      creatorUserId: link.creatorUserId,
      orderReference: input.orderReference,
      saleAmount: input.saleAmount,
      currency: program.currency,
    });

    const commission = await AffiliateCommissionModel.create({
      programId: program._id,
      campaignId: program.campaignId,
      linkId: link._id,
      conversionId: conversion._id,
      creatorUserId: link.creatorUserId,
      amount: commissionAmount,
      currency: program.currency,
      status: fraudFlagged ? 'DISPUTED' : 'PENDING',
      fraudFlagged,
      fraudReason,
    });

    await AffiliateLinkModel.updateOne(
      { _id: link._id },
      {
        $inc: {
          conversionsCount: 1,
          totalCommissionEarned: fraudFlagged ? 0 : commissionAmount,
        },
      },
    );

    await notificationService.notify({
      recipientId: link.creatorUserId.toString(),
      actorId: actorUserId,
      type: 'AFFILIATE_COMMISSION_UPDATED',
      title: fraudFlagged ? 'Referral Commission Under Review' : 'New Affiliate Commission Recorded',
      message: `Commission ${commissionAmount} ${program.currency} recorded (${commission.status}).`,
      entityType: 'AFFILIATE_COMMISSION',
      entityId: commission._id.toString(),
    });

    if (!fraudFlagged) {
      await rewardPointsService
        .awardActivityPoints({
          userId: link.creatorUserId.toString(),
          activitySource: 'AFFILIATE_VALID_CONVERSION',
          entityType: 'AFFILIATE_COMMISSION',
          entityId: commission._id.toString(),
          claimKey: `aff-conv:${conversion._id.toString()}`,
          description: `Verified affiliate conversion (${input.orderReference})`,
        })
        .catch(() => {});
    }

    return toCommissionDTO(commission);
  },

  async disputeCommission(
    commissionId: string,
    creatorUserId: string,
    reason: string,
  ): Promise<AffiliateCommissionItem> {
    const commission = await AffiliateCommissionModel.findById(commissionId);
    if (!commission) throw new NotFoundError('Commission not found', 'COMMISSION_NOT_FOUND');
    if (commission.creatorUserId.toString() !== creatorUserId) {
      throw new ForbiddenError('Only the earning creator can dispute this commission', 'FORBIDDEN');
    }

    commission.status = 'DISPUTED';
    commission.disputeReason = reason;
    await commission.save();
    return toCommissionDTO(commission);
  },

  async listMyAffiliateDashboard(creatorUserId: string): Promise<{
    links: AffiliateLinkItem[];
    commissions: AffiliateCommissionItem[];
  }> {
    const [links, commissions] = await Promise.all([
      AffiliateLinkModel.find({ creatorUserId }).sort({ createdAt: -1 }),
      AffiliateCommissionModel.find({ creatorUserId }).sort({ createdAt: -1 }),
    ]);

    return {
      links: links.map(toLinkDTO),
      commissions: commissions.map(toCommissionDTO),
    };
  },

  async getCreatorAnalytics(creatorUserId: string): Promise<CreatorAnalyticsDashboard> {
    const [
      apps,
      collabs,
      payments,
      submissions,
      links,
      commissions,
    ] = await Promise.all([
      CampaignApplicationModel.find({ creatorUserId }).select('status').lean(),
      CampaignCollaborationModel.find({ creatorUserId }).select('status').lean(),
      CampaignPaymentModel.find({ creatorUserId }).lean(),
      CampaignSubmissionModel.find({ creatorUserId }).select('reviewStatus').lean(),
      AffiliateLinkModel.find({ creatorUserId }).select('clicksCount conversionsCount').lean(),
      AffiliateCommissionModel.find({ creatorUserId }).select('status amount').lean(),
    ]);

    const totalCampaignsApplied = apps.length;
    const applicationsAccepted = apps.filter((a) => a.status === 'ACCEPTED').length;
    const activeCollaborations = collabs.filter((c) => c.status === 'ACTIVE').length;
    const completedCampaigns = collabs.filter((c) => c.status === 'COMPLETED').length;

    const verifiedPaidEarnings = payments
      .filter(
        (p) =>
          p.status === 'PAID' &&
          (p.verificationSource === 'RAZORPAY_WEBHOOK' || p.verificationSource === 'ADMIN_RECONCILED'),
      )
      .reduce((s, p) => s + p.netCreatorAmount, 0);

    const recordedManualEarnings = payments
      .filter((p) => p.status === 'PAID' && p.verificationSource === 'MANUAL_EXTERNAL_RECORD')
      .reduce((s, p) => s + p.netCreatorAmount, 0);

    const pendingPayments = payments
      .filter((p) => ['NOT_INITIATED', 'PENDING', 'PROCESSING'].includes(p.status))
      .reduce((s, p) => s + p.netCreatorAmount, 0);

    const totalSubmissions = submissions.length;
    const approvedSubmissions = submissions.filter((s) => s.reviewStatus === 'APPROVED').length;
    const referralClicks = links.reduce((s, l) => s + (l.clicksCount || 0), 0);
    const referralConversions = links.reduce((s, l) => s + (l.conversionsCount || 0), 0);

    const commissionEarningsApprovedOrPaid = commissions
      .filter((c) => c.status === 'APPROVED' || c.status === 'PAID')
      .reduce((s, c) => s + c.amount, 0);
    const commissionEarningsPending = commissions
      .filter((c) => c.status === 'PENDING' || c.status === 'DISPUTED')
      .reduce((s, c) => s + c.amount, 0);

    return {
      totalCampaignsApplied,
      activeCollaborations,
      completedCampaigns,
      applicationsAccepted,
      applicationSuccessRate:
        totalCampaignsApplied > 0
          ? Math.round((applicationsAccepted / totalCampaignsApplied) * 100)
          : 0,
      verifiedPaidEarnings,
      recordedManualEarnings,
      pendingPayments,
      totalSubmissions,
      approvedSubmissions,
      referralClicks,
      referralConversions,
      commissionEarningsApprovedOrPaid,
      commissionEarningsPending,
    };
  },

  async getBrandAnalytics(brandUserId: string): Promise<BrandAnalyticsDashboard> {
    const campaigns = await SponsorshipCampaignModel.find({ brandUserId }).lean();
    const campaignIds = campaigns.map((c) => c._id);

    const [apps, deliverables, payments, links] = await Promise.all([
      CampaignApplicationModel.find({ campaignId: { $in: campaignIds } })
        .select('status creatorUserId')
        .lean(),
      CampaignDeliverableModel.find({ campaignId: { $in: campaignIds } }).select('status').lean(),
      CampaignPaymentModel.find({ brandUserId }).lean(),
      AffiliateLinkModel.find({ campaignId: { $in: campaignIds } }).select('conversionsCount').lean(),
    ]);

    const acceptedCreatorIds = Array.from(
      new Set(apps.filter((a) => a.status === 'ACCEPTED').map((a) => a.creatorUserId.toString())),
    );
    const creatorProfiles = acceptedCreatorIds.length
      ? await CreatorProfileModel.find({ userId: { $in: acceptedCreatorIds } }).lean()
      : [];

    const recordedSelfReportedCreatorReach = creatorProfiles.reduce(
      (sum, p) => sum + (p.selfReportedTotalFollowers || 0),
      0,
    );
    const verifiedCreatorReach = creatorProfiles.reduce(
      (sum, p) => sum + (p.verifiedMetrics?.verifiedFollowers || 0),
      0,
    );

    return {
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'ACTIVE' || c.status === 'APPROVED').length,
      completedCampaigns: campaigns.filter((c) => c.status === 'COMPLETED').length,
      totalApplicants: apps.length,
      shortlistedCreators: apps.filter((a) => a.status === 'SHORTLISTED').length,
      acceptedCreators: acceptedCreatorIds.length,
      totalDeliverables: deliverables.length,
      approvedDeliverables: deliverables.filter(
        (d) => d.status === 'APPROVED' || d.status === 'COMPLETED',
      ).length,
      totalCommittedExpenditure: payments.reduce((s, p) => s + p.agreedAmount, 0),
      verifiedPaidExpenditure: payments
        .filter((p) => p.status === 'PAID')
        .reduce((s, p) => s + p.agreedAmount, 0),
      recordedSelfReportedCreatorReach,
      verifiedCreatorReach,
      referralConversions: links.reduce((s, l) => s + (l.conversionsCount || 0), 0),
    };
  },
};
