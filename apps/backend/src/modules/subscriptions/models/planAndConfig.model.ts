import mongoose, { Document, Schema } from 'mongoose';
import {
  SUBSCRIPTION_PLAN_TIERS,
  SubscriptionPlanTier,
} from '@vyonex/shared-types';

export interface SubscriptionPlanDocument extends Document {
  code: string;
  name: string;
  description: string;
  tier: SubscriptionPlanTier;
  amountPaise: number;
  currency: 'INR';
  interval: 'monthly' | 'yearly';
  intervalCount: number;
  trialDays: number;
  razorpayPlanId?: string;
  benefits: string[];
  isActive: boolean;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPlanSchema = new Schema<SubscriptionPlanDocument>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    tier: { type: String, enum: SUBSCRIPTION_PLAN_TIERS, required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    interval: { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
    intervalCount: { type: Number, default: 1, min: 1 },
    trialDays: { type: Number, default: 7, min: 0 },
    razorpayPlanId: { type: String, trim: true },
    benefits: { type: [String], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    isDefault: { type: Boolean, default: false },
  },
  { collection: 'subscriptionPlans', timestamps: true },
);

export const SubscriptionPlanModel = mongoose.model<SubscriptionPlanDocument>(
  'SubscriptionPlan',
  subscriptionPlanSchema,
);

export interface SubscriptionEntitlementDocument extends Document {
  featureKey: string;
  name: string;
  module: string;
  description: string;
  requiredTier: SubscriptionPlanTier;
  isEnforced: boolean;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionEntitlementSchema = new Schema<SubscriptionEntitlementDocument>(
  {
    featureKey: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    module: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    requiredTier: { type: String, enum: SUBSCRIPTION_PLAN_TIERS, default: 'FREE' },
    isEnforced: { type: Boolean, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'subscriptionEntitlements', timestamps: true },
);

export const SubscriptionEntitlementModel = mongoose.model<SubscriptionEntitlementDocument>(
  'SubscriptionEntitlement',
  subscriptionEntitlementSchema,
);

export interface SubscriptionPlatformConfigDocument extends Document {
  singletonKey: string;
  defaultTrialDays: number;
  gracePeriodDays: number;
  monthlyPricePaise: number;
  currency: 'INR';
  upiAutoPayEnabled: boolean;
  cardsRecurringEnabled: boolean;
  emandateEnabled: boolean;
  gstEnabled: boolean;
  gstPercent: number;
  merchantLegalName: string;
  merchantGstin?: string;
  merchantAddress?: string;
  benefitsList: string[];
  cancellationPolicySummary: string;
  trialCancellationEndsImmediately: boolean;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const subscriptionPlatformConfigSchema = new Schema<SubscriptionPlatformConfigDocument>(
  {
    singletonKey: { type: String, default: 'GLOBAL', unique: true },
    defaultTrialDays: { type: Number, default: 7, min: 1 },
    gracePeriodDays: { type: Number, default: 3, min: 0 },
    monthlyPricePaise: { type: Number, default: 14900, min: 100 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    upiAutoPayEnabled: { type: Boolean, default: true },
    cardsRecurringEnabled: { type: Boolean, default: true },
    emandateEnabled: { type: Boolean, default: true },
    gstEnabled: { type: Boolean, default: false },
    gstPercent: { type: Number, default: 0, min: 0, max: 28 },
    merchantLegalName: { type: String, default: 'VYONEX Technologies' },
    merchantGstin: { type: String, trim: true },
    merchantAddress: { type: String, trim: true },
    benefitsList: {
      type: [String],
      default: [
        'Full access to FIC VYONEX Pro Creator & Brand Analytics dashboards',
        'Detailed Video Performance & Audience Completion Metrics',
        'Unlimited Business Project Proposals & Priority Discovery',
        'Affiliate Commission Tracking & Referral Tools',
        'Real-Time Business & Project Collaboration Rooms',
      ],
    },
    cancellationPolicySummary: {
      type: String,
      default:
        'Cancel anytime before renewal. Active paid subscriptions keep access until the end of the collected billing cycle; trial access remains until trial expiry unless immediate cancellation is requested.',
    },
    trialCancellationEndsImmediately: { type: Boolean, default: false },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'subscriptionPlatformConfigs', timestamps: true },
);

export const SubscriptionPlatformConfigModel = mongoose.model<SubscriptionPlatformConfigDocument>(
  'SubscriptionPlatformConfig',
  subscriptionPlatformConfigSchema,
);
