import mongoose from 'mongoose';
import {
  BrandProfileItem,
  CreatorProfileItem,
  PaginatedResponse,
} from '@vyonex/shared-types';
import { BadRequestError, ConflictError, NotFoundError } from '../../../common/errors/AppError';
import { UserModel } from '../../users/user.model';
import { SponsorshipCampaignModel } from '../models/campaign.model';
import {
  BrandProfileDocument,
  BrandProfileModel,
  CreatorProfileDocument,
  CreatorProfileModel,
} from '../models/profiles.model';

export function toCreatorProfileDTO(doc: CreatorProfileDocument): CreatorProfileItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    displayName: doc.displayName,
    username: doc.username,
    avatarUrl: doc.avatarUrl,
    coverImageUrl: doc.coverImageUrl,
    bio: doc.bio,
    categories: doc.categories ?? [],
    niches: doc.niches ?? [],
    languages: doc.languages ?? [],
    location: doc.location ?? {},
    serviceRegions: doc.serviceRegions ?? [],
    socialAccounts: (doc.socialAccounts ?? []).map((s) => ({
      platform: s.platform,
      handle: s.handle,
      profileUrl: s.profileUrl,
      selfReportedFollowers: s.selfReportedFollowers,
      selfReportedAvgViews: s.selfReportedAvgViews,
      selfReportedEngagementRate: s.selfReportedEngagementRate,
      verifiedFollowerCount: s.verifiedFollowerCount,
      verificationSource: s.verificationSource ?? 'SELF_REPORTED',
      verifiedAt: s.verifiedAt?.toISOString(),
    })),
    selfReportedTotalFollowers: doc.selfReportedTotalFollowers ?? 0,
    selfReportedAvgViews: doc.selfReportedAvgViews ?? 0,
    selfReportedEngagementRate: doc.selfReportedEngagementRate ?? 0,
    verifiedMetrics: {
      verifiedFollowers: doc.verifiedMetrics?.verifiedFollowers,
      verifiedAvgViews: doc.verifiedMetrics?.verifiedAvgViews,
      verifiedEngagementRate: doc.verifiedMetrics?.verifiedEngagementRate,
      verifiedByAdminId: doc.verifiedMetrics?.verifiedByAdminId?.toString(),
      verifiedAt: doc.verifiedMetrics?.verifiedAt?.toISOString(),
      verificationNotes: doc.verifiedMetrics?.verificationNotes,
    },
    audienceDemographics: doc.audienceDemographics
      ? {
          primaryAgeRange: doc.audienceDemographics.primaryAgeRange,
          topCountries: doc.audienceDemographics.topCountries ?? [],
          topIndustries: doc.audienceDemographics.topIndustries ?? [],
          notes: doc.audienceDemographics.notes,
          source: doc.audienceDemographics.source ?? 'SELF_REPORTED',
        }
      : undefined,
    portfolioItems: doc.portfolioItems ?? [],
    previousCollaborations: doc.previousCollaborations ?? [],
    pricingRates: doc.pricingRates ?? { currency: 'INR' },
    availabilityStatus: doc.availabilityStatus ?? 'AVAILABLE',
    preferredCampaignTypes: doc.preferredCampaignTypes ?? [],
    collaborationPreferences: doc.collaborationPreferences,
    isVerified: Boolean(doc.isVerified),
    verificationRequested: Boolean(doc.verificationRequested),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function toBrandProfileDTO(doc: BrandProfileDocument): Promise<BrandProfileItem> {
  const [totalCampaignsCount, completedCampaignsCount] = await Promise.all([
    SponsorshipCampaignModel.countDocuments({ brandUserId: doc.userId }),
    SponsorshipCampaignModel.countDocuments({ brandUserId: doc.userId, status: 'COMPLETED' }),
  ]);

  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    companyName: doc.companyName,
    logoUrl: doc.logoUrl,
    coverImageUrl: doc.coverImageUrl,
    description: doc.description,
    industry: doc.industry,
    website: doc.website,
    location: doc.location ?? {},
    contactEmail: doc.contactEmail,
    contactPhone: doc.contactPhone,
    previousCampaignHighlights: doc.previousCampaignHighlights ?? [],
    collaborationPreferences: doc.collaborationPreferences,
    totalCampaignsCount,
    completedCampaignsCount,
    isVerified: Boolean(doc.isVerified),
    verificationRequested: Boolean(doc.verificationRequested),
    verifiedAt: doc.verifiedAt?.toISOString(),
    verificationNotes: doc.verificationNotes,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const sponsorshipProfileService = {
  async upsertMyCreatorProfile(
    userId: string,
    input: Record<string, unknown>,
  ): Promise<CreatorProfileItem> {
    const user = await UserModel.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const requestedUsername =
      typeof input.username === 'string' && input.username.trim()
        ? input.username.trim().toLowerCase()
        : undefined;

    const existing = await CreatorProfileModel.findOne({ userId });
    const username =
      requestedUsername ??
      existing?.username ??
      `${user.fullName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'creator'}_${userId.slice(-6)}`;

    const clash = await CreatorProfileModel.findOne({ username, userId: { $ne: userId } }).lean();
    if (clash) {
      throw new ConflictError('Creator username is already taken', 'USERNAME_TAKEN');
    }

    const socialAccountsRaw = Array.isArray(input.socialAccounts)
      ? (input.socialAccounts as Array<Record<string, unknown>>)
      : existing?.socialAccounts ?? [];

    // Preserve admin verification fields on existing matching platforms; never let users self-verify!
    const existingAccountMap = new Map(
      (existing?.socialAccounts ?? []).map((a) => [`${a.platform}:${a.handle.toLowerCase()}`, a]),
    );
    const sanitizedSocialAccounts = socialAccountsRaw.map((acc) => {
      const platform = String(acc.platform);
      const handle = String(acc.handle);
      const prev = existingAccountMap.get(`${platform}:${handle.toLowerCase()}`);
      return {
        platform,
        handle,
        profileUrl: String(acc.profileUrl),
        selfReportedFollowers: Number(acc.selfReportedFollowers ?? 0),
        selfReportedAvgViews:
          acc.selfReportedAvgViews !== undefined ? Number(acc.selfReportedAvgViews) : undefined,
        selfReportedEngagementRate:
          acc.selfReportedEngagementRate !== undefined
            ? Number(acc.selfReportedEngagementRate)
            : undefined,
        verifiedFollowerCount: prev?.verifiedFollowerCount,
        verificationSource: prev?.verificationSource ?? 'SELF_REPORTED',
        verifiedAt: prev?.verifiedAt,
      };
    });

    const computedTotalFollowers =
      typeof input.selfReportedTotalFollowers === 'number'
        ? input.selfReportedTotalFollowers
        : sanitizedSocialAccounts.reduce((sum, s) => sum + (s.selfReportedFollowers || 0), 0);

    const portfolioItems = Array.isArray(input.portfolioItems)
      ? (input.portfolioItems as Array<Record<string, unknown>>).map((item) => ({
          id:
            typeof item.id === 'string' && item.id
              ? item.id
              : new mongoose.Types.ObjectId().toString(),
          title: String(item.title),
          format: String(item.format),
          url: String(item.url),
          thumbnailUrl: item.thumbnailUrl ? String(item.thumbnailUrl) : undefined,
          metricsNote: item.metricsNote ? String(item.metricsNote) : undefined,
        }))
      : existing?.portfolioItems ?? [];

    const audienceInput = input.audienceDemographics as
      | { primaryAgeRange?: string; topCountries?: string[]; topIndustries?: string[]; notes?: string }
      | undefined;

    const updatePayload: Record<string, unknown> = {
      userId,
      displayName: String(input.displayName ?? existing?.displayName ?? user.fullName),
      username,
      avatarUrl: input.avatarUrl ?? existing?.avatarUrl ?? user.avatarUrl,
      coverImageUrl: input.coverImageUrl ?? existing?.coverImageUrl,
      bio: input.bio ?? existing?.bio ?? user.bio,
      categories: input.categories ?? existing?.categories ?? [],
      niches: input.niches ?? existing?.niches ?? [],
      languages: input.languages ?? existing?.languages ?? [user.preferredLanguage || 'English'],
      location: input.location ?? existing?.location ?? user.location ?? {},
      serviceRegions: input.serviceRegions ?? existing?.serviceRegions ?? [],
      socialAccounts: sanitizedSocialAccounts,
      selfReportedTotalFollowers: computedTotalFollowers,
      selfReportedAvgViews:
        typeof input.selfReportedAvgViews === 'number'
          ? input.selfReportedAvgViews
          : existing?.selfReportedAvgViews ?? 0,
      selfReportedEngagementRate:
        typeof input.selfReportedEngagementRate === 'number'
          ? input.selfReportedEngagementRate
          : existing?.selfReportedEngagementRate ?? 0,
      portfolioItems,
      previousCollaborations: input.previousCollaborations ?? existing?.previousCollaborations ?? [],
      pricingRates: input.pricingRates ?? existing?.pricingRates ?? { currency: 'INR' },
      availabilityStatus: input.availabilityStatus ?? existing?.availabilityStatus ?? 'AVAILABLE',
      preferredCampaignTypes:
        input.preferredCampaignTypes ?? existing?.preferredCampaignTypes ?? [],
      collaborationPreferences:
        input.collaborationPreferences ?? existing?.collaborationPreferences,
      verificationRequested:
        typeof input.requestVerification === 'boolean'
          ? input.requestVerification
          : existing?.verificationRequested ?? false,
    };

    if (audienceInput) {
      updatePayload.audienceDemographics = {
        primaryAgeRange: audienceInput.primaryAgeRange,
        topCountries: audienceInput.topCountries ?? [],
        topIndustries: audienceInput.topIndustries ?? [],
        notes: audienceInput.notes,
        // Self-reported until Super Admin verifies
        source: existing?.audienceDemographics?.source === 'ADMIN_VERIFIED'
          ? 'ADMIN_VERIFIED'
          : 'SELF_REPORTED',
      };
    }

    const doc = await CreatorProfileModel.findOneAndUpdate(
      { userId },
      { $set: updatePayload },
      { upsert: true, new: true },
    );

    return toCreatorProfileDTO(doc);
  },

  async getCreatorProfileByUserId(userIdOrUsername: string): Promise<CreatorProfileItem> {
    const isId = /^[a-f\d]{24}$/i.test(userIdOrUsername);
    const doc = isId
      ? await CreatorProfileModel.findOne({
          $or: [{ userId: userIdOrUsername }, { _id: userIdOrUsername }],
        })
      : await CreatorProfileModel.findOne({ username: userIdOrUsername.toLowerCase() });
    if (!doc) throw new NotFoundError('Creator profile not found', 'CREATOR_PROFILE_NOT_FOUND');
    return toCreatorProfileDTO(doc);
  },

  async discoverCreators(query: {
    q?: string;
    category?: string;
    language?: string;
    location?: string;
    platform?: string;
    minFollowers?: number;
    verifiedOnly?: boolean;
    availability?: string;
    page: number;
    limit: number;
  }): Promise<PaginatedResponse<CreatorProfileItem>> {
    const filter: Record<string, unknown> = {};
    if (query.category) filter.categories = query.category;
    if (query.language) filter.languages = query.language;
    if (query.platform) filter['socialAccounts.platform'] = query.platform;
    if (query.minFollowers !== undefined) {
      filter.selfReportedTotalFollowers = { $gte: query.minFollowers };
    }
    if (query.verifiedOnly) filter.isVerified = true;
    if (query.availability) filter.availabilityStatus = query.availability;
    if (query.location) {
      const rx = new RegExp(query.location.trim(), 'i');
      filter.$or = [
        { 'location.city': rx },
        { 'location.state': rx },
        { 'location.country': rx },
        { serviceRegions: rx },
      ];
    }
    if (query.q?.trim()) {
      const rx = new RegExp(query.q.trim(), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { displayName: rx },
            { username: rx },
            { bio: rx },
            { categories: rx },
            { niches: rx },
          ],
        },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      CreatorProfileModel.find(filter)
        .sort({ isVerified: -1, selfReportedTotalFollowers: -1, createdAt: -1 })
        .skip(skip)
        .limit(query.limit),
      CreatorProfileModel.countDocuments(filter),
    ]);

    return {
      items: docs.map(toCreatorProfileDTO),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async upsertMyBrandProfile(
    userId: string,
    input: Record<string, unknown>,
  ): Promise<BrandProfileItem> {
    const user = await UserModel.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const existing = await BrandProfileModel.findOne({ userId });
    const companyName = String(
      input.companyName ?? existing?.companyName ?? user.businessName ?? user.fullName,
    );
    if (!companyName.trim()) {
      throw new BadRequestError('Company or brand name is required', 'INVALID_BRAND_NAME');
    }

    const doc = await BrandProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          companyName,
          logoUrl: input.logoUrl ?? existing?.logoUrl ?? user.avatarUrl,
          coverImageUrl: input.coverImageUrl ?? existing?.coverImageUrl,
          description: input.description ?? existing?.description ?? user.bio,
          industry: input.industry ?? existing?.industry ?? user.industry,
          website: input.website ?? existing?.website ?? user.website,
          location: input.location ?? existing?.location ?? user.location ?? {},
          contactEmail: input.contactEmail ?? existing?.contactEmail ?? user.email,
          contactPhone: input.contactPhone ?? existing?.contactPhone ?? user.phoneNumber,
          previousCampaignHighlights:
            input.previousCampaignHighlights ?? existing?.previousCampaignHighlights ?? [],
          collaborationPreferences:
            input.collaborationPreferences ?? existing?.collaborationPreferences,
          verificationRequested:
            typeof input.requestVerification === 'boolean'
              ? input.requestVerification
              : existing?.verificationRequested ?? false,
        },
      },
      { upsert: true, new: true },
    );

    return toBrandProfileDTO(doc);
  },

  async getBrandProfileByUserId(userId: string): Promise<BrandProfileItem> {
    const doc = await BrandProfileModel.findOne({
      $or: [{ userId }, { _id: userId }],
    });
    if (!doc) throw new NotFoundError('Brand profile not found', 'BRAND_PROFILE_NOT_FOUND');
    return toBrandProfileDTO(doc);
  },
};
