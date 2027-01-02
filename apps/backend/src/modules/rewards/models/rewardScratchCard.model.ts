import mongoose, { Document, Schema } from 'mongoose';
import {
  AccountRole,
  REWARD_LEVEL_KEYS,
  RewardLevelKey,
  SCRATCH_CARD_TRIGGERS,
  SCRATCH_PRIZE_TYPES,
  ScratchCardTriggerType,
  ScratchPrizeType,
} from '@vyonex/shared-types';

export interface ScratchPrizeSubdoc {
  prizeId: string;
  label: string;
  prizeType: ScratchPrizeType;
  pointsAmount: number;
  couponCode?: string;
  weight: number;
  totalStock: number;
  remainingStock: number;
}

export interface RewardScratchCampaignDocument extends Document {
  title: string;
  description: string;
  triggerType: ScratchCardTriggerType;
  minLevel: RewardLevelKey;
  eligibleRoles: AccountRole[];
  perUserMaxCards: number;
  startDate: Date;
  endDate?: Date;
  isActive: boolean;
  prizes: ScratchPrizeSubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

const prizeSubSchema = new Schema<ScratchPrizeSubdoc>(
  {
    prizeId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    prizeType: { type: String, enum: SCRATCH_PRIZE_TYPES, required: true },
    pointsAmount: { type: Number, default: 0, min: 0 },
    couponCode: { type: String, trim: true, uppercase: true },
    weight: { type: Number, required: true, min: 1 },
    totalStock: { type: Number, required: true, min: 0 },
    remainingStock: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const scratchCampaignSchema = new Schema<RewardScratchCampaignDocument>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    triggerType: { type: String, enum: SCRATCH_CARD_TRIGGERS, default: 'MANUAL_PROMO', index: true },
    minLevel: { type: String, enum: REWARD_LEVEL_KEYS, default: 'BRONZE' },
    eligibleRoles: { type: [String], default: [] },
    perUserMaxCards: { type: Number, default: 3, min: 1 },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date },
    isActive: { type: Boolean, default: true, index: true },
    prizes: { type: [prizeSubSchema], default: [] },
  },
  { collection: 'rewardScratchCampaigns', timestamps: true },
);

export const RewardScratchCampaignModel =
  (mongoose.models.RewardScratchCampaign as mongoose.Model<RewardScratchCampaignDocument> | undefined) ??
  mongoose.model<RewardScratchCampaignDocument>('RewardScratchCampaign', scratchCampaignSchema);

export interface UserScratchCardDocument extends Document {
  userId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  campaignTitle: string;
  status: 'UNSCRATCHED' | 'PROCESSING' | 'REVEALED' | 'EXPIRED';
  grantedReason: string;
  idempotencyKey?: string;
  awardedPrizeId?: string;
  awardedPrizeType?: ScratchPrizeType;
  awardedLabel?: string;
  awardedPoints?: number;
  awardedCouponCode?: string;
  revealedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userScratchCardSchema = new Schema<UserScratchCardDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    campaignId: {
      type: Schema.Types.ObjectId,
      ref: 'RewardScratchCampaign',
      required: true,
      index: true,
    },
    campaignTitle: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['UNSCRATCHED', 'PROCESSING', 'REVEALED', 'EXPIRED'],
      default: 'UNSCRATCHED',
      index: true,
    },
    grantedReason: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, unique: true, sparse: true },
    awardedPrizeId: { type: String },
    awardedPrizeType: { type: String, enum: SCRATCH_PRIZE_TYPES },
    awardedLabel: { type: String },
    awardedPoints: { type: Number },
    awardedCouponCode: { type: String },
    revealedAt: { type: Date },
    expiresAt: { type: Date, index: true },
  },
  { collection: 'userScratchCards', timestamps: true },
);

userScratchCardSchema.index({ userId: 1, status: 1, createdAt: -1 });

export const UserScratchCardModel =
  (mongoose.models.UserScratchCard as mongoose.Model<UserScratchCardDocument> | undefined) ??
  mongoose.model<UserScratchCardDocument>('UserScratchCard', userScratchCardSchema);
