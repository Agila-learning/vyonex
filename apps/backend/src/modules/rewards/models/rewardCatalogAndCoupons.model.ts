import mongoose, { Document, Schema } from 'mongoose';
import {
  AccountRole,
  COUPON_DISCOUNT_TYPES,
  CouponDiscountType,
  EXPERIENCE_APP_STATUSES,
  ExperienceAppStatus,
  REDEMPTION_METHODS,
  REDEMPTION_STATUSES,
  RedemptionMethod,
  RedemptionStatus,
  REWARD_CATALOG_CATEGORIES,
  REWARD_LEVEL_KEYS,
  RewardCatalogCategory,
  RewardLevelKey,
} from '@vyonex/shared-types';

export interface RewardCategoryDocument extends Document {
  key: RewardCatalogCategory;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

const categorySchema = new Schema<RewardCategoryDocument>(
  {
    key: { type: String, required: true, unique: true, enum: REWARD_CATALOG_CATEGORIES },
    name: { type: String, required: true },
    description: { type: String, required: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'rewardCategories', timestamps: true },
);

export const RewardCategoryModel = mongoose.model<RewardCategoryDocument>(
  'RewardCategory',
  categorySchema,
);

export interface RewardCatalogDocument extends Document {
  name: string;
  description: string;
  category: RewardCatalogCategory;
  imageUrl?: string;
  pointsRequired: number;
  minLevel: RewardLevelKey;
  totalQuantity: number;
  remainingQuantity: number;
  perUserLimit: number;
  startDate?: Date;
  endDate?: Date;
  termsAndConditions: string;
  partnerName?: string;
  redemptionMethod: RedemptionMethod;
  externalBookingUrl?: string;
  requiresAdminApproval: boolean;
  requiresActiveSubscription: boolean;
  isExperience: boolean;
  experienceLocation?: string;
  experienceDate?: Date;
  applicationDeadline?: Date;
  selectionCriteria?: string;
  isFeatured: boolean;
  status: 'ACTIVE' | 'PAUSED' | 'EXHAUSTED' | 'EXPIRED';
  createdAt: Date;
  updatedAt: Date;
}

const catalogSchema = new Schema<RewardCatalogDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 1200 },
    category: { type: String, required: true, enum: REWARD_CATALOG_CATEGORIES, index: true },
    imageUrl: { type: String, trim: true },
    pointsRequired: { type: Number, required: true, min: 1 },
    minLevel: { type: String, enum: REWARD_LEVEL_KEYS, default: 'BRONZE' },
    totalQuantity: { type: Number, required: true, min: 0 },
    remainingQuantity: { type: Number, required: true, min: 0 },
    perUserLimit: { type: Number, default: 1, min: 1 },
    startDate: { type: Date },
    endDate: { type: Date },
    termsAndConditions: { type: String, required: true },
    partnerName: { type: String, trim: true },
    redemptionMethod: { type: String, required: true, enum: REDEMPTION_METHODS },
    externalBookingUrl: { type: String, trim: true },
    requiresAdminApproval: { type: Boolean, default: false },
    requiresActiveSubscription: { type: Boolean, default: false },
    isExperience: { type: Boolean, default: false, index: true },
    experienceLocation: { type: String, trim: true },
    experienceDate: { type: Date },
    applicationDeadline: { type: Date },
    selectionCriteria: { type: String, trim: true },
    isFeatured: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED', 'EXHAUSTED', 'EXPIRED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  { collection: 'rewardCatalog', timestamps: true },
);

catalogSchema.index({ status: 1, category: 1, pointsRequired: 1 });

export const RewardCatalogModel = mongoose.model<RewardCatalogDocument>(
  'RewardCatalog',
  catalogSchema,
);

export interface RewardRedemptionDocument extends Document {
  userId: mongoose.Types.ObjectId;
  rewardId: mongoose.Types.ObjectId;
  rewardName: string;
  category: RewardCatalogCategory;
  pointsSpent: number;
  status: RedemptionStatus;
  redemptionMethod: RedemptionMethod;
  issuedCouponCode?: string;
  voucherReference?: string;
  fulfilmentNotes?: string;
  reservationExpiresAt?: Date;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  fulfilledAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const redemptionSchema = new Schema<RewardRedemptionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rewardId: { type: Schema.Types.ObjectId, ref: 'RewardCatalog', required: true, index: true },
    rewardName: { type: String, required: true },
    category: { type: String, required: true, enum: REWARD_CATALOG_CATEGORIES },
    pointsSpent: { type: Number, required: true, min: 1 },
    status: { type: String, enum: REDEMPTION_STATUSES, default: 'RESERVED', index: true },
    redemptionMethod: { type: String, required: true, enum: REDEMPTION_METHODS },
    issuedCouponCode: { type: String },
    voucherReference: { type: String },
    fulfilmentNotes: { type: String },
    reservationExpiresAt: { type: Date, index: true },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    fulfilledAt: { type: Date },
    cancelledAt: { type: Date },
  },
  { collection: 'rewardRedemptions', timestamps: true },
);

redemptionSchema.index({ userId: 1, createdAt: -1 });
redemptionSchema.index({ status: 1, reservationExpiresAt: 1 });

export const RewardRedemptionModel = mongoose.model<RewardRedemptionDocument>(
  'RewardRedemption',
  redemptionSchema,
);

export interface RewardCouponDocument extends Document {
  code: string;
  rewardId?: mongoose.Types.ObjectId;
  partnerName?: string;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  discountLabel: string;
  startDate: Date;
  expiryDate: Date;
  maxRedemptions: number;
  usedCount: number;
  perUserLimit: number;
  eligibleLevels: RewardLevelKey[];
  eligibleRoles: AccountRole[];
  termsAndConditions: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const couponSchema = new Schema<RewardCouponDocument>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    rewardId: { type: Schema.Types.ObjectId, ref: 'RewardCatalog' },
    partnerName: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    discountType: { type: String, required: true, enum: COUPON_DISCOUNT_TYPES },
    discountLabel: { type: String, required: true },
    startDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, required: true, index: true },
    maxRedemptions: { type: Number, required: true, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    perUserLimit: { type: Number, default: 1, min: 1 },
    eligibleLevels: { type: [String], default: ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'] },
    eligibleRoles: { type: [String], default: [] },
    termsAndConditions: { type: String, required: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { collection: 'rewardCoupons', timestamps: true },
);

export const RewardCouponModel = mongoose.model<RewardCouponDocument>(
  'RewardCoupon',
  couponSchema,
);

export interface RewardCouponRedemptionDocument extends Document {
  couponId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  redemptionId?: mongoose.Types.ObjectId;
  couponCode: string;
  redeemedAt: Date;
}

const couponRedemptionSchema = new Schema<RewardCouponRedemptionDocument>(
  {
    couponId: { type: Schema.Types.ObjectId, ref: 'RewardCoupon', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    redemptionId: { type: Schema.Types.ObjectId, ref: 'RewardRedemption' },
    couponCode: { type: String, required: true },
    redeemedAt: { type: Date, default: Date.now },
  },
  { collection: 'rewardCouponRedemptions', timestamps: false },
);

couponRedemptionSchema.index({ couponId: 1, userId: 1 });

export const RewardCouponRedemptionModel = mongoose.model<RewardCouponRedemptionDocument>(
  'RewardCouponRedemption',
  couponRedemptionSchema,
);

export interface RewardExperienceApplicationDocument extends Document {
  userId: mongoose.Types.ObjectId;
  rewardId: mongoose.Types.ObjectId;
  rewardName: string;
  userLevelAtApply: RewardLevelKey;
  pointsHeld: number;
  statement: string;
  status: ExperienceAppStatus;
  adminNotes?: string;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const experienceAppSchema = new Schema<RewardExperienceApplicationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rewardId: { type: Schema.Types.ObjectId, ref: 'RewardCatalog', required: true, index: true },
    rewardName: { type: String, required: true },
    userLevelAtApply: { type: String, enum: REWARD_LEVEL_KEYS, required: true },
    pointsHeld: { type: Number, default: 0, min: 0 },
    statement: { type: String, required: true, maxlength: 1000 },
    status: { type: String, enum: EXPERIENCE_APP_STATUSES, default: 'APPLIED', index: true },
    adminNotes: { type: String, trim: true, maxlength: 500 },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'rewardExperienceApplications', timestamps: true },
);

experienceAppSchema.index({ userId: 1, rewardId: 1 }, { unique: true });

export const RewardExperienceApplicationModel = mongoose.model<RewardExperienceApplicationDocument>(
  'RewardExperienceApplication',
  experienceAppSchema,
);
