import crypto from 'crypto';
import path from 'path';
import mongoose from 'mongoose';
import {
  CampaignAttachment,
  CampaignDiscoverySection,
  CampaignStatus,
  PaginatedResponse,
  SponsorshipCampaignItem,
  SponsorshipPlatformConfigItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { getStorageAdapter } from '../../../common/storage/storage.factory';
import { verifySafeMediaMagicBytes } from '../../../common/utils/fileValidation';
import { UserModel } from '../../users/user.model';
import { VideoModel } from '../../videos/video.model';
import {
  CampaignApplicationModel,
} from '../models/applicationNegotiation.model';
import {
  SponsorshipCampaignDocument,
  SponsorshipCampaignModel,
  SponsorshipPlatformConfigModel,
} from '../models/campaign.model';
import { BrandProfileModel, CreatorProfileModel } from '../models/profiles.model';

const PUBLIC_CAMPAIGN_STATUSES = ['APPROVED', 'ACTIVE', 'COMPLETED'] as const;

const CAMPAIGN_TRANSITIONS: Record<CampaignStatus, CampaignStatus[]> = {
  DRAFT: ['DRAFT', 'PENDING_REVIEW', 'CANCELLED'],
  PENDING_REVIEW: ['PENDING_REVIEW', 'DRAFT', 'CANCELLED'],
  REJECTED: ['REJECTED', 'DRAFT', 'PENDING_REVIEW', 'CANCELLED'],
  APPROVED: ['APPROVED', 'ACTIVE', 'PAUSED', 'CANCELLED'],
  ACTIVE: ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'],
  PAUSED: ['PAUSED', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
  COMPLETED: ['COMPLETED'],
  CANCELLED: ['CANCELLED'],
};

const ALLOWED_ATTACHMENT_EXT = new Set([
  '.pdf',
  '.txt',
  '.doc',
  '.docx',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.mp4',
  '.mov',
  '.webm',
  '.m4v',
]);

function inferExpectedKind(mimetype: string, ext: string): 'image' | 'video' | 'document' {
  if (mimetype.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return 'image';
  }
  if (mimetype.startsWith('video/') || ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)) {
    return 'video';
  }
  return 'document';
}

export async function getOrCreateSponsorshipConfig(): Promise<SponsorshipPlatformConfigItem> {
  const doc = await SponsorshipPlatformConfigModel.findOneAndUpdate(
    { singletonKey: 'GLOBAL' },
    { $setOnInsert: { singletonKey: 'GLOBAL' } },
    { upsert: true, new: true },
  );
  return {
    categories: doc.categories,
    platformCommissionPercent: doc.platformCommissionPercent,
    minCampaignBudgetInr: doc.minCampaignBudgetInr,
    maxCreatorsPerCampaign: doc.maxCreatorsPerCampaign,
    requireBrandVerificationToPublish: doc.requireBrandVerificationToPublish,
    autoFlagSuspiciousClicksPerHour: doc.autoFlagSuspiciousClicksPerHour,
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export async function hydrateCampaigns(
  docs: SponsorshipCampaignDocument[],
  viewerUserId?: string,
): Promise<SponsorshipCampaignItem[]> {
  if (docs.length === 0) return [];
  const brandUserIds = Array.from(new Set(docs.map((d) => d.brandUserId.toString())));
  const campaignIds = docs.map((d) => d._id);

  const [users, brands, myApps] = await Promise.all([
    UserModel.find({ _id: { $in: brandUserIds } }).select('fullName businessName avatarUrl isVerified').lean(),
    BrandProfileModel.find({ userId: { $in: brandUserIds } }).lean(),
    viewerUserId
      ? CampaignApplicationModel.find({
          campaignId: { $in: campaignIds },
          creatorUserId: viewerUserId,
          status: { $ne: 'WITHDRAWN' },
        })
          .select('campaignId')
          .lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const brandMap = new Map(brands.map((b) => [b.userId.toString(), b]));
  const appliedSet = new Set(myApps.map((a) => a.campaignId.toString()));

  return docs.map((doc) => {
    const buid = doc.brandUserId.toString();
    const u = userMap.get(buid);
    const b = brandMap.get(buid);
    return {
      id: doc._id.toString(),
      brandUserId: buid,
      brandProfileId: doc.brandProfileId?.toString() ?? b?._id.toString(),
      brand: {
        userId: buid,
        companyName: b?.companyName ?? u?.businessName ?? u?.fullName ?? 'VYONEX Sponsor',
        logoUrl: b?.logoUrl ?? u?.avatarUrl,
        isVerified: Boolean(b?.isVerified || u?.isVerified),
      },
      title: doc.title,
      description: doc.description,
      category: doc.category,
      industry: doc.industry,
      targetAudience: doc.targetAudience,
      preferredCreatorCategories: doc.preferredCreatorCategories ?? [],
      requiredLanguages: doc.requiredLanguages ?? ['English'],
      targetLocations: doc.targetLocations ?? [],
      workMode: doc.workMode,
      minFollowers: doc.minFollowers,
      maxFollowers: doc.maxFollowers,
      minEngagementRate: doc.minEngagementRate,
      budgetAmount: doc.budgetAmount,
      currency: doc.currency,
      compensationType: doc.compensationType,
      startDate: doc.startDate?.toISOString(),
      applicationDeadline: doc.applicationDeadline?.toISOString(),
      endDate: doc.endDate?.toISOString(),
      deliverablesSummary: doc.deliverablesSummary ?? [],
      creatorsRequired: doc.creatorsRequired,
      acceptedCreatorsCount: doc.acceptedCreatorsCount,
      applicantsCount: doc.applicantsCount,
      contentFormats: doc.contentFormats ?? [],
      platformRequirements: doc.platformRequirements ?? [],
      guidelines: doc.guidelines,
      objectives: doc.objectives ?? [],
      promotedProductOrService: doc.promotedProductOrService,
      promotedVideoId: doc.promotedVideoId?.toString(),
      indiaTargets: doc.indiaTargets,
      ownershipAndUsageRights: doc.ownershipAndUsageRights,
      attachments: doc.attachments ?? [],
      isFeatured: Boolean(doc.isFeatured),
      status: doc.status,
      statusHistory: (doc.statusHistory ?? []).map((h) => ({
        status: h.status,
        note: h.note,
        changedBy: h.changedBy.toString(),
        changedAt: h.changedAt.toISOString(),
      })),
      moderationReason: doc.moderationReason,
      approvedAt: doc.approvedAt?.toISOString(),
      publishedAt: doc.publishedAt?.toISOString(),
      pausedAt: doc.pausedAt?.toISOString(),
      closedAt: doc.closedAt?.toISOString(),
      hasApplied: viewerUserId ? appliedSet.has(doc._id.toString()) : undefined,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

export const campaignService = {
  async createCampaign(
    brandUserId: string,
    input: Record<string, unknown>,
  ): Promise<SponsorshipCampaignItem> {
    const user = await UserModel.findById(brandUserId).lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    if (user.campaignPublishingSuspended) {
      throw new ForbiddenError(
        'Your campaign publishing privileges are currently suspended',
        'CAMPAIGN_PUBLISHING_SUSPENDED',
      );
    }

    const config = await getOrCreateSponsorshipConfig();
    const budgetAmount = Number(input.budgetAmount ?? 0);
    const submitForReview = Boolean(input.submitForReview);

    if (submitForReview && budgetAmount < config.minCampaignBudgetInr && input.compensationType !== 'PRODUCT_EXCHANGE') {
      throw new BadRequestError(
        `Campaign budget must be at least ${config.minCampaignBudgetInr} INR to submit for review`,
        'BUDGET_BELOW_MINIMUM',
      );
    }

    const brandProfile = await BrandProfileModel.findOne({ userId: brandUserId }).lean();
    if (submitForReview && config.requireBrandVerificationToPublish && !brandProfile?.isVerified && !user.isVerified) {
      throw new ForbiddenError(
        'Verified brand profile is required before submitting campaigns',
        'BRAND_VERIFICATION_REQUIRED',
      );
    }

    const creatorsRequired = Math.min(
      Number(input.creatorsRequired ?? 1),
      config.maxCreatorsPerCampaign,
    );

    // Brands can only save DRAFT or submit to PENDING_REVIEW; direct publication without Super Admin approval is blocked.
    const initialStatus: CampaignStatus = submitForReview ? 'PENDING_REVIEW' : 'DRAFT';

    let validatedPromotedVideoId: mongoose.Types.ObjectId | undefined;
    if (input.promotedVideoId) {
      const video = await VideoModel.findById(String(input.promotedVideoId)).select('creatorId status').lean();
      if (!video) {
        throw new NotFoundError('Referenced promoted video was not found', 'PROMOTED_VIDEO_NOT_FOUND');
      }
      if (video.creatorId.toString() !== brandUserId && video.status !== 'APPROVED') {
        throw new ForbiddenError(
          'Promoted video must belong to your account or be an approved public video',
          'FORBIDDEN',
        );
      }
      validatedPromotedVideoId = new mongoose.Types.ObjectId(String(input.promotedVideoId));
    }

    const doc = await SponsorshipCampaignModel.create({
      brandUserId,
      brandProfileId: brandProfile?._id,
      title: input.title,
      description: input.description,
      category: input.category,
      industry: input.industry,
      targetAudience: input.targetAudience,
      preferredCreatorCategories: input.preferredCreatorCategories ?? [],
      requiredLanguages: input.requiredLanguages ?? ['English'],
      targetLocations: input.targetLocations ?? [],
      workMode: input.workMode ?? 'REMOTE',
      minFollowers: input.minFollowers,
      maxFollowers: input.maxFollowers,
      minEngagementRate: input.minEngagementRate,
      budgetAmount,
      currency: input.currency ?? 'INR',
      compensationType: input.compensationType,
      startDate: input.startDate ? new Date(String(input.startDate)) : undefined,
      applicationDeadline: input.applicationDeadline
        ? new Date(String(input.applicationDeadline))
        : undefined,
      endDate: input.endDate ? new Date(String(input.endDate)) : undefined,
      deliverablesSummary: input.deliverablesSummary ?? [],
      creatorsRequired,
      contentFormats: input.contentFormats ?? [],
      platformRequirements: input.platformRequirements ?? [],
      guidelines: input.guidelines,
      objectives: input.objectives ?? [],
      promotedProductOrService: input.promotedProductOrService,
      promotedVideoId: validatedPromotedVideoId,
      indiaTargets: input.indiaTargets,
      ownershipAndUsageRights: input.ownershipAndUsageRights,
      attachments: Array.isArray(input.attachments)
        ? (input.attachments as Array<Record<string, unknown>>).map((a) => ({
            id: String(a.id ?? crypto.randomUUID()),
            name: String(a.name),
            url: String(a.url),
            mimeType: String(a.mimeType),
            sizeBytes: Number(a.sizeBytes ?? 0),
          }))
        : [],
      status: initialStatus,
      statusHistory: [
        {
          status: initialStatus,
          note: submitForReview ? 'Submitted for Super Admin approval' : 'Campaign draft created',
          changedBy: new mongoose.Types.ObjectId(brandUserId),
          changedAt: new Date(),
        },
      ],
    });

    const [hydrated] = await hydrateCampaigns([doc], brandUserId);
    return hydrated;
  },

  async uploadCampaignAttachment(
    campaignId: string,
    userId: string,
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
  ): Promise<CampaignAttachment> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (campaign.brandUserId.toString() !== userId) {
      throw new ForbiddenError('Only the campaign owner can upload attachments', 'FORBIDDEN');
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_ATTACHMENT_EXT.has(ext)) {
      throw new BadRequestError(
        `Unsupported file extension "${ext || 'none'}" for campaign attachments`,
        'UNSUPPORTED_EXTENSION',
      );
    }
    const expectedKind = inferExpectedKind(file.mimetype, ext);
    verifySafeMediaMagicBytes(file.buffer, expectedKind);

    const storage = getStorageAdapter();
    const stored = await storage.saveFile({
      folder: 'campaigns',
      originalName: file.originalname || 'attachment.bin',
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    const attachment: CampaignAttachment = {
      id: crypto.randomUUID(),
      name: file.originalname,
      url: stored.url,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    };

    campaign.attachments.push(attachment);
    await campaign.save();
    return attachment;
  },

  async updateCampaign(
    campaignId: string,
    brandUserId: string,
    input: Record<string, unknown>,
  ): Promise<SponsorshipCampaignItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (campaign.brandUserId.toString() !== brandUserId) {
      throw new ForbiddenError('Only the campaign owner can update this campaign', 'FORBIDDEN');
    }

    if (['COMPLETED', 'CANCELLED'].includes(campaign.status)) {
      throw new BadRequestError(
        `Closed or cancelled campaigns (${campaign.status}) cannot be modified`,
        'CAMPAIGN_CLOSED',
      );
    }

    const config = await getOrCreateSponsorshipConfig();
    const effectiveBudget =
      input.budgetAmount !== undefined ? Number(input.budgetAmount) : campaign.budgetAmount;
    const effectiveCompType =
      (input.compensationType as string | undefined) ?? campaign.compensationType;

    const requestedStatus = input.status as CampaignStatus | undefined;
    if (requestedStatus) {
      // DEF-S5-01: Prevent bypassing Super Admin moderation or invalid transitions!
      if (requestedStatus === 'APPROVED') {
        throw new ForbiddenError(
          'Campaign approval requires Super Admin review',
          'APPROVAL_REQUIRES_ADMIN',
        );
      }
      if (requestedStatus === 'ACTIVE' && !campaign.approvedAt) {
        throw new ForbiddenError(
          'Campaign must be approved by Super Admin before becoming active',
          'APPROVAL_REQUIRED',
        );
      }

      const allowedNext = CAMPAIGN_TRANSITIONS[campaign.status] ?? [];
      if (!allowedNext.includes(requestedStatus)) {
        throw new BadRequestError(
          `Invalid campaign status transition from ${campaign.status} to ${requestedStatus}`,
          'INVALID_CAMPAIGN_TRANSITION',
        );
      }

      if (requestedStatus === 'PENDING_REVIEW' || requestedStatus === 'ACTIVE') {
        const [user, brandProfile] = await Promise.all([
          UserModel.findById(brandUserId).select('isVerified campaignPublishingSuspended').lean(),
          BrandProfileModel.findOne({ userId: brandUserId }).lean(),
        ]);
        if (user?.campaignPublishingSuspended) {
          throw new ForbiddenError(
            'Your campaign publishing privileges are currently suspended',
            'CAMPAIGN_PUBLISHING_SUSPENDED',
          );
        }
        if (effectiveBudget < config.minCampaignBudgetInr && effectiveCompType !== 'PRODUCT_EXCHANGE') {
          throw new BadRequestError(
            `Campaign budget must be at least ${config.minCampaignBudgetInr} INR to submit for review`,
            'BUDGET_BELOW_MINIMUM',
          );
        }
        if (config.requireBrandVerificationToPublish && !brandProfile?.isVerified && !user?.isVerified) {
          throw new ForbiddenError(
            'Verified brand profile is required before submitting campaigns',
            'BRAND_VERIFICATION_REQUIRED',
          );
        }
      }

      if (requestedStatus !== campaign.status) {
        const now = new Date();
        if (requestedStatus === 'PAUSED') campaign.pausedAt = now;
        if (requestedStatus === 'COMPLETED' || requestedStatus === 'CANCELLED') {
          campaign.closedAt = now;
        }
        campaign.statusHistory = campaign.statusHistory ?? [];
        campaign.statusHistory.push({
          status: requestedStatus,
          note: typeof input.note === 'string' ? input.note : `Transitioned to ${requestedStatus}`,
          changedBy: new mongoose.Types.ObjectId(brandUserId),
          changedAt: now,
        });
      }
      campaign.status = requestedStatus;
    }

    if (input.promotedVideoId !== undefined) {
      if (input.promotedVideoId) {
        const video = await VideoModel.findById(String(input.promotedVideoId)).select('creatorId status').lean();
        if (!video) {
          throw new NotFoundError('Referenced promoted video was not found', 'PROMOTED_VIDEO_NOT_FOUND');
        }
        if (video.creatorId.toString() !== brandUserId && video.status !== 'APPROVED') {
          throw new ForbiddenError(
            'Promoted video must belong to your account or be an approved public video',
            'FORBIDDEN',
          );
        }
        campaign.promotedVideoId = new mongoose.Types.ObjectId(String(input.promotedVideoId));
      } else {
        campaign.promotedVideoId = undefined;
      }
    }

    const mutableFields = [
      'title',
      'description',
      'category',
      'industry',
      'targetAudience',
      'preferredCreatorCategories',
      'requiredLanguages',
      'targetLocations',
      'workMode',
      'minFollowers',
      'maxFollowers',
      'minEngagementRate',
      'budgetAmount',
      'currency',
      'compensationType',
      'deliverablesSummary',
      'creatorsRequired',
      'contentFormats',
      'platformRequirements',
      'guidelines',
      'objectives',
      'promotedProductOrService',
      'indiaTargets',
      'ownershipAndUsageRights',
    ] as const;

    for (const field of mutableFields) {
      if (input[field] !== undefined) {
        (campaign as unknown as Record<string, unknown>)[field] = input[field];
      }
    }

    if (input.startDate !== undefined) {
      campaign.startDate = input.startDate ? new Date(String(input.startDate)) : undefined;
    }
    if (input.applicationDeadline !== undefined) {
      campaign.applicationDeadline = input.applicationDeadline
        ? new Date(String(input.applicationDeadline))
        : undefined;
    }
    if (input.endDate !== undefined) {
      campaign.endDate = input.endDate ? new Date(String(input.endDate)) : undefined;
    }

    await campaign.save();
    const [hydrated] = await hydrateCampaigns([campaign], brandUserId);
    return hydrated;
  },

  async pauseCampaign(
    campaignId: string,
    brandUserId: string,
    note?: string,
  ): Promise<SponsorshipCampaignItem> {
    return this.updateCampaign(campaignId, brandUserId, {
      status: 'PAUSED',
      note: note || 'Campaign paused by sponsor',
    });
  },

  async resumeCampaign(
    campaignId: string,
    brandUserId: string,
    note?: string,
  ): Promise<SponsorshipCampaignItem> {
    const existing = await SponsorshipCampaignModel.findById(campaignId).select('status').lean();
    if (!existing) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');
    if (existing.status !== 'PAUSED') {
      throw new BadRequestError('Only paused campaigns can be resumed', 'INVALID_CAMPAIGN_TRANSITION');
    }
    return this.updateCampaign(campaignId, brandUserId, {
      status: 'ACTIVE',
      note: note || 'Campaign resumed by sponsor',
    });
  },

  async closeCampaign(
    campaignId: string,
    brandUserId: string,
    note?: string,
  ): Promise<SponsorshipCampaignItem> {
    return this.updateCampaign(campaignId, brandUserId, {
      status: 'COMPLETED',
      note: note || 'Campaign closed by sponsor',
    });
  },

  async getCampaignById(campaignId: string, viewerUserId?: string): Promise<SponsorshipCampaignItem> {
    const campaign = await SponsorshipCampaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundError('Campaign not found', 'CAMPAIGN_NOT_FOUND');

    const isOwner = Boolean(viewerUserId && campaign.brandUserId.toString() === viewerUserId);
    const isPublic = (PUBLIC_CAMPAIGN_STATUSES as readonly string[]).includes(campaign.status);

    if (!isOwner && !isPublic) {
      throw new ForbiddenError(
        'This campaign is not publicly available yet',
        'CAMPAIGN_NOT_PUBLIC',
      );
    }

    const [hydrated] = await hydrateCampaigns([campaign], viewerUserId);
    return hydrated;
  },

  async listMyCampaigns(
    brandUserId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<SponsorshipCampaignItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      SponsorshipCampaignModel.find({ brandUserId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      SponsorshipCampaignModel.countDocuments({ brandUserId }),
    ]);

    return {
      items: await hydrateCampaigns(docs, brandUserId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async discoverCampaigns(
    query: {
      section: CampaignDiscoverySection;
      q?: string;
      category?: string;
      industry?: string;
      location?: string;
      workMode?: string;
      platform?: string;
      creatorCategory?: string;
      language?: string;
      compensationType?: string;
      minBudget?: number;
      maxBudget?: number;
      status?: 'APPROVED' | 'ACTIVE' | 'COMPLETED';
      sort: 'recent' | 'budget_high' | 'deadline' | 'applicants';
      page: number;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<PaginatedResponse<SponsorshipCampaignItem>> {
    const filter: Record<string, unknown> = {
      status: query.status ? query.status : { $in: [...PUBLIC_CAMPAIGN_STATUSES] },
    };

    if (query.category) filter.category = query.category;
    if (query.industry) filter.industry = new RegExp(query.industry.trim(), 'i');
    if (query.workMode) filter.workMode = query.workMode;
    if (query.platform) filter.platformRequirements = query.platform;
    if (query.creatorCategory) filter.preferredCreatorCategories = query.creatorCategory;
    if (query.language) filter.requiredLanguages = query.language;
    if (query.compensationType) filter.compensationType = query.compensationType;

    if (query.minBudget !== undefined || query.maxBudget !== undefined) {
      filter.budgetAmount = {
        ...(query.minBudget !== undefined ? { $gte: query.minBudget } : {}),
        ...(query.maxBudget !== undefined ? { $lte: query.maxBudget } : {}),
      };
    }

    if (query.location) {
      const locRx = new RegExp(query.location.trim(), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { targetLocations: locRx },
            { 'indiaTargets.panIndia': true },
            { 'indiaTargets.state': locRx },
            { 'indiaTargets.district': locRx },
            { 'indiaTargets.city': locRx },
            { 'indiaTargets.pinCode': query.location.trim() },
          ],
        },
      ];
    }

    if (query.q?.trim()) {
      const rx = new RegExp(query.q.trim(), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        { $or: [{ title: rx }, { description: rx }, { category: rx }, { industry: rx }] },
      ];
    }

    // Section personalization using actual creator profile & user attributes
    if (query.section === 'featured') {
      filter.isFeatured = true;
    } else if (query.section === 'remote') {
      filter.workMode = 'REMOTE';
    } else if (viewerUserId) {
      const [user, creator] = await Promise.all([
        UserModel.findById(viewerUserId).select('preferredLanguage interests location').lean(),
        CreatorProfileModel.findOne({ userId: viewerUserId }).lean(),
      ]);

      if (query.section === 'nearby') {
        const locTerms = [
          creator?.location?.city,
          creator?.location?.country,
          user?.location?.city,
          user?.location?.country,
        ].filter((v): v is string => Boolean(v));
        if (locTerms.length > 0) {
          filter.targetLocations = { $in: locTerms.map((t) => new RegExp(t, 'i')) };
        }
      } else if (query.section === 'matching_languages') {
        const langs = creator?.languages?.length
          ? creator.languages
          : user?.preferredLanguage
            ? [user.preferredLanguage]
            : [];
        if (langs.length > 0) filter.requiredLanguages = { $in: langs };
      } else if (query.section === 'matching_categories') {
        if (creator?.categories?.length) {
          filter.preferredCreatorCategories = { $in: creator.categories };
        }
      } else if (
        query.section === 'recommended' ||
        query.section === 'matching_interests'
      ) {
        const interests = [...(creator?.categories ?? []), ...(user?.interests ?? [])];
        if (interests.length > 0) {
          filter.$or = [
            { category: { $in: interests } },
            { preferredCreatorCategories: { $in: interests } },
          ];
        }
      }
    }

    let sortObj: Record<string, 1 | -1> = { publishedAt: -1, createdAt: -1 };
    if (query.section === 'trending' || query.sort === 'applicants') {
      sortObj = { applicantsCount: -1, createdAt: -1 };
    } else if (query.sort === 'budget_high') {
      sortObj = { budgetAmount: -1, createdAt: -1 };
    } else if (query.sort === 'deadline') {
      sortObj = { applicationDeadline: 1, createdAt: -1 };
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      SponsorshipCampaignModel.find(filter).sort(sortObj).skip(skip).limit(query.limit),
      SponsorshipCampaignModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateCampaigns(docs, viewerUserId),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },
};
