import mongoose, { Document, Schema } from 'mongoose';
import {
  FRAUD_CASE_STATUSES,
  FraudCaseStatus,
  REFERRAL_STATUSES,
  ReferralStatus,
} from '@vyonex/shared-types';

export interface RewardAchievementDocument extends Document {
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

const achievementSchema = new Schema<RewardAchievementDocument>(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    description: { type: String, required: true },
    icon: { type: String, required: true },
    category: {
      type: String,
      enum: ['CREATOR', 'PROFESSIONAL', 'PROJECT', 'SPONSORSHIP', 'REFERRAL', 'LEARNING'],
      required: true,
    },
    rarity: { type: String, enum: ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'], default: 'COMMON' },
    conditionType: { type: String, required: true },
    targetValue: { type: Number, default: 1, min: 1 },
    bonusPoints: { type: Number, default: 0, min: 0 },
    isRecurring: { type: Boolean, default: false },
    isVisible: { type: Boolean, default: true },
  },
  { collection: 'rewardAchievements', timestamps: true },
);

export const RewardAchievementModel = mongoose.model<RewardAchievementDocument>(
  'RewardAchievement',
  achievementSchema,
);

export interface UserRewardAchievementDocument extends Document {
  userId: mongoose.Types.ObjectId;
  achievementId: mongoose.Types.ObjectId;
  achievementCode: string;
  progressValue: number;
  unlocked: boolean;
  unlockedAt?: Date;
}

const userAchSchema = new Schema<UserRewardAchievementDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    achievementId: {
      type: Schema.Types.ObjectId,
      ref: 'RewardAchievement',
      required: true,
      index: true,
    },
    achievementCode: { type: String, required: true },
    progressValue: { type: Number, default: 0, min: 0 },
    unlocked: { type: Boolean, default: false, index: true },
    unlockedAt: { type: Date },
  },
  { collection: 'userRewardAchievements', timestamps: true },
);

userAchSchema.index({ userId: 1, achievementId: 1 }, { unique: true });

export const UserRewardAchievementModel = mongoose.model<UserRewardAchievementDocument>(
  'UserRewardAchievement',
  userAchSchema,
);

export interface ReferralCampaignDocument extends Document {
  name: string;
  description: string;
  bonusPointsReferrer: number;
  bonusPointsReferee: number;
  maxReferralsPerUser: number;
  startDate: Date;
  endDate?: Date;
  isActive: boolean;
}

const refCampaignSchema = new Schema<ReferralCampaignDocument>(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    bonusPointsReferrer: { type: Number, required: true, min: 0 },
    bonusPointsReferee: { type: Number, default: 0, min: 0 },
    maxReferralsPerUser: { type: Number, default: 25, min: 1 },
    startDate: { type: Date, default: Date.now, index: true },
    endDate: { type: Date, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { collection: 'referralCampaigns', timestamps: true },
);

export const ReferralCampaignModel = mongoose.model<ReferralCampaignDocument>(
  'ReferralCampaign',
  refCampaignSchema,
);

export interface UserReferralCodeDocument extends Document {
  userId: mongoose.Types.ObjectId;
  code: string;
  createdAt: Date;
}

const refCodeSchema = new Schema<UserReferralCodeDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  },
  { collection: 'userReferralCodes', timestamps: { createdAt: true, updatedAt: false } },
);

export const UserReferralCodeModel = mongoose.model<UserReferralCodeDocument>(
  'UserReferralCode',
  refCodeSchema,
);

export interface ReferralRegistrationDocument extends Document {
  referrerUserId: mongoose.Types.ObjectId;
  referredUserId: mongoose.Types.ObjectId;
  referralCodeUsed: string;
  campaignId?: mongoose.Types.ObjectId;
  status: ReferralStatus;
  qualifiedActivitySummary?: string;
  riskFlags: string[];
  ipHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refRegSchema = new Schema<ReferralRegistrationDocument>(
  {
    referrerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referredUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    referralCodeUsed: { type: String, required: true, uppercase: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'ReferralCampaign' },
    status: { type: String, enum: REFERRAL_STATUSES, default: 'REGISTERED', index: true },
    qualifiedActivitySummary: { type: String },
    riskFlags: { type: [String], default: [] },
    ipHash: { type: String },
  },
  { collection: 'referralRegistrations', timestamps: true },
);

refRegSchema.index({ referrerUserId: 1, status: 1 });

export const ReferralRegistrationModel = mongoose.model<ReferralRegistrationDocument>(
  'ReferralRegistration',
  refRegSchema,
);

export interface ReferralConversionDocument extends Document {
  referralRegistrationId: mongoose.Types.ObjectId;
  referrerUserId: mongoose.Types.ObjectId;
  referredUserId: mongoose.Types.ObjectId;
  qualifyingActivitySource: string;
  pointsAwardedReferrer: number;
  pointsAwardedReferee: number;
  convertedAt: Date;
}

const refConvSchema = new Schema<ReferralConversionDocument>(
  {
    referralRegistrationId: {
      type: Schema.Types.ObjectId,
      ref: 'ReferralRegistration',
      required: true,
      unique: true,
    },
    referrerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referredUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    qualifyingActivitySource: { type: String, required: true },
    pointsAwardedReferrer: { type: Number, required: true, min: 0 },
    pointsAwardedReferee: { type: Number, default: 0, min: 0 },
    convertedAt: { type: Date, default: Date.now },
  },
  { collection: 'referralConversions', timestamps: false },
);

export const ReferralConversionModel = mongoose.model<ReferralConversionDocument>(
  'ReferralConversion',
  refConvSchema,
);

export interface RewardFraudCaseDocument extends Document {
  userId: mongoose.Types.ObjectId;
  transactionId?: mongoose.Types.ObjectId;
  referralId?: mongoose.Types.ObjectId;
  riskScore: number;
  riskReasons: string[];
  status: FraudCaseStatus;
  resolutionNotes?: string;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const fraudCaseSchema = new Schema<RewardFraudCaseDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'RewardTransaction' },
    referralId: { type: Schema.Types.ObjectId, ref: 'ReferralRegistration' },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    riskReasons: { type: [String], required: true },
    status: { type: String, enum: FRAUD_CASE_STATUSES, default: 'OPEN', index: true },
    resolutionNotes: { type: String, trim: true, maxlength: 500 },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'rewardFraudCases', timestamps: true },
);

export const RewardFraudCaseModel = mongoose.model<RewardFraudCaseDocument>(
  'RewardFraudCase',
  fraudCaseSchema,
);
