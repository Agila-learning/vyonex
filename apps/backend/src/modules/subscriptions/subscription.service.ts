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
import { emailService } from '../../common/email/email.service';
import { EmailDispatchLogModel } from '../../common/email/emailDispatchLog.model';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { NotificationModel } from '../notifications/notification.model';
import { notificationService } from '../notifications/notification.service';
import { rewardScratchCardService } from '../rewards/services/rewardScratchCard.service';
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
  hasConfiguredRazorpayCredentials,
  verifySubscriptionCheckoutSignature,
} from './razorpayClient';
import {
  getAuthenticatedUserCheckoutPrefill,
  recordCustomerOwnershipMismatchAudit,
  resolveVerifiedRazorpayCustomerForUser,
  verifySubscriptionCustomerOwnership,
} from './subscriptionCustomer.service';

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

function isUsableHttpsCheckoutUrl(url?: string): url is string {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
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
    const created = await SubscriptionInvoiceModel.create({
      invoiceNumber,
      userId: payment.userId,
      subscriptionId: payment.subscriptionId,
      paymentId: payment._id,
      customerName: user?.fullName ?? 'FIC VYONEX Member',
      customerEmail: user?.email ?? 'member@vyonex.io',
      planName: sub?.planName ?? 'FIC VYONEX Premium',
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

    if (user?.email) {
      const invoiceEmailKey = `invoice-email:${created._id.toString()}`;
      try {
        await emailService.sendSubscriptionInvoiceEmail({
          toEmail: user.email,
          customerName: created.customerName,
          invoiceNumber: created.invoiceNumber,
          planName: created.planName,
          subtotalPaise: created.subtotalPaise,
          taxPercent: created.taxPercent,
          taxAmountPaise: created.taxAmountPaise,
          totalAmountPaise: created.totalAmountPaise,
          currency: created.currency,
          paymentReference: created.paymentReference,
          issuedAt: created.issuedAt,
          billingPeriodEnd: created.billingPeriodEnd,
          idempotencyKey: invoiceEmailKey,
        });
      } catch {
        // Record bounded retry metadata without throwing back into webhook or verification path
        await EmailDispatchLogModel.updateOne(
          {
            recipientHash: crypto.createHash('sha256').update(user.email.trim().toLowerCase()).digest('hex'),
            templateType: 'SUBSCRIPTION_INVOICE',
            status: 'FAILED',
            retryEntityId: { $exists: false },
          },
          {
            $set: {
              idempotencyKey: invoiceEmailKey,
              retryEntityId: created._id.toString(),
              retryCount: 0,
              maxRetries: 3,
              nextRetryAt: new Date(Date.now() + 5 * 60_000),
              retryExhausted: false,
            },
          },
        ).catch(() => {});
      }
    }

    return created;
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
      name: 'FIC VYONEX Premium',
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
        name: 'FIC VYONEX Free',
        description: 'Baseline access for business profiles and public discovery.',
        tier: 'FREE',
        amountPaise: 0,
        interval: 'monthly',
      },
      {
        code: 'PREMIUM_YEARLY',
        name: 'FIC VYONEX Premium Annual',
        description: 'Annual creator and professional membership.',
        tier: 'PREMIUM',
        amountPaise: 149000,
        interval: 'yearly',
      },
      {
        code: 'BUSINESS_MONTHLY',
        name: 'FIC VYONEX Business',
        description: 'Multi-seat project & brand sponsorship plan.',
        tier: 'BUSINESS',
        amountPaise: 49900,
        interval: 'monthly',
      },
      {
        code: 'ENTERPRISE_MONTHLY',
        name: 'FIC VYONEX Enterprise',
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

    const [user, cfg, priorSub] = await Promise.all([
      UserModel.findById(userId).select('roles status').lean(),
      getOrCreateSubscriptionConfig(),
      SubscriptionModel.exists({ userId }),
    ]);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    // Do not grant a fresh trial to blocked/suspended accounts or users with prior subscription history
    if (user.status === 'BLOCKED' || user.status === 'SUSPENDED' || priorSub) {
      return {
        id: '',
        userId,
        status: 'NOT_STARTED',
        trialDays: cfg.defaultTrialDays,
        remainingDays: 0,
        isEligible: false,
      };
    }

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
        message: `Welcome to FIC VYONEX Premium. Your ${cfg.defaultTrialDays}-day trial expires on ${expiresAt.toUTCString()}.`,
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
    const doc = await SubscriptionTrialModel.findOne({ userId });
    if (!doc) {
      // Never recreate a missing or deleted trial record on read endpoints
      const [cfg, priorSub] = await Promise.all([
        getOrCreateSubscriptionConfig(),
        SubscriptionModel.exists({ userId }),
      ]);
      return {
        id: '',
        userId,
        status: 'NOT_STARTED',
        trialDays: cfg.defaultTrialDays,
        remainingDays: 0,
        isEligible: !priorSub,
      };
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
          message: 'Your 7-day FIC VYONEX Premium trial has ended. Subscribe for ₹149/month to continue premium access.',
          entityType: 'SUBSCRIPTION',
          entityId: doc._id.toString(),
          idempotencyKey: `trial_expired:${doc._id.toString()}`,
        });
      } else if (msLeft <= 48 * 60 * 60 * 1000) {
        await notificationService.notify({
          recipientId: userId,
          type: 'TRIAL_ENDING_SOON',
          title: 'Free Trial Ending Soon',
          message: `Your FIC VYONEX Premium trial expires on ${doc.expiresAt.toUTCString()}. Set up UPI AutoPay or card mandate to avoid interruption.`,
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

    let subDoc = await SubscriptionModel.findOne({ userId }).sort({ createdAt: -1 });
    if (
      subDoc &&
      ['CREATED', 'AUTHENTICATION_PENDING'].includes(subDoc.status) &&
      subDoc.providerSubscriptionId &&
      hasConfiguredRazorpayCredentials()
    ) {
      const { subscriptionWebhookService } = await import('./subscriptionWebhook.service');
      await subscriptionWebhookService.reconcileFromGateway(subDoc._id.toString()).catch(() => null);
      const refreshed = await SubscriptionModel.findById(subDoc._id);
      if (refreshed) {
        subDoc = refreshed;
      }
    }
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
      replacePendingCheckout?: boolean;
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

    const OPEN_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
      'CREATED',
      'AUTHENTICATION_PENDING',
      'TRIALING',
      'ACTIVE',
      'CANCEL_PENDING',
      'PAST_DUE',
      'PAYMENT_FAILED',
      'PAUSED',
    ];

    let replacedPreviousCheckout = false;

    const buildCheckoutPayload = (
      subDoc: UserSubscriptionDocument,
      rzpSubId: string,
      trialInfo: { startedAt?: string; expiresAt?: string; status: string },
      customerPrefill?: { name: string; email: string; contact?: string },
    ): CreateSubscriptionCheckoutResult => {
      const chargeAt = subDoc.nextBillingAt ?? new Date();
      const isDeferred =
        Boolean(subDoc.trialExpiresAt && subDoc.trialExpiresAt.getTime() - Date.now() > 15 * 60 * 1000) ||
        (trialInfo.status === 'ACTIVE' &&
          Boolean(trialInfo.expiresAt && new Date(trialInfo.expiresAt).getTime() - Date.now() > 15 * 60 * 1000));
      const authorizationDisclosure = isDeferred
        ? `Mandate setup only during your active trial: first recurring charge of INR ${(plan.amountPaise / 100).toFixed(2)} occurs on ${chargeAt.toUTCString()}. Any nominal ₹1 mandate verification charge (if used by your UPI app/bank) is not a monthly subscription payment.`
        : `First recurring subscription charge of INR ${(plan.amountPaise / 100).toFixed(2)} will be processed immediately upon authorisation and monthly thereafter.`;

      return {
        subscription: toSubscriptionDTO(subDoc),
        razorpayKeyId: env.RAZORPAY_KEY_ID || '',
        razorpaySubscriptionId: rzpSubId,
        razorpayMode: env.RAZORPAY_MODE,
        ...(isUsableHttpsCheckoutUrl(subDoc.shortUrl) ? { checkoutUrl: subDoc.shortUrl } : {}),
        ...(replacedPreviousCheckout ? { replacedPreviousCheckout: true } : {}),
        firstChargeAt: chargeAt.toISOString(),
        firstChargeAmountPaise: plan.amountPaise,
        authorizationDisclosure,
        preferredMethod: subDoc.preferredPaymentMethod ?? input.preferredPaymentMethod,
        fallbackMethods,
        ...(customerPrefill ? { customerPrefill } : {}),
      };
    };

    const trial = await this.syncAndGetTrial(userId);

    const retireUnverifiedPendingCheckout = async (
      staleSub: UserSubscriptionDocument,
      reason: string,
    ): Promise<void> => {
      const prevStatus = staleSub.status;
      // Persist CANCELLED locally BEFORE invoking Razorpay cancel so asynchronous webhook callbacks
      // never race and emit a contradictory SUBSCRIPTION_CANCELLED push for a superseded checkout.
      staleSub.status = 'CANCELLED';
      staleSub.cancelledAt = new Date();
      staleSub.cancelAtCycleEnd = false;
      staleSub.cancellationReason = reason;
      staleSub.lastFailureReason = reason;
      await staleSub.save();

      if (staleSub.providerSubscriptionId) {
        await getRazorpayGateway()
          .cancelSubscription(staleSub.providerSubscriptionId, false)
          .catch(() => {});
      }

      await SubscriptionMandateModel.updateMany(
        {
          subscriptionId: staleSub._id,
          status: 'PENDING_AUTHORIZATION',
        },
        {
          $set: {
            status: 'FAILED',
            failureReason: reason,
          },
        },
      );

      await recordSubscriptionHistory({
        subscriptionId: staleSub._id,
        userId,
        fromStatus: prevStatus,
        toStatus: 'CANCELLED',
        reason,
        actorType: 'SYSTEM',
        metadata: staleSub.providerSubscriptionId
          ? { supersededProviderSubscriptionId: staleSub.providerSubscriptionId }
          : undefined,
      });

      replacedPreviousCheckout = true;
    };

    const resolveExistingOpenCheckout = async (
      existingOpen: UserSubscriptionDocument,
    ): Promise<CreateSubscriptionCheckoutResult | null> => {
      if (['ACTIVE', 'TRIALING', 'CANCEL_PENDING'].includes(existingOpen.status)) {
        throw new ConflictError(
          'You already have an active or trialing subscription',
          'SUBSCRIPTION_ALREADY_ACTIVE',
        );
      }
      if (['PAST_DUE', 'PAYMENT_FAILED', 'PAUSED'].includes(existingOpen.status)) {
        throw new ConflictError(
          'Resolve your existing past-due or paused subscription before starting a new checkout',
          'SUBSCRIPTION_RECOVERY_REQUIRED',
        );
      }

      const nowCheck = new Date();
      const hasAnyVerifiedPayment = Boolean(
        existingOpen.lastSuccessfulPaymentId || existingOpen.firstPaymentAt,
      );

      if (
        !hasAnyVerifiedPayment &&
        ['CREATED', 'AUTHENTICATION_PENDING'].includes(existingOpen.status)
      ) {
        if (!existingOpen.providerSubscriptionId) {
          const ageMs = nowCheck.getTime() - existingOpen.createdAt.getTime();
          if (ageMs <= 60_000) {
            throw new ConflictError(
              'A subscription checkout request is already in progress',
              'CHECKOUT_IN_PROGRESS',
            );
          }
          await retireUnverifiedPendingCheckout(
            existingOpen,
            'Retiring stale incomplete pending checkout without Razorpay subscription ID',
          );
          return null;
        }

        if (input.replacePendingCheckout) {
          await retireUnverifiedPendingCheckout(
            existingOpen,
            'User requested a fresh Razorpay checkout session',
          );
          return null;
        }

        // If an unstarted deferred checkout missed its scheduled trial-end start timestamp, supersede it
        if (
          existingOpen.status === 'CREATED' &&
          existingOpen.trialExpiresAt &&
          existingOpen.trialExpiresAt <= nowCheck
        ) {
          await retireUnverifiedPendingCheckout(
            existingOpen,
            'Superseding expired trial-deferred pending checkout session',
          );
          return null;
        }

        // Inspect live Razorpay state so stale/expired/unavailable hosted pages recover cleanly
        try {
          const gwSub = await getRazorpayGateway().fetchSubscription(
            existingOpen.providerSubscriptionId,
          );
          const gwStatus = gwSub.status?.trim().toLowerCase() ?? '';
          if (['cancelled', 'expired', 'completed', 'halted'].includes(gwStatus)) {
            await retireUnverifiedPendingCheckout(
              existingOpen,
              `Previous Razorpay subscription was ${gwStatus}; creating fresh checkout`,
            );
            return null;
          }
          if (isUsableHttpsCheckoutUrl(gwSub.short_url) && existingOpen.shortUrl !== gwSub.short_url) {
            existingOpen.shortUrl = gwSub.short_url;
            await existingOpen.save();
          }
          if (!isUsableHttpsCheckoutUrl(gwSub.short_url) && !isUsableHttpsCheckoutUrl(existingOpen.shortUrl)) {
            await retireUnverifiedPendingCheckout(
              existingOpen,
              'Previous Razorpay checkout has no available hosted URL; creating fresh checkout',
            );
            return null;
          }
        } catch (fetchErr) {
          const code = (fetchErr as { code?: string })?.code;
          if (code === 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH') {
            throw fetchErr;
          }
        }
      }

      if (existingOpen.planId.toString() !== plan._id.toString()) {
        throw new ConflictError(
          'Complete or cancel your existing pending subscription checkout before choosing another plan',
          'CHECKOUT_IN_PROGRESS',
        );
      }
      if (!existingOpen.providerSubscriptionId) {
        throw new ConflictError(
          'A subscription checkout request is already in progress',
          'CHECKOUT_IN_PROGRESS',
        );
      }

      if (existingOpen.preferredPaymentMethod !== input.preferredPaymentMethod) {
        existingOpen.preferredPaymentMethod = input.preferredPaymentMethod;
        await existingOpen.save();
        await SubscriptionMandateModel.updateOne(
          { subscriptionId: existingOpen._id },
          {
            $set: {
              methodCategory: input.preferredPaymentMethod,
              ...(input.upiApp ? { upiApp: input.upiApp } : {}),
            },
          },
        );
      }
      const customerPrefill = await getAuthenticatedUserCheckoutPrefill(userId);
      return buildCheckoutPayload(existingOpen, existingOpen.providerSubscriptionId, trial, customerPrefill);
    };

    // Reject active/past-due duplicates and reuse or refresh valid pending checkout
    const existingOpen = await SubscriptionModel.findOne({
      userId,
      status: { $in: OPEN_SUBSCRIPTION_STATUSES },
    });
    if (existingOpen) {
      const reused = await resolveExistingOpenCheckout(existingOpen);
      if (reused) {
        return reused;
      }
    }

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

    // Reserve DB slot atomically before invoking Razorpay createSubscription to block concurrent races
    let sub: UserSubscriptionDocument;
    try {
      sub = await SubscriptionModel.create({
        userId,
        planId: plan._id,
        planCode: plan.code,
        planName: plan.name,
        planTier: plan.tier,
        amountPaise: plan.amountPaise,
        currency: 'INR',
        status: 'CREATED',
        provider: 'RAZORPAY',
        preferredPaymentMethod: input.preferredPaymentMethod,
        mandateStatus: 'PENDING_AUTHORIZATION',
        trialStartedAt: trial.startedAt ? new Date(trial.startedAt) : undefined,
        trialExpiresAt: trial.expiresAt ? new Date(trial.expiresAt) : undefined,
        nextBillingAt: firstChargeDate,
        cancelAtCycleEnd: false,
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        const concurrentExisting = await SubscriptionModel.findOne({
          userId,
          status: { $in: OPEN_SUBSCRIPTION_STATUSES },
        });
        if (concurrentExisting) {
          const concurrentReused = await resolveExistingOpenCheckout(concurrentExisting);
          if (concurrentReused) {
            return concurrentReused;
          }
          throw new ConflictError(
            'Previous pending checkout could not be reused; please retry checkout now',
            'CHECKOUT_SESSION_SUPERSEDED',
          );
        }
        throw new ConflictError(
          'A subscription checkout request is already in progress',
          'CHECKOUT_IN_PROGRESS',
        );
      }
      throw err;
    }

    let gatewaySub;
    let resolvedCustomerPrefill: { name: string; email: string; contact?: string } | undefined;
    try {
      const { customerId, customerPrefill } = await resolveVerifiedRazorpayCustomerForUser(userId);
      resolvedCustomerPrefill = customerPrefill;
      gatewaySub = await getRazorpayGateway().createSubscription({
        planId: razorpayPlanId,
        totalCount: 120,
        customerId,
        startAtUnix,
        notes: {
          vyonexUserId: userId,
          planCode: plan.code,
          preferredPaymentMethod: input.preferredPaymentMethod,
        },
      });
      if (gatewaySub.customer_id && gatewaySub.customer_id !== customerId) {
        await recordCustomerOwnershipMismatchAudit({
          userId,
          actorEmail: customerPrefill.email,
          action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
          targetType: 'SUBSCRIPTION',
          targetId: sub._id.toString(),
          expectedCustomerId: customerId,
          actualCustomerId: gatewaySub.customer_id,
          providerSubscriptionId: gatewaySub.id,
          source: 'SUBSCRIPTION_CREATE',
          actorType: 'SYSTEM',
          reason: 'Razorpay returned a subscription linked to an unexpected customer ID',
        });
        throw new ConflictError(
          'Razorpay returned a mismatched customer association for this subscription',
          'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
        );
      }
      if (!isUsableHttpsCheckoutUrl(gatewaySub.short_url)) {
        await getRazorpayGateway()
          .cancelSubscription(gatewaySub.id, false)
          .catch(() => {});
        throw new AppError({
          message:
            'Razorpay did not provide an active hosted checkout page for this plan. Verify Razorpay Subscriptions Hosted Page is enabled and retry.',
          statusCode: 502,
          code: 'RAZORPAY_HOSTED_CHECKOUT_UNAVAILABLE',
        });
      }
      sub.providerSubscriptionId = gatewaySub.id;
      sub.providerCustomerId = gatewaySub.customer_id ?? customerId;
      sub.shortUrl = gatewaySub.short_url.trim();
      await sub.save();
    } catch (err) {
      await SubscriptionModel.deleteOne({
        _id: sub._id,
        providerSubscriptionId: { $exists: false },
      });
      throw err;
    }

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

    return buildCheckoutPayload(sub, gatewaySub.id, trial, resolvedCustomerPrefill);
  },

  async refreshSubscriptionStatus(
    userId: string,
    subscriptionId: string,
  ): Promise<{
    subscription: UserSubscriptionItem;
    reconciled: boolean;
    outcome: string;
    gatewayStatusReason?: string;
  }> {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');
    if (sub.userId.toString() !== userId) {
      throw new ForbiddenError('Unauthorized to refresh this subscription', 'FORBIDDEN');
    }
    if (!sub.providerSubscriptionId) {
      return {
        subscription: toSubscriptionDTO(sub),
        reconciled: false,
        outcome: 'SKIPPED_NO_PROVIDER_SUB',
        gatewayStatusReason:
          'Razorpay checkout session was not initialized. Start a fresh checkout session to continue.',
      };
    }

    const { subscriptionWebhookService } = await import('./subscriptionWebhook.service');
    const reconRes = await subscriptionWebhookService.reconcileFromGateway(sub._id.toString());
    const freshSub = await SubscriptionModel.findById(sub._id);
    if (!freshSub) throw new NotFoundError('Subscription not found', 'SUBSCRIPTION_NOT_FOUND');

    if (freshSub.mandateStatus === 'ACTIVE') {
      await SubscriptionMandateModel.updateMany(
        { subscriptionId: freshSub._id, status: 'PENDING_AUTHORIZATION' },
        {
          $set: {
            status: 'ACTIVE',
            authorizedAt: freshSub.mandateAuthorizedAt ?? new Date(),
          },
        },
      );
    } else if (freshSub.mandateStatus === 'REVOKED') {
      await SubscriptionMandateModel.updateMany(
        { subscriptionId: freshSub._id, status: { $in: ['PENDING_AUTHORIZATION', 'ACTIVE'] } },
        {
          $set: {
            status: 'REVOKED',
            revokedAt: new Date(),
          },
        },
      );
    }

    let gatewayStatusReason: string | undefined;
    if (['CREATED', 'AUTHENTICATION_PENDING'].includes(freshSub.status)) {
      gatewayStatusReason =
        freshSub.mandateStatus === 'ACTIVE'
          ? 'Mandate is authorized on Razorpay and awaiting billing activation confirmation.'
          : 'Mandate is still awaiting verified confirmation from Razorpay. If the hosted checkout page failed or expired, start a fresh checkout session.';
    } else if (['CANCELLED', 'EXPIRED', 'PAYMENT_FAILED', 'PAST_DUE'].includes(freshSub.status)) {
      gatewayStatusReason =
        freshSub.lastFailureReason ||
        freshSub.cancellationReason ||
        `Subscription status updated to ${freshSub.status} from Razorpay.`;
    }

    return {
      subscription: toSubscriptionDTO(freshSub),
      reconciled: reconRes.reconciled,
      outcome: reconRes.outcome,
      ...(gatewayStatusReason ? { gatewayStatusReason } : {}),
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

    const { verifiedCustomerId } = await verifySubscriptionCustomerOwnership({
      userId,
      subscriptionId: sub._id,
      currentStatus: prevStatus,
      storedSubCustomerId: sub.providerCustomerId,
      incomingSubCustomerId: gwSub.customer_id,
      incomingPayCustomerId: gwPay.customer_id,
      providerSubscriptionId: sub.providerSubscriptionId,
      source: 'CHECKOUT_VERIFY',
      verifyGatewayOwnershipWhenUnset: true,
    });
    const expectedCurrency = (sub.currency || 'INR').toUpperCase();
    const actualCurrency = (gwPay.currency || '').trim().toUpperCase();
    const isTrialDeferred =
      gwSub.status === 'authenticated' &&
      Boolean(sub.trialExpiresAt && sub.trialExpiresAt > now);

    const isSmallMandateAuth = gwPay.amount > 0 && gwPay.amount < sub.amountPaise;
    const payStatus =
      gwPay.status === 'captured'
        ? 'CAPTURED'
        : gwPay.status === 'authorized'
          ? 'AUTHORIZED'
          : gwPay.status === 'failed'
            ? 'FAILED'
            : 'CREATED';

    const hasValidFullCapturedPayment =
      payStatus === 'CAPTURED' &&
      !isSmallMandateAuth &&
      actualCurrency === expectedCurrency &&
      gwPay.amount === sub.amountPaise &&
      !['cancelled', 'halted', 'completed', 'expired'].includes(gwSub.status);

    const hasValidTrialAuthorization =
      isTrialDeferred &&
      isSmallMandateAuth &&
      actualCurrency === expectedCurrency &&
      (payStatus === 'CAPTURED' || payStatus === 'AUTHORIZED');

    const failVerification = async (
      code: string,
      message: string,
      reason: string,
    ): Promise<never> => {
      // Preserve an existing verified/active subscription & its successful payment references
      const preserveExistingState = ['ACTIVE', 'TRIALING', 'CANCEL_PENDING'].includes(prevStatus);
      if (!preserveExistingState) {
        sub.status = 'AUTHENTICATION_PENDING';
        sub.lastFailureReason = message;
        await sub.save();
      }
      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId,
        fromStatus: prevStatus,
        toStatus: sub.status,
        reason,
        actorType: 'SYSTEM',
        metadata: {
          providerPaymentId: gwPay.id,
          gatewaySubStatus: gwSub.status,
          gatewayPayStatus: gwPay.status,
          gatewayPayAmount: gwPay.amount,
          gatewayPayCurrency: gwPay.currency,
          code,
        },
      });
      throw new BadRequestError(message, code);
    };

    if (actualCurrency !== expectedCurrency) {
      return failVerification(
        'INVALID_PAYMENT_CURRENCY',
        `Payment currency mismatch: expected ${expectedCurrency}, got ${actualCurrency || 'UNKNOWN'}`,
        `Rejected checkout payment due to currency mismatch (${actualCurrency || 'UNKNOWN'})`,
      );
    }

    if (gwPay.amount <= 0) {
      return failVerification(
        'INVALID_PAYMENT_AMOUNT',
        'Payment amount must be greater than zero',
        `Rejected checkout payment due to non-positive amount (${gwPay.amount})`,
      );
    }

    if (
      payStatus === 'CAPTURED' &&
      !isTrialDeferred &&
      gwPay.amount !== sub.amountPaise
    ) {
      return failVerification(
        'INVALID_PAYMENT_AMOUNT',
        `Payment amount mismatch: expected ${sub.amountPaise} paise, got ${gwPay.amount} paise`,
        `Rejected checkout payment due to amount mismatch (${gwPay.amount} vs ${sub.amountPaise} paise)`,
      );
    }

    if (
      hasValidFullCapturedPayment === false &&
      hasValidTrialAuthorization === false &&
      payStatus === 'CAPTURED'
    ) {
      return failVerification(
        'PAYMENT_VERIFICATION_FAILED',
        `Subscription checkout could not be verified (gateway subscription status: ${gwSub.status})`,
        `Rejected checkout verification for gateway status ${gwSub.status} / ${payStatus}`,
      );
    }

    let paymentDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: gwPay.id });
    if (paymentDoc && paymentDoc.subscriptionId.toString() !== sub._id.toString()) {
      return failVerification(
        'PAYMENT_SUBSCRIPTION_MISMATCH',
        'Payment reference belongs to a different subscription',
        `Rejected payment ${gwPay.id} belonging to another subscription`,
      );
    }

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
        billingPeriodStart: hasValidFullCapturedPayment ? now : undefined,
        billingPeriodEnd: hasValidFullCapturedPayment
          ? gwSub.current_end
            ? new Date(gwSub.current_end * 1000)
            : new Date(now.getTime() + 30 * 86400_000)
          : undefined,
        transactionDate: now,
        failureCode: payStatus === 'FAILED' ? gwPay.error_code : undefined,
        failureReason:
          payStatus === 'FAILED'
            ? gwPay.error_description || 'Checkout payment failed at gateway'
            : undefined,
        isAuthorizationCharge: isSmallMandateAuth,
        disclosedPurpose: isSmallMandateAuth
          ? 'Mandate setup verification transaction (distinct from monthly billing)'
          : `${sub.planName} monthly subscription charge`,
      });
    } else if (paymentDoc.status !== 'CAPTURED' && payStatus === 'CAPTURED') {
      paymentDoc.status = 'CAPTURED';
      paymentDoc.failureCode = undefined;
      paymentDoc.failureReason = undefined;
      await paymentDoc.save();
    }

    if (!hasValidFullCapturedPayment && !hasValidTrialAuthorization) {
      return failVerification(
        'PAYMENT_NOT_CAPTURED',
        payStatus === 'FAILED'
          ? gwPay.error_description || 'Checkout payment failed at payment gateway'
          : `Checkout payment is not captured (status: ${gwPay.status})`,
        `Rejected checkout payment with uncaptured gateway status (${gwPay.status})`,
      );
    }

    // Record mandate state only after payment/authorization validation succeeds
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

    // State transition strictly anchored to verified captured payment or verified trial authorization
    if (hasValidFullCapturedPayment) {
      await createInvoiceForCapturedPayment(paymentDoc);
      await rewardScratchCardService
        .triggerAutomatedCardsForEvent({
          userId,
          triggerType: 'SUBSCRIPTION_ACTIVE',
          uniqueEventKey: sub._id.toString(),
          reason: 'FIC VYONEX Premium membership activated',
        })
        .catch(() => {});

      sub.status = 'ACTIVE';
      sub.mandateStatus = 'ACTIVE';
      sub.mandateAuthorizedAt = sub.mandateAuthorizedAt ?? now;
      sub.firstPaymentAt = sub.firstPaymentAt ?? now;
      sub.lastSuccessfulPaymentId = paymentDoc._id;
      sub.lastSuccessfulPaymentAt = now;
      sub.lastFailureReason = undefined;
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
        title: 'FIC VYONEX Premium Activated',
        message: `Your ${sub.planName} subscription is active. Payment reference: ${gwPay.id}.`,
        entityType: 'SUBSCRIPTION',
        entityId: sub._id.toString(),
        idempotencyKey: `sub_activated:${sub._id.toString()}`,
      });
    } else if (hasValidTrialAuthorization) {
      sub.status = 'TRIALING';
      sub.mandateStatus = 'ACTIVE';
      sub.mandateAuthorizedAt = now;
      sub.lastFailureReason = undefined;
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
    }

    if (verifiedCustomerId && sub.providerCustomerId !== verifiedCustomerId) {
      sub.providerCustomerId = verifiedCustomerId;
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

    const now = new Date();
    if (
      sub.status === 'CANCEL_PENDING' &&
      sub.entitlementExpiresAt &&
      sub.entitlementExpiresAt > now &&
      sub.providerSubscriptionId
    ) {
      const gwSub = await getRazorpayGateway().fetchSubscription(sub.providerSubscriptionId);
      const gatewayCanRenew =
        ['active', 'authenticated'].includes(gwSub.status) && !gwSub.ended_at;

      if (!gatewayCanRenew) {
        await recordSubscriptionHistory({
          subscriptionId: sub._id,
          userId,
          fromStatus: sub.status,
          toStatus: sub.status,
          reason: `Reactivation blocked: Razorpay subscription cannot renew in gateway status "${gwSub.status}"`,
          actorType: 'USER',
          actorId: userId,
          metadata: {
            providerSubscriptionId: sub.providerSubscriptionId,
            gatewayStatus: gwSub.status,
            gatewayEndedAt: gwSub.ended_at ?? null,
          },
        });
        throw new BadRequestError(
          `Auto-renewal is already ${gwSub.status} at the payment gateway and cannot be resumed locally; please complete a new subscription checkout after cycle end`,
          'RECHECKOUT_REQUIRED',
        );
      }

      const prev = sub.status;
      sub.status = sub.firstPaymentAt ? 'ACTIVE' : 'TRIALING';
      sub.cancelAtCycleEnd = false;
      sub.cancelledAt = undefined;
      if (gwSub.current_end) {
        sub.currentPeriodEnd = new Date(gwSub.current_end * 1000);
        sub.entitlementExpiresAt = sub.currentPeriodEnd;
      }
      if (gwSub.charge_at) {
        sub.nextBillingAt = new Date(gwSub.charge_at * 1000);
      }
      await sub.save();

      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId,
        fromStatus: prev,
        toStatus: sub.status,
        reason: `User reactivated subscription after verifying active gateway status (${gwSub.status})`,
        actorType: 'USER',
        actorId: userId,
        metadata: {
          providerSubscriptionId: sub.providerSubscriptionId,
          gatewayStatus: gwSub.status,
        },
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
    if (payment.isAuthorizationCharge) {
      throw new BadRequestError(
        'Nominal mandate authorization charges are not eligible for subscription refund requests',
        'AUTH_CHARGE_NOT_REFUNDABLE',
      );
    }
    const refundablePaise = payment.amountPaise - payment.refundedAmountPaise;
    if (payment.status === 'REFUNDED' || refundablePaise <= 0) {
      throw new ConflictError('This payment has already been fully refunded', 'ALREADY_REFUNDED');
    }
    if (!['CAPTURED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
      throw new BadRequestError('Only captured payments are eligible for refund requests', 'NOT_CAPTURED');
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

      pdf.fontSize(20).fillColor('#14213D').text('FIC VYONEX', { continued: true });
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
      pdf.fontSize(8).fillColor('#64748B').text('Generated electronically by FIC VYONEX Subscription Billing Ledger.');

      pdf.end();
    });

    return { invoice: item, buffer };
  },
};

/**
 * Atomically records a processed provider refund on a payment document at most once per refund ID,
 * rejecting any refund that would exceed the original captured payment amount.
 */
export async function applyIdempotentPaymentRefund(params: {
  paymentId: mongoose.Types.ObjectId | string;
  providerRefundId: string;
  amountPaise: number;
}): Promise<{
  applied: boolean;
  reason:
    | 'APPLIED'
    | 'DUPLICATE_REFUND'
    | 'OVER_LIMIT'
    | 'NOT_ELIGIBLE'
    | 'INVALID_INPUT';
  payment: SubscriptionPaymentDocument | null;
}> {
  const cleanRefundId = params.providerRefundId.trim();
  const refundAmount = Math.trunc(params.amountPaise);
  if (
    !cleanRefundId ||
    !Number.isInteger(params.amountPaise) ||
    !Number.isFinite(refundAmount) ||
    refundAmount <= 0
  ) {
    return { applied: false, reason: 'INVALID_INPUT', payment: null };
  }

  const updated = await SubscriptionPaymentModel.findOneAndUpdate(
    {
      _id: params.paymentId,
      status: { $in: ['CAPTURED', 'PARTIALLY_REFUNDED'] },
      isAuthorizationCharge: { $ne: true },
      processedRefundIds: { $ne: cleanRefundId },
      $expr: {
        $lte: [{ $add: ['$refundedAmountPaise', refundAmount] }, '$amountPaise'],
      },
    },
    [
      {
        $set: {
          processedRefundIds: {
            $concatArrays: [{ $ifNull: ['$processedRefundIds', []] }, [cleanRefundId]],
          },
          refundedAmountPaise: { $add: ['$refundedAmountPaise', refundAmount] },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $gte: ['$refundedAmountPaise', '$amountPaise'] },
              'REFUNDED',
              'PARTIALLY_REFUNDED',
            ],
          },
        },
      },
    ],
    { new: true },
  );

  if (updated) {
    return {
      applied: true,
      reason: 'APPLIED',
      payment: updated,
    };
  }

  const current = await SubscriptionPaymentModel.findById(params.paymentId)
    .select('processedRefundIds status refundedAmountPaise amountPaise isAuthorizationCharge')
    .lean();
  if (!current || current.isAuthorizationCharge) {
    return { applied: false, reason: 'NOT_ELIGIBLE', payment: null };
  }
  if (current.processedRefundIds?.includes(cleanRefundId)) {
    return { applied: false, reason: 'DUPLICATE_REFUND', payment: null };
  }
  if (
    ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(current.status) &&
    current.refundedAmountPaise + refundAmount > current.amountPaise
  ) {
    return { applied: false, reason: 'OVER_LIMIT', payment: null };
  }
  return { applied: false, reason: 'NOT_ELIGIBLE', payment: null };
}

/**
 * Cancels active recurring subscriptions at the Razorpay gateway and revokes active trials/mandates
 * before completing self-service user account deletion. Throws on gateway failure so callers can retry.
 */
export async function cancelUserSubscriptionsForAccountDeletion(userId: string): Promise<{
  cancelledSubscriptions: number;
  cancelledMandates: number;
  revokedTrials: number;
}> {
  const now = new Date();
  let cancelledSubscriptions = 0;

  const openSubs = await SubscriptionModel.find({
    userId,
    status: { $nin: ['CANCELLED', 'EXPIRED'] },
  }).sort({ createdAt: 1 });

  for (const sub of openSubs) {
    const prevStatus = sub.status;
    if (sub.providerSubscriptionId && sub.status !== 'CREATED') {
      try {
        await getRazorpayGateway().cancelSubscription(sub.providerSubscriptionId, false);
      } catch (err) {
        logger.error('Failed to cancel recurring subscription at Razorpay during account deletion', {
          userId,
          subscriptionId: sub._id.toString(),
          providerSubscriptionId: sub.providerSubscriptionId,
          error: err instanceof Error ? err.message : String(err),
        });
        throw new AppError({
          message:
            'Unable to cancel active recurring billing at the payment gateway; please retry account deletion',
          statusCode: 502,
          code: 'SUBSCRIPTION_CANCELLATION_FAILED',
        });
      }
    }

    sub.status = 'CANCELLED';
    sub.mandateStatus = 'CANCELLED';
    sub.cancelledAt = sub.cancelledAt ?? now;
    sub.cancelAtCycleEnd = false;
    sub.cancellationReason = sub.cancellationReason || 'Account deletion requested';
    sub.entitlementExpiresAt = now;
    if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
      sub.currentPeriodEnd = now;
    }
    sub.gracePeriodEndsAt = undefined;
    await sub.save();

    await SubscriptionMandateModel.updateMany(
      {
        subscriptionId: sub._id,
        status: { $in: ['CREATED', 'PENDING_AUTHORIZATION', 'ACTIVE', 'PAUSED'] },
      },
      {
        $set: {
          status: 'CANCELLED',
          revokedAt: now,
          failureReason: 'Cancelled on account deletion',
        },
      },
    );

    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId,
      fromStatus: prevStatus,
      toStatus: 'CANCELLED',
      reason: 'Subscription and recurring mandate cancelled on account deletion request',
      actorType: 'USER',
      actorId: userId,
    });
    cancelledSubscriptions += 1;
  }

  const mandateRes = await SubscriptionMandateModel.updateMany(
    {
      userId,
      status: { $in: ['CREATED', 'PENDING_AUTHORIZATION', 'ACTIVE', 'PAUSED'] },
    },
    {
      $set: {
        status: 'CANCELLED',
        revokedAt: now,
        failureReason: 'Cancelled on account deletion',
      },
    },
  );

  const trialRes = await SubscriptionTrialModel.updateOne(
    { userId, status: 'ACTIVE' },
    { $set: { status: 'REVOKED', revokedAt: now, revokedReason: 'ACCOUNT_DELETION_REQUESTED' } },
  );

  return {
    cancelledSubscriptions,
    cancelledMandates: mandateRes.modifiedCount ?? 0,
    revokedTrials: trialRes.modifiedCount ?? 0,
  };
}

/**
 * Idempotent scheduled lifecycle sweep for trial expirations/warnings,
 * cycle-end cancellations, and expired grace periods.
 */
export async function runSubscriptionLifecycleSweep(limit = 100): Promise<{
  trialsWarned: number;
  trialsExpired: number;
  cancelPendingFinalized: number;
  gracePeriodsExpired: number;
}> {
  const now = new Date();
  const warnCutoff = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const cfg = await getOrCreateSubscriptionConfig();

  let trialsWarned = 0;
  let trialsExpired = 0;
  let cancelPendingFinalized = 0;
  let gracePeriodsExpired = 0;

  // 1. Warn users whose active trial ends within 48h (idempotent)
  const soonExpiringTrials = await SubscriptionTrialModel.find({
    status: 'ACTIVE',
    expiresAt: { $gt: now, $lte: warnCutoff },
  }).limit(limit);
  for (const trial of soonExpiringTrials) {
    const idempotencyKey = `trial_ending_soon:${trial._id.toString()}`;
    const alreadyWarned = await NotificationModel.exists({ idempotencyKey });
    if (!alreadyWarned) {
      await notificationService.notify({
        recipientId: trial.userId.toString(),
        type: 'TRIAL_ENDING_SOON',
        title: 'Free Trial Ending Soon',
        message: `Your FIC VYONEX Premium trial expires on ${trial.expiresAt?.toUTCString()}. Set up UPI AutoPay or card mandate to avoid interruption.`,
        entityType: 'SUBSCRIPTION',
        entityId: trial._id.toString(),
        idempotencyKey,
      });
      trialsWarned += 1;
    }
  }

  // 2. Expire trials past UTC expiry timestamp
  const expiredTrialCandidates = await SubscriptionTrialModel.find({
    status: 'ACTIVE',
    expiresAt: { $lte: now },
  })
    .select('_id')
    .limit(limit)
    .lean();
  for (const item of expiredTrialCandidates) {
    const updated = await SubscriptionTrialModel.findOneAndUpdate(
      { _id: item._id, status: 'ACTIVE', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } },
      { new: true },
    );
    if (updated) {
      await notificationService.notify({
        recipientId: updated.userId.toString(),
        type: 'TRIAL_EXPIRED',
        title: 'Free Trial Expired',
        message:
          'Your 7-day FIC VYONEX Premium trial has ended. Subscribe for ₹149/month to continue premium access.',
        entityType: 'SUBSCRIPTION',
        entityId: updated._id.toString(),
        idempotencyKey: `trial_expired:${updated._id.toString()}`,
      });
      trialsExpired += 1;
    }
  }

  // 3. Finalize CANCEL_PENDING subscriptions whose paid period or entitlement window ended
  const dueCancelCandidates = await SubscriptionModel.find({
    status: 'CANCEL_PENDING',
    $or: [
      { entitlementExpiresAt: { $lte: now } },
      { entitlementExpiresAt: { $exists: false }, currentPeriodEnd: { $lte: now } },
    ],
  })
    .select('_id')
    .limit(limit)
    .lean();
  for (const item of dueCancelCandidates) {
    const updated = await SubscriptionModel.findOneAndUpdate(
      {
        _id: item._id,
        status: 'CANCEL_PENDING',
        $or: [
          { entitlementExpiresAt: { $lte: now } },
          { entitlementExpiresAt: { $exists: false }, currentPeriodEnd: { $lte: now } },
        ],
      },
      { $set: { status: 'CANCELLED' } },
      { new: true },
    );
    if (updated) {
      await recordSubscriptionHistory({
        subscriptionId: updated._id,
        userId: updated.userId,
        fromStatus: 'CANCEL_PENDING',
        toStatus: 'CANCELLED',
        reason: 'Scheduled lifecycle sweep finalized cycle-end cancellation.',
        actorType: 'SYSTEM',
      });
      await notificationService.notify({
        recipientId: updated.userId.toString(),
        type: 'SUBSCRIPTION_CANCELLED',
        title: 'Subscription Ended',
        message: 'Your billing cycle ended and your scheduled cancellation is now complete.',
        entityType: 'SUBSCRIPTION',
        entityId: updated._id.toString(),
        idempotencyKey: `cancel:${updated._id.toString()}:CANCELLED`,
      });
      cancelPendingFinalized += 1;
    }
  }

  // 4. Expire PAST_DUE / PAYMENT_FAILED subscriptions whose grace window elapsed
  const graceCutoff = new Date(now.getTime() - cfg.gracePeriodDays * 86400_000);
  const dueGraceCandidates = await SubscriptionModel.find({
    status: { $in: ['PAST_DUE', 'PAYMENT_FAILED'] },
    $or: [
      { gracePeriodEndsAt: { $lte: now } },
      {
        gracePeriodEndsAt: { $exists: false },
        lastFailedPaymentAt: { $lte: graceCutoff },
      },
    ],
  })
    .select('_id')
    .limit(limit)
    .lean();
  for (const item of dueGraceCandidates) {
    const existingSub = await SubscriptionModel.findOne({
      _id: item._id,
      status: { $in: ['PAST_DUE', 'PAYMENT_FAILED'] },
    })
      .select('status')
      .lean();
    if (!existingSub) continue;

    const updated = await SubscriptionModel.findOneAndUpdate(
      {
        _id: item._id,
        status: { $in: ['PAST_DUE', 'PAYMENT_FAILED'] },
        $or: [
          { gracePeriodEndsAt: { $lte: now } },
          {
            gracePeriodEndsAt: { $exists: false },
            lastFailedPaymentAt: { $lte: graceCutoff },
          },
        ],
      },
      { $set: { status: 'EXPIRED' } },
      { new: true },
    );
    if (updated) {
      await recordSubscriptionHistory({
        subscriptionId: updated._id,
        userId: updated.userId,
        fromStatus: existingSub.status,
        toStatus: 'EXPIRED',
        reason: 'Scheduled lifecycle sweep expired subscription after grace period.',
        actorType: 'SYSTEM',
      });
      await notificationService.notify({
        recipientId: updated.userId.toString(),
        type: 'SUBSCRIPTION_EXPIRED',
        title: 'Subscription Expired',
        message: 'Your payment grace period expired. Renew to restore FIC VYONEX Premium benefits.',
        entityType: 'SUBSCRIPTION',
        entityId: updated._id.toString(),
        idempotencyKey: `sub_grace_expired:${updated._id.toString()}`,
      });
      gracePeriodsExpired += 1;
    }
  }

  // 5. Notify paid subscribers 5 days before renewal / scheduled cycle end (idempotent per cycle)
  await notifyUpcomingSubscriptionRenewals(limit, now);

  // 5b. Bounded retry of transient failed subscription invoice emails
  await retryFailedSubscriptionInvoiceEmails(Math.min(20, limit)).catch((err) => {
    logger.warn('Failed invoice email retry pass encountered an error', {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // 6. Periodic bounded gateway reconciliation for eligible non-terminal subscriptions
  try {
    const env = getEnv();
    if (env.SUBSCRIPTION_RECONCILIATION_ENABLED) {
      const { runPeriodicGatewayReconciliation } = await import(
        './subscriptionWebhook.service'
      );
      const reconSummary = await runPeriodicGatewayReconciliation({
        limit: Math.min(limit, env.SUBSCRIPTION_RECONCILIATION_BATCH_SIZE),
      });
      if (reconSummary.checked > 0 || reconSummary.failed > 0) {
        logger.info('Completed periodic subscription gateway reconciliation', reconSummary);
      }
    }
  } catch (err) {
    logger.warn('Periodic subscription gateway reconciliation sweep failed non-fatally', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    trialsWarned,
    trialsExpired,
    cancelPendingFinalized,
    gracePeriodsExpired,
  };
}

/**
 * Retries transient failed SUBSCRIPTION_INVOICE emails with bounded exponential backoff,
 * verifying the underlying payment is still CAPTURED and not an authorization charge.
 */
export async function retryFailedSubscriptionInvoiceEmails(
  limit = 20,
  now = new Date(),
): Promise<{ attempted: number; delivered: number; exhausted: number }> {
  const candidates = await EmailDispatchLogModel.find({
    templateType: 'SUBSCRIPTION_INVOICE',
    status: 'FAILED',
    retryExhausted: false,
    retryEntityId: { $type: 'string' },
    nextRetryAt: { $lte: now },
  })
    .sort({ nextRetryAt: 1 })
    .limit(limit);

  let attempted = 0;
  let delivered = 0;
  let exhausted = 0;

  for (const log of candidates) {
    if ((log.retryCount ?? 0) >= (log.maxRetries ?? 3)) {
      log.retryExhausted = true;
      await log.save();
      exhausted += 1;
      continue;
    }

    const invoiceId = log.retryEntityId!;
    const invoice = await SubscriptionInvoiceModel.findById(invoiceId).lean();
    if (!invoice) {
      log.retryExhausted = true;
      await log.save();
      exhausted += 1;
      continue;
    }

    const payment = await SubscriptionPaymentModel.findById(invoice.paymentId)
      .select('status isAuthorizationCharge')
      .lean();
    if (!payment || payment.status !== 'CAPTURED' || payment.isAuthorizationCharge) {
      log.retryExhausted = true;
      await log.save();
      exhausted += 1;
      continue;
    }

    const invoiceEmailKey = `invoice-email:${invoice._id.toString()}`;
    const alreadySent = await EmailDispatchLogModel.exists({
      idempotencyKey: invoiceEmailKey,
      status: 'SENT',
    });
    if (alreadySent) {
      log.resolvedAt = now;
      log.retryExhausted = true;
      await log.save();
      continue;
    }

    attempted += 1;
    try {
      const result = await emailService.sendSubscriptionInvoiceEmail({
        toEmail: invoice.customerEmail,
        customerName: invoice.customerName,
        invoiceNumber: invoice.invoiceNumber,
        planName: invoice.planName,
        subtotalPaise: invoice.subtotalPaise,
        taxPercent: invoice.taxPercent,
        taxAmountPaise: invoice.taxAmountPaise,
        totalAmountPaise: invoice.totalAmountPaise,
        currency: invoice.currency,
        paymentReference: invoice.paymentReference,
        issuedAt: invoice.issuedAt,
        billingPeriodEnd: invoice.billingPeriodEnd,
        idempotencyKey: invoiceEmailKey,
      });

      if (result.delivered || result.skipped) {
        log.resolvedAt = new Date();
        log.retryExhausted = true;
        await log.save();
        delivered += 1;
        continue;
      }
    } catch {
      // Transient delivery error handled cleanly below with bounded backoff
    }

    const nextCount = (log.retryCount ?? 0) + 1;
    log.retryCount = nextCount;
    if (nextCount >= (log.maxRetries ?? 3)) {
      log.retryExhausted = true;
      exhausted += 1;
    } else {
      const backoffMins = 5 * Math.pow(3, nextCount);
      log.nextRetryAt = new Date(now.getTime() + backoffMins * 60_000);
    }
    await log.save();
  }

  return { attempted, delivered, exhausted };
}

/**
 * Sends idempotent in-app and push reminders up to 5 days prior to a paid
 * subscription's next billing date or scheduled cancellation cycle end.
 */
export async function notifyUpcomingSubscriptionRenewals(
  limit = 100,
  now = new Date(),
): Promise<number> {
  const renewalWarnCutoff = new Date(now.getTime() + 5 * 86400_000);
  const candidates = await SubscriptionModel.find({
    status: { $in: ['ACTIVE', 'CANCEL_PENDING'] },
    $or: [
      { nextBillingAt: { $gt: now, $lte: renewalWarnCutoff } },
      { entitlementExpiresAt: { $gt: now, $lte: renewalWarnCutoff } },
      { currentPeriodEnd: { $gt: now, $lte: renewalWarnCutoff } },
    ],
  }).limit(limit);

  let sentCount = 0;
  for (const sub of candidates) {
    const isCancelling = sub.status === 'CANCEL_PENDING' || Boolean(sub.cancelAtCycleEnd);
    const dueAt = isCancelling
      ? sub.entitlementExpiresAt ?? sub.currentPeriodEnd
      : sub.nextBillingAt ?? sub.currentPeriodEnd ?? sub.entitlementExpiresAt;

    if (!dueAt || dueAt <= now || dueAt > renewalWarnCutoff) {
      continue;
    }

    const cycleDateKey = dueAt.toISOString().slice(0, 10);
    const idempotencyKey = `${isCancelling ? 'sub_expiry_reminder' : 'sub_renewal_reminder'}:${sub._id.toString()}:${cycleDateKey}`;
    const alreadySent = await NotificationModel.exists({ idempotencyKey });
    if (alreadySent) continue;

    const daysRemaining = Math.max(1, Math.ceil((dueAt.getTime() - now.getTime()) / 86400_000));
    const reminderTitle = isCancelling
      ? 'Membership Ending in Few Days'
      : 'Upcoming Subscription Renewal';
    const reminderMessage = isCancelling
      ? `Your FIC VYONEX Premium access ends in ${daysRemaining} day(s) on ${dueAt.toUTCString()}. Renew or reactivate anytime to keep Pro features.`
      : `Your FIC VYONEX Premium subscription (${formatPaiseToInr(sub.amountPaise)}) renews in ${daysRemaining} day(s) on ${dueAt.toUTCString()}.`;

    const created = await notificationService.notify({
      recipientId: sub.userId.toString(),
      type: 'SUBSCRIPTION_RENEWAL_REMINDER',
      title: reminderTitle,
      message: reminderMessage,
      entityType: 'SUBSCRIPTION',
      entityId: sub._id.toString(),
      idempotencyKey,
    });
    if (created) {
      sentCount += 1;
      const subscriber = await UserModel.findById(sub.userId)
        .select('email fullName')
        .lean();
      if (subscriber?.email) {
        void emailService
          .sendBillingReminderEmail({
            toEmail: subscriber.email,
            fullName: subscriber.fullName,
            title: reminderTitle,
            summary: reminderMessage,
            idempotencyKey: `email:${idempotencyKey}`,
          })
          .catch(() => {});
      }
    }
  }

  return sentCount;
}

/**
 * Revokes paid subscription entitlements when a non-authorization cycle payment
 * reaches REFUNDED status without reactivating already closed or suspended accounts.
 */
export async function revokeSubscriptionEntitlementOnFullRefund(params: {
  payment: SubscriptionPaymentDocument;
  providerRefundId: string;
  actorType: 'ADMIN' | 'WEBHOOK';
  actorId?: string;
  reason?: string;
}): Promise<{
  revoked: boolean;
  fromStatus?: SubscriptionStatus;
  toStatus?: SubscriptionStatus;
}> {
  const { payment, providerRefundId, actorType, actorId } = params;
  if (
    payment.isAuthorizationCharge ||
    payment.status !== 'REFUNDED' ||
    payment.refundedAmountPaise < payment.amountPaise
  ) {
    return { revoked: false };
  }

  const sub = await SubscriptionModel.findOne({
    _id: payment.subscriptionId,
    userId: payment.userId,
  });
  if (!sub) {
    return { revoked: false };
  }

  if (
    sub.lastSuccessfulPaymentId &&
    sub.lastSuccessfulPaymentId.toString() !== payment._id.toString()
  ) {
    return { revoked: false };
  }

  const now = new Date();
  const prevStatus = sub.status;
  const hadRemainingEntitlement = hasSubscriptionEntitlementNow(sub);
  const preservedClosedStatuses: SubscriptionStatus[] = ['CANCELLED', 'EXPIRED', 'SUSPENDED'];

  if (preservedClosedStatuses.includes(prevStatus)) {
    let clamped = false;
    if (sub.entitlementExpiresAt && sub.entitlementExpiresAt > now) {
      sub.entitlementExpiresAt = now;
      clamped = true;
    }
    if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
      sub.currentPeriodEnd = now;
      clamped = true;
    }
    if (sub.gracePeriodEndsAt) {
      sub.gracePeriodEndsAt = undefined;
      clamped = true;
    }
    if (clamped) {
      await sub.save();
      await recordSubscriptionHistory({
        subscriptionId: sub._id,
        userId: sub.userId,
        fromStatus: prevStatus,
        toStatus: prevStatus,
        reason: `Full refund processed (${providerRefundId}); preserved ${prevStatus} status and cleared remaining entitlement window`,
        actorType,
        actorId,
        metadata: {
          paymentId: payment._id.toString(),
          providerRefundId,
          refundedAmountPaise: payment.refundedAmountPaise,
          amountPaise: payment.amountPaise,
        },
      });
    }
    return {
      revoked: clamped || hadRemainingEntitlement,
      fromStatus: prevStatus,
      toStatus: prevStatus,
    };
  }

  sub.status = 'CANCELLED';
  sub.cancelledAt = sub.cancelledAt ?? now;
  sub.cancellationReason =
    sub.cancellationReason || params.reason || `Full refund processed (${providerRefundId})`;
  sub.entitlementExpiresAt = now;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
    sub.currentPeriodEnd = now;
  }
  sub.gracePeriodEndsAt = undefined;
  await sub.save();

  await recordSubscriptionHistory({
    subscriptionId: sub._id,
    userId: sub.userId,
    fromStatus: prevStatus,
    toStatus: 'CANCELLED',
    reason: `Full refund processed (${providerRefundId}); subscription cancelled and paid entitlements revoked`,
    actorType,
    actorId,
    metadata: {
      paymentId: payment._id.toString(),
      providerRefundId,
      refundedAmountPaise: payment.refundedAmountPaise,
      amountPaise: payment.amountPaise,
    },
  });

  await notificationService.notify({
    recipientId: sub.userId.toString(),
    type: 'SUBSCRIPTION_CANCELLED',
    title: 'Subscription Ended After Full Refund',
    message: `Your full refund of ${formatPaiseToInr(payment.refundedAmountPaise)} (${providerRefundId}) was processed and paid membership access has ended.`,
    entityType: 'SUBSCRIPTION',
    entityId: sub._id.toString(),
    idempotencyKey: `sub_refund_revoked:${sub._id.toString()}:${payment._id.toString()}`,
  });

  return { revoked: true, fromStatus: prevStatus, toStatus: 'CANCELLED' };
}
