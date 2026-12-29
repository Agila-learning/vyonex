import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  BusinessOperatingAddress,
  BusinessProfileType,
  BusinessServiceAreas,
  ProfessionalProfile,
  PublicRoleVerificationSummary,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  validateUploadedMediaFile,
} from '../../common/utils/fileValidation';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { isSafeHttpUrl } from '@vyonex/validation';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { platformService } from '../platform/platform.service';
import { roleVerificationService } from '../roleVerifications/roleVerification.service';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { rewardReferralService } from '../rewards/services/rewardReferral.service';
import { UserDocument, UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import { ProfileDocument, ProfileModel } from './profile.model';

function validateExternalHttpUrl(url: string, fieldLabel: string): void {
  if (!isSafeHttpUrl(url)) {
    throw new BadRequestError(
      `Only http:// and https:// URLs are allowed for ${fieldLabel}`,
      'UNSAFE_URL_SCHEME',
    );
  }
  assertSafeExternalUrl(url);
}

function isRestrictedAccountForPublicProfile(user: UserDocument): boolean {
  return (
    user.status === 'BLOCKED' ||
    Boolean(user.deletionRequestedAt) ||
    Boolean(user.privacyAnonymizedAt)
  );
}

function slugifyUsername(seed: string): string {
  const base = seed
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '_')
    .replace(/^[_ .]+|[_ .]+$/g, '')
    .slice(0, 22);
  return base.length >= 3 ? base : `vyonex_${base || 'user'}`;
}

async function generateUniqueUsername(user: UserDocument): Promise<string> {
  const emailPrefix = user.email.split('@')[0] ?? 'member';
  const base = slugifyUsername(user.fullName || emailPrefix);

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate =
      attempt === 0 ? base : `${base.slice(0, 22)}_${crypto.randomBytes(2).toString('hex')}`;
    const exists = await ProfileModel.exists({ username: candidate });
    if (!exists) return candidate;
  }

  return `${base.slice(0, 18)}_${Date.now().toString().slice(-6)}`;
}

export function mergeProfileDTO(
  user: UserDocument,
  profile: ProfileDocument,
  options: {
    isOwner?: boolean;
    isFollowing?: boolean;
    isBlockedByMe?: boolean;
    roleVerifications?: PublicRoleVerificationSummary[];
  } = {},
): ProfessionalProfile {
  const isOwner = options.isOwner ?? false;
  const privacy = profile.privacy ?? {
    showEmail: false,
    showPhone: false,
    allowMessagesFrom: 'EVERYONE' as const,
  };

  return {
    id: profile._id.toString(),
    userId: user._id.toString(),
    username: profile.username,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    coverImageUrl: profile.coverImageUrl,
    bio: user.bio,
    location: {
      country: user.location?.country ?? 'India',
      state: user.location?.state,
      district: user.location?.district,
      city: user.location?.city,
      pinCode: user.location?.pinCode,
    },
    professionalCategory: profile.professionalCategory,
    businessProfileType: profile.businessProfileType ?? 'INDIVIDUAL_PROFESSIONAL',
    businessCategorySlug: profile.businessCategorySlug,
    businessSubcategory: profile.businessSubcategory,
    productsAndServices: profile.productsAndServices ?? [],
    operatingAddress: profile.operatingAddress,
    serviceAreas: profile.serviceAreas,
    businessIntroVideoId: profile.businessIntroVideoId?.toString(),
    businessVerificationStatus: profile.businessVerificationStatus ?? 'UNVERIFIED',
    businessVerificationNotes: profile.businessVerificationNotes,
    indiaEligibilityStatus: user.indiaEligibilityStatus ?? 'REVIEW_REQUIRED',
    industry: user.industry,
    skills: user.skills ?? [],
    companyDetails: profile.companyDetails ?? {
      companyName: user.businessName,
    },
    website: user.website ?? profile.socialLinks?.website,
    socialLinks: profile.socialLinks ?? {},
    portfolio: profile.portfolio ?? [],
    followersCount: profile.followersCount ?? 0,
    followingCount: profile.followingCount ?? 0,
    publishedVideosCount: profile.publishedVideosCount ?? 0,
    roles: user.roles,
    activeRole: user.activeRole,
    isVerified: user.isVerified,
    identityVerificationStatus:
      user.identityVerificationStatus ?? (user.isVerified ? 'VERIFIED' : 'UNVERIFIED'),
    ...(options.roleVerifications ? { roleVerifications: options.roleVerifications } : {}),
    privacy,
    ...(isOwner || privacy.showEmail ? { email: user.email } : {}),
    ...(isOwner || privacy.showPhone ? { phoneNumber: user.phoneNumber } : {}),
    ...(options.isFollowing !== undefined ? { isFollowing: options.isFollowing } : {}),
    ...(options.isBlockedByMe !== undefined ? { isBlockedByMe: options.isBlockedByMe } : {}),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export const profileService = {
  async ensureProfileForUser(user: UserDocument): Promise<ProfileDocument> {
    let profile = await ProfileModel.findOne({ userId: user._id });
    if (profile) return profile;

    const username = await generateUniqueUsername(user);
    profile = await ProfileModel.create({
      userId: user._id,
      username,
      companyDetails: user.businessName ? { companyName: user.businessName } : undefined,
      socialLinks: user.website ? { website: user.website } : {},
      privacy: { showEmail: false, showPhone: false, allowMessagesFrom: 'EVERYONE' },
    });
    return profile;
  },

  async getMyProfile(userId: string): Promise<ProfessionalProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const [profile, roleMap] = await Promise.all([
      this.ensureProfileForUser(user),
      roleVerificationService.getPublicSummariesForUsers([userId]),
    ]);
    return mergeProfileDTO(user, profile, {
      isOwner: true,
      roleVerifications: roleMap.get(user._id.toString()) ?? [],
    });
  },

  async isUsernameAvailable(username: string, currentUserId?: string): Promise<boolean> {
    const normalized = username.trim().toLowerCase();
    const existing = await ProfileModel.findOne({ username: normalized }).lean();
    if (!existing) return true;
    if (currentUserId && existing.userId.toString() === currentUserId) return true;
    return false;
  },

  async updateMyProfile(
    userId: string,
    input: {
      fullName?: string;
      username?: string;
      avatarUrl?: string;
      coverImageUrl?: string;
      bio?: string;
      location?: { country?: string; state?: string; district?: string; city?: string; pinCode?: string };
      professionalCategory?: string;
      businessProfileType?: BusinessProfileType;
      businessCategorySlug?: string;
      businessSubcategory?: string;
      productsAndServices?: string[];
      operatingAddress?: BusinessOperatingAddress;
      serviceAreas?: BusinessServiceAreas;
      businessIntroVideoId?: string;
      industry?: string;
      skills?: string[];
      companyDetails?: Record<string, unknown>;
      website?: string;
      socialLinks?: Record<string, string | undefined>;
      portfolio?: Array<{
        id?: string;
        title: string;
        description?: string;
        url?: string;
        imageUrl?: string;
        category?: string;
        year?: number;
      }>;
      privacy?: {
        showEmail?: boolean;
        showPhone?: boolean;
        allowMessagesFrom?: 'EVERYONE' | 'FOLLOWERS' | 'NONE';
      };
    },
  ): Promise<ProfessionalProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const profile = await this.ensureProfileForUser(user);

    if (input.username && input.username !== profile.username) {
      const available = await this.isUsernameAvailable(input.username, userId);
      if (!available) {
        throw new ConflictError(`Username "@${input.username}" is already taken`, 'USERNAME_TAKEN');
      }
      profile.username = input.username.trim().toLowerCase();
    }

    if (input.fullName !== undefined) user.fullName = input.fullName;
    if (input.avatarUrl !== undefined) {
      if (input.avatarUrl) validateExternalHttpUrl(input.avatarUrl, 'avatarUrl');
      user.avatarUrl = input.avatarUrl;
    }
    if (input.bio !== undefined) user.bio = input.bio;
    if (input.industry !== undefined) user.industry = input.industry;
    if (input.skills !== undefined) user.skills = input.skills;
    if (input.website !== undefined) {
      if (input.website) validateExternalHttpUrl(input.website, 'website');
      user.website = input.website;
    }
    if (input.location !== undefined) {
      user.location = {
        country: input.location.country ?? user.location?.country ?? 'India',
        state: input.location.state ?? user.location?.state,
        district: input.location.district ?? user.location?.district,
        city: input.location.city ?? user.location?.city,
        pinCode: input.location.pinCode ?? user.location?.pinCode,
      };
    }

    if (input.coverImageUrl !== undefined) {
      if (input.coverImageUrl) validateExternalHttpUrl(input.coverImageUrl, 'coverImageUrl');
      profile.coverImageUrl = input.coverImageUrl;
    }
    if (input.professionalCategory !== undefined) {
      profile.professionalCategory = input.professionalCategory;
    }
    if (input.businessProfileType !== undefined) {
      profile.businessProfileType = input.businessProfileType;
    }
    if (input.businessCategorySlug !== undefined) {
      profile.businessCategorySlug = input.businessCategorySlug.trim().toLowerCase();
    }
    if (input.businessSubcategory !== undefined) {
      profile.businessSubcategory = input.businessSubcategory;
    }
    if (input.productsAndServices !== undefined) {
      profile.productsAndServices = input.productsAndServices;
    }
    if (input.operatingAddress !== undefined) {
      profile.operatingAddress = {
        ...(profile.operatingAddress ?? {}),
        ...input.operatingAddress,
      };
    }
    if (input.serviceAreas !== undefined) {
      profile.serviceAreas = input.serviceAreas;
    }
    if (input.businessIntroVideoId !== undefined) {
      if (input.businessIntroVideoId) {
        const introVideo = await VideoModel.findById(input.businessIntroVideoId)
          .select('creatorId')
          .lean();
        if (!introVideo) {
          throw new NotFoundError('Business intro video not found', 'VIDEO_NOT_FOUND');
        }
        if (introVideo.creatorId.toString() !== userId) {
          throw new ForbiddenError(
            'You can only link your own video as business intro video',
            'VIDEO_OWNERSHIP_REQUIRED',
          );
        }
        profile.businessIntroVideoId = new mongoose.Types.ObjectId(input.businessIntroVideoId);
      } else {
        profile.businessIntroVideoId = undefined;
      }
    }

    user.indiaEligibilityStatus = await platformService.evaluateIndiaEligibility({
      country: user.location?.country ?? profile.operatingAddress?.country,
      state: user.location?.state ?? profile.operatingAddress?.state,
      district: user.location?.district ?? profile.operatingAddress?.district,
      pinCode: user.location?.pinCode ?? profile.operatingAddress?.pinCode,
      phoneNumber: user.phoneNumber,
    });
    if (input.companyDetails !== undefined) {
      profile.companyDetails = {
        ...(profile.companyDetails ?? {}),
        ...input.companyDetails,
      };
      if (typeof input.companyDetails.companyName === 'string') {
        user.businessName = input.companyDetails.companyName;
      }
    }
    if (input.socialLinks !== undefined) {
      for (const [key, val] of Object.entries(input.socialLinks)) {
        if (val) validateExternalHttpUrl(val, `social link "${key}"`);
      }
      profile.socialLinks = {
        ...(profile.socialLinks ?? {}),
        ...input.socialLinks,
      };
    }
    if (input.portfolio !== undefined) {
      for (const item of input.portfolio) {
        if (item.url) validateExternalHttpUrl(item.url, 'portfolio[].url');
        if (item.imageUrl) validateExternalHttpUrl(item.imageUrl, 'portfolio[].imageUrl');
      }
      profile.portfolio = input.portfolio.map((item) => ({
        ...item,
        id: item.id || crypto.randomUUID(),
      }));
    }
    if (input.privacy !== undefined) {
      profile.privacy = {
        showEmail: input.privacy.showEmail ?? profile.privacy?.showEmail ?? false,
        showPhone: input.privacy.showPhone ?? profile.privacy?.showPhone ?? false,
        allowMessagesFrom:
          input.privacy.allowMessagesFrom ?? profile.privacy?.allowMessagesFrom ?? 'EVERYONE',
      };
    }

    user.onboardingCompleted = true;
    await Promise.all([user.save(), profile.save()]);

    if ((user.bio && user.bio.length >= 10) && (user.skills?.length ?? 0) >= 1) {
      await rewardPointsService
        .awardActivityPoints({
          userId,
          activitySource: 'PROFILE_COMPLETED',
          entityType: 'PROFILE',
          entityId: profile._id.toString(),
          claimKey: `profile-completed:${userId}`,
          description: 'Completed professional business profile & skills',
          achievementCondition: 'PROFILE_COMPLETED',
          achievementAbsoluteValue: 1,
        })
        .catch(() => {});

      await rewardReferralService
        .qualifyReferralIfEligible({
          referredUserId: userId,
          qualifyingActivitySummary: 'Completed verified business profile',
        })
        .catch(() => {});
    }

    return mergeProfileDTO(user, profile, { isOwner: true });
  },

  async uploadProfileMedia(
    userId: string,
    files: {
      avatar?: Express.Multer.File[];
      cover?: Express.Multer.File[];
    },
  ): Promise<ProfessionalProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    const profile = await this.ensureProfileForUser(user);

    const storage = getStorageAdapter();
    const avatarFile = files.avatar?.[0];
    const coverFile = files.cover?.[0];

    if (!avatarFile && !coverFile) {
      throw new BadRequestError('Provide an avatar or cover image file', 'NO_MEDIA_PROVIDED');
    }

    const maxImageBytes = (Number(process.env.MAX_IMAGE_SIZE_MB ?? 10) || 10) * 1024 * 1024;
    const imageValidationOptions = {
      allowedExtensions: ALLOWED_IMAGE_EXTENSIONS,
      allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
      maxSizeBytes: maxImageBytes,
      expectedKind: 'image' as const,
    };

    if (avatarFile) {
      validateUploadedMediaFile(avatarFile, imageValidationOptions);
      const saved = await storage.saveFile({
        folder: 'avatars',
        originalName: avatarFile.originalname,
        mimeType: avatarFile.mimetype,
        buffer: avatarFile.buffer,
      });
      user.avatarUrl = saved.url;
    }

    if (coverFile) {
      validateUploadedMediaFile(coverFile, imageValidationOptions);
      const saved = await storage.saveFile({
        folder: 'covers',
        originalName: coverFile.originalname,
        mimeType: coverFile.mimetype,
        buffer: coverFile.buffer,
      });
      profile.coverImageUrl = saved.url;
    }

    await Promise.all([user.save(), profile.save()]);
    return mergeProfileDTO(user, profile, { isOwner: true });
  },

  async getPublicProfile(
    identifier: string,
    viewerUserId?: string,
  ): Promise<ProfessionalProfile> {
    let user: UserDocument | null = null;
    let profile: ProfileDocument | null = null;

    if (mongoose.isValidObjectId(identifier)) {
      user = await UserModel.findById(identifier);
      if (user) {
        if (isRestrictedAccountForPublicProfile(user)) {
          throw new NotFoundError('Profile not found', 'PROFILE_NOT_FOUND');
        }
        profile = await this.ensureProfileForUser(user);
      }
    }

    if (!profile) {
      profile = await ProfileModel.findOne({ username: identifier.trim().toLowerCase() });
      if (profile) {
        user = await UserModel.findById(profile.userId);
      }
    }

    if (!user || !profile || isRestrictedAccountForPublicProfile(user)) {
      throw new NotFoundError('Profile not found', 'PROFILE_NOT_FOUND');
    }

    const isOwner = viewerUserId === user._id.toString();
    let isFollowing = false;
    let isBlockedByMe = false;
    if (viewerUserId && !isOwner) {
      const blockedByTarget = await blockService.hasUserBlockedViewer(
        user._id.toString(),
        viewerUserId,
      );
      if (blockedByTarget) {
        throw new ForbiddenError('This profile is unavailable', 'USER_BLOCKED');
      }
      [isFollowing, isBlockedByMe] = await Promise.all([
        FollowModel.exists({ followerId: viewerUserId, followingId: user._id }).then(Boolean),
        blockService.hasUserBlockedViewer(viewerUserId, user._id.toString()),
      ]);
    }

    const rvMap = await roleVerificationService.getPublicSummariesForUsers([user._id.toString()]);
    return mergeProfileDTO(user, profile, {
      isOwner,
      isFollowing,
      isBlockedByMe,
      roleVerifications: rvMap.get(user._id.toString()) ?? [],
    });
  },

  async requestBusinessVerification(
    userId: string,
    notes?: string,
  ): Promise<ProfessionalProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    const profile = await this.ensureProfileForUser(user);

    const state = user.location?.state || profile.operatingAddress?.state;
    const pinCode = user.location?.pinCode || profile.operatingAddress?.pinCode;
    if (!state || !pinCode) {
      throw new BadRequestError(
        'Indian state and 6-digit PIN code are required before requesting business verification',
        'INDIA_LOCATION_REQUIRED',
      );
    }

    user.indiaEligibilityStatus = await platformService.evaluateIndiaEligibility({
      country: user.location?.country ?? 'India',
      state,
      district: user.location?.district ?? profile.operatingAddress?.district,
      pinCode,
      phoneNumber: user.phoneNumber,
    });
    profile.businessVerificationStatus = 'PENDING';
    if (notes) profile.businessVerificationNotes = notes.trim();
    await Promise.all([user.save(), profile.save()]);
    return mergeProfileDTO(user, profile, { isOwner: true });
  },
};
