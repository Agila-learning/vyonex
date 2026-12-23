import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import mongoose from 'mongoose';
import {
  CreateSubscriptionCheckoutResult,
  PaymentMethodCategory,
  SUBSCRIPTION_PLAN_TIERS,
  SubscriptionHistoryEntry,
  SubscriptionInvoiceItem,
  SubscriptionMandateItem,
  SubscriptionPaymentItem,
  SubscriptionPlanItem,
  SubscriptionPlatformConfigItem,
  SubscriptionRefundItem,
  SubscriptionStatus,
  SubscriptionTrialItem,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { notificationService } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import {
  SubscriptionInvoiceDocument,
  SubscriptionInvoiceModel,
  SubscriptionPaymentDocument,
  SubscriptionPaymentModel,
  SubscriptionRefundDocument,
  SubscriptionRefundModel,
} from './models/billingAndEvents.model';
import {
  SubscriptionPlanDocument,
  SubscriptionPlanModel,
  SubscriptionPlatformConfigModel,
} from './models/planAndConfig.model';
import {
  SubscriptionMandateDocument,
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionStatusHistoryDocument,
  SubscriptionStatusHistoryModel,
  SubscriptionTrialDocument,
  SubscriptionTrialModel,
  UserSubscriptionDocument,
} from './models/subscriptionCore.model';
import {
  getRazorpayGateway,
  verifySubscriptionCheckoutSignature,
} from './razorpayClient';

export function formatPaiseToInr(paise: number): string {
  const rupees = (paise / 100).toFixed(2);
  return `INR ${rupees}`;
}

export function toPlanDTO(doc: SubscriptionPlanDocument): SubscriptionPlanItem {
  return {
    id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    description: doc.description,
    tier: doc.tier,
    amountPaise: doc.amountPaise,
    currency: doc.currency,
    interval: doc.interval,
    intervalCount: doc.intervalCount,
    trialDays: doc.trialDays,
    razorpayPlanId: doc.razorpayPlanId,
    benefits: doc.benefits ?? [],
    isActive: doc.isActive,
    isDefault: doc.isDefault,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toTrialDTO(doc: SubscriptionTrialDocument): SubscriptionTrialItem {
  const nowMs = Date.now();
  const remainingDays =
    doc.status === 'ACTIVE' && doc.expiresAt
      ? Math.max(0, Math.ceil((doc.expiresAt.getTime() - nowMs) / 86400_000))
      : 0;
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    status: doc.status,
    trialDays: doc.trialDays,
    startedAt: doc.startedAt?.toISOString(),
    expiresAt: doc.expiresAt?.toISOString(),
    convertedAt: doc.convertedAt?.toISOString(),
    revokedAt: doc.revokedAt?.toISOString(),
    remainingDays,
    isEligible: doc.status === 'NOT_STARTED',
  };
}

export function toMandateDTO(doc: SubscriptionMandateDocument): SubscriptionMandateItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    subscriptionId: doc.subscriptionId.toString(),
    providerSubscriptionId: doc.providerSubscriptionId,
    providerTokenId: doc.providerTokenId,
    methodCategory: doc.methodCategory,
    upiHandleMasked: doc.upiHandleMasked,
    upiApp: doc.upiApp,
    maxAmountPaise: doc.maxAmountPaise,
    frequency: doc.frequency,
    status: doc.status,
    authorizedAt: doc.authorizedAt?.toISOString(),
    revokedAt: doc.revokedAt?.toISOString(),
    failureReason: doc.failureReason,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function hasSubscriptionEntitlementNow(sub: UserSubscriptionDocument): boolean {
  const now = new Date();
  if (sub.status === 'ACTIVE' || sub.status === 'CANCEL_PENDING') {
    const exp = sub.entitlementExpiresAt ?? sub.currentPeriodEnd;
    return !exp || exp > now;
  }
  if (sub.status === 'TRIALING') {
    const exp = sub.trialExpiresAt ?? sub.entitlementExpiresAt;
    return Boolean(exp && exp > now);
  }
  if ((sub.status === 'PAST_DUE' || sub.status === 'PAYMENT_FAILED') && sub.gracePeriodEndsAt) {
    return sub.gracePeriodEndsAt > now;
  }
  return false;
}

export function toSubscriptionDTO(doc: UserSubscriptionDocument): UserSubscriptionItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    planId: doc.planId.toString(),
    planCode: doc.planCode,
    planName: doc.planName,
    planTier: doc.planTier,
    amountPaise: doc.amountPaise,
    currency: doc.currency,
    status: doc.status,
    provider: doc.provider,
    providerSubscriptionId: doc.providerSubscriptionId,
    providerCustomerId: doc.providerCustomerId,
    shortUrl: doc.shortUrl,
    preferredPaymentMethod: doc.preferredPaymentMethod,
    mandateStatus: doc.mandateStatus,
    trialStartedAt: doc.trialStartedAt?.toISOString(),
    trialExpiresAt: doc.trialExpiresAt?.toISOString(),
    mandateAuthorizedAt: doc.mandateAuthorizedAt?.toISOString(),
    firstPaymentAt: doc.firstPaymentAt?.toISOString(),
    currentPeriodStart: doc.currentPeriodStart?.toISOString(),
    currentPeriodEnd: doc.currentPeriodEnd?.toISOString(),
    nextBillingAt: doc.nextBillingAt?.toISOString(),
    gracePeriodEndsAt: doc.gracePeriodEndsAt?.toISOString(),
    cancelledAt: doc.cancelledAt?.toISOString(),
    cancelAtCycleEnd: Boolean(doc.cancelAtCycleEnd),
    cancellationReason: doc.cancellationReason,
    entitlementExpiresAt: doc.entitlementExpiresAt?.toISOString(),
    lastSuccessfulPaymentId: doc.lastSuccessfulPaymentId?.toString(),
    lastSuccessfulPaymentAt: doc.lastSuccessfulPaymentAt?.toISOString(),
    lastFailedPaymentAt: doc.lastFailedPaymentAt?.toISOString(),
    lastFailureReason: doc.lastFailureReason,
    hasActiveEntitlement: hasSubscriptionEntitlementNow(doc),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toPaymentDTO(doc: SubscriptionPaymentDocument): SubscriptionPaymentItem {
  return {
    id: doc._id.toString(),
    internalPaymentRef: doc.internalPaymentRef,
    userId: doc.userId.toString(),
    subscriptionId: doc.subscriptionId.toString(),
    providerPaymentId: doc.providerPaymentId,
    providerOrderId: doc.providerOrderId,
    providerInvoiceId: doc.providerInvoiceId,
    providerSubscriptionId: doc.providerSubscriptionId,
    amountPaise: doc.amountPaise,
    refundedAmountPaise: doc.refundedAmountPaise,
    currency: doc.currency,
    status: doc.status,
    paymentMethodCategory: doc.paymentMethodCategory,
    billingPeriodStart: doc.billingPeriodStart?.toISOString(),
    billingPeriodEnd: doc.billingPeriodEnd?.toISOString(),
    transactionDate: doc.transactionDate.toISOString(),
    failureCode: doc.failureCode,
    failureReason: doc.failureReason,
    isAuthorizationCharge: Boolean(doc.isAuthorizationCharge),
    disclosedPurpose: doc.disclosedPurpose,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toInvoiceDTO(doc: SubscriptionInvoiceDocument): SubscriptionInvoiceItem {
  return {
    id: doc._id.toString(),
    invoiceNumber: doc.invoiceNumber,
    userId: doc.userId.toString(),
    subscriptionId: doc.subscriptionId.toString(),
    paymentId: doc.paymentId.toString(),
    customerName: doc.customerName,
    customerEmail: doc.customerEmail,
    planName: doc.planName,
    billingPeriodStart: doc.billingPeriodStart?.toISOString(),
    billingPeriodEnd: doc.billingPeriodEnd?.toISOString(),
    subtotalPaise: doc.subtotalPaise,
    taxPercent: doc.taxPercent,
    taxAmountPaise: doc.taxAmountPaise,
    totalAmountPaise: doc.totalAmountPaise,
    currency: doc.currency,
    paymentReference: doc.paymentReference,
    paymentStatus: doc.paymentStatus,
    issuedAt: doc.issuedAt.toISOString(),
    merchantLegalName: doc.merchantLegalName,
    merchantGstin: doc.merchantGstin,
    merchantAddress: doc.merchantAddress,
  };
}

export function toRefundDTO(doc: SubscriptionRefundDocument): SubscriptionRefundItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    subscriptionId: doc.subscriptionId.toString(),
    paymentId: doc.paymentId.toString(),
    providerRefundId: doc.providerRefundId,
    amountPaise: doc.amountPaise,
    currency: doc.currency,
    reason: doc.reason,
    status: doc.status,
    adminNotes: doc.adminNotes,
    reviewedByAdminId: doc.reviewedByAdminId?.toString(),
    processedAt: doc.processedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toHistoryDTO(doc: SubscriptionStatusHistoryDocument): SubscriptionHistoryEntry {
  return {
    id: doc._id.toString(),
    subscriptionId: doc.subscriptionId.toString(),
    fromStatus: doc.fromStatus,
    toStatus: doc.toStatus,
    reason: doc.reason,
    actorType: doc.actorType,
    actorId: doc.actorId,
    metadata: doc.metadata,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function getOrCreateSubscriptionConfig(): Promise<SubscriptionPlatformConfigItem> {
  const doc = await SubscriptionPlatformConfigModel.findOneAndUpdate(
    { singletonKey: 'GLOBAL' },
    { $setOnInsert: { singletonKey: 'GLOBAL' } },
    { upsert: true, new: true },
  );
  return {
    defaultTrialDays: doc.defaultTrialDays,
    gracePeriodDays: doc.gracePeriodDays,
    monthlyPricePaise: doc.monthlyPricePaise,
    currency: 'INR',
    upiAutoPayEnabled: doc.upiAutoPayEnabled,
    cardsRecurringEnabled: doc.cardsRecurringEnabled,
    emandateEnabled: doc.emandateEnabled,
    gstEnabled: doc.gstEnabled,
    gstPercent: doc.gstPercent,
    merchantLegalName: doc.merchantLegalName,
    merchantGstin: doc.merchantGstin,
    merchantAddress: doc.merchantAddress,
    benefitsList: doc.benefitsList ?? [],
    cancellationPolicySummary: doc.cancellationPolicySummary,
    trialCancellationEndsImmediately: Boolean(doc.trialCancellationEndsImmediately),
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export async function recordSubscriptionHistory(params: {
  subscriptionId: string | mongoose.Types.ObjectId;
  userId: string | mongoose.Types.ObjectId;
  fromStatus?: SubscriptionStatus;
  toStatus: SubscriptionStatus;
  reason: string;
  actorType: 'USER' | 'SYSTEM' | 'WEBHOOK' | 'ADMIN';
  actorId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await SubscriptionStatusHistoryModel.create({
    subscriptionId: params.subscriptionId,
    userId: params.userId,
    fromStatus: params.fromStatus,
    toStatus: params.toStatus,
    reason: params.reason,
    actorType: params.actorType,
    actorId: params.actorId,
    metadata: params.metadata,
  });
}

export async function createInvoiceForCapturedPayment(
  payment: SubscriptionPaymentDocument,
): Promise<SubscriptionInvoiceDocument | null> {
  if (payment.status !== 'CAPTURED' || payment.isAuthorizationCharge) {
    return null;
  }

  const existing = await SubscriptionInvoiceModel.findOne({ paymentId: payment._id });
  if (existing) return existing;

  const [user, sub, cfg] = await Promise.all([
    UserModel.findById(payment.userId).select('fullName email').lean(),
    SubscriptionModel.findById(payment.subscriptionId).select('planName').lean(),
    getOrCreateSubscriptionConfig(),
  ]);

  // Integer paise tax calculation only when GST is explicitly configured
  const totalPaise = payment.amountPaise;
  const taxPercent = cfg.gstEnabled ? cfg.gstPercent : 0;
  const subtotalPaise =
    taxPercent > 0 ? Math.round((totalPaise * 100) / (100 + taxPercent)) : totalPaise;
  const taxAmountPaise = totalPaise - subtotalPaise;

  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const invoiceNumber = `VX-INV-${ym}-${suffix}`;

  try {
    return await SubscriptionInvoiceModel.create({
      invoiceNumber,
      userId: payment.userId,
      subscriptionId: payment.subscriptionId,
      paymentId: payment._id,
      customerName: user?.fullName ?? 'VYONEX Member',
      customerEmail: user?.email ?? 'member@vyonex.io',
      planName: sub?.planName ?? 'VYONEX Premium',
      billingPeriodStart: payment.billingPeriodStart,
      billingPeriodEnd: payment.billingPeriodEnd,
      subtotalPaise,
      taxPercent,
      taxAmountPaise,
      totalAmountPaise: totalPaise,
      currency: 'INR',
      paymentReference: payment.providerPaymentId ?? payment.internalPaymentRef,
      paymentStatus: payment.status,
      issuedAt: now,
      merchantLegalName: cfg.merchantLegalName,
      merchantGstin: cfg.merchantGstin,
      merchantAddress: cfg.merchantAddress,
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
      return SubscriptionInvoiceModel.findOne({ paymentId: payment._id });
    }
    throw err;
  }
}

export const subscriptionService = {
  async ensureDefaultPlansAndConfig(): Promise<void> {
    const env = getEnv();
    const cfg = await getOrCreateSubscriptionConfig();

    const defaultPlanSeed = {
      code: 'PREMIUM_MONTHLY',
      name: 'VYONEX Premium',
      description: 'Monthly business networking membership with 7-day free trial and UPI AutoPay.',
      tier: 'PREMIUM' as const,
      amountPaise: cfg.monthlyPricePaise || 14900,
      currency: 'INR' as const,
      interval: 'monthly' as const,
      intervalCount: 1,
      trialDays: cfg.defaultTrialDays || 7,
      ...(env.RAZORPAY_PLAN_ID_MONTHLY ? { razorpayPlanId: env.RAZORPAY_PLAN_ID_MONTHLY } : {}),
      benefits: cfg.benefitsList,
      isActive: true,
      isDefault: true,
    };

    await SubscriptionPlanModel.updateOne(
      { code: 'PREMIUM_MONTHLY' },
      { $setOnInsert: defaultPlanSeed },
      { upsert: true },
    );

    // Prepare future tiers structurally (inactive initially per Phase 6A spec)
    const futureTiers: Array<{
      code: string;
      name: string;
      description: string;
      tier: (typeof SUBSCRIPTION_PLAN_TIERS)[number];
      amountPaise: number;
      interval: 'monthly' | 'yearly';
    }> = [
      {
        code: 'FREE_BASIC',
        name: 'VYONEX Free',
        description: 'Baseline access for business profiles and public discovery.',
        tier: 'FREE',
        amountPaise: 0,
        interval: 'monthly',
      },
      {
        code: 'PREMIUM_YEARLY',
        name: 'VYONEX Premium Annual',
        description: 'Annual creator and professional membership.',
        tier: 'PREMIUM',
        amountPaise: 149000,
        interval: 'yearly',
      },
      {
        code: 'BUSINESS_MONTHLY',
        name: 'VYONEX Business',
        description: 'Multi-seat project & brand sponsorship plan.',
        tier: 'BUSINESS',
        amountPaise: 49900,
        interval: 'monthly',
      },
      {
        code: 'ENTERPRISE_MONTHLY',
        name: 'VYONEX Enterprise',
        description: 'Custom enterprise sponsorship & dedicated onboarding.',
        tier: 'ENTERPRISE',
        amountPaise: 199900,
        interval: 'monthly',
      },
    ];

    for (const item of futureTiers) {
      await SubscriptionPlanModel.updateOne(
        { code: item.code },
        {
          $setOnInsert: {
            ...item,
            currency: 'INR',
            intervalCount: 1,
            trialDays: 0,
            benefits: [],
            isActive: false,
            isDefault: false,
          },
        },
        { upsert: true },
      );
    }
  },

  async listPlans(includeInactive = false): Promise<SubscriptionPlanItem[]> {
    await this.ensureDefaultPlansAndConfig();
    const filter = includeInactive ? {} : { isActive: true };
    const docs = await SubscriptionPlanModel.find(filter).sort({ amountPaise: 1 });
    return docs.map(toPlanDTO);
  },

  async getPlanById(planId: string): Promise<SubscriptionPlanItem> {
    await this.ensureDefaultPlansAndConfig();
    const doc = await SubscriptionPlanModel.findById(planId);
    if (!doc) throw new NotFoundError('Subscription plan not found', 'PLAN_NOT_FOUND');
    return toPlanDTO(doc);
  },

  // Start one-time 7-day account-level trial for eligible newly registered user (atomic, idempotent)
  async startEligibleTrialForUser(userId: string): Promise<SubscriptionTrialItem> {
    const existing = await SubscriptionTrialModel.findOne({ userId });
    if (existing) {
      return this.syncAndGetTrial(userId);
    }

    const [user, cfg] = await Promise.all([
      UserModel.findById(userId).select('roles').lean(),
      getOrCreateSubscriptionConfig(),
    ]);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const now = new Date();
    const expiresAt = new Date(now.getTime() + cfg.defaultTrialDays * 86400_000);

    try {
      const created = await SubscriptionTrialModel.create({
        userId,
        status: 'ACTIVE',
        trialDays: cfg.defaultTrialDays,
        startedAt: now,
        expiresAt,
        rolesAtGrant: user.roles ?? [],
      });

      await notificationService.notify({
        recipientId: userId,
        type: 'TRIAL_STARTED',
        title: `${cfg.defaultTrialDays}-Day Free Trial Activated`,
        message: `Welcome to VYONEX Premium. Your ${cfg.defaultTrialDays}-day trial expires on ${expiresAt.toUTCString()}.`,
        entityType: 'SUBSCRIPTION',
        entityId: created._id.toString(),
        idempotencyKey: `trial_started:${userId}`,
      });

      return toTrialDTO(created);
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return this.syncAndGetTrial(userId);
      }
      throw err;
    }
  },

  async syncAndGetTrial(userId: string): Promise<SubscriptionTrialItem> {
    let doc = await SubscriptionTrialModel.findOne({ userId });
    if (!doc) {
      return this.startEligibleTrialForUser(userId);
    }

    const now = new Date();
    if (doc.status === 'ACTIVE' && doc.expiresAt) {
      const msLeft = doc.expiresAt.getTime() - now.getTime();
      if (msLeft <= 0) {
        doc.status = 'EXPIRED';
        await doc.save();
        await notificationService.notify({
          recipientId: userId,
          type: 'TRIAL_EXPIRED',
          title: 'Free Trial Expired',
          message: 'Your 7-day VYONEX Premium trial has ended. Subscribe for ₹149/month to continue premium access.',
          entityType: 'SUBSCRIPTION',
          entityId: doc._id.toString(),
          idempotencyKey: `trial_expired:${doc._id.toString()}`,
        });
      } else if (msLeft <= 48 * 60 * 60 * 1000) {
        await notificationService.notify({
          recipientId: userId,
          type: 'TRIAL_ENDING_SOON',
          title: 'Free Trial Ending Soon',
          message: `Your VYONEX Premium trial expires on ${doc.expiresAt.toUTCString()}. Set up UPI AutoPay or card mandate to avoid interruption.`,
          entityType: 'SUBSCRIPTION',
          entityId: doc._id.toString(),
          idempotencyKey: `trial_ending_soon:${doc._id.toString()}`,
        });
      }
    }

    return toTrialDTO(doc);
  },

  async getMySubscriptionSummary(userId: string): Promise<{
    trial: SubscriptionTrialItem;
    subscription: UserSubscriptionItem | null;
    mandates: SubscriptionMandateItem[];
    config: SubscriptionPlatformConfigItem;
  }> {
    await this.ensureDefaultPlansAndConfig();
    const [trial, cfg] = await Promise.all([
      this.syncAndGetTrial(userId),
      getOrCreateSubscriptionConfig(),
    ]);

    const subDoc = await SubscriptionModel.findOne({ userId }).sort({ createdAt: -1 });
    if (subDoc) {
      const now = new Date();
      // Transition expired grace period / cancel-pending automatically on read
      if (
        subDoc.status === 'CANCEL_PENDING' &&
        subDoc.entitlementExpiresAt &&
        subDoc.entitlementExpiresAt <= now
      ) {
        const prev = subDoc.status;
        subDoc.status = 'CANCELLED';
        await subDoc.save();
        await recordSubscriptionHistory({
          subscriptionId: subDoc._id,
          userId,
          fromStatus: prev,
          toStatus: 'CANCELLED',
          reason: 'Billing cycle ended after scheduled cancellation.',
          actorType: 'SYSTEM',
        });
      } else if (
        (subDoc.status === 'PAST_DUE' || subDoc.status === 'PAYMENT_FAILED') &&
        subDoc.gracePeriodEndsAt &&
        subDoc.gracePeriodEndsAt <= now
      ) {
        const prev = subDoc.status;
        subDoc.status = 'EXPIRED';
        await subDoc.save();
        await recordSubscriptionHistory({
          subscriptionId: subDoc._id,
          userId,
          fromStatus: prev,
          toStatus: 'EXPIRED',
          reason: 'Grace period expired without payment recovery.',
          actorType: 'SYSTEM',
        });
      }
    }

    const mandates = subDoc
      ? await SubscriptionMandateModel.find({ subscriptionId: subDoc._id }).sort({ createdAt: -1 })
      : [];

    return {
      trial,
      subscription: subDoc ? toSubscriptionDTO(subDoc) : null,
      mandates: mandates.map(toMandateDTO),
      config: cfg,
    };
  },

  async createSubscriptionCheckout(
    userId: string,
    input: {
      planId?: string;
      planCode?: string;
      preferredPaymentMethod: PaymentMethodCategory;
      upiApp?: string;
      consentAccepted: boolean;
    },
  ): Promise<CreateSubscriptionCheckoutResult> {
    if (!input.consentAccepted) {
      throw new BadRequestError(
        'Explicit recurring mandate consent is required before checkout',
        'CONSENT_REQUIRED',
      );
    }

    await this.ensureDefaultPlansAndConfig();
    const env = getEnv();
    const cfg = await getOrCreateSubscriptionConfig();

    // Validate selected payment method availability (never silently switch payment method!)
    if (input.preferredPaymentMethod === 'UPI_AUTOPAY' && !cfg.upiAutoPayEnabled) {
      throw new BadRequestError(
        'UPI AutoPay is currently unavailable. Please choose an enabled recurring method.',
        'PAYMENT_METHOD_UNAVAILABLE',
      );
    }
    if (input.preferredPaymentMethod === 'CARD_RECURRING' && !cfg.cardsRecurringEnabled) {
      throw new BadRequestError(
        'Card recurring mandates are currently unavailable.',
        'PAYMENT_METHOD_UNAVAILABLE',
      );
    }
    if (input.preferredPaymentMethod === 'EMANDATE' && !cfg.emandateEnabled) {
      throw new BadRequestError('e-Mandate is currently unavailable.', 'PAYMENT_METHOD_UNAVAILABLE');
    }

    const fallbackMethods: PaymentMethodCategory[] = [];
    if (cfg.upiAutoPayEnabled && input.preferredPaymentMethod !== 'UPI_AUTOPAY') {
      fallbackMethods.push('UPI_AUTOPAY');
    }
    if (cfg.cardsRecurringEnabled && input.preferredPaymentMethod !== 'CARD_RECURRING') {
      fallbackMethods.push('CARD_RECURRING');
    }
    if (cfg.emandateEnabled && input.preferredPaymentMethod !== 'EMANDATE') {
      fallbackMethods.push('EMANDATE');
    }

    const plan = input.planId
      ? await SubscriptionPlanModel.findById(input.planId)
      : await SubscriptionPlanModel.findOne({ code: (input.planCode ?? 'PREMIUM_MONTHLY').toUpperCase() });

    if (!plan || !plan.isActive) {
      throw new NotFoundError('Active subscription plan not found', 'PLAN_NOT_FOUND');
    }

    const razorpayPlanId = plan.razorpayPlanId ?? env.RAZORPAY_PLAN_ID_MONTHLY;
    if (!razorpayPlanId) {
      throw new AppError({
        message: 'RAZORPAY_PLAN_ID_MONTHLY is not configured for subscription creation',
        statusCode: 503,
        code: 'RAZORPAY_PLAN_MISSING',
      });
    }

    // Prevent creating duplicate active/pending subscription if one is already active
    const existingActive = await SubscriptionModel.findOne({
      userId,
      status: { $in: ['ACTIVE', 'TRIALING', 'CANCEL_PENDING'] },
    });
    if (existingActive) {
      throw new ConflictError(
        'You already have an active or trialing subscription',
        'SUBSCRIPTION_ALREADY_ACTIVE',
      );
    }

    const trial = await this.syncAndGetTrial(userId);
    const now = new Date();
    let startAtUnix: number | undefined;
    let firstChargeDate = now;
    if (trial.status === 'ACTIVE' && trial.expiresAt) {
      const trialEnd = new Date(trial.expiresAt);
      // Razorpay start_at must be >= 15 minutes in the future to defer first cycle debit
      if (trialEnd.getTime() - now.getTime() > 15 * 60 * 1000) {
        startAtUnix = Math.floor(trialEnd.getTime() / 1000);
        firstChargeDate = trialEnd;
      }
    }

    const gatewaySub = await getRazorpayGateway().createSubscription({
      planId: razorpayPlanId,
      totalCount: 120,
      startAtUnix,
      notes: {
        vyonexUserId: userId,
        planCode: plan.code,
        preferredPaymentMethod: input.preferredPaymentMethod,
      },
    });

    const sub = await SubscriptionModel.create({
      userId,
      planId: plan._id,
      planCode: plan.code,
      planName: plan.name,
      planTier: plan.tier,
      amountPaise: plan.amountPaise,
      currency: 'INR',
      status: 'CREATED',
      provider: 'RAZORPAY',
      providerSubscriptionId: gatewaySub.id,
      providerCustomerId: gatewaySub.customer_id,
      shortUrl: gatewaySub.short_url,
      preferredPaymentMethod: input.preferredPaymentMethod,
      mandateStatus: 'PENDING_AUTHORIZATION',
      trialStartedAt: trial.startedAt ? new Date(trial.startedAt) : undefined,
      trialExpiresAt: trial.expiresAt ? new Date(trial.expiresAt) : undefined,
      nextBillingAt: firstChargeDate,
      cancelAtCycleEnd: false,
    });

    await SubscriptionMandateModel.create({
      userId,
      subscriptionId: sub._id,
      providerSubscriptionId: gatewaySub.id,
      methodCategory: input.preferredPaymentMethod,
      upiApp: input.upiApp,
      maxAmountPaise: plan.amountPaise,
      frequency: plan.interval,
      status: 'PENDING_AUTHORIZATION',
    });

    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId,
      toStatus: 'CREATED',
      reason: `Razorpay subscription checkout initiated via ${input.preferredPaymentMethod}`,
      actorType: 'USER',
      actorId: userId,
      metadata: {
        providerSubscriptionId: gatewaySub.id,
        firstChargeAt: firstChargeDate.toISOString(),
      },
    });

    await notificationService.notify({
      recipientId: userId,
      type: 'PAYMENT_AUTH_PENDING',
      title: 'Authorise Recurring Mandate',
      message: startAtUnix
        ? `Complete ${input.preferredPaymentMethod.replace('_', ' ')} authorisation. First ₹${(plan.amountPaise / 100).toFixed(0)} charge will occur after trial on ${firstChargeDate.toUTCString()}.`
        : `Complete ${input.preferredPaymentMethod.replace('_', ' ')} checkout for ₹${(plan.amountPaise / 100).toFixed(0)}/${plan.interval}.`,
      entityType: 'SUBSCRIPTION',
      entityId: sub._id.toString(),
      idempotencyKey: `auth_pending:${sub._id.toString()}`,
    });

    const authorizationDisclosure = startAtUnix
      ? `Mandate setup only during your active trial: first recurring charge of INR ${(plan.amountPaise / 100).toFixed(2)} occurs on ${firstChargeDate.toUTCString()}. Any nominal ₹1 mandate verification charge (if used by your UPI app/bank) is not a monthly subscription payment.`
      : `First recurring subscription charge of INR ${(plan.amountPaise / 100).toFixed(2)} will be processed immediately upon authorisation and monthly thereafter.`;

    return {
      subscription: toSubscriptionDTO(sub),
      razorpayKeyId: env.RAZORPAY_KEY_ID || '',
      razorpaySubscriptionId: gatewaySub.id,
      razorpayMode: env.RAZORPAY_MODE,
      firstChargeAt: firstChargeDate.toISOString(),
      firstChargeAmountPaise: plan.amountPaise,
      authorizationDisclosure,
      preferredMethod: input.preferredPaymentMethod,
      fallbackMethods,
    };
  },

  async verifySubscriptionCheckout(
    userId: string,
    subscriptionId: string,
    input: {
      razorpayPaymentId: string;
      razorpaySignature: string;
      paymentMethodCategory: PaymentMethodCategory;
      upiHandleMasked?: string;
      upiApp?: string;
    },
  ): Promise<UserSubscriptionItem> {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');
    if (sub.userId.toString() !== userId) {
      throw new ForbiddenError('Unauthorized to verify this subscription', 'FORBIDDEN');
    }
    if (!sub.providerSubscriptionId) {
      throw new BadRequestError('Provider subscription reference missing', 'MISSING_PROVIDER_SUB');
    }

    // Critical security rule: verify HMAC against server-stored providerSubscriptionId ONLY
    const validSig = verifySubscriptionCheckoutSignature({
      razorpayPaymentId: input.razorpayPaymentId,
      storedSubscriptionId: sub.providerSubscriptionId,
      razorpaySignature: input.razorpaySignature,
    });

    if (!validSig) {
      const prevStatus = sub.status;
      sub.status = 'AUTHENTICATION_PENDING';
      sub.lastFailureReason = 'Checkout payment signature verification failed';
      await sub.save();
      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId,
        fromStatus: prevStatus,
        toStatus: 'AUTHENTICATION_PENDING',
        reason: 'Invalid Razorpay signature rejected during checkout verification',
        actorType: 'SYSTEM',
        metadata: { razorpayPaymentId: input.razorpayPaymentId },
      });
      throw new BadRequestError(
        'Invalid payment signature verification failed',
        'INVALID_PAYMENT_SIGNATURE',
      );
    }

    const gw = getRazorpayGateway();
    const [gwSub, gwPay] = await Promise.all([
      gw.fetchSubscription(sub.providerSubscriptionId),
      gw.fetchPayment(input.razorpayPaymentId),
    ]);

    const now = new Date();
    const prevStatus = sub.status;
    const isTrialDeferred =
      gwSub.status === 'authenticated' &&
      Boolean(sub.trialExpiresAt && sub.trialExpiresAt > now);

    // Record mandate state distinctly from payment state
    const mandateActive = ['authenticated', 'active'].includes(gwSub.status);
    await SubscriptionMandateModel.findOneAndUpdate(
      { subscriptionId: sub._id },
      {
        $set: {
          providerTokenId: gwPay.token_id,
          methodCategory: input.paymentMethodCategory,
          upiHandleMasked: input.upiHandleMasked ?? gwPay.vpa,
          upiApp: input.upiApp,
          status: mandateActive ? 'ACTIVE' : 'PENDING_AUTHORIZATION',
          ...(mandateActive ? { authorizedAt: now } : {}),
        },
      },
      { new: true },
    );

    const isSmallMandateAuth = gwPay.amount > 0 && gwPay.amount < sub.amountPaise;
    const payStatus =
      gwPay.status === 'captured'
        ? 'CAPTURED'
        : gwPay.status === 'authorized'
          ? 'AUTHORIZED'
          : gwPay.status === 'failed'
            ? 'FAILED'
            : 'CREATED';

    let paymentDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: gwPay.id });
    if (!paymentDoc) {
      paymentDoc = await SubscriptionPaymentModel.create({
        internalPaymentRef: `VX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        userId,
        subscriptionId: sub._id,
        providerPaymentId: gwPay.id,
        providerOrderId: gwPay.order_id,
        providerInvoiceId: gwPay.invoice_id,
        providerSubscriptionId: sub.providerSubscriptionId,
        amountPaise: gwPay.amount,
        refundedAmountPaise: 0,
        currency: 'INR',
        status: payStatus,
        paymentMethodCategory: input.paymentMethodCategory,
        billingPeriodStart: isSmallMandateAuth ? undefined : now,
        billingPeriodEnd: isSmallMandateAuth
          ? undefined
          : gwSub.current_end
            ? new Date(gwSub.current_end * 1000)
            : new Date(now.getTime() + 30 * 86400_000),
        transactionDate: now,
        isAuthorizationCharge: isSmallMandateAuth,
        disclosedPurpose: isSmallMandateAuth
          ? 'Mandate setup verification transaction (distinct from monthly billing)'
          : `${sub.planName} monthly subscription charge`,
      });
    }

    if (payStatus === 'CAPTURED' && !isSmallMandateAuth) {
      await createInvoiceForCapturedPayment(paymentDoc);
    }

    // State transition strictly anchored to verified provider status
    if (gwSub.status === 'active' || (payStatus === 'CAPTURED' && !isSmallMandateAuth)) {
      sub.status = 'ACTIVE';
      sub.mandateStatus = 'ACTIVE';
      sub.mandateAuthorizedAt = sub.mandateAuthorizedAt ?? now;
      sub.firstPaymentAt = sub.firstPaymentAt ?? now;
      sub.lastSuccessfulPaymentId = paymentDoc._id;
      sub.lastSuccessfulPaymentAt = now;
      sub.currentPeriodStart = gwSub.current_start ? new Date(gwSub.current_start * 1000) : now;
      sub.currentPeriodEnd = gwSub.current_end
        ? new Date(gwSub.current_end * 1000)
        : new Date(now.getTime() + 30 * 86400_000);
      sub.entitlementExpiresAt = sub.currentPeriodEnd;
      sub.nextBillingAt = gwSub.charge_at ? new Date(gwSub.charge_at * 1000) : sub.currentPeriodEnd;

      await SubscriptionTrialModel.updateOne(
        { userId, status: { $in: ['ACTIVE', 'EXPIRED'] } },
        { $set: { status: 'CONVERTED', convertedAt: now } },
      );

      await notificationService.notify({
        recipientId: userId,
        type: 'SUBSCRIPTION_ACTIVATED',
        title: 'VYONEX Premium Activated',
        message: `Your ${sub.planName} subscription is active. Payment reference: ${gwPay.id}.`,
        entityType: 'SUBSCRIPTION',
        entityId: sub._id.toString(),
        idempotencyKey: `sub_activated:${sub._id.toString()}`,
      });
    } else if (isTrialDeferred) {
      sub.status = 'TRIALING';
      sub.mandateStatus = 'ACTIVE';
      sub.mandateAuthorizedAt = now;
      sub.entitlementExpiresAt = sub.trialExpiresAt;
      sub.nextBillingAt = sub.trialExpiresAt;

      await notificationService.notify({
        recipientId: userId,
        type: 'MANDATE_ACTIVATED',
        title: 'Recurring Mandate Authorised',
        message: `Your ${input.paymentMethodCategory.replace('_', ' ')} mandate is active. First ₹${(sub.amountPaise / 100).toFixed(0)} charge starts on ${sub.trialExpiresAt?.toUTCString()}.`,
        entityType: 'SUBSCRIPTION_MANDATE',
        entityId: sub._id.toString(),
        idempotencyKey: `mandate_active:${sub._id.toString()}:${gwPay.id}`,
      });
    } else {
      sub.status = 'AUTHENTICATION_PENDING';
    }

    await sub.save();
    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId,
      fromStatus: prevStatus,
      toStatus: sub.status,
      reason: `Checkout verified via Razorpay (${gwSub.status} / ${payStatus})`,
      actorType: 'USER',
      actorId: userId,
      metadata: { providerPaymentId: gwPay.id, isSmallMandateAuth },
    });

    return toSubscriptionDTO(sub);
  },

  async cancelSubscription(
    userId: string,
    subscriptionId: string,
    input: { cancelAtCycleEnd: boolean; reason: string; confirmCancellation: boolean },
  ): Promise<UserSubscriptionItem> {
    if (!input.confirmCancellation) {
      throw new BadRequestError('Explicit cancellation confirmation is required', 'CONFIRM_REQUIRED');
    }
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');
    if (sub.userId.toString() !== userId) {
      throw new ForbiddenError('Unauthorized to cancel this subscription', 'FORBIDDEN');
    }
    if (sub.status === 'CANCELLED' || sub.status === 'EXPIRED') {
      throw new BadRequestError('Subscription is already cancelled or expired', 'ALREADY_CLOSED');
    }

    const cfg = await getOrCreateSubscriptionConfig();
    if (sub.providerSubscriptionId && sub.status !== 'CREATED') {
      await getRazorpayGateway().cancelSubscription(
        sub.providerSubscriptionId,
        input.cancelAtCycleEnd,
      );
    }

    const prevStatus = sub.status;
    const now = new Date();
    sub.cancelledAt = now;
    sub.cancelAtCycleEnd = input.cancelAtCycleEnd;
    sub.cancellationReason = input.reason;

    if (input.cancelAtCycleEnd) {
      sub.status = 'CANCEL_PENDING';
      // Preserve paid period or trial period until entitlement end date
      sub.entitlementExpiresAt =
        sub.currentPeriodEnd ?? sub.trialExpiresAt ?? sub.entitlementExpiresAt;
    } else if (prevStatus === 'TRIALING' && cfg.trialCancellationEndsImmediately) {
      sub.status = 'CANCELLED';
      sub.entitlementExpiresAt = now;
    } else if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
      // Paid cycle collected -> retain access unless explicitly overridden
      sub.status = 'CANCEL_PENDING';
      sub.entitlementExpiresAt = sub.currentPeriodEnd;
    } else {
      sub.status = 'CANCELLED';
      sub.entitlementExpiresAt = now;
    }

    await sub.save();
    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId,
      fromStatus: prevStatus,
      toStatus: sub.status,
      reason: `User requested cancellation (${input.cancelAtCycleEnd ? 'at cycle end' : 'immediate'}): ${input.reason}`,
      actorType: 'USER',
      actorId: userId,
    });

    await notificationService.notify({
      recipientId: userId,
      type: sub.status === 'CANCELLED' ? 'SUBSCRIPTION_CANCELLED' : 'CANCELLATION_REQUESTED',
      title:
        sub.status === 'CANCELLED'
          ? 'Subscription Cancelled'
          : 'Auto-Renewal Cancelled (Access Retained)',
      message:
        sub.status === 'CANCEL_PENDING'
          ? `Future recurring charges are stopped. You retain Premium access until ${sub.entitlementExpiresAt?.toUTCString()}.`
          : 'Your subscription has been cancelled and recurring billing is stopped.',
      entityType: 'SUBSCRIPTION',
      entityId: sub._id.toString(),
      idempotencyKey: `cancel:${sub._id.toString()}:${sub.status}`,
    });

    return toSubscriptionDTO(sub);
  },

  async reactivateSubscription(
    userId: string,
    subscriptionId: string,
  ): Promise<UserSubscriptionItem> {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');
    if (sub.userId.toString() !== userId) {
      throw new ForbiddenError('Unauthorized', 'FORBIDDEN');
    }

    if (sub.status === 'CANCEL_PENDING' && sub.entitlementExpiresAt && sub.entitlementExpiresAt > new Date()) {
      const prev = sub.status;
      sub.status = sub.firstPaymentAt ? 'ACTIVE' : 'TRIALING';
      sub.cancelAtCycleEnd = false;
      sub.cancelledAt = undefined;
      await sub.save();
      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId,
        fromStatus: prev,
        toStatus: sub.status,
        reason: 'User reactivated subscription prior to cycle expiry',
        actorType: 'USER',
        actorId: userId,
      });
      return toSubscriptionDTO(sub);
    }

    throw new BadRequestError(
      'Cancelled/expired mandates must initiate a fresh subscription checkout authorisation',
      'RECHECKOUT_REQUIRED',
    );
  },

  async getHistory(userId: string): Promise<SubscriptionHistoryEntry[]> {
    const docs = await SubscriptionStatusHistoryModel.find({ userId }).sort({ createdAt: -1 }).limit(100);
    return docs.map(toHistoryDTO);
  },

  async listMyPayments(userId: string): Promise<SubscriptionPaymentItem[]> {
    const docs = await SubscriptionPaymentModel.find({ userId }).sort({ transactionDate: -1 });
    return docs.map(toPaymentDTO);
  },

  async getPaymentById(userId: string, paymentId: string): Promise<SubscriptionPaymentItem> {
    const doc = await SubscriptionPaymentModel.findById(paymentId);
    if (!doc) throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
    if (doc.userId.toString() !== userId) throw new ForbiddenError('Forbidden', 'FORBIDDEN');
    return toPaymentDTO(doc);
  },

  async retryPayment(
    userId: string,
    paymentId: string,
  ): Promise<{ subscription: UserSubscriptionItem; retryGuidance: string }> {
    const payment = await SubscriptionPaymentModel.findById(paymentId);
    if (!payment) throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
    if (payment.userId.toString() !== userId) throw new ForbiddenError('Forbidden', 'FORBIDDEN');
    if (payment.status !== 'FAILED') {
      throw new BadRequestError('Only failed payments require recovery', 'NOT_FAILED_PAYMENT');
    }

    const sub = await SubscriptionModel.findById(payment.subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');

    if (sub.providerSubscriptionId) {
      const gwSub = await getRazorpayGateway().fetchSubscription(sub.providerSubscriptionId);
      if (gwSub.short_url) {
        sub.shortUrl = gwSub.short_url;
        await sub.save();
      }
    }

    return {
      subscription: toSubscriptionDTO(sub),
      retryGuidance:
        sub.shortUrl
          ? 'Open the Razorpay authorisation/recovery URL to retry or update your mandate.'
          : 'Initiate a fresh recurring mandate checkout using UPI AutoPay or Card Recurring.',
    };
  },

  async requestRefund(
    userId: string,
    paymentId: string,
    reason: string,
  ): Promise<SubscriptionRefundItem> {
    const payment = await SubscriptionPaymentModel.findById(paymentId);
    if (!payment) throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
    if (payment.userId.toString() !== userId) throw new ForbiddenError('Forbidden', 'FORBIDDEN');
    if (payment.status !== 'CAPTURED') {
      throw new BadRequestError('Only captured payments are eligible for refund requests', 'NOT_CAPTURED');
    }
    const refundablePaise = payment.amountPaise - payment.refundedAmountPaise;
    if (refundablePaise <= 0) {
      throw new ConflictError('This payment has already been fully refunded', 'ALREADY_REFUNDED');
    }

    const existingReq = await SubscriptionRefundModel.findOne({
      paymentId: payment._id,
      status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
    });
    if (existingReq) {
      throw new ConflictError('An active refund request already exists for this payment', 'REFUND_EXISTS');
    }

    const refund = await SubscriptionRefundModel.create({
      userId,
      subscriptionId: payment.subscriptionId,
      paymentId: payment._id,
      amountPaise: refundablePaise,
      currency: 'INR',
      reason,
      status: 'REQUESTED',
    });

    await notificationService.notify({
      recipientId: userId,
      type: 'REFUND_INITIATED',
      title: 'Refund Request Received',
      message: `Your refund request for ${formatPaiseToInr(refundablePaise)} has been queued for Super Admin review.`,
      entityType: 'SUBSCRIPTION_REFUND',
      entityId: refund._id.toString(),
      idempotencyKey: `refund_req:${refund._id.toString()}`,
    });

    return toRefundDTO(refund);
  },

  async listMyInvoices(userId: string): Promise<SubscriptionInvoiceItem[]> {
    const docs = await SubscriptionInvoiceModel.find({ userId }).sort({ issuedAt: -1 });
    return docs.map(toInvoiceDTO);
  },

  async generateInvoicePdfBuffer(
    actorUserId: string,
    invoiceId: string,
    isAdmin = false,
  ): Promise<{ invoice: SubscriptionInvoiceItem; buffer: Buffer }> {
    const doc = await SubscriptionInvoiceModel.findById(invoiceId);
    if (!doc) throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
    if (!isAdmin && doc.userId.toString() !== actorUserId) {
      throw new ForbiddenError('Unauthorized to download this invoice', 'FORBIDDEN');
    }

    const item = toInvoiceDTO(doc);
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const pdf = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);

      pdf.fontSize(20).fillColor('#14213D').text('VYONEX', { continued: true });
      pdf.fontSize(10).fillColor('#356DF3').text('   Where Ideas Meet Opportunities');
      pdf.moveDown(0.5);
      pdf.fontSize(14).fillColor('#172033').text('TAX INVOICE / PAYMENT RECEIPT');
      pdf.moveDown(0.5);

      pdf.fontSize(10).fillColor('#475569');
      pdf.text(`Invoice Number: ${item.invoiceNumber}`);
      pdf.text(`Issued At (UTC): ${item.issuedAt}`);
      pdf.text(`Merchant: ${item.merchantLegalName}`);
      if (item.merchantGstin) pdf.text(`GSTIN: ${item.merchantGstin}`);
      if (item.merchantAddress) pdf.text(`Address: ${item.merchantAddress}`);
      pdf.moveDown(0.8);

      pdf.fontSize(11).fillColor('#14213D').text('Customer Details');
      pdf.fontSize(10).fillColor('#334155');
      pdf.text(`Name: ${item.customerName}`);
      pdf.text(`Email: ${item.customerEmail}`);
      pdf.moveDown(0.8);

      pdf.fontSize(11).fillColor('#14213D').text('Billing Summary');
      pdf.fontSize(10).fillColor('#334155');
      pdf.text(`Subscription Plan: ${item.planName}`);
      if (item.billingPeriodStart && item.billingPeriodEnd) {
        pdf.text(`Billing Period: ${item.billingPeriodStart} to ${item.billingPeriodEnd}`);
      }
      pdf.text(`Payment Reference: ${item.paymentReference}`);
      pdf.text(`Payment Status: ${item.paymentStatus}`);
      pdf.moveDown(0.6);

      pdf.text(`Subtotal: ${formatPaiseToInr(item.subtotalPaise)}`);
      pdf.text(`Tax (${item.taxPercent}%): ${formatPaiseToInr(item.taxAmountPaise)}`);
      pdf.fontSize(12).fillColor('#14213D').text(`Total Paid: ${formatPaiseToInr(item.totalAmountPaise)}`);
      pdf.moveDown(1.5);
      pdf.fontSize(8).fillColor('#64748B').text('Generated electronically by VYONEX Subscription Billing Ledger.');

      pdf.end();
    });

    return { invoice: item, buffer };
  },
};
