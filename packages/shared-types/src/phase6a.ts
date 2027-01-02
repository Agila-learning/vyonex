export const SUBSCRIPTION_PLAN_TIERS = [
  'FREE',
  'PREMIUM',
  'BUSINESS',
  'ENTERPRISE',
  'ADMIN_ONLY',
] as const;
export type SubscriptionPlanTier = (typeof SUBSCRIPTION_PLAN_TIERS)[number];

export const TRIAL_STATUSES = [
  'NOT_STARTED',
  'ACTIVE',
  'EXPIRED',
  'CONVERTED',
  'REVOKED',
] as const;
export type TrialStatus = (typeof TRIAL_STATUSES)[number];

export const SUBSCRIPTION_STATUSES = [
  'CREATED',
  'TRIALING',
  'AUTHENTICATION_PENDING',
  'ACTIVE',
  'PAST_DUE',
  'PAYMENT_FAILED',
  'CANCEL_PENDING',
  'CANCELLED',
  'EXPIRED',
  'PAUSED',
  'SUSPENDED',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_PAYMENT_STATUSES = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'DISPUTED',
] as const;
export type SubscriptionPaymentStatus = (typeof SUBSCRIPTION_PAYMENT_STATUSES)[number];

export const PAYMENT_METHOD_CATEGORIES = [
  'UPI_AUTOPAY',
  'CARD_RECURRING',
  'EMANDATE',
  'OTHER',
] as const;
export type PaymentMethodCategory = (typeof PAYMENT_METHOD_CATEGORIES)[number];

export const MANDATE_STATUSES = [
  'CREATED',
  'PENDING_AUTHORIZATION',
  'ACTIVE',
  'PAUSED',
  'REVOKED',
  'CANCELLED',
  'FAILED',
] as const;
export type MandateStatus = (typeof MANDATE_STATUSES)[number];

export const REFUND_STATUSES = [
  'REQUESTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export interface SubscriptionPlanItem {
  id: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionTrialItem {
  id: string;
  userId: string;
  status: TrialStatus;
  trialDays: number;
  startedAt?: string;
  expiresAt?: string;
  convertedAt?: string;
  revokedAt?: string;
  remainingDays: number;
  isEligible: boolean;
}

export interface SubscriptionMandateItem {
  id: string;
  userId: string;
  subscriptionId: string;
  providerSubscriptionId?: string;
  providerTokenId?: string;
  methodCategory: PaymentMethodCategory;
  upiHandleMasked?: string;
  upiApp?: string;
  maxAmountPaise: number;
  frequency: string;
  status: MandateStatus;
  authorizedAt?: string;
  revokedAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSubscriptionItem {
  id: string;
  userId: string;
  planId: string;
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
  trialStartedAt?: string;
  trialExpiresAt?: string;
  mandateAuthorizedAt?: string;
  firstPaymentAt?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  nextBillingAt?: string;
  gracePeriodEndsAt?: string;
  cancelledAt?: string;
  cancelAtCycleEnd: boolean;
  cancellationReason?: string;
  entitlementExpiresAt?: string;
  lastSuccessfulPaymentId?: string;
  lastSuccessfulPaymentAt?: string;
  lastFailedPaymentAt?: string;
  lastFailureReason?: string;
  hasActiveEntitlement: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionHistoryEntry {
  id: string;
  subscriptionId: string;
  fromStatus?: SubscriptionStatus;
  toStatus: SubscriptionStatus;
  reason: string;
  actorType: 'USER' | 'SYSTEM' | 'WEBHOOK' | 'ADMIN';
  actorId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SubscriptionPaymentItem {
  id: string;
  internalPaymentRef: string;
  userId: string;
  subscriptionId: string;
  providerPaymentId?: string;
  providerOrderId?: string;
  providerInvoiceId?: string;
  providerSubscriptionId?: string;
  amountPaise: number;
  refundedAmountPaise: number;
  currency: 'INR';
  status: SubscriptionPaymentStatus;
  paymentMethodCategory: PaymentMethodCategory;
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  transactionDate: string;
  failureCode?: string;
  failureReason?: string;
  isAuthorizationCharge: boolean;
  disclosedPurpose?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionInvoiceItem {
  id: string;
  invoiceNumber: string;
  userId: string;
  subscriptionId: string;
  paymentId: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  subtotalPaise: number;
  taxPercent: number;
  taxAmountPaise: number;
  totalAmountPaise: number;
  currency: 'INR';
  paymentReference: string;
  paymentStatus: SubscriptionPaymentStatus;
  issuedAt: string;
  merchantLegalName: string;
  merchantGstin?: string;
  merchantAddress?: string;
}

export interface SubscriptionRefundItem {
  id: string;
  userId: string;
  subscriptionId: string;
  paymentId: string;
  providerRefundId?: string;
  amountPaise: number;
  currency: 'INR';
  reason: string;
  status: RefundStatus;
  adminNotes?: string;
  reviewedByAdminId?: string;
  processedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureEntitlementRule {
  id: string;
  featureKey: string;
  name: string;
  module: string;
  description: string;
  requiredTier: SubscriptionPlanTier;
  isEnforced: boolean;
  updatedAt: string;
}

export interface UserEntitlementSnapshot {
  userId: string;
  effectiveTier: SubscriptionPlanTier;
  hasActiveSubscriptionOrTrial: boolean;
  trialStatus: TrialStatus;
  subscriptionStatus?: SubscriptionStatus;
  inGracePeriod: boolean;
  entitlementExpiresAt?: string;
  features: Record<
    string,
    {
      allowed: boolean;
      requiredTier: SubscriptionPlanTier;
      isEnforced: boolean;
      reason?: string;
    }
  >;
}

export interface SubscriptionPlatformConfigItem {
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
  updatedAt?: string;
}

export interface AdminSubscriptionAnalyticsSummary {
  totalRegisteredUsers: number;
  trialActiveUsers: number;
  trialExpiredUsers: number;
  activeSubscribers: number;
  trialingSubscribers: number;
  cancelPendingSubscribers: number;
  cancelledSubscribers: number;
  expiredSubscribers: number;
  pastDueSubscribers: number;
  failedPaymentsCount: number;
  totalCollectedRevenuePaise: number;
  projectedMonthlyRecurringRevenuePaise: number;
  projectedAnnualRecurringRevenuePaise: number;
  totalRefundedPaise: number;
  outstandingFailedPaise: number;
  trialToPaidConversionPercent: number;
  cancellationRatePercent: number;
  paymentSuccessRatePercent: number;
  upiAutopayMandateSuccessRatePercent: number;
}

export interface CreateSubscriptionCheckoutResult {
  subscription: UserSubscriptionItem;
  razorpayKeyId: string;
  razorpaySubscriptionId: string;
  razorpayMode: 'test' | 'live';
  checkoutUrl?: string;
  replacedPreviousCheckout?: boolean;
  firstChargeAt?: string;
  firstChargeAmountPaise: number;
  authorizationDisclosure: string;
  preferredMethod: PaymentMethodCategory;
  fallbackMethods: PaymentMethodCategory[];
  customerPrefill?: {
    name: string;
    email: string;
    contact?: string;
  };
}
