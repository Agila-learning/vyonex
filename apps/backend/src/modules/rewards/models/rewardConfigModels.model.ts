import mongoose, { Document, Schema } from 'mongoose';
import {
  AccountRole,
  REWARD_ACTIVITY_SOURCES,
  REWARD_LEVEL_KEYS,
  RewardActivitySource,
  RewardLevelKey,
} from '@vyonex/shared-types';

export interface RewardLevelDocument extends Document {
  key: RewardLevelKey;
  name: string;
  minLifetimePoints: number;
  maxLifetimePoints?: number | null;
  metallicHex: string;
  accentHex: string;
  benefits: string[];
  eligibilityNotes: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const rewardLevelSchema = new Schema<RewardLevelDocument>(
  {
    key: { type: String, required: true, unique: true, enum: REWARD_LEVEL_KEYS },
    name: { type: String, required: true, trim: true },
    minLifetimePoints: { type: Number, required: true, min: 0 },
    maxLifetimePoints: { type: Number, min: 0, default: null },
    metallicHex: { type: String, required: true },
    accentHex: { type: String, required: true },
    benefits: { type: [String], default: [] },
    eligibilityNotes: { type: String, default: 'Subject to active reward rules and configured store stock.' },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, required: true },
  },
  { collection: 'rewardLevels', timestamps: true },
);

rewardLevelSchema.index({ sortOrder: 1 });

export const RewardLevelModel = mongoose.model<RewardLevelDocument>(
  'RewardLevel',
  rewardLevelSchema,
);

export interface RewardPointRuleDocument extends Document {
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
  createdAt: Date;
  updatedAt: Date;
}

const pointRuleSchema = new Schema<RewardPointRuleDocument>(
  {
    code: { type: String, required: true, unique: true, enum: REWARD_ACTIVITY_SOURCES },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    points: { type: Number, required: true, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
    maxDailyPoints: { type: Number, default: 500, min: 0 },
    maxMonthlyPoints: { type: Number, default: 5000, min: 0 },
    eligibleRoles: { type: [String], default: [] },
    minimumActivityThreshold: { type: Number, default: 1, min: 1 },
    pointsExpiryDays: { type: Number, min: 1 },
    requiresManualApproval: { type: Boolean, default: false },
    campaignBonusMultiplier: { type: Number, default: 1, min: 1 },
  },
  { collection: 'rewardPointRules', timestamps: true },
);

export const RewardPointRuleModel = mongoose.model<RewardPointRuleDocument>(
  'RewardPointRule',
  pointRuleSchema,
);

export interface RewardPlatformConfigDocument extends Document {
  singletonKey: string;
  rewardsEnabled: boolean;
  defaultPointsExpiryDays: number;
  levelReviewMode: 'PERMANENT' | 'PERIODIC_ANNUAL';
  suspiciousRiskThreshold: number;
  highValueAdjustmentThreshold: number;
  reservationExpiryHours: number;
  pointsNotCashDisclosure: string;
  createdAt: Date;
  updatedAt: Date;
}

const platformConfigSchema = new Schema<RewardPlatformConfigDocument>(
  {
    singletonKey: { type: String, required: true, unique: true, default: 'GLOBAL' },
    rewardsEnabled: { type: Boolean, default: true },
    defaultPointsExpiryDays: { type: Number, default: 365, min: 30 },
    levelReviewMode: { type: String, enum: ['PERMANENT', 'PERIODIC_ANNUAL'], default: 'PERMANENT' },
    suspiciousRiskThreshold: { type: Number, default: 65, min: 10, max: 100 },
    highValueAdjustmentThreshold: { type: Number, default: 1000, min: 50 },
    reservationExpiryHours: { type: Number, default: 72, min: 1 },
    pointsNotCashDisclosure: {
      type: String,
      default:
        'VYONEX Reward Points are loyalty units for eligible ecosystem perks and partner offers. Points do not constitute legal tender or cash.',
    },
  },
  { collection: 'rewardPlatformConfigs', timestamps: true },
);

export const RewardPlatformConfigModel = mongoose.model<RewardPlatformConfigDocument>(
  'RewardPlatformConfig',
  platformConfigSchema,
);
