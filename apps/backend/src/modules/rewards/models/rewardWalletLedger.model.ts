import mongoose, { Document, Schema } from 'mongoose';
import {
  REWARD_ACTIVITY_SOURCES,
  REWARD_LEVEL_KEYS,
  REWARD_TRANSACTION_STATUSES,
  REWARD_TRANSACTION_TYPES,
  RewardActivitySource,
  RewardLevelKey,
  RewardTransactionStatus,
  RewardTransactionType,
} from '@vyonex/shared-types';

export interface RewardWalletDocument extends Document {
  userId: mongoose.Types.ObjectId;
  lifetimeEarnedPoints: number;
  availablePoints: number;
  pendingPoints: number;
  redeemedPoints: number;
  expiredPoints: number;
  reversedPoints: number;
  currentLevel: RewardLevelKey;
  achievementsVisibleOnProfile: boolean;
  rewardSuspended: boolean;
  suspensionReason?: string;
  levelHistory: Array<{
    fromLevel?: RewardLevelKey;
    toLevel: RewardLevelKey;
    achievedAt: Date;
    reason: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const walletSchema = new Schema<RewardWalletDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    lifetimeEarnedPoints: { type: Number, default: 0, min: 0 },
    availablePoints: { type: Number, default: 0, min: 0 },
    pendingPoints: { type: Number, default: 0, min: 0 },
    redeemedPoints: { type: Number, default: 0, min: 0 },
    expiredPoints: { type: Number, default: 0, min: 0 },
    reversedPoints: { type: Number, default: 0, min: 0 },
    currentLevel: {
      type: String,
      enum: REWARD_LEVEL_KEYS,
      default: 'BRONZE',
      required: true,
      index: true,
    },
    achievementsVisibleOnProfile: { type: Boolean, default: true },
    rewardSuspended: { type: Boolean, default: false },
    suspensionReason: { type: String, trim: true, maxlength: 300 },
    levelHistory: [
      {
        _id: false,
        fromLevel: { type: String, enum: REWARD_LEVEL_KEYS },
        toLevel: { type: String, enum: REWARD_LEVEL_KEYS, required: true },
        achievedAt: { type: Date, required: true },
        reason: { type: String, required: true },
      },
    ],
  },
  { collection: 'rewardWallets', timestamps: true },
);

export const RewardWalletModel = mongoose.model<RewardWalletDocument>(
  'RewardWallet',
  walletSchema,
);

export interface RewardTransactionDocument extends Document {
  userId: mongoose.Types.ObjectId;
  walletId: mongoose.Types.ObjectId;
  amount: number;
  transactionType: RewardTransactionType;
  activitySource: RewardActivitySource;
  relatedEntityType?: string;
  relatedEntityId?: string;
  description: string;
  status: RewardTransactionStatus;
  idempotencyKey: string;
  riskScore: number;
  riskReasons: string[];
  expiresAt?: Date;
  reversedTransactionId?: mongoose.Types.ObjectId;
  createdByAdminId?: mongoose.Types.ObjectId;
  auditReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const txSchema = new Schema<RewardTransactionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    walletId: { type: Schema.Types.ObjectId, ref: 'RewardWallet', required: true, index: true },
    amount: { type: Number, required: true },
    transactionType: {
      type: String,
      required: true,
      enum: REWARD_TRANSACTION_TYPES,
      index: true,
    },
    activitySource: {
      type: String,
      required: true,
      enum: REWARD_ACTIVITY_SOURCES,
      index: true,
    },
    relatedEntityType: { type: String, trim: true },
    relatedEntityId: { type: String, trim: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: REWARD_TRANSACTION_STATUSES,
      default: 'COMPLETED',
      index: true,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    riskScore: { type: Number, default: 0, min: 0, max: 100 },
    riskReasons: { type: [String], default: [] },
    expiresAt: { type: Date, index: true },
    reversedTransactionId: { type: Schema.Types.ObjectId, ref: 'RewardTransaction' },
    createdByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    auditReason: { type: String, trim: true, maxlength: 300 },
  },
  { collection: 'rewardTransactions', timestamps: true },
);

txSchema.index({ userId: 1, createdAt: -1 });
txSchema.index({ status: 1, expiresAt: 1 });

export const RewardTransactionModel = mongoose.model<RewardTransactionDocument>(
  'RewardTransaction',
  txSchema,
);

export interface RewardEventClaimDocument extends Document {
  claimKey: string;
  userId: mongoose.Types.ObjectId;
  activitySource: RewardActivitySource;
  entityId: string;
  pointsAwarded: number;
  createdAt: Date;
}

const claimSchema = new Schema<RewardEventClaimDocument>(
  {
    claimKey: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    activitySource: { type: String, required: true, enum: REWARD_ACTIVITY_SOURCES },
    entityId: { type: String, required: true },
    pointsAwarded: { type: Number, required: true },
  },
  { collection: 'rewardEventClaims', timestamps: { createdAt: true, updatedAt: false } },
);

export const RewardEventClaimModel = mongoose.model<RewardEventClaimDocument>(
  'RewardEventClaim',
  claimSchema,
);
