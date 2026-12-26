import {
  BusinessCategoryItem,
  BusinessVerificationStatus,
  DEFAULT_BUSINESS_CATEGORIES,
  INDIA_STATES_AND_UTS,
  IndiaEligibilityStatus,
  IndiaLocationItem,
  PlatformPoliciesConfig,
} from '@vyonex/shared-types';
import {
  isValidIndianPhoneNumber,
  isValidIndianPinCode,
  slugifyBusinessCategory,
} from '@vyonex/shared-utils';
import { ConflictError, NotFoundError } from '../../common/errors/AppError';
import { adminService, AuditActor } from '../admin/admin.service';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { UserModel } from '../users/user.model';
import {
  BusinessCategoryDocument,
  BusinessCategoryModel,
} from './models/businessCategory.model';
import { IndiaLocationDocument, IndiaLocationModel } from './models/indiaLocation.model';
import { PlatformPolicyDocument, PlatformPolicyModel } from './models/platformPolicy.model';

function toCategoryDTO(doc: BusinessCategoryDocument): BusinessCategoryItem {
  return {
    id: doc._id.toString(),
    slug: doc.slug,
    name: doc.name,
    description: doc.description,
    subcategories: doc.subcategories ?? [],
    icon: doc.icon,
    sortOrder: doc.sortOrder,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toLocationDTO(doc: IndiaLocationDocument): IndiaLocationItem {
  return {
    id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    type: doc.type,
    districts: doc.districts ?? [],
    majorCities: doc.majorCities ?? [],
    isActive: doc.isActive,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toPolicyDTO(doc: PlatformPolicyDocument): PlatformPoliciesConfig {
  return {
    id: doc._id.toString(),
    indiaEligibility: doc.indiaEligibility,
    businessVerification: doc.businessVerification,
    businessVideoCategories: doc.businessVideoCategories,
    contentModeration: doc.contentModeration,
    projectCommissionDisclosure: doc.projectCommissionDisclosure,
    subscriptionDisclosure: doc.subscriptionDisclosure,
    rewardPointsPolicy: doc.rewardPointsPolicy,
    dataPrivacyConsent: doc.dataPrivacyConsent,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const platformService = {
  async ensureDefaultBusinessCategories(): Promise<void> {
    const count = await BusinessCategoryModel.countDocuments();
    if (count > 0) return;

    await Promise.all(
      DEFAULT_BUSINESS_CATEGORIES.map((seed) =>
        BusinessCategoryModel.updateOne(
          { slug: seed.slug },
          {
            $setOnInsert: {
              slug: seed.slug,
              name: seed.name,
              description: seed.description,
              subcategories: [...seed.subcategories],
              icon: seed.icon,
              sortOrder: seed.sortOrder,
              isActive: true,
            },
          },
          { upsert: true },
        ),
      ),
    );
  },

  async ensureDefaultIndiaLocations(): Promise<void> {
    const count = await IndiaLocationModel.countDocuments();
    if (count > 0) return;

    await Promise.all(
      INDIA_STATES_AND_UTS.map((seed) =>
        IndiaLocationModel.updateOne(
          { code: seed.code },
          {
            $setOnInsert: {
              code: seed.code,
              name: seed.name,
              type: seed.type,
              districts: [...seed.districts],
              majorCities: [...seed.majorCities],
              isActive: true,
            },
          },
          { upsert: true },
        ),
      ),
    );
  },

  async ensureDefaultPlatformPolicies(): Promise<PlatformPolicyDocument> {
    let policy = await PlatformPolicyModel.findOne({ key: 'GLOBAL' });
    if (!policy) {
      policy = await PlatformPolicyModel.create({ key: 'GLOBAL' });
    }
    return policy;
  },

  async evaluateIndiaEligibility(params: {
    country?: string;
    state?: string;
    district?: string;
    pinCode?: string;
    phoneNumber?: string;
  }): Promise<IndiaEligibilityStatus> {
    const policy = await this.ensureDefaultPlatformPolicies();
    const supported = (policy.indiaEligibility?.supportedCountries ?? ['India']).map((c) =>
      c.toLowerCase(),
    );
    const country = (params.country ?? 'India').trim().toLowerCase();

    if (!supported.includes(country)) {
      return 'INELIGIBLE';
    }

    const hasValidState = Boolean(params.state && params.state.trim().length >= 2);
    const hasValidPin = isValidIndianPinCode(params.pinCode);
    const hasValidPhone = isValidIndianPhoneNumber(params.phoneNumber);

    if (policy.indiaEligibility?.requireIndianStateAndPin) {
      if (hasValidState && hasValidPin) {
        return 'ELIGIBLE';
      }
      if (hasValidState || hasValidPhone) {
        return 'REVIEW_REQUIRED';
      }
      return 'REVIEW_REQUIRED';
    }

    return 'ELIGIBLE';
  },

  async listBusinessCategories(options: {
    q?: string;
    includeInactive?: boolean;
  }): Promise<BusinessCategoryItem[]> {
    await this.ensureDefaultBusinessCategories();
    const filter: Record<string, unknown> = {};
    if (!options.includeInactive) {
      filter.isActive = true;
    }
    if (options.q?.trim()) {
      const regex = new RegExp(options.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { description: regex }, { subcategories: regex }];
    }

    const docs = await BusinessCategoryModel.find(filter).sort({ sortOrder: 1, name: 1 });
    return docs.map(toCategoryDTO);
  },

  async listIndiaLocations(options: {
    state?: string;
    includeInactive?: boolean;
  }): Promise<IndiaLocationItem[]> {
    await this.ensureDefaultIndiaLocations();
    const filter: Record<string, unknown> = {};
    if (!options.includeInactive) {
      filter.isActive = true;
    }
    if (options.state?.trim()) {
      filter.name = new RegExp(`^${options.state.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    const docs = await IndiaLocationModel.find(filter).sort({ type: 1, name: 1 });
    return docs.map(toLocationDTO);
  },

  async getPlatformPolicies(): Promise<PlatformPoliciesConfig> {
    const doc = await this.ensureDefaultPlatformPolicies();
    return toPolicyDTO(doc);
  },

  async createBusinessCategory(
    actor: AuditActor,
    input: {
      name: string;
      slug?: string;
      description?: string;
      subcategories?: string[];
      icon?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
  ): Promise<BusinessCategoryItem> {
    await this.ensureDefaultBusinessCategories();
    const slug = slugifyBusinessCategory(input.slug || input.name);
    if (!slug) {
      throw new ConflictError('Invalid category slug derived from name', 'INVALID_CATEGORY_SLUG');
    }

    const duplicate = await BusinessCategoryModel.findOne({
      $or: [
        { slug },
        { name: new RegExp(`^${input.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      ],
    }).lean();
    if (duplicate) {
      throw new ConflictError(
        `Business category "${input.name}" already exists`,
        'DUPLICATE_BUSINESS_CATEGORY',
      );
    }

    const created = await BusinessCategoryModel.create({
      slug,
      name: input.name.trim(),
      description: input.description?.trim(),
      subcategories: Array.from(new Set((input.subcategories ?? []).map((s) => s.trim()).filter(Boolean))),
      icon: input.icon || 'briefcase-outline',
      sortOrder: input.sortOrder ?? 100,
      isActive: input.isActive ?? true,
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_BUSINESS_CATEGORY_CREATED',
      targetType: 'BUSINESS_CATEGORY',
      targetId: created._id.toString(),
      metadata: { name: created.name, slug: created.slug },
    });

    return toCategoryDTO(created);
  },

  async updateBusinessCategory(
    actor: AuditActor,
    categoryId: string,
    input: {
      name?: string;
      slug?: string;
      description?: string;
      subcategories?: string[];
      icon?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
  ): Promise<BusinessCategoryItem> {
    const doc = await BusinessCategoryModel.findById(categoryId);
    if (!doc) {
      throw new NotFoundError('Business category not found', 'BUSINESS_CATEGORY_NOT_FOUND');
    }

    if (input.name !== undefined) {
      const escaped = input.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dup = await BusinessCategoryModel.findOne({
        _id: { $ne: doc._id },
        name: new RegExp(`^${escaped}$`, 'i'),
      }).lean();
      if (dup) {
        throw new ConflictError(
          `Another business category named "${input.name}" already exists`,
          'DUPLICATE_BUSINESS_CATEGORY',
        );
      }
      doc.name = input.name.trim();
    }

    if (input.slug !== undefined) {
      const nextSlug = slugifyBusinessCategory(input.slug);
      const dupSlug = await BusinessCategoryModel.findOne({
        _id: { $ne: doc._id },
        slug: nextSlug,
      }).lean();
      if (dupSlug) {
        throw new ConflictError('Duplicate category slug', 'DUPLICATE_BUSINESS_CATEGORY');
      }
      doc.slug = nextSlug;
    }

    if (input.description !== undefined) doc.description = input.description;
    if (input.subcategories !== undefined) {
      doc.subcategories = Array.from(
        new Set(input.subcategories.map((s) => s.trim()).filter(Boolean)),
      );
    }
    if (input.icon !== undefined) doc.icon = input.icon;
    if (input.sortOrder !== undefined) doc.sortOrder = input.sortOrder;
    if (input.isActive !== undefined) doc.isActive = input.isActive;

    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_BUSINESS_CATEGORY_UPDATED',
      targetType: 'BUSINESS_CATEGORY',
      targetId: doc._id.toString(),
      metadata: { name: doc.name, isActive: doc.isActive, sortOrder: doc.sortOrder },
    });

    return toCategoryDTO(doc);
  },

  async reorderBusinessCategories(
    actor: AuditActor,
    orderedIds: string[],
  ): Promise<BusinessCategoryItem[]> {
    await Promise.all(
      orderedIds.map((id, idx) =>
        BusinessCategoryModel.updateOne({ _id: id }, { $set: { sortOrder: idx + 1 } }),
      ),
    );

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_BUSINESS_CATEGORIES_REORDERED',
      targetType: 'BUSINESS_CATEGORY',
      metadata: { count: orderedIds.length },
    });

    return this.listBusinessCategories({ includeInactive: true });
  },

  async updateIndiaLocation(
    actor: AuditActor,
    locationId: string,
    input: {
      districts?: string[];
      majorCities?: string[];
      isActive?: boolean;
    },
  ): Promise<IndiaLocationItem> {
    const doc = await IndiaLocationModel.findById(locationId);
    if (!doc) {
      throw new NotFoundError('India location record not found', 'INDIA_LOCATION_NOT_FOUND');
    }

    if (input.districts !== undefined) {
      doc.districts = Array.from(new Set(input.districts.map((d) => d.trim()).filter(Boolean)));
    }
    if (input.majorCities !== undefined) {
      doc.majorCities = Array.from(new Set(input.majorCities.map((c) => c.trim()).filter(Boolean)));
    }
    if (input.isActive !== undefined) {
      doc.isActive = input.isActive;
    }

    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_INDIA_LOCATION_UPDATED',
      targetType: 'INDIA_LOCATION',
      targetId: doc._id.toString(),
      metadata: { code: doc.code, name: doc.name, isActive: doc.isActive },
    });

    return toLocationDTO(doc);
  },

  async updatePlatformPolicies(
    actor: AuditActor,
    patch: Partial<Omit<PlatformPoliciesConfig, 'id' | 'updatedAt'>>,
  ): Promise<PlatformPoliciesConfig> {
    const doc = await this.ensureDefaultPlatformPolicies();

    if (patch.indiaEligibility) {
      doc.indiaEligibility = { ...doc.indiaEligibility, ...patch.indiaEligibility };
    }
    if (patch.businessVerification) {
      doc.businessVerification = { ...doc.businessVerification, ...patch.businessVerification };
    }
    if (patch.businessVideoCategories) {
      doc.businessVideoCategories = {
        ...doc.businessVideoCategories,
        ...patch.businessVideoCategories,
      };
    }
    if (patch.contentModeration) {
      doc.contentModeration = { ...doc.contentModeration, ...patch.contentModeration };
    }
    if (patch.projectCommissionDisclosure) {
      doc.projectCommissionDisclosure = {
        ...doc.projectCommissionDisclosure,
        ...patch.projectCommissionDisclosure,
      };
    }
    if (patch.subscriptionDisclosure) {
      doc.subscriptionDisclosure = {
        ...doc.subscriptionDisclosure,
        ...patch.subscriptionDisclosure,
      };
    }
    if (patch.rewardPointsPolicy) {
      doc.rewardPointsPolicy = { ...doc.rewardPointsPolicy, ...patch.rewardPointsPolicy };
    }
    if (patch.dataPrivacyConsent) {
      doc.dataPrivacyConsent = { ...doc.dataPrivacyConsent, ...patch.dataPrivacyConsent };
    }

    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_PLATFORM_POLICY_UPDATED',
      targetType: 'PLATFORM_POLICY',
      targetId: doc._id.toString(),
      metadata: { sectionsUpdated: Object.keys(patch) },
    });

    return toPolicyDTO(doc);
  },

  async verifyBusinessProfile(
    actor: AuditActor,
    targetUserId: string,
    input: {
      businessVerificationStatus: BusinessVerificationStatus;
      indiaEligibilityStatus?: IndiaEligibilityStatus;
      isVerified?: boolean;
      notes?: string;
    },
  ): Promise<{
    userId: string;
    businessVerificationStatus: BusinessVerificationStatus;
    indiaEligibilityStatus: IndiaEligibilityStatus;
    isVerified: boolean;
  }> {
    const user = await UserModel.findById(targetUserId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    let profile = await ProfileModel.findOne({ userId: user._id });
    if (!profile) {
      profile = await ProfileModel.create({
        userId: user._id,
        username: `vyonex_${user._id.toString().slice(-8)}`,
      });
    }

    profile.businessVerificationStatus = input.businessVerificationStatus;
    profile.businessVerificationNotes = input.notes;
    if (input.businessVerificationStatus === 'VERIFIED') {
      profile.verifiedAt = new Date();
      user.isVerified = input.isVerified ?? true;
    } else if (input.isVerified !== undefined) {
      user.isVerified = input.isVerified;
    }

    if (input.indiaEligibilityStatus) {
      user.indiaEligibilityStatus = input.indiaEligibilityStatus;
    }

    await Promise.all([user.save(), profile.save()]);

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_BUSINESS_VERIFICATION_UPDATED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: {
        businessVerificationStatus: profile.businessVerificationStatus,
        indiaEligibilityStatus: user.indiaEligibilityStatus,
        isVerified: user.isVerified,
      },
    });

    await notificationService
      .notify({
        recipientId: user._id.toString(),
        actorId: actor.userId,
        type: 'ADMIN_MODERATION',
        title:
          input.businessVerificationStatus === 'VERIFIED'
            ? 'Indian Business Profile Verified'
            : 'Business Verification Update',
        message:
          input.businessVerificationStatus === 'VERIFIED'
            ? 'Your business profile has been verified for the VYONEX India directory.'
            : input.notes || `Business verification status updated to ${input.businessVerificationStatus}.`,
        entityType: 'PROFILE',
        entityId: profile._id.toString(),
      })
      .catch(() => {});

    return {
      userId: user._id.toString(),
      businessVerificationStatus: profile.businessVerificationStatus ?? 'UNVERIFIED',
      indiaEligibilityStatus: user.indiaEligibilityStatus ?? 'REVIEW_REQUIRED',
      isVerified: user.isVerified,
    };
  },
};
