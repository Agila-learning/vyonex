import mongoose from 'mongoose';
import {
  CampaignAgreementItem,
  CampaignApplicationItem,
  CampaignApplicationStatus,
  CampaignInvitationItem,
  CampaignNegotiationItem,
  PaginatedResponse,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import {
  CampaignAgreementDocument,
  CampaignAgreementModel,
  CampaignApplicationDocument,
  CampaignApplicationModel,
  CampaignInvitationDocument,
  CampaignInvitationModel,
  CampaignNegotiationDocument,
  CampaignNegotiationModel,
} from '../models/applicationNegotiation.model';
import { SponsorshipCampaignModel } from '../models/campaign.model';
import {
  CampaignCollaborationModel,
  CampaignDeliverableModel,
} from '../models/collaboration.model';
import { CampaignPaymentModel } from '../models/payment.model';
import { BrandProfileModel, CreatorProfileModel } from '../models/profiles.model';
import { getOrCreateSponsorshipConfig } from './campaign.service';

const ACTIVE_APP_STATUSES: CampaignApplicationStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'NEGOTIATION',
  'ACCEPTED',
];

const BRAND_TRANSITIONS: Record<CampaignApplicationStatus, CampaignApplicationStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'SHORTLISTED', 'NEGOTIATION', 'OFFER_SENT', 'ACCEPTED', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'NEGOTIATION', 'OFFER_SENT', 'ACCEPTED', 'REJECTED'],
  SHORTLISTED: ['NEGOTIATION', 'OFFER_SENT', 'ACCEPTED', 'REJECTED'],
  NEGOTIATION: ['OFFER_SENT', 'ACCEPTED', 'REJECTED'],
  OFFER_SENT: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

async function hydrateApplications(
  docs: CampaignApplicationDocument[],
): Promise<CampaignApplicationItem[]> {
  if (docs.length === 0) return [];
  const creatorIds = Array.from(new Set(docs.map((d) => d.creatorUserId.toString())));
  const campaignIds = Array.from(new Set(docs.map((d) => d.campaignId.toString())));

  const [users, creatorProfiles, campaigns] = await Promise.all([
    UserModel.find({ _id: { $in: creatorIds } }).select('fullName isVerified').lean(),
    CreatorProfileModel.find({ userId: { $in: creatorIds } }).lean(),
    SponsorshipCampaignModel.find({ _id: { $in: campaignIds } }).select('title').lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(creatorProfiles.map((p) => [p.userId.toString(), p]));
  const campMap = new Map(campaigns.map((c) => [c._id.toString(), c]));

  return docs.map((d) => {
    const cid = d.creatorUserId.toString();
    const u = userMap.get(cid);
    const p = profileMap.get(cid);
    const camp = campMap.get(d.campaignId.toString());
    return {
      id: d._id.toString(),
      campaignId: d.campaignId.toString(),
      campaignTitle: camp?.title ?? 'Campaign',
      creatorUserId: cid,
      creatorName: p?.displayName ?? u?.fullName ?? 'Creator',
      creatorUsername: p?.username ?? cid.slice(-8),
      creatorIsVerified: Boolean(p?.isVerified || u?.isVerified),
      creatorFollowers: p?.verifiedMetrics?.verifiedFollowers ?? p?.selfReportedTotalFollowers ?? 0,
      creatorEngagementRate:
        p?.verifiedMetrics?.verifiedEngagementRate ?? p?.selfReportedEngagementRate ?? 0,
      introduction: d.introduction,
      suitabilityReason: d.suitabilityReason,
      proposedPrice: d.proposedPrice,
      currency: d.currency,
      expectedDeliverables: d.expectedDeliverables ?? [],
      portfolioLinks: d.portfolioLinks ?? [],
      previousWorkNotes: d.previousWorkNotes,
      availability: d.availability,
      attachments: d.attachments ?? [],
      status: d.status,
      brandNotes: d.brandNotes,
      rejectionReason: d.rejectionReason,
      requestedInfoMessage: d.requestedInfoMessage,
      statusHistory: (d.statusHistory ?? []).map((h) => ({
        status: h.status,
        note: h.note,
        changedBy: h.changedBy.toString(),
        changedAt: h.changedAt.toISOString(),
      })),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

async function hydrateInvitations(
  docs: CampaignInvitationDocument[],
): Promise<CampaignInvitationItem[]> {
  if (docs.length === 0) return [];
  const campaignIds = Array.from(new Set(docs.map((d) => d.campaignId.toString())));
  const userIds = Array.from(
    new Set(docs.flatMap((d) => [d.brandUserId.toString(), d.creatorUserId.toString()])),
  );
  const [campaigns, users, brands] = await Promise.all([
    SponsorshipCampaignModel.find({ _id: { $in: campaignIds } }).select('title').lean(),
    UserModel.find({ _id: { $in: userIds } }).select('fullName businessName').lean(),
    BrandProfileModel.find({ userId: { $in: userIds } }).select('userId companyName').lean(),
  ]);
  const campMap = new Map(campaigns.map((c) => [c._id.toString(), c]));
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const brandMap = new Map(brands.map((b) => [b.userId.toString(), b]));

  return docs.map((d) => {
    const buid = d.brandUserId.toString();
    const cuid = d.creatorUserId.toString();
    return {
      id: d._id.toString(),
      campaignId: d.campaignId.toString(),
      campaignTitle: campMap.get(d.campaignId.toString())?.title ?? 'Campaign',
      brandUserId: buid,
      brandName:
        brandMap.get(buid)?.companyName ??
        userMap.get(buid)?.businessName ??
        userMap.get(buid)?.fullName ??
        'Brand',
      creatorUserId: cuid,
      creatorName: userMap.get(cuid)?.fullName ?? 'Creator',
      message: d.message,
      proposedCompensation: d.proposedCompensation,
      currency: d.currency,
      status: d.status,
      respondedAt: d.respondedAt?.toISOString(),
      createdAt: d.createdAt.toISOString(),
    };
  });
}

function toNegotiationDTO(doc: CampaignNegotiationDocument): CampaignNegotiationItem {
  return {
    id: doc._id.toString(),
    campaignId: doc.campaignId.toString(),
    applicationId: doc.applicationId.toString(),
    brandUserId: doc.brandUserId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    currentProposedPrice: doc.currentProposedPrice,
    currency: doc.currency,
    currentDeliverables: doc.currentDeliverables ?? [],
    currentDeadline: doc.currentDeadline?.toISOString(),
    status: doc.status,
    brandAcceptedTerms: doc.brandAcceptedTerms,
    creatorAcceptedTerms: doc.creatorAcceptedTerms,
    brandAcceptedAt: doc.brandAcceptedAt?.toISOString(),
    creatorAcceptedAt: doc.creatorAcceptedAt?.toISOString(),
    revisions: (doc.revisions ?? []).map((r) => ({
      id: r._id.toString(),
      actorUserId: r.actorUserId.toString(),
      actorName: r.actorName,
      actorRole: r.actorRole,
      message: r.message,
      proposedPrice: r.proposedPrice,
      proposedDeliverables: r.proposedDeliverables,
      proposedDeadline: r.proposedDeadline?.toISOString(),
      isCounteroffer: r.isCounteroffer,
      createdAt: r.createdAt.toISOString(),
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toAgreementDTO(doc: CampaignAgreementDocument): CampaignAgreementItem {
  return {
    id: doc._id.toString(),
    campaignId: doc.campaignId.toString(),
    negotiationId: doc.negotiationId.toString(),
    brandUserId: doc.brandUserId.toString(),
    brandCompanyName: doc.brandCompanyName,
    creatorUserId: doc.creatorUserId.toString(),
    creatorDisplayName: doc.creatorDisplayName,
    agreementVersion: doc.agreementVersion ?? 1,
    finalCompensation: doc.finalCompensation,
    currency: doc.currency,
    compensationType: doc.compensationType,
    deliverables: doc.deliverables ?? [],
    startDate: doc.startDate?.toISOString(),
    endDate: doc.endDate?.toISOString(),
    contentRequirements: doc.contentRequirements,
    ownershipAndUsageRights: doc.ownershipAndUsageRights,
    approvalRequirements: doc.approvalRequirements,
    cancellationTerms: doc.cancellationTerms,
    disclaimerNote: doc.disclaimerNote,
    brandAcceptedAt: doc.brandAcceptedAt.toISOString(),
    creatorAcceptedAt: doc.creatorAcceptedAt?.toISOString(),
    isFullyAccepted: Boolean(doc.brandAcceptedAt && doc.creatorAcceptedAt),
    createdAt: doc.createdAt.toISOString(),
  };
}

async function provisionCollaborationAndPayment(params: {
  campaignId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  agreementId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  agreedCompensation: number;
  currency: string;
  deliverables: string[];
  platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'X' | 'OTHER';
  dueDate?: Date;
}) {
  const existing = await CampaignCollaborationModel.findOne({
    campaignId: params.campaignId,
    creatorUserId: params.creatorUserId,
  });
  if (existing) return existing;

  const config = await getOrCreateSponsorshipConfig();
  const agreedAmountPaise = Math.max(0, Math.round(params.agreedCompensation * 100));
  const platformCommissionPaise = Math.round(
    (agreedAmountPaise * Math.round(config.platformCommissionPercent * 100)) / 10000,
  );
  const netCreatorAmountPaise = Math.max(0, agreedAmountPaise - platformCommissionPaise);
  const commissionAmount = platformCommissionPaise / 100;
  const netCreatorAmount = netCreatorAmountPaise / 100;

  const collab = await CampaignCollaborationModel.create({
    campaignId: params.campaignId,
    applicationId: params.applicationId,
    agreementId: params.agreementId,
    brandUserId: params.brandUserId,
    creatorUserId: params.creatorUserId,
    agreedCompensation: params.agreedCompensation,
    currency: params.currency,
    status: 'ACTIVE',
    tasks: [],
    updates: [
      {
        authorUserId: params.brandUserId,
        authorName: 'VYONEX Marketplace',
        content: 'Collaboration workspace initialized upon agreement acceptance.',
      },
    ],
  });

  if (params.deliverables.length > 0) {
    await CampaignDeliverableModel.insertMany(
      params.deliverables.map((title) => ({
        collaborationId: collab._id,
        campaignId: params.campaignId,
        title,
        format: 'Campaign Deliverable',
        platform: params.platform,
        assignedToUserId: params.creatorUserId,
        dueDate: params.dueDate,
        status: 'PENDING',
      })),
    );
  }

  await CampaignPaymentModel.create({
    campaignId: params.campaignId,
    collaborationId: collab._id,
    brandUserId: params.brandUserId,
    creatorUserId: params.creatorUserId,
    agreedAmount: params.agreedCompensation,
    platformCommissionAmount: commissionAmount,
    netCreatorAmount,
    agreedAmountPaise,
    platformCommissionPaise,
    netCreatorAmountPaise,
    currency: params.currency,
    status: 'NOT_INITIATED',
    paymentProvider: 'NONE',
    verificationSource: 'UNVERIFIED',
    history: [
      {
        status: 'NOT_INITIATED',
        note: 'Initial campaign payment ledger record created from collaboration agreement.',
        actorUserId: params.brandUserId,
        verificationSource: 'UNVERIFIED',
      },
    ],
  });

  await SponsorshipCampaignModel.updateOne(
    { _id: params.campaignId },
    { $inc: { acceptedCreatorsCount: 1 } },
  );

  return collab;
}

export const campaignApplicationService = {
  async submitApplication(
    campaignId: string,
    creatorUserId: string,
    input: {
      introduction: string;
      suitabilityReason: string;
      proposedPrice: number;
      currency: string;
      expectedDeliverables: string[];
      portfolioLinks: string[];
      previousWorkNotes?: string;
      availability: string;
      attachments?: Array<{ id?: string; name: string; url: string; mimeType: string; sizeBytes: number }>;
    },
  ): Promise<CampaignApplicationItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (!['APPROVED', 'ACTIVE'].includes(campaign.status)) {
      throw new ForbiddenError(
        'Applications are open only on approved or active campaigns',
        'CAMPAIGN_NOT_OPEN',
      );
    }
    if (campaign.brandUserId.toString() === creatorUserId) {
      throw new BadRequestError('You cannot apply to your own campaign', 'SELF_APPLICATION');
    }

    const dup = await CampaignApplicationModel.findOne({
      campaignId: campaign._id,
      creatorUserId,
      status: { $in: ACTIVE_APP_STATUSES },
    });
    if (dup) {
      throw new ConflictError(
        'You already have an active application for this campaign',
        'DUPLICATE_APPLICATION',
      );
    }

    const doc = await CampaignApplicationModel.create({
      campaignId: campaign._id,
      creatorUserId,
      introduction: input.introduction,
      suitabilityReason: input.suitabilityReason,
      proposedPrice: input.proposedPrice,
      currency: input.currency || campaign.currency,
      expectedDeliverables: input.expectedDeliverables,
      portfolioLinks: input.portfolioLinks,
      previousWorkNotes: input.previousWorkNotes,
      availability: input.availability,
      attachments: (input.attachments ?? []).map((a) => ({
        id: a.id ?? new mongoose.Types.ObjectId().toString(),
        name: a.name,
        url: a.url,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes ?? 0,
      })),
      status: 'SUBMITTED',
      statusHistory: [
        {
          status: 'SUBMITTED',
          note: 'Initial campaign application submitted',
          changedBy: new mongoose.Types.ObjectId(creatorUserId),
          changedAt: new Date(),
        },
      ],
    });

    await SponsorshipCampaignModel.updateOne(
      { _id: campaign._id },
      { $inc: { applicantsCount: 1 } },
    );

    const creator = await UserModel.findById(creatorUserId).select('fullName').lean();
    await notificationService.notify({
      recipientId: campaign.brandUserId.toString(),
      actorId: creatorUserId,
      actorName: creator?.fullName,
      type: 'CAMPAIGN_APPLICATION_RECEIVED',
      title: 'New Sponsorship Application',
      message: `${creator?.fullName ?? 'A creator'} applied to "${campaign.title}".`,
      entityType: 'CAMPAIGN_APPLICATION',
      entityId: doc._id.toString(),
    });

    const [hydrated] = await hydrateApplications([doc]);
    return hydrated;
  },

  async listCampaignApplications(
    campaignId: string,
    brandUserId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<CampaignApplicationItem>> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId).lean();
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (campaign.brandUserId.toString() !== brandUserId) {
      throw new ForbiddenError('Only the campaign brand owner can inspect applicants', 'FORBIDDEN');
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CampaignApplicationModel.find({ campaignId: campaign._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      CampaignApplicationModel.countDocuments({ campaignId: campaign._id }),
    ]);

    return {
      items: await hydrateApplications(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listMyApplications(
    creatorUserId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<CampaignApplicationItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CampaignApplicationModel.find({ creatorUserId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      CampaignApplicationModel.countDocuments({ creatorUserId }),
    ]);
    return {
      items: await hydrateApplications(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async withdrawMyApplication(
    applicationId: string,
    creatorUserId: string,
  ): Promise<CampaignApplicationItem> {
    const doc = await CampaignApplicationModel.findById(applicationId);
    if (!doc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');
    if (doc.creatorUserId.toString() !== creatorUserId) {
      throw new ForbiddenError('You can only withdraw your own application', 'FORBIDDEN');
    }
    if (['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(doc.status)) {
      throw new BadRequestError('Application can no longer be withdrawn', 'INVALID_TRANSITION');
    }

    doc.status = 'WITHDRAWN';
    doc.statusHistory.push({
      status: 'WITHDRAWN',
      note: 'Withdrawn by creator',
      changedBy: new mongoose.Types.ObjectId(creatorUserId),
      changedAt: new Date(),
    });
    await doc.save();

    const [hydrated] = await hydrateApplications([doc]);
    return hydrated;
  },

  async updateApplicationStatus(
    applicationId: string,
    brandUserId: string,
    input: {
      status: CampaignApplicationStatus;
      brandNotes?: string;
      rejectionReason?: string;
      requestedInfoMessage?: string;
    },
  ): Promise<CampaignApplicationItem> {
    const appDoc = await CampaignApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');
    const campaign = await SponsorshipCampaignModel.findById(appDoc.campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

    if (campaign.brandUserId.toString() !== brandUserId) {
      throw new ForbiddenError('Only the campaign owner can manage application statuses', 'FORBIDDEN');
    }

    const allowed = BRAND_TRANSITIONS[appDoc.status] ?? [];
    if (input.status !== appDoc.status && !allowed.includes(input.status)) {
      throw new BadRequestError(
        `Invalid status transition from ${appDoc.status} to ${input.status}`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    // DEF-S5-03: Direct sponsor acceptance MUST NOT skip creator explicit agreement confirmation
    if (input.status === 'ACCEPTED') {
      const existingNeg = await CampaignNegotiationModel.findOne({ applicationId: appDoc._id });
      const existingAg = existingNeg
        ? await CampaignAgreementModel.findOne({ negotiationId: existingNeg._id })
        : null;
      if (!existingNeg?.creatorAcceptedTerms || !existingAg?.creatorAcceptedAt) {
        throw new BadRequestError(
          'Explicit creator agreement acceptance is required before finalizing ACCEPTED status. Send an offer (OFFER_SENT) or complete negotiation.',
          'CREATOR_ACCEPTANCE_REQUIRED',
        );
      }
    }

    appDoc.status = input.status;
    if (input.brandNotes !== undefined) appDoc.brandNotes = input.brandNotes;
    if (input.rejectionReason !== undefined) appDoc.rejectionReason = input.rejectionReason;
    if (input.requestedInfoMessage !== undefined) {
      appDoc.requestedInfoMessage = input.requestedInfoMessage;
    }

    appDoc.statusHistory.push({
      status: input.status,
      note: input.requestedInfoMessage ?? input.rejectionReason ?? input.brandNotes,
      changedBy: new mongoose.Types.ObjectId(brandUserId),
      changedAt: new Date(),
    });
    await appDoc.save();

    if (input.status === 'NEGOTIATION' || input.status === 'OFFER_SENT') {
      const now = new Date();
      let neg = await CampaignNegotiationModel.findOne({ applicationId: appDoc._id });
      if (!neg) {
        neg = await CampaignNegotiationModel.create({
          campaignId: campaign._id,
          applicationId: appDoc._id,
          brandUserId: campaign.brandUserId,
          creatorUserId: appDoc.creatorUserId,
          currentProposedPrice: appDoc.proposedPrice,
          currency: appDoc.currency,
          currentDeliverables: appDoc.expectedDeliverables,
          currentDeadline: campaign.endDate,
          status: 'OPEN',
          brandAcceptedTerms: input.status === 'OFFER_SENT',
          creatorAcceptedTerms: false,
          brandAcceptedAt: input.status === 'OFFER_SENT' ? now : undefined,
          revisions: [],
        });
      } else if (input.status === 'OFFER_SENT' && neg.status === 'OPEN') {
        neg.brandAcceptedTerms = true;
        neg.brandAcceptedAt = neg.brandAcceptedAt ?? now;
        await neg.save();
      }

      if (input.status === 'OFFER_SENT') {
        const [brandProfile, brandUser, creatorUser, creatorProfile] = await Promise.all([
          BrandProfileModel.findOne({ userId: campaign.brandUserId }).lean(),
          UserModel.findById(campaign.brandUserId).select('fullName businessName').lean(),
          UserModel.findById(appDoc.creatorUserId).select('fullName').lean(),
          CreatorProfileModel.findOne({ userId: appDoc.creatorUserId }).lean(),
        ]);

        const existingAg = await CampaignAgreementModel.findOne({ negotiationId: neg._id });
        if (!existingAg) {
          await CampaignAgreementModel.create({
            campaignId: campaign._id,
            negotiationId: neg._id,
            brandUserId: campaign.brandUserId,
            brandCompanyName:
              brandProfile?.companyName ?? brandUser?.businessName ?? brandUser?.fullName ?? 'Brand Sponsor',
            creatorUserId: appDoc.creatorUserId,
            creatorDisplayName:
              creatorProfile?.displayName ?? creatorUser?.fullName ?? 'Creator',
            agreementVersion: 1,
            finalCompensation: neg.currentProposedPrice,
            currency: neg.currency,
            compensationType: campaign.compensationType,
            deliverables: neg.currentDeliverables,
            startDate: campaign.startDate,
            endDate: neg.currentDeadline ?? campaign.endDate,
            contentRequirements: campaign.guidelines,
            ownershipAndUsageRights: campaign.ownershipAndUsageRights,
            brandAcceptedAt: now,
          });
        }
      }
    }

    await notificationService.notify({
      recipientId: appDoc.creatorUserId.toString(),
      actorId: brandUserId,
      type: 'CAMPAIGN_APPLICATION_STATUS',
      title: input.status === 'OFFER_SENT' ? 'Formal Sponsorship Offer Received' : `Application Update: ${input.status}`,
      message:
        input.status === 'OFFER_SENT'
          ? `Sponsor extended a formal offer on "${campaign.title}". Review and explicitly accept the agreement to begin.`
          : `Your application for "${campaign.title}" is now ${input.status}.`,
      entityType: 'CAMPAIGN_APPLICATION',
      entityId: appDoc._id.toString(),
    });

    const [hydrated] = await hydrateApplications([appDoc]);
    return hydrated;
  },

  async respondToDirectOffer(
    applicationId: string,
    creatorUserId: string,
    accept: boolean,
    note?: string,
  ): Promise<{
    application: CampaignApplicationItem;
    agreement?: CampaignAgreementItem;
    collaborationId?: string;
  }> {
    const appDoc = await CampaignApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');
    if (appDoc.creatorUserId.toString() !== creatorUserId) {
      throw new ForbiddenError('Only the applicant creator can respond to this offer', 'FORBIDDEN');
    }
    if (!['OFFER_SENT', 'NEGOTIATION'].includes(appDoc.status)) {
      throw new BadRequestError(
        'No pending sponsorship offer found to accept or decline',
        'INVALID_OFFER_STATE',
      );
    }

    const neg = await CampaignNegotiationModel.findOne({ applicationId: appDoc._id });
    if (!neg || !neg.brandAcceptedTerms) {
      throw new BadRequestError(
        'Brand sponsor has not finalized or accepted offer terms yet',
        'BRAND_TERMS_NOT_FINALIZED',
      );
    }

    const campaign = await SponsorshipCampaignModel.findById(appDoc.campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

    const now = new Date();
    if (!accept) {
      neg.status = 'DECLINED';
      await neg.save();
      appDoc.status = 'REJECTED';
      appDoc.rejectionReason = note || 'Creator declined sponsorship offer';
      appDoc.statusHistory.push({
        status: 'REJECTED',
        note: appDoc.rejectionReason,
        changedBy: new mongoose.Types.ObjectId(creatorUserId),
        changedAt: now,
      });
      await appDoc.save();
      const [hydrated] = await hydrateApplications([appDoc]);
      return { application: hydrated };
    }

    neg.creatorAcceptedTerms = true;
    neg.creatorAcceptedAt = now;
    neg.status = 'AGREED';
    await neg.save();

    const [brandProfile, brandUser, creatorUser, creatorProfile] = await Promise.all([
      BrandProfileModel.findOne({ userId: campaign.brandUserId }).lean(),
      UserModel.findById(campaign.brandUserId).select('fullName businessName').lean(),
      UserModel.findById(creatorUserId).select('fullName').lean(),
      CreatorProfileModel.findOne({ userId: creatorUserId }).lean(),
    ]);

    let agreement = await CampaignAgreementModel.findOne({ negotiationId: neg._id });
    if (!agreement) {
      agreement = await CampaignAgreementModel.create({
        campaignId: campaign._id,
        negotiationId: neg._id,
        brandUserId: campaign.brandUserId,
        brandCompanyName:
          brandProfile?.companyName ?? brandUser?.businessName ?? brandUser?.fullName ?? 'Brand',
        creatorUserId: appDoc.creatorUserId,
        creatorDisplayName: creatorProfile?.displayName ?? creatorUser?.fullName ?? 'Creator',
        agreementVersion: 1,
        finalCompensation: neg.currentProposedPrice,
        currency: neg.currency,
        compensationType: campaign.compensationType,
        deliverables: neg.currentDeliverables,
        startDate: campaign.startDate,
        endDate: neg.currentDeadline ?? campaign.endDate,
        contentRequirements: campaign.guidelines,
        ownershipAndUsageRights: campaign.ownershipAndUsageRights,
        brandAcceptedAt: neg.brandAcceptedAt ?? now,
        creatorAcceptedAt: now,
      });
    } else {
      agreement.agreementVersion = agreement.agreementVersion ?? 1;
      agreement.finalCompensation = neg.currentProposedPrice;
      agreement.deliverables = neg.currentDeliverables;
      agreement.creatorAcceptedAt = now;
      await agreement.save();
    }

    appDoc.status = 'ACCEPTED';
    appDoc.statusHistory.push({
      status: 'ACCEPTED',
      note: note || 'Creator explicitly accepted campaign agreement',
      changedBy: new mongoose.Types.ObjectId(creatorUserId),
      changedAt: now,
    });
    await appDoc.save();

    const collab = await provisionCollaborationAndPayment({
      campaignId: campaign._id,
      applicationId: appDoc._id,
      agreementId: agreement._id,
      brandUserId: campaign.brandUserId,
      creatorUserId: appDoc.creatorUserId,
      agreedCompensation: agreement.finalCompensation,
      currency: agreement.currency,
      deliverables: agreement.deliverables,
      platform: campaign.platformRequirements[0] ?? 'YOUTUBE',
      dueDate: agreement.endDate,
    });

    await notificationService.notify({
      recipientId: campaign.brandUserId.toString(),
      actorId: creatorUserId,
      type: 'CAMPAIGN_AGREEMENT_ACCEPTED',
      title: 'Creator Accepted Sponsorship Agreement',
      message: `${creatorProfile?.displayName ?? 'Creator'} accepted your offer for "${campaign.title}".`,
      entityType: 'CAMPAIGN',
      entityId: campaign._id.toString(),
    });

    const [hydrated] = await hydrateApplications([appDoc]);
    return {
      application: hydrated,
      agreement: toAgreementDTO(agreement),
      collaborationId: collab._id.toString(),
    };
  },

  async sendInvitation(
    campaignId: string,
    brandUserId: string,
    input: { creatorUserId: string; message?: string; proposedCompensation?: number; currency?: string },
  ): Promise<CampaignInvitationItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (campaign.brandUserId.toString() !== brandUserId) {
      throw new ForbiddenError('Only the campaign owner can invite creators', 'FORBIDDEN');
    }
    if (input.creatorUserId === brandUserId) {
      throw new BadRequestError('Cannot invite yourself', 'INVALID_INVITEE');
    }

    const existing = await CampaignInvitationModel.findOne({
      campaignId: campaign._id,
      creatorUserId: input.creatorUserId,
      status: 'PENDING',
    });
    if (existing) {
      throw new ConflictError('A pending invitation already exists for this creator', 'INVITATION_EXISTS');
    }

    const inv = await CampaignInvitationModel.create({
      campaignId: campaign._id,
      brandUserId,
      creatorUserId: input.creatorUserId,
      message: input.message,
      proposedCompensation: input.proposedCompensation ?? campaign.budgetAmount,
      currency: input.currency ?? campaign.currency,
      status: 'PENDING',
    });

    await notificationService.notify({
      recipientId: input.creatorUserId,
      actorId: brandUserId,
      type: 'CAMPAIGN_INVITATION_RECEIVED',
      title: 'Campaign Invitation Received',
      message: `You have been invited to collaborate on "${campaign.title}".`,
      entityType: 'CAMPAIGN',
      entityId: campaign._id.toString(),
    });

    const [hydrated] = await hydrateInvitations([inv]);
    return hydrated;
  },

  async listMyInvitations(creatorUserId: string): Promise<CampaignInvitationItem[]> {
    const docs = await CampaignInvitationModel.find({ creatorUserId }).sort({ createdAt: -1 });
    return hydrateInvitations(docs);
  },

  async respondInvitation(
    invitationId: string,
    creatorUserId: string,
    accept: boolean,
  ): Promise<{ invitation: CampaignInvitationItem; negotiation?: CampaignNegotiationItem }> {
    const inv = await CampaignInvitationModel.findById(invitationId);
    if (!inv) throw new NotFoundError('Invitation not found', 'INVITATION_NOT_FOUND');
    if (inv.creatorUserId.toString() !== creatorUserId) {
      throw new ForbiddenError('Only the invited creator can respond', 'FORBIDDEN');
    }
    if (inv.status !== 'PENDING') {
      throw new BadRequestError('Invitation already responded to', 'INVALID_INVITATION_STATE');
    }

    inv.status = accept ? 'ACCEPTED' : 'DECLINED';
    inv.respondedAt = new Date();
    await inv.save();

    let negotiation: CampaignNegotiationItem | undefined;
    if (accept) {
      const campaign = await SponsorshipCampaignModel.findById(inv.campaignId);
      if (campaign) {
        let appDoc = await CampaignApplicationModel.findOne({
          campaignId: campaign._id,
          creatorUserId,
          status: { $in: ACTIVE_APP_STATUSES },
        });
        if (!appDoc) {
          appDoc = await CampaignApplicationModel.create({
            campaignId: campaign._id,
            creatorUserId,
            introduction: 'Accepted direct brand invitation to collaborate.',
            suitabilityReason: 'Directly invited by campaign brand sponsor.',
            proposedPrice: inv.proposedCompensation ?? campaign.budgetAmount,
            currency: inv.currency,
            expectedDeliverables: campaign.deliverablesSummary,
            portfolioLinks: [],
            availability: 'Immediate',
            attachments: [],
            status: 'NEGOTIATION',
            statusHistory: [
              {
                status: 'NEGOTIATION',
                note: 'Created from accepted brand invitation',
                changedBy: new mongoose.Types.ObjectId(creatorUserId),
                changedAt: new Date(),
              },
            ],
          });
        }
        const neg = await CampaignNegotiationModel.findOneAndUpdate(
          { applicationId: appDoc._id },
          {
            $setOnInsert: {
              campaignId: campaign._id,
              applicationId: appDoc._id,
              brandUserId: campaign.brandUserId,
              creatorUserId,
              currentProposedPrice: appDoc.proposedPrice,
              currency: appDoc.currency,
              currentDeliverables: appDoc.expectedDeliverables,
              currentDeadline: campaign.endDate,
              status: 'OPEN',
            },
          },
          { upsert: true, new: true },
        );
        negotiation = toNegotiationDTO(neg);
      }
    }

    const [hydratedInv] = await hydrateInvitations([inv]);
    return { invitation: hydratedInv, negotiation };
  },

  async getOrStartNegotiation(
    applicationId: string,
    userId: string,
  ): Promise<{ negotiation: CampaignNegotiationItem; agreement?: CampaignAgreementItem }> {
    const appDoc = await CampaignApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');
    const campaign = await SponsorshipCampaignModel.findById(appDoc.campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

    const isBrand = campaign.brandUserId.toString() === userId;
    const isCreator = appDoc.creatorUserId.toString() === userId;
    if (!isBrand && !isCreator) {
      throw new ForbiddenError('Unauthorized to access this negotiation', 'FORBIDDEN');
    }

    let neg = await CampaignNegotiationModel.findOne({ applicationId: appDoc._id });
    if (!neg) {
      neg = await CampaignNegotiationModel.create({
        campaignId: campaign._id,
        applicationId: appDoc._id,
        brandUserId: campaign.brandUserId,
        creatorUserId: appDoc.creatorUserId,
        currentProposedPrice: appDoc.proposedPrice,
        currency: appDoc.currency,
        currentDeliverables: appDoc.expectedDeliverables,
        currentDeadline: campaign.endDate,
        status: 'OPEN',
      });
    }

    const agreementDoc = await CampaignAgreementModel.findOne({ negotiationId: neg._id });
    return {
      negotiation: toNegotiationDTO(neg),
      agreement: agreementDoc ? toAgreementDTO(agreementDoc) : undefined,
    };
  },

  async postNegotiationRevision(
    negotiationId: string,
    userId: string,
    input: {
      message: string;
      proposedPrice?: number;
      proposedDeliverables?: string[];
      proposedDeadline?: string;
      isCounteroffer: boolean;
    },
  ): Promise<CampaignNegotiationItem> {
    const neg = await CampaignNegotiationModel.findById(negotiationId);
    if (!neg) throw new NotFoundError('Negotiation not found', 'NEGOTIATION_NOT_FOUND');
    if (neg.status !== 'OPEN') {
      throw new BadRequestError('Negotiation is already finalized', 'NEGOTIATION_CLOSED');
    }

    const isBrand = neg.brandUserId.toString() === userId;
    const isCreator = neg.creatorUserId.toString() === userId;
    if (!isBrand && !isCreator) {
      throw new ForbiddenError('Unauthorized negotiation participant', 'FORBIDDEN');
    }

    const actor = await UserModel.findById(userId).select('fullName').lean();

    if (input.isCounteroffer) {
      if (input.proposedPrice !== undefined) neg.currentProposedPrice = input.proposedPrice;
      if (input.proposedDeliverables?.length) neg.currentDeliverables = input.proposedDeliverables;
      if (input.proposedDeadline) neg.currentDeadline = new Date(input.proposedDeadline);
      // Terms changed -> require both sides to accept updated terms
      neg.brandAcceptedTerms = false;
      neg.creatorAcceptedTerms = false;
      neg.brandAcceptedAt = undefined;
      neg.creatorAcceptedAt = undefined;
    }

    neg.revisions.push({
      _id: new mongoose.Types.ObjectId(),
      actorUserId: new mongoose.Types.ObjectId(userId),
      actorName: actor?.fullName ?? (isBrand ? 'Brand' : 'Creator'),
      actorRole: isBrand ? 'BRAND' : 'CREATOR',
      message: input.message,
      proposedPrice: input.proposedPrice,
      proposedDeliverables: input.proposedDeliverables,
      proposedDeadline: input.proposedDeadline ? new Date(input.proposedDeadline) : undefined,
      isCounteroffer: input.isCounteroffer,
      createdAt: new Date(),
    });
    await neg.save();

    await CampaignApplicationModel.updateOne(
      { _id: neg.applicationId, status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'] } },
      { $set: { status: 'NEGOTIATION' } },
    );

    const recipientId = isBrand ? neg.creatorUserId.toString() : neg.brandUserId.toString();
    await notificationService.notify({
      recipientId,
      actorId: userId,
      actorName: actor?.fullName,
      type: 'CAMPAIGN_NEGOTIATION_UPDATE',
      title: input.isCounteroffer ? 'New Counteroffer Received' : 'New Negotiation Message',
      message: `${actor?.fullName ?? 'Participant'}: ${input.message.slice(0, 120)}`,
      entityType: 'CAMPAIGN_NEGOTIATION',
      entityId: neg._id.toString(),
    });

    return toNegotiationDTO(neg);
  },

  async acceptOrDeclineNegotiationTerms(
    negotiationId: string,
    userId: string,
    input: {
      accept: boolean;
      contentRequirements?: string;
      approvalRequirements?: string;
      cancellationTerms?: string;
    },
  ): Promise<{
    negotiation: CampaignNegotiationItem;
    agreement?: CampaignAgreementItem;
    collaborationId?: string;
  }> {
    const neg = await CampaignNegotiationModel.findById(negotiationId);
    if (!neg) throw new NotFoundError('Negotiation not found', 'NEGOTIATION_NOT_FOUND');

    const isBrand = neg.brandUserId.toString() === userId;
    const isCreator = neg.creatorUserId.toString() === userId;
    if (!isBrand && !isCreator) {
      throw new ForbiddenError('Unauthorized negotiation participant', 'FORBIDDEN');
    }
    if (neg.status === 'DECLINED') {
      throw new BadRequestError('Negotiation has been declined', 'NEGOTIATION_DECLINED');
    }

    if (!input.accept) {
      neg.status = 'DECLINED';
      await neg.save();
      await CampaignApplicationModel.updateOne(
        { _id: neg.applicationId },
        { $set: { status: 'REJECTED', rejectionReason: 'Negotiation terms declined' } },
      );
      return { negotiation: toNegotiationDTO(neg) };
    }

    const now = new Date();
    if (isBrand) {
      neg.brandAcceptedTerms = true;
      neg.brandAcceptedAt = now;
    } else {
      neg.creatorAcceptedTerms = true;
      neg.creatorAcceptedAt = now;
    }

    let agreementItem: CampaignAgreementItem | undefined;
    let collaborationId: string | undefined;

    if (neg.brandAcceptedTerms && neg.creatorAcceptedTerms && neg.status !== 'AGREED') {
      neg.status = 'AGREED';
      const campaign = await SponsorshipCampaignModel.findById(neg.campaignId);
      if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

      const [brandUser, brandProfile, creatorUser, creatorProfile] = await Promise.all([
        UserModel.findById(neg.brandUserId).select('fullName businessName').lean(),
        BrandProfileModel.findOne({ userId: neg.brandUserId }).lean(),
        UserModel.findById(neg.creatorUserId).select('fullName').lean(),
        CreatorProfileModel.findOne({ userId: neg.creatorUserId }).lean(),
      ]);

      const agreement = await CampaignAgreementModel.create({
        campaignId: neg.campaignId,
        negotiationId: neg._id,
        brandUserId: neg.brandUserId,
        brandCompanyName:
          brandProfile?.companyName ?? brandUser?.businessName ?? brandUser?.fullName ?? 'Brand',
        creatorUserId: neg.creatorUserId,
        creatorDisplayName: creatorProfile?.displayName ?? creatorUser?.fullName ?? 'Creator',
        agreementVersion: 1,
        finalCompensation: neg.currentProposedPrice,
        currency: neg.currency,
        compensationType: campaign.compensationType,
        deliverables: neg.currentDeliverables,
        startDate: campaign.startDate,
        endDate: neg.currentDeadline ?? campaign.endDate,
        contentRequirements: input.contentRequirements ?? campaign.guidelines,
        ownershipAndUsageRights: campaign.ownershipAndUsageRights,
        approvalRequirements:
          input.approvalRequirements ??
          'All deliverables must be submitted and approved inside the collaboration workspace.',
        cancellationTerms:
          input.cancellationTerms ??
          'Either party may raise a platform dispute for Super Admin mediation before completion.',
        brandAcceptedAt: neg.brandAcceptedAt ?? now,
        creatorAcceptedAt: neg.creatorAcceptedAt ?? now,
      });

      await CampaignApplicationModel.updateOne(
        { _id: neg.applicationId },
        { $set: { status: 'ACCEPTED' } },
      );

      const collab = await provisionCollaborationAndPayment({
        campaignId: neg.campaignId,
        applicationId: neg.applicationId,
        agreementId: agreement._id,
        brandUserId: neg.brandUserId,
        creatorUserId: neg.creatorUserId,
        agreedCompensation: neg.currentProposedPrice,
        currency: neg.currency,
        deliverables: neg.currentDeliverables,
        platform: campaign.platformRequirements[0] ?? 'YOUTUBE',
        dueDate: neg.currentDeadline ?? campaign.endDate,
      });

      agreementItem = toAgreementDTO(agreement);
      collaborationId = collab._id.toString();

      await Promise.all([
        notificationService.notify({
          recipientId: neg.brandUserId.toString(),
          actorId: userId,
          type: 'CAMPAIGN_AGREEMENT_ACCEPTED',
          title: 'Campaign Agreement Confirmed',
          message: `Both parties accepted terms on "${campaign.title}". Workspace is ready.`,
          entityType: 'CAMPAIGN',
          entityId: campaign._id.toString(),
        }),
        notificationService.notify({
          recipientId: neg.creatorUserId.toString(),
          actorId: userId,
          type: 'CAMPAIGN_AGREEMENT_ACCEPTED',
          title: 'Campaign Agreement Confirmed',
          message: `Both parties accepted terms on "${campaign.title}". Workspace is ready.`,
          entityType: 'CAMPAIGN',
          entityId: campaign._id.toString(),
        }),
      ]);
    } else {
      const otherParty = isBrand ? neg.creatorUserId.toString() : neg.brandUserId.toString();
      await notificationService.notify({
        recipientId: otherParty,
        actorId: userId,
        type: 'CAMPAIGN_NEGOTIATION_UPDATE',
        title: 'Terms Accepted by Counterparty',
        message: 'One side accepted the final negotiation terms. Your confirmation is pending.',
        entityType: 'CAMPAIGN_NEGOTIATION',
        entityId: neg._id.toString(),
      });
    }

    await neg.save();
    return {
      negotiation: toNegotiationDTO(neg),
      agreement: agreementItem,
      collaborationId,
    };
  },
};
