import mongoose, { Document, Schema } from 'mongoose';
import {
  ACCOUNT_ROLES,
  AccountRole,
  MANDATE_STATUSES,
  MandateStatus,
  PAYMENT_METHOD_CATEGORIES,
  PaymentMethodCategory,
  SUBSCRIPTION_PLAN_TIERS,
  SUBSCRIPTION_STATUSES,
  SubscriptionPlanTier,
  SubscriptionStatus,
  TRIAL_STATUSES,
  TrialStatus,
} from '@vyonex/shared-types';

export interface SubscriptionTrialDocument extends Document {
  userId: mongoose.Types.ObjectId;
  status: TrialStatus;
  trialDays: number;
  startedAt?: Date;
  expiresAt?: Date;
  convertedAt?: Date;
  revokedAt?: Date;
  revokedReason?: string;
  rolesAtGrant: AccountRole[];
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionTrialSchema = new Schema<SubscriptionTrialDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    status: { type: String, enum: TRIAL_STATUSES, default: 'NOT_STARTED', index: true },
    trialDays: { type: Number, default: 7, min: 1 },
    startedAt: { type: Date },
    expiresAt: { type: Date, index: true },
    convertedAt: { type: Date },
    revokedAt: { type: Date },
    revokedReason: { type: String, trim: true },
    rolesAtGrant: { type: [String], enum: Object.values(ACCOUNT_ROLES), default: [] },
  },
  { collection: 'subscriptionTrials', timestamps: true },
);

export const SubscriptionTrialModel = mongoose.model<SubscriptionTrialDocument>(
  'SubscriptionTrial',
  subscriptionTrialSchema,
);

export interface UserSubscriptionDocument extends Document {
  userId: mongoose.Types.ObjectId;
  planId: mongoose.Types.ObjectId;
  planCode: string;
  planName: string;
  planTier: SubscriptionPlanTier;
  amountPaise: number;
  currency: 'INR';
  status: SubscriptionStatus;
  provider: 'RAZORPAY';
  providerSubscriptionId?: string;
  providerCustomerId?: string;
  shortUrl?: string;
  preferredPaymentMethod?: PaymentMethodCategory;
  mandateStatus?: MandateStatus;
  trialStartedAt?: Date;
  trialExpiresAt?: Date;
  mandateAuthorizedAt?: Date;
  firstPaymentAt?: Date;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  nextBillingAt?: Date;
  gracePeriodEndsAt?: Date;
  cancelledAt?: Date;
  cancelAtCycleEnd: boolean;
  cancellationReason?: string;
  entitlementExpiresAt?: Date;
  lastSuccessfulPaymentId?: mongoose.Types.ObjectId;
  lastSuccessfulPaymentAt?: Date;
  lastFailedPaymentAt?: Date;
  lastFailureReason?: string;
  lastWebhookEventAt?: Date;
  lastReconciledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<UserSubscriptionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    planId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    planCode: { type: String, required: true },
    planName: { type: String, required: true },
    planTier: { type: String, enum: SUBSCRIPTION_PLAN_TIERS, required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    status: { type: String, enum: SUBSCRIPTION_STATUSES, default: 'CREATED', index: true },
    provider: { type: String, enum: ['RAZORPAY'], default: 'RAZORPAY' },
    providerSubscriptionId: { type: String, trim: true },
    providerCustomerId: { type: String, trim: true },
    shortUrl: { type: String, trim: true },
    preferredPaymentMethod: { type: String, enum: PAYMENT_METHOD_CATEGORIES },
    mandateStatus: { type: String, enum: MANDATE_STATUSES },
    trialStartedAt: { type: Date },
    trialExpiresAt: { type: Date },
    mandateAuthorizedAt: { type: Date },
    firstPaymentAt: { type: Date },
    currentPeriodStart: { type: Date },
    currentPeriodEnd: { type: Date, index: true },
    nextBillingAt: { type: Date },
    gracePeriodEndsAt: { type: Date },
    cancelledAt: { type: Date },
    cancelAtCycleEnd: { type: Boolean, default: false },
    cancellationReason: { type: String, trim: true },
    entitlementExpiresAt: { type: Date, index: true },
    lastSuccessfulPaymentId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPayment' },
    lastSuccessfulPaymentAt: { type: Date },
    lastFailedPaymentAt: { type: Date },
    lastFailureReason: { type: String, trim: true },
    lastWebhookEventAt: { type: Date },
    lastReconciledAt: { type: Date, index: true },
  },
  { collection: 'subscriptions', timestamps: true },
);

subscriptionSchema.index(
  { providerSubscriptionId: 1 },
  { unique: true, partialFilterExpression: { providerSubscriptionId: { $type: 'string' } } },
);
subscriptionSchema.index(
  { userId: 1, planId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: {
        $in: [
          'CREATED',
          'AUTHENTICATION_PENDING',
          'TRIALING',
          'ACTIVE',
          'CANCEL_PENDING',
          'PAST_DUE',
          'PAYMENT_FAILED',
          'PAUSED',
        ],
      },
    },
  },
);
subscriptionSchema.index({ userId: 1, createdAt: -1 });

export const SubscriptionModel = mongoose.model<UserSubscriptionDocument>(
  'Subscription',
  subscriptionSchema,
);

export interface SubscriptionMandateDocument extends Document {
  userId: mongoose.Types.ObjectId;
  subscriptionId: mongoose.Types.ObjectId;
  providerSubscriptionId?: string;
  providerTokenId?: string;
  methodCategory: PaymentMethodCategory;
  upiHandleMasked?: string;
  upiApp?: string;
  maxAmountPaise: number;
  frequency: string;
  status: MandateStatus;
  authorizedAt?: Date;
  revokedAt?: Date;
  failureReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionMandateSchema = new Schema<SubscriptionMandateDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
    providerSubscriptionId: { type: String, trim: true, index: true },
    providerTokenId: { type: String, trim: true },
    methodCategory: { type: String, enum: PAYMENT_METHOD_CATEGORIES, required: true },
    upiHandleMasked: { type: String, trim: true },
    upiApp: { type: String, trim: true },
    maxAmountPaise: { type: Number, required: true, min: 0 },
    frequency: { type: String, default: 'monthly' },
    status: { type: String, enum: MANDATE_STATUSES, default: 'CREATED', index: true },
    authorizedAt: { type: Date },
    revokedAt: { type: Date },
    failureReason: { type: String, trim: true },
  },
  { collection: 'subscriptionMandates', timestamps: true },
);

subscriptionMandateSchema.index(
  { providerTokenId: 1 },
  { unique: true, partialFilterExpression: { providerTokenId: { $type: 'string' } } },
);

export const SubscriptionMandateModel = mongoose.model<SubscriptionMandateDocument>(
  'SubscriptionMandate',
  subscriptionMandateSchema,
);

export interface SubscriptionStatusHistoryDocument extends Document {
  subscriptionId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  fromStatus?: SubscriptionStatus;
  toStatus: SubscriptionStatus;
  reason: string;
  actorType: 'USER' | 'SYSTEM' | 'WEBHOOK' | 'ADMIN';
  actorId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const subscriptionStatusHistorySchema = new Schema<SubscriptionStatusHistoryDocument>(
  {
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fromStatus: { type: String, enum: SUBSCRIPTION_STATUSES },
    toStatus: { type: String, enum: SUBSCRIPTION_STATUSES, required: true },
    reason: { type: String, required: true, trim: true },
    actorType: { type: String, enum: ['USER', 'SYSTEM', 'WEBHOOK', 'ADMIN'], required: true },
    actorId: { type: String },
    metadata: { type: Schema.Types.Mixed },
  },
  { collection: 'subscriptionStatusHistory', timestamps: { createdAt: true, updatedAt: false } },
);

export const SubscriptionStatusHistoryModel = mongoose.model<SubscriptionStatusHistoryDocument>(
  'SubscriptionStatusHistory',
  subscriptionStatusHistorySchema,
);
