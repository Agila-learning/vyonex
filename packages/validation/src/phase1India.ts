import { z } from 'zod';
import {
  BUSINESS_PROFILE_TYPES,
  BUSINESS_SERVICE_SCOPES,
  INDIA_ELIGIBILITY_STATUSES,
  INDIA_STATES_AND_UTS,
} from '@vyonex/shared-types';

const validStateSet = new Set<string>(INDIA_STATES_AND_UTS.map((s) => s.name.toLowerCase()));

export const indianPinCodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code (e.g., 560001)');

export const indianStateSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .refine(
    (val) => validStateSet.has(val.toLowerCase()),
    'Select a valid Indian State or Union Territory',
  );

export const indianLocationInputSchema = z.object({
  country: z.string().trim().max(80).default('India'),
  state: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  pinCode: indianPinCodeSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

export const businessOperatingAddressSchema = z.object({
  addressLine: z.string().trim().max(240).optional(),
  country: z.string().trim().max(80).default('India'),
  state: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  pinCode: indianPinCodeSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

export const businessServiceAreasSchema = z.object({
  scope: z.enum(BUSINESS_SERVICE_SCOPES).default('STATE'),
  states: z.array(z.string().trim().min(2).max(80)).max(36).default([]),
  districts: z.array(z.string().trim().min(2).max(80)).max(100).default([]),
  cities: z.array(z.string().trim().min(2).max(80)).max(100).default([]),
});

export const createBusinessCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name required').max(80),
  slug: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  subcategories: z.array(z.string().trim().min(2).max(80)).max(40).default([]),
  icon: z.string().trim().max(60).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(100),
  isActive: z.boolean().default(true),
});

export const updateBusinessCategorySchema = createBusinessCategorySchema.partial();

export const reorderBusinessCategoriesSchema = z.object({
  orderedIds: z.array(z.string().regex(/^[a-f\d]{24}$/i, 'Invalid category ID')).min(1).max(100),
});

export const updateIndiaLocationSchema = z.object({
  districts: z.array(z.string().trim().min(2).max(80)).max(120).optional(),
  majorCities: z.array(z.string().trim().min(2).max(80)).max(120).optional(),
  isActive: z.boolean().optional(),
});

export const updatePlatformPoliciesSchema = z.object({
  indiaEligibility: z
    .object({
      enforcedCountry: z.string().trim().min(2).max(80).optional(),
      callingCode: z.string().trim().min(2).max(10).optional(),
      currency: z.string().trim().min(3).max(6).optional(),
      requireIndianStateAndPin: z.boolean().optional(),
      requireIndianPhoneVerification: z.boolean().optional(),
      allowFutureCountries: z.boolean().optional(),
      supportedCountries: z.array(z.string().trim().min(2).max(80)).min(1).max(20).optional(),
      restrictedUserNotice: z.string().trim().min(10).max(500).optional(),
      legalReviewRequired: z.boolean().optional(),
    })
    .optional(),
  businessVerification: z
    .object({
      requireVerifiedForPublicBadge: z.boolean().optional(),
      acceptedDocumentTypes: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
      reviewSlaHours: z.coerce.number().int().min(1).max(720).optional(),
      verificationGuidelines: z.string().trim().min(10).max(1000).optional(),
      legalReviewRequired: z.boolean().optional(),
    })
    .optional(),
  businessVideoCategories: z
    .object({
      businessOnlyStrict: z.boolean().optional(),
      allowedCategories: z.array(z.string().trim().min(2).max(80)).min(1).max(50).optional(),
      requireBusinessDeclaration: z.boolean().optional(),
    })
    .optional(),
  contentModeration: z
    .object({
      prePublishApprovalRequired: z.boolean().optional(),
      prohibitedContentSummary: z.string().trim().min(10).max(1000).optional(),
      appealWindowDays: z.coerce.number().int().min(1).max(90).optional(),
    })
    .optional(),
  projectCommissionDisclosure: z
    .object({
      defaultRateBps: z.coerce.number().int().min(0).max(5000).optional(),
      disclosureText: z.string().trim().min(10).max(1000).optional(),
      legalReviewRequired: z.boolean().optional(),
    })
    .optional(),
  subscriptionDisclosure: z
    .object({
      monthlyPricePaise: z.coerce.number().int().min(0).max(10_000_000).optional(),
      freeTrialDays: z.coerce.number().int().min(0).max(90).optional(),
      enforceMembershipAccessPolicy: z.boolean().optional(),
      preserveDataOnExpiry: z.boolean().optional(),
      disclosureText: z.string().trim().min(10).max(1000).optional(),
    })
    .optional(),
  rewardPointsPolicy: z
    .object({
      pointsNonCashNotice: z.string().trim().min(10).max(1000).optional(),
      requireAdminApprovalAbovePoints: z.coerce.number().int().min(0).max(1_000_000).optional(),
      legalReviewRequired: z.boolean().optional(),
    })
    .optional(),
  dataPrivacyConsent: z
    .object({
      activePolicyVersion: z.string().trim().min(2).max(40).optional(),
      dpdpConsentSummary: z.string().trim().min(10).max(1000).optional(),
      protectPrivateContactsByDefault: z.boolean().optional(),
      legalReviewRequired: z.boolean().optional(),
    })
    .optional(),
});

export const adminVerifyBusinessSchema = z.object({
  businessVerificationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED']),
  indiaEligibilityStatus: z.enum(INDIA_ELIGIBILITY_STATUSES).optional(),
  isVerified: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const businessProfileTypeEnumSchema = z.enum(BUSINESS_PROFILE_TYPES);
