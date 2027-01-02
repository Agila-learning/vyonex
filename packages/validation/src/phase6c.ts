import { z } from 'zod';
import {
  COUPON_DISCOUNT_TYPES,
  EXPERIENCE_APP_STATUSES,
  FRAUD_CASE_STATUSES,
  REDEMPTION_METHODS,
  REWARD_ACTIVITY_SOURCES,
  REWARD_CATALOG_CATEGORIES,
  REWARD_LEVEL_KEYS,
  SCRATCH_CARD_TRIGGERS,
  SCRATCH_PRIZE_TYPES,
} from '@vyonex/shared-types';
import { allRoleSchema } from './roles';
import { optionalHttpUrlSchema } from './url';

export const updateRewardLevelSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  minLifetimePoints: z.coerce.number().int().min(0).optional(),
  maxLifetimePoints: z.coerce.number().int().min(0).optional().nullable(),
  benefits: z.array(z.string().trim().min(2).max(160)).max(20).optional(),
  eligibilityNotes: z.string().trim().max(400).optional(),
  isActive: z.boolean().optional(),
});

export const upsertPointRuleSchema = z.object({
  code: z.enum(REWARD_ACTIVITY_SOURCES),
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(5).max(300),
  points: z.coerce.number().int().min(0).max(50000),
  isActive: z.boolean().default(true),
  maxDailyPoints: z.coerce.number().int().min(0).max(100000).default(500),
  maxMonthlyPoints: z.coerce.number().int().min(0).max(500000).default(5000),
  eligibleRoles: z.array(allRoleSchema).default([]),
  minimumActivityThreshold: z.coerce.number().int().min(1).default(1),
  pointsExpiryDays: z.coerce.number().int().min(1).max(3650).optional(),
  requiresManualApproval: z.boolean().default(false),
  campaignBonusMultiplier: z.coerce.number().min(1).max(10).default(1),
});

export const updatePointRuleSchema = upsertPointRuleSchema.partial();

export const createOrUpdateCatalogRewardSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1200),
  category: z.enum(REWARD_CATALOG_CATEGORIES),
  imageUrl: optionalHttpUrlSchema(),
  pointsRequired: z.coerce.number().int().min(1).max(1000000),
  minLevel: z.enum(REWARD_LEVEL_KEYS).default('BRONZE'),
  totalQuantity: z.coerce.number().int().min(1).max(100000),
  perUserLimit: z.coerce.number().int().min(1).max(50).default(1),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  termsAndConditions: z.string().trim().min(5).max(2000),
  partnerName: z.string().trim().max(120).optional(),
  redemptionMethod: z.enum(REDEMPTION_METHODS),
  externalBookingUrl: optionalHttpUrlSchema(),
  requiresAdminApproval: z.boolean().default(false),
  requiresActiveSubscription: z.boolean().default(false),
  isExperience: z.boolean().default(false),
  experienceLocation: z.string().trim().max(140).optional(),
  experienceDate: z.string().datetime().optional(),
  applicationDeadline: z.string().datetime().optional(),
  selectionCriteria: z.string().trim().max(500).optional(),
  isFeatured: z.boolean().default(false),
  status: z.enum(['ACTIVE', 'PAUSED', 'EXHAUSTED', 'EXPIRED']).default('ACTIVE'),
});

export const updateCatalogRewardSchema = createOrUpdateCatalogRewardSchema.partial();

export const redeemRewardSchema = z.object({
  rewardId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid reward ID'),
  couponCode: z.string().trim().max(40).optional(),
  confirmTerms: z.boolean().refine((v) => v === true, 'Confirm reward terms before redeeming'),
});

export const applyExperienceRewardSchema = z.object({
  rewardId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid reward ID'),
  statement: z.string().trim().min(15, 'Provide application motivation (min 15 chars)').max(1000),
});

export const reviewExperienceApplicationSchema = z.object({
  status: z.enum(EXPERIENCE_APP_STATUSES),
  adminNotes: z.string().trim().min(3).max(500),
});

export const createCouponSchema = z.object({
  code: z.string().trim().min(4).max(32).toUpperCase(),
  rewardId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  partnerName: z.string().trim().max(100).optional(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(500),
  discountType: z.enum(COUPON_DISCOUNT_TYPES),
  discountLabel: z.string().trim().min(2).max(60),
  startDate: z.string().datetime().optional(),
  expiryDate: z.string().datetime(),
  maxRedemptions: z.coerce.number().int().min(1).max(100000),
  perUserLimit: z.coerce.number().int().min(1).max(10).default(1),
  eligibleLevels: z.array(z.enum(REWARD_LEVEL_KEYS)).min(1).default(['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND']),
  eligibleRoles: z.array(allRoleSchema).default([]),
  termsAndConditions: z.string().trim().min(5).max(1000),
  isActive: z.boolean().default(true),
});

export const createReferralCampaignSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(500),
  bonusPointsReferrer: z.coerce.number().int().min(1).max(10000),
  bonusPointsReferee: z.coerce.number().int().min(0).max(10000).default(0),
  maxReferralsPerUser: z.coerce.number().int().min(1).max(1000).default(25),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  isActive: z.boolean().default(true),
});

export const adminAdjustPointsSchema = z.object({
  pointsDelta: z.coerce.number().int().refine((v) => v !== 0, 'Point adjustment cannot be zero'),
  transactionType: z.enum(['ADMIN_ADJUSTMENT', 'BONUS', 'REVERSED', 'REFUND']).default('ADMIN_ADJUSTMENT'),
  reason: z.string().trim().min(5, 'Audit reason is required (min 5 chars)').max(300),
});

export const adminReviewRedemptionSchema = z.object({
  notes: z.string().trim().min(3).max(400),
  voucherReference: z.string().trim().max(120).optional(),
});

export const resolveFraudCaseSchema = z.object({
  status: z.enum(FRAUD_CASE_STATUSES),
  resolutionNotes: z.string().trim().min(5).max(500),
  reverseTransaction: z.boolean().default(false),
  suspendUserRewards: z.boolean().default(false),
});

export const updateRewardPlatformConfigSchema = z.object({
  rewardsEnabled: z.boolean().optional(),
  defaultPointsExpiryDays: z.coerce.number().int().min(30).max(3650).optional(),
  levelReviewMode: z.enum(['PERMANENT', 'PERIODIC_ANNUAL']).optional(),
  suspiciousRiskThreshold: z.coerce.number().int().min(10).max(100).optional(),
  highValueAdjustmentThreshold: z.coerce.number().int().min(50).max(100000).optional(),
  reservationExpiryHours: z.coerce.number().int().min(1).max(720).optional(),
});

export const updateRewardVisibilitySchema = z.object({
  achievementsVisibleOnProfile: z.boolean(),
});

export const scratchPrizeTierInputSchema = z.object({
  prizeId: z.string().trim().min(2).max(40),
  label: z.string().trim().min(2).max(100),
  prizeType: z.enum(SCRATCH_PRIZE_TYPES),
  pointsAmount: z.coerce.number().int().min(0).max(50000).default(0),
  couponCode: z.string().trim().max(32).optional(),
  weight: z.coerce.number().int().min(1).max(10000),
  totalStock: z.coerce.number().int().min(1).max(1000000),
});

export const createScratchCampaignSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(500),
  triggerType: z.enum(SCRATCH_CARD_TRIGGERS).default('MANUAL_PROMO'),
  minLevel: z.enum(REWARD_LEVEL_KEYS).default('BRONZE'),
  eligibleRoles: z.array(allRoleSchema).default([]),
  perUserMaxCards: z.coerce.number().int().min(1).max(100).default(3),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  isActive: z.boolean().default(true),
  prizes: z.array(scratchPrizeTierInputSchema).min(1).max(10),
});

export const grantScratchCardSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid user ID'),
  campaignId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid campaign ID'),
  grantedReason: z.string().trim().min(3).max(200).default('Promotional reward card'),
  expiresHours: z.coerce.number().int().min(1).max(2160).optional(),
});

export type CreateOrUpdateCatalogRewardInput = z.infer<typeof createOrUpdateCatalogRewardSchema>;
export type RedeemRewardInput = z.infer<typeof redeemRewardSchema>;
export type AdminAdjustPointsInput = z.infer<typeof adminAdjustPointsSchema>;
