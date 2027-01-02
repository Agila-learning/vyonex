import { AccountRole } from './index';

export const REWARD_LEVEL_KEYS = [
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'DIAMOND',
] as const;
export type RewardLevelKey = (typeof REWARD_LEVEL_KEYS)[number];

export const REWARD_TRANSACTION_TYPES = [
  'EARNED',
  'PENDING',
  'APPROVED',
  'REDEEMED',
  'EXPIRED',
  'REVERSED',
  'ADMIN_ADJUSTMENT',
  'BONUS',
  'REFUND',
] as const;
export type RewardTransactionType = (typeof REWARD_TRANSACTION_TYPES)[number];

export const REWARD_TRANSACTION_STATUSES = [
  'COMPLETED',
  'PENDING_REVIEW',
  'REVERSED',
  'EXPIRED',
] as const;
export type RewardTransactionStatus = (typeof REWARD_TRANSACTION_STATUSES)[number];

export const REWARD_ACTIVITY_SOURCES = [
  'PROFILE_COMPLETED',
  'PROFILE_VERIFIED',
  'VIDEO_PUBLISHED',
  'EDUCATIONAL_VIDEO_PUBLISHED',
  'VIDEO_QUALIFIED_VIEWS',
  'VIDEO_GENUINE_SAVES',
  'VIDEO_TRANSLATED',
  'PROJECT_PUBLISHED',
  'PROJECT_MILESTONE_APPROVED',
  'PROJECT_COMPLETED',
  'ELIGIBLE_PROJECT_CONTRIBUTION',
  'BUSINESS_COLLABORATION_COMPLETED',
  'CLIENT_REFERRAL_QUALIFIED',
  'VERIFIED_BUSINESS_INTRODUCTION',
  'SPONSORSHIP_CAMPAIGN_COMPLETED',
  'AFFILIATE_VALID_CONVERSION',
  'REFERRAL_QUALIFIED',
  'BUSINESS_CHALLENGE_COMPLETED',
  'EVENT_ATTENDED',
  'ACHIEVEMENT_BONUS',
  'ADMIN_ADJUSTMENT',
  'STORE_REDEMPTION',
  'EXPERIENCE_APPLICATION',
] as const;
export type RewardActivitySource = (typeof REWARD_ACTIVITY_SOURCES)[number];

export const REWARD_CATALOG_CATEGORIES = [
  'BUSINESS_COUPONS',
  'LEARNING_TRAINING',
  'SOFTWARE_TECH',
  'NETWORKING_EVENTS',
  'BUSINESS_CONSULTATION',
  'PROFESSIONAL_SERVICES',
  'TRAVEL_EXPERIENCES',
  'MERCHANDISE',
  'PARTNER_OFFERS',
  'EXCLUSIVE_TIER_REWARDS',
] as const;
export type RewardCatalogCategory = (typeof REWARD_CATALOG_CATEGORIES)[number];

export const REDEMPTION_METHODS = [
  'COUPON_CODE',
  'QR_CODE',
  'VOUCHER',
  'EXTERNAL_LINK',
  'ADMIN_FULFILMENT',
  'PARTNER_CONFIRMED',
] as const;
export type RedemptionMethod = (typeof REDEMPTION_METHODS)[number];

export const REDEMPTION_STATUSES = [
  'RESERVED',
  'PENDING_APPROVAL',
  'APPROVED',
  'FULFILLED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];

export const COUPON_DISCOUNT_TYPES = [
  'FIXED_VALUE',
  'PERCENTAGE',
  'FREE_SERVICE',
  'SPECIAL_OFFER',
  'PARTNER_OFFER',
  'EVENT_ACCESS',
  'LIMITED_TIME',
] as const;
export type CouponDiscountType = (typeof COUPON_DISCOUNT_TYPES)[number];

export const EXPERIENCE_APP_STATUSES = [
  'APPLIED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'WAITLISTED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ExperienceAppStatus = (typeof EXPERIENCE_APP_STATUSES)[number];

export const REFERRAL_STATUSES = [
  'REGISTERED',
  'VERIFIED',
  'QUALIFIED',
  'REJECTED',
  'FLAGGED_FRAUD',
] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const FRAUD_CASE_STATUSES = [
  'OPEN',
  'UNDER_REVIEW',
  'DISMISSED',
  'POINTS_REVERSED',
  'USER_SUSPENDED',
] as const;
export type FraudCaseStatus = (typeof FRAUD_CASE_STATUSES)[number];

export interface RewardLevelConfig {
  id: string;
  key: RewardLevelKey;
  name: string;
  minLifetimePoints: number;
  maxLifetimePoints?: number;
  metallicHex: string;
  accentHex: string;
  benefits: string[];
  eligibilityNotes: string;
  isActive: boolean;
  sortOrder: number;
}

export interface RewardLevelHistoryEntry {
  fromLevel?: RewardLevelKey;
  toLevel: RewardLevelKey;
  achievedAt: string;
  reason: string;
}

export interface RewardWallet {
  id: string;
  userId: string;
  lifetimeEarnedPoints: number;
  availablePoints: number;
  pendingPoints: number;
  redeemedPoints: number;
  expiredPoints: number;
  reversedPoints: number;
  currentLevel: RewardLevelKey;
  nextLevel?: RewardLevelKey;
  pointsToNextLevel: number;
  progressPercent: number;
  achievementsVisibleOnProfile: boolean;
  rewardSuspended: boolean;
  suspensionReason?: string;
  levelHistory: RewardLevelHistoryEntry[];
  updatedAt: string;
  createdAt: string;
}

export interface RewardTransaction {
  id: string;
  userId: string;
  amount: number;
  transactionType: RewardTransactionType;
  activitySource: RewardActivitySource;
  relatedEntityType?: string;
  relatedEntityId?: string;
  description: string;
  status: RewardTransactionStatus;
  idempotencyKey: string;
  riskScore?: number;
  riskReasons?: string[];
  expiresAt?: string;
  reversedTransactionId?: string;
  createdByAdminId?: string;
  auditReason?: string;
  createdAt: string;
}

export interface RewardPointRule {
  id: string;
  code: RewardActivitySource;
  title: string;
  description: string;
  points: number;
  isActive: boolean;
  maxDailyPoints: number;
  maxMonthlyPoints: number;
  eligibleRoles: AccountRole[];
  minimumActivityThreshold: number;
  pointsExpiryDays?: number;
  requiresManualApproval: boolean;
  campaignBonusMultiplier: number;
  updatedAt: string;
}

export interface RewardAchievement {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  category: 'CREATOR' | 'PROFESSIONAL' | 'PROJECT' | 'SPONSORSHIP' | 'REFERRAL' | 'LEARNING';
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  conditionType: string;
  targetValue: number;
  bonusPoints: number;
  isRecurring: boolean;
  isVisible: boolean;
}

export interface UserRewardAchievement {
  id: string;
  userId: string;
  achievementId: string;
  achievement: RewardAchievement;
  progressValue: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export interface RewardCatalogItem {
  id: string;
  name: string;
  description: string;
  category: RewardCatalogCategory;
  imageUrl?: string;
  pointsRequired: number;
  minLevel: RewardLevelKey;
  totalQuantity: number;
  remainingQuantity: number;
  perUserLimit: number;
  startDate?: string;
  endDate?: string;
  termsAndConditions: string;
  partnerName?: string;
  redemptionMethod: RedemptionMethod;
  externalBookingUrl?: string;
  requiresAdminApproval: boolean;
  requiresActiveSubscription: boolean;
  isExperience: boolean;
  experienceLocation?: string;
  experienceDate?: string;
  applicationDeadline?: string;
  selectionCriteria?: string;
  isFeatured: boolean;
  status: 'ACTIVE' | 'PAUSED' | 'EXHAUSTED' | 'EXPIRED';
  createdAt: string;
}

export interface RewardRedemption {
  id: string;
  userId: string;
  rewardId: string;
  rewardName: string;
  category: RewardCatalogCategory;
  pointsSpent: number;
  status: RedemptionStatus;
  redemptionMethod: RedemptionMethod;
  issuedCouponCode?: string;
  voucherReference?: string;
  fulfilmentNotes?: string;
  reservationExpiresAt?: string;
  reviewedByAdminId?: string;
  fulfilledAt?: string;
  cancelledAt?: string;
  createdAt: string;
}

export interface RewardCoupon {
  id: string;
  code: string;
  rewardId?: string;
  partnerName?: string;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  discountLabel: string;
  startDate: string;
  expiryDate: string;
  maxRedemptions: number;
  usedCount: number;
  perUserLimit: number;
  eligibleLevels: RewardLevelKey[];
  eligibleRoles: AccountRole[];
  termsAndConditions: string;
  isActive: boolean;
}

export interface ReferralCampaign {
  id: string;
  name: string;
  description: string;
  bonusPointsReferrer: number;
  bonusPointsReferee: number;
  maxReferralsPerUser: number;
  startDate: string;
  endDate?: string;
  isActive: boolean;
}

export interface ReferralRecord {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredUserName?: string;
  referralCodeUsed: string;
  status: ReferralStatus;
  qualifiedActivitySummary?: string;
  pointsAwarded: number;
  riskFlags: string[];
  createdAt: string;
  qualifiedAt?: string;
}

export interface ReferralSummaryResponse {
  referralCode: string;
  shareUrl: string;
  totalReferrals: number;
  qualifiedReferrals: number;
  pendingReferrals: number;
  earnedReferralPoints: number;
  activeCampaign?: ReferralCampaign | null;
}

export interface RewardExperienceApplication {
  id: string;
  userId: string;
  userName?: string;
  rewardId: string;
  rewardName: string;
  userLevelAtApply: RewardLevelKey;
  pointsHeld: number;
  statement: string;
  status: ExperienceAppStatus;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RewardFraudCase {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  transactionId?: string;
  referralId?: string;
  riskScore: number;
  riskReasons: string[];
  status: FraudCaseStatus;
  resolutionNotes?: string;
  reviewedByAdminId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RewardPlatformConfig {
  rewardsEnabled: boolean;
  defaultPointsExpiryDays: number;
  levelReviewMode: 'PERMANENT' | 'PERIODIC_ANNUAL';
  suspiciousRiskThreshold: number;
  highValueAdjustmentThreshold: number;
  reservationExpiryHours: number;
  pointsNotCashDisclosure: string;
  updatedAt?: string;
}

export interface RewardDashboardResponse {
  wallet: RewardWallet;
  levels: RewardLevelConfig[];
  recentTransactions: RewardTransaction[];
  unlockedAchievements: UserRewardAchievement[];
  featuredRewards: RewardCatalogItem[];
  referralSummary: ReferralSummaryResponse;
  config: RewardPlatformConfig;
}

export interface AdminRewardAnalyticsSummary {
  totalPointsIssued: number;
  totalRedeemablePoints: number;
  totalPointsRedeemed: number;
  totalPointsExpired: number;
  totalPointsReversed: number;
  activeRewardUsers: number;
  usersByLevel: Record<RewardLevelKey, number>;
  redemptionRatePercent: number;
  fulfilledRedemptionsCount: number;
  pendingRedemptionsCount: number;
  pendingExperienceAppsCount: number;
  qualifiedReferralsCount: number;
  openFraudCasesCount: number;
}

export const SCRATCH_PRIZE_TYPES = ['POINTS', 'COUPON', 'BETTER_LUCK'] as const;
export type ScratchPrizeType = (typeof SCRATCH_PRIZE_TYPES)[number];

export const SCRATCH_CARD_TRIGGERS = [
  'MANUAL_PROMO',
  'MILESTONE',
  'MILESTONE_VIDEO',
  'ROLE_VERIFIED',
  'SUBSCRIPTION_START',
  'SUBSCRIPTION_ACTIVE',
  'REFERRAL_QUALIFIED',
  'ADMIN_GRANT',
] as const;
export type ScratchCardTriggerType = (typeof SCRATCH_CARD_TRIGGERS)[number];

export interface ScratchPrizeTierConfig {
  prizeId: string;
  label: string;
  prizeType: ScratchPrizeType;
  pointsAmount: number;
  couponCode?: string;
  weight: number;
  totalStock: number;
  remainingStock: number;
}

export interface RewardScratchCampaignItem {
  id: string;
  title: string;
  description: string;
  triggerType: ScratchCardTriggerType;
  minLevel: RewardLevelKey;
  eligibleRoles: AccountRole[];
  perUserMaxCards: number;
  startDate: string;
  endDate?: string;
  isActive: boolean;
  prizes: ScratchPrizeTierConfig[];
  createdAt: string;
  updatedAt: string;
}

export interface UserScratchCardItem {
  id: string;
  userId: string;
  campaignId: string;
  campaignTitle: string;
  status: 'UNSCRATCHED' | 'REVEALED' | 'EXPIRED';
  grantedReason: string;
  awardedPrizeId?: string;
  awardedPrizeType?: ScratchPrizeType;
  awardedLabel?: string;
  awardedPoints?: number;
  awardedCouponCode?: string;
  revealedAt?: string;
  expiresAt?: string;
  createdAt: string;
}
