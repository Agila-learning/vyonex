import crypto from 'crypto';
import { Types } from 'mongoose';
import { MandateStatus, PaymentMethodCategory, SubscriptionStatus } from '@vyonex/shared-types';
import { BadRequestError, ConflictError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { notificationService } from '../notifications/notification.service';
import { projectPaymentService } from '../projects/services/projectPayment.service';
import { rewardScratchCardService } from '../rewards/services/rewardScratchCard.service';
import { UserModel } from '../users/user.model';
import {
  SubscriptionPaymentModel,
  SubscriptionRefundModel,
  SubscriptionWebhookEventModel,
} from './models/billingAndEvents.model';
import {
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionTrialModel,
} from './models/subscriptionCore.model';
import {
  getRazorpayGateway,
  hasConfiguredRazorpayCredentials,
  RazorpayGatewaySubscriptionResponse,
  verifyRazorpayWebhookSignature,
} from './razorpayClient';
import {
  maskRazorpayIdentifier,
  recordCustomerOwnershipMismatchAudit,
  verifySubscriptionCustomerOwnership,
} from './subscriptionCustomer.service';
import {
  applyIdempotentPaymentRefund,
  createInvoiceForCapturedPayment,
  getOrCreateSubscriptionConfig,
  recordSubscriptionHistory,
  revokeSubscriptionEntitlementOnFullRefund,
} from './subscription.service';

function mapGatewayMethod(method?: string): PaymentMethodCategory {
  if (method === 'upi') return 'UPI_AUTOPAY';
  if (method === 'card') return 'CARD_RECURRING';
  if (method === 'emandate' || method === 'nach') return 'EMANDATE';
  return 'OTHER';
}

const MIN_VALID_RAZORPAY_EPOCH_SEC = 946_684_800; // 2000-01-01T00:00:00Z

export interface ValidatedBillingDates {
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  nextBillingAt?: Date;
  invalidPeriodRange: boolean;
}

/**
 * Parses an epoch-seconds timestamp from Razorpay and rejects zero, negative,
 * non-finite, or pre-2000 values so invalid payloads cannot corrupt dates.
 */
export function parseValidRazorpayTimestamp(raw: unknown): Date | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < MIN_VALID_RAZORPAY_EPOCH_SEC) {
    return undefined;
  }
  const parsed = new Date(raw * 1000);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  return parsed;
}

/**
 * Extracts validated billing timestamps from a Razorpay subscription entity.
 * Rejects inverted period ranges (end <= start) without inventing fallback dates.
 */
export function extractValidatedBillingDates(entity?: {
  current_start?: unknown;
  current_end?: unknown;
  charge_at?: unknown;
}): ValidatedBillingDates {
  let currentPeriodStart = parseValidRazorpayTimestamp(entity?.current_start);
  let currentPeriodEnd = parseValidRazorpayTimestamp(entity?.current_end);
  let nextBillingAt = parseValidRazorpayTimestamp(entity?.charge_at);
  let invalidPeriodRange = false;

  if (currentPeriodStart && currentPeriodEnd && currentPeriodEnd <= currentPeriodStart) {
    currentPeriodStart = undefined;
    currentPeriodEnd = undefined;
    invalidPeriodRange = true;
  }

  if (nextBillingAt && currentPeriodStart && nextBillingAt < currentPeriodStart) {
    nextBillingAt = undefined;
  }

  return {
    currentPeriodStart,
    currentPeriodEnd,
    nextBillingAt,
    invalidPeriodRange,
  };
}

export interface ResumeEvaluationResult {
  canResume: boolean;
  reason?: string;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  nextBillingAt?: Date;
  entitlementExpiresAt?: Date;
}

/**
 * Validates whether a `subscription.resumed` webhook legitimately supports activating
 * the subscription and resolves updated billing/entitlement timestamps without
 * erasing valid existing dates or fabricating missing ones.
 */
export function evaluateResumeWebhookTransition(params: {
  sub: {
    status: SubscriptionStatus;
    providerSubscriptionId?: string;
    mandateStatus?: MandateStatus;
    lastSuccessfulPaymentId?: unknown;
    firstPaymentAt?: Date;
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
    nextBillingAt?: Date;
    entitlementExpiresAt?: Date;
  };
  subEntity?: {
    id?: string;
    status?: string;
    ended_at?: number | null;
    current_start?: unknown;
    current_end?: unknown;
    charge_at?: unknown;
  };
  now: Date;
}): ResumeEvaluationResult {
  const { sub, subEntity, now } = params;
  const subEntityId = subEntity?.id?.trim();

  if (!subEntityId || (sub.providerSubscriptionId && subEntityId !== sub.providerSubscriptionId)) {
    return { canResume: false, reason: 'PROVIDER_SUBSCRIPTION_MISMATCH' };
  }

  const gwStatus = subEntity?.status?.trim().toLowerCase();
  if (gwStatus !== 'active' || Boolean(subEntity?.ended_at)) {
    return { canResume: false, reason: 'GATEWAY_STATUS_NOT_ACTIVE' };
  }

  if (sub.mandateStatus === 'REVOKED') {
    return { canResume: false, reason: 'MANDATE_REVOKED' };
  }

  if (['CANCELLED', 'CANCEL_PENDING', 'SUSPENDED'].includes(sub.status)) {
    return { canResume: false, reason: 'CANCELLED_OR_SUSPENDED_STATUS' };
  }

  const dates = extractValidatedBillingDates(subEntity);
  const effectiveEnd = dates.currentPeriodEnd ?? sub.currentPeriodEnd;
  const hasVerifiedPaymentEvidence = Boolean(
    sub.lastSuccessfulPaymentId ||
      sub.firstPaymentAt ||
      (sub.status === 'PAUSED' && effectiveEnd && effectiveEnd > now),
  );

  if (!hasVerifiedPaymentEvidence) {
    return { canResume: false, reason: 'UNVERIFIED_PAYMENT_OR_CYCLE' };
  }

  const nextPeriodStart = dates.currentPeriodStart ?? sub.currentPeriodStart;
  const nextPeriodEnd = dates.currentPeriodEnd ?? sub.currentPeriodEnd;
  const nextBillingAt = dates.nextBillingAt ?? sub.nextBillingAt;

  let nextEntitlementExpiresAt = sub.entitlementExpiresAt;
  if (dates.currentPeriodEnd) {
    nextEntitlementExpiresAt = dates.currentPeriodEnd;
  } else if (
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd > now &&
    (!sub.entitlementExpiresAt || sub.entitlementExpiresAt < sub.currentPeriodEnd)
  ) {
    nextEntitlementExpiresAt = sub.currentPeriodEnd;
  }

  return {
    canResume: true,
    currentPeriodStart: nextPeriodStart,
    currentPeriodEnd: nextPeriodEnd,
    nextBillingAt,
    entitlementExpiresAt: nextEntitlementExpiresAt,
  };
}

export interface GatewayTransitionPlan {
  apply: boolean;
  ignoreReason?: string;
  nextStatus: SubscriptionStatus;
  nextMandateStatus?: MandateStatus;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  nextBillingAt?: Date;
  clearNextBillingAt?: boolean;
  entitlementExpiresAt?: Date;
  gracePeriodEndsAt?: Date;
  clearGraceAndFailure?: boolean;
  cancelAtCycleEnd?: boolean;
  cancelledAt?: Date;
  cancellationReason?: string;
}

/**
 * Maps a verified Razorpay gateway subscription payload to internal state transitions
 * while protecting paid entitlements, Stage 14D mandate states, and webhook freshness.
 */
export function resolveGatewayStatusTransition(params: {
  sub: {
    status: SubscriptionStatus;
    mandateStatus?: MandateStatus;
    lastSuccessfulPaymentId?: unknown;
    firstPaymentAt?: Date;
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
    nextBillingAt?: Date;
    entitlementExpiresAt?: Date;
    gracePeriodEndsAt?: Date;
    cancelledAt?: Date;
    cancelAtCycleEnd?: boolean;
    cancellationReason?: string;
    lastWebhookEventAt?: Date;
  };
  gwSub: RazorpayGatewaySubscriptionResponse;
  gracePeriodDays: number;
  now: Date;
}): GatewayTransitionPlan {
  const { sub, gwSub, gracePeriodDays, now } = params;

  const gwUpdatedAt = parseValidRazorpayTimestamp(gwSub.updated_at);
  if (gwUpdatedAt && sub.lastWebhookEventAt && gwUpdatedAt < sub.lastWebhookEventAt) {
    return { apply: false, ignoreReason: 'STALE_GATEWAY_TIMESTAMP', nextStatus: sub.status };
  }

  const gwStatus = gwSub.status?.trim().toLowerCase() ?? '';
  const dates = extractValidatedBillingDates(gwSub);
  const mergedStart = dates.currentPeriodStart ?? sub.currentPeriodStart;
  const mergedEnd = dates.currentPeriodEnd ?? sub.currentPeriodEnd;
  const mergedNextBilling = dates.nextBillingAt ?? sub.nextBillingAt;

  if (gwStatus === 'active') {
    if (gwSub.ended_at) {
      return { apply: false, ignoreReason: 'GATEWAY_ENDED_AT_SET', nextStatus: sub.status };
    }
    if (
      sub.mandateStatus === 'REVOKED' ||
      ['CANCELLED', 'CANCEL_PENDING', 'SUSPENDED'].includes(sub.status)
    ) {
      return {
        apply: false,
        ignoreReason: 'PRESERVED_REVOKED_OR_CANCELLED_STATE',
        nextStatus: sub.status,
      };
    }

    const hasVerifiedPayment = Boolean(
      sub.lastSuccessfulPaymentId ||
        sub.firstPaymentAt ||
        (sub.status === 'PAUSED' && mergedEnd && mergedEnd > now) ||
        (sub.status === 'ACTIVE' && mergedEnd && mergedEnd > now),
    );
    if (!hasVerifiedPayment) {
      return {
        apply: false,
        ignoreReason: 'UNVERIFIED_PAYMENT_STATE',
        nextStatus: sub.status,
      };
    }
    if (sub.status === 'EXPIRED' && (!dates.currentPeriodEnd || dates.currentPeriodEnd <= now)) {
      return {
        apply: false,
        ignoreReason: 'EXPIRED_WITHOUT_RENEWED_PERIOD',
        nextStatus: sub.status,
      };
    }

    const nextEntitlement = dates.currentPeriodEnd
      ? dates.currentPeriodEnd
      : mergedEnd && mergedEnd > now
        ? mergedEnd
        : sub.entitlementExpiresAt;

    return {
      apply: true,
      nextStatus: 'ACTIVE',
      currentPeriodStart: mergedStart,
      currentPeriodEnd: mergedEnd,
      nextBillingAt: mergedNextBilling,
      entitlementExpiresAt: nextEntitlement,
      clearGraceAndFailure: true,
      cancelAtCycleEnd: false,
    };
  }

  if (gwStatus === 'authenticated') {
    const nextMandate = sub.mandateStatus === 'REVOKED' ? 'REVOKED' : 'ACTIVE';
    if (sub.status === 'CREATED' || sub.status === 'AUTHENTICATION_PENDING') {
      return {
        apply: true,
        nextStatus: sub.status,
        nextMandateStatus: nextMandate,
      };
    }
    return {
      apply: false,
      ignoreReason: 'PRESERVED_POST_AUTH_STATE',
      nextStatus: sub.status,
    };
  }

  if (gwStatus === 'created') {
    return {
      apply: false,
      ignoreReason: 'PRESERVED_CREATED_OR_PROGRESSED_STATE',
      nextStatus: sub.status,
    };
  }

  if (gwStatus === 'pending') {
    if (!['ACTIVE', 'TRIALING', 'PAUSED', 'AUTHENTICATION_PENDING'].includes(sub.status)) {
      return {
        apply: false,
        ignoreReason: 'NON_ELIGIBLE_FOR_PAST_DUE',
        nextStatus: sub.status,
      };
    }
    const defaultGrace =
      gracePeriodDays > 0 ? new Date(now.getTime() + gracePeriodDays * 86400_000) : undefined;
    return {
      apply: true,
      nextStatus: 'PAST_DUE',
      currentPeriodStart: mergedStart,
      currentPeriodEnd: mergedEnd,
      gracePeriodEndsAt: sub.gracePeriodEndsAt ?? defaultGrace,
    };
  }

  if (gwStatus === 'halted') {
    if (['CANCELLED', 'EXPIRED', 'SUSPENDED'].includes(sub.status)) {
      return {
        apply: false,
        ignoreReason: 'PRESERVED_TERMINAL_STATE',
        nextStatus: sub.status,
      };
    }
    const defaultGrace =
      gracePeriodDays > 0 ? new Date(now.getTime() + gracePeriodDays * 86400_000) : undefined;
    return {
      apply: true,
      nextStatus: 'PAYMENT_FAILED',
      currentPeriodStart: mergedStart,
      currentPeriodEnd: mergedEnd,
      clearNextBillingAt: true,
      gracePeriodEndsAt: sub.gracePeriodEndsAt ?? defaultGrace,
    };
  }

  if (gwStatus === 'paused') {
    if (
      ['CANCELLED', 'EXPIRED', 'SUSPENDED', 'CANCEL_PENDING', 'CREATED', 'AUTHENTICATION_PENDING'].includes(
        sub.status,
      )
    ) {
      return {
        apply: false,
        ignoreReason: 'NON_ELIGIBLE_FOR_PAUSED',
        nextStatus: sub.status,
      };
    }
    return {
      apply: true,
      nextStatus: 'PAUSED',
      currentPeriodStart: mergedStart,
      currentPeriodEnd: mergedEnd,
      clearNextBillingAt: true,
    };
  }

  if (gwStatus === 'cancelled') {
    const cancelOutcome = resolveSubscriptionCancellationOutcome(sub, now);
    if (cancelOutcome.preserveTerminal) {
      return {
        apply: false,
        ignoreReason: 'PRESERVED_TERMINAL_STATE',
        nextStatus: cancelOutcome.nextStatus,
      };
    }
    return {
      apply: true,
      nextStatus: cancelOutcome.nextStatus,
      cancelAtCycleEnd: cancelOutcome.cancelAtCycleEnd,
      cancelledAt: sub.cancelledAt ?? now,
      entitlementExpiresAt: cancelOutcome.nextEntitlementExpiresAt,
      clearNextBillingAt: cancelOutcome.clearScheduleFields,
      cancellationReason:
        sub.cancellationReason ||
        (cancelOutcome.nextStatus === 'CANCEL_PENDING'
          ? 'Reconciled gateway cancellation (paid cycle retained)'
          : 'Reconciled gateway cancellation'),
    };
  }

  if (gwStatus === 'completed' || gwStatus === 'expired') {
    const terminalStatus =
      sub.status === 'CANCELLED' || sub.status === 'SUSPENDED' ? sub.status : 'EXPIRED';
    const clampedExpiry =
      sub.entitlementExpiresAt && sub.entitlementExpiresAt < now ? sub.entitlementExpiresAt : now;
    if (
      sub.status === terminalStatus &&
      (!sub.entitlementExpiresAt || sub.entitlementExpiresAt <= now) &&
      !sub.nextBillingAt &&
      !sub.gracePeriodEndsAt
    ) {
      return {
        apply: false,
        ignoreReason: 'ALREADY_TERMINAL_EXPIRED',
        nextStatus: terminalStatus,
      };
    }
    return {
      apply: true,
      nextStatus: terminalStatus,
      cancelAtCycleEnd: false,
      entitlementExpiresAt: clampedExpiry,
      clearNextBillingAt: true,
    };
  }

  return {
    apply: false,
    ignoreReason: 'UNKNOWN_GATEWAY_STATUS',
    nextStatus: sub.status,
  };
}

export interface CancellationMandateEvidence {
  confirmedRevocation: boolean;
  tokenId?: string;
  indicator?: string;
}

export interface CancellationOutcome {
  nextStatus: SubscriptionStatus;
  cancelAtCycleEnd: boolean;
  nextEntitlementExpiresAt?: Date;
  clearScheduleFields: boolean;
  preserveTerminal: boolean;
  hasPaidPeriodRemaining: boolean;
}

const REVOCATION_TOKEN_STATUSES = new Set(['cancelled', 'canceled', 'revoked', 'failed', 'expired']);
const EXPLICIT_MANDATE_REVOCATION_VALUES = new Set([
  'mandate_revoked',
  'mandate_cancelled',
  'mandate_canceled',
  'token_revoked',
  'token_cancelled',
  'token_canceled',
  'autopay_revoked',
  'autopay_cancelled',
  'autopay_canceled',
  'emandate_revoked',
  'nach_revoked',
  'bank_mandate_revoked',
]);

/**
 * Determines whether a Razorpay cancellation payload carries explicit proof
 * of recurring mandate/token revocation rather than an ordinary subscription cancellation.
 */
export function inspectCancellationMandateEvidence(
  subEntity?: {
    token?: string;
    source?: string;
    reason?: string;
    cancellation_reason?: string;
    cancel_reason?: string;
    status_reason?: string;
  },
  tokenEntity?: {
    id?: string;
    status?: string;
    recurring_details?: {
      status?: string;
      failure_reason?: string;
    };
  },
): CancellationMandateEvidence {
  const tokenId = tokenEntity?.id?.trim() || subEntity?.token?.trim() || undefined;
  const tokenStatus = tokenEntity?.status?.trim().toLowerCase();
  const recurringStatus = tokenEntity?.recurring_details?.status?.trim().toLowerCase();

  if (tokenStatus && REVOCATION_TOKEN_STATUSES.has(tokenStatus)) {
    return {
      confirmedRevocation: true,
      tokenId,
      indicator: `token.status=${tokenStatus}`,
    };
  }
  if (recurringStatus && REVOCATION_TOKEN_STATUSES.has(recurringStatus)) {
    return {
      confirmedRevocation: true,
      tokenId,
      indicator: `token.recurring_details.status=${recurringStatus}`,
    };
  }

  const rawSignals = [
    subEntity?.source,
    subEntity?.reason,
    subEntity?.cancellation_reason,
    subEntity?.cancel_reason,
    subEntity?.status_reason,
  ];
  for (const raw of rawSignals) {
    if (!raw || typeof raw !== 'string') continue;
    const normalized = raw.trim().toLowerCase();
    if (!normalized) continue;
    if (EXPLICIT_MANDATE_REVOCATION_VALUES.has(normalized)) {
      return {
        confirmedRevocation: true,
        tokenId,
        indicator: normalized,
      };
    }
    const mentionsMandateSubject =
      normalized.includes('mandate') ||
      normalized.includes('token') ||
      normalized.includes('autopay') ||
      normalized.includes('emandate') ||
      normalized.includes('nach');
    const mentionsRevocationAction =
      normalized.includes('revok') ||
      normalized.includes('cancel') ||
      normalized.includes('deleted_by_customer_at_bank');
    if (mentionsMandateSubject && mentionsRevocationAction) {
      return {
        confirmedRevocation: true,
        tokenId,
        indicator: normalized,
      };
    }
  }

  return {
    confirmedRevocation: false,
    tokenId,
  };
}

/**
 * Resolves the target subscription status and entitlement end date when processing
 * a cancellation or mandate-revocation webhook without prematurely revoking paid cycles
 * or extending entitlements beyond the verified billing period.
 */
export function resolveSubscriptionCancellationOutcome(
  sub: {
    status: SubscriptionStatus;
    currentPeriodEnd?: Date;
    entitlementExpiresAt?: Date;
    lastSuccessfulPaymentId?: unknown;
  },
  now: Date,
): CancellationOutcome {
  if (sub.status === 'EXPIRED' || sub.status === 'SUSPENDED') {
    return {
      nextStatus: sub.status,
      cancelAtCycleEnd: false,
      nextEntitlementExpiresAt:
        sub.entitlementExpiresAt && sub.entitlementExpiresAt > now ? now : sub.entitlementExpiresAt,
      clearScheduleFields: true,
      preserveTerminal: true,
      hasPaidPeriodRemaining: false,
    };
  }

  if (sub.status === 'CANCELLED') {
    return {
      nextStatus: 'CANCELLED',
      cancelAtCycleEnd: false,
      nextEntitlementExpiresAt:
        sub.entitlementExpiresAt && sub.entitlementExpiresAt > now
          ? now
          : (sub.entitlementExpiresAt ?? now),
      clearScheduleFields: true,
      preserveTerminal: true,
      hasPaidPeriodRemaining: false,
    };
  }

  const periodFuture = Boolean(sub.currentPeriodEnd && sub.currentPeriodEnd > now);
  const isUnpaidLifecycleStage =
    sub.status === 'CREATED' ||
    sub.status === 'AUTHENTICATION_PENDING' ||
    sub.status === 'TRIALING';
  const hasPaidPeriodRemaining =
    periodFuture && (!isUnpaidLifecycleStage || Boolean(sub.lastSuccessfulPaymentId));

  if (hasPaidPeriodRemaining && sub.currentPeriodEnd) {
    const preservedEntitlementEnd =
      sub.entitlementExpiresAt && sub.entitlementExpiresAt < sub.currentPeriodEnd
        ? sub.entitlementExpiresAt
        : sub.currentPeriodEnd;

    return {
      nextStatus: 'CANCEL_PENDING',
      cancelAtCycleEnd: true,
      nextEntitlementExpiresAt: preservedEntitlementEnd,
      clearScheduleFields: true,
      preserveTerminal: false,
      hasPaidPeriodRemaining: true,
    };
  }

  return {
    nextStatus: 'CANCELLED',
    cancelAtCycleEnd: false,
    nextEntitlementExpiresAt:
      sub.entitlementExpiresAt && sub.entitlementExpiresAt < now ? sub.entitlementExpiresAt : now,
    clearScheduleFields: true,
    preserveTerminal: false,
    hasPaidPeriodRemaining: false,
  };
}

async function syncMandatesForWebhookEvent(params: {
  subscriptionId: Types.ObjectId;
  storedProviderCustomerId?: string;
  incomingCustomerId?: string;
  tokenId?: string;
  targetStatus?: 'REVOKED' | 'CANCELLED';
  failureReason?: string;
  now: Date;
}): Promise<{ ownershipValid: boolean; updatedCount: number }> {
  if (
    params.incomingCustomerId &&
    params.storedProviderCustomerId &&
    params.incomingCustomerId !== params.storedProviderCustomerId
  ) {
    return { ownershipValid: false, updatedCount: 0 };
  }

  if (params.tokenId) {
    const matchedMandate = await SubscriptionMandateModel.findOne({
      providerTokenId: params.tokenId,
    }).lean();

    if (
      matchedMandate &&
      matchedMandate.subscriptionId.toString() !== params.subscriptionId.toString()
    ) {
      return { ownershipValid: false, updatedCount: 0 };
    }

    if (!params.targetStatus) {
      return { ownershipValid: true, updatedCount: 0 };
    }

    if (matchedMandate) {
      const res = await SubscriptionMandateModel.updateMany(
        {
          _id: matchedMandate._id,
          subscriptionId: params.subscriptionId,
        },
        {
          $set: {
            status: params.targetStatus,
            revokedAt: matchedMandate.revokedAt ?? params.now,
            failureReason: params.failureReason,
          },
        },
      );
      return { ownershipValid: true, updatedCount: res.modifiedCount ?? 0 };
    }

    const res = await SubscriptionMandateModel.updateMany(
      {
        subscriptionId: params.subscriptionId,
        status: { $in: ['CREATED', 'PENDING_AUTHORIZATION', 'ACTIVE', 'PAUSED'] },
        $or: [{ providerTokenId: { $exists: false } }, { providerTokenId: null }],
      },
      {
        $set: {
          status: params.targetStatus,
          revokedAt: params.now,
          failureReason: params.failureReason,
        },
      },
    );
    return { ownershipValid: true, updatedCount: res.modifiedCount ?? 0 };
  }

  if (!params.targetStatus) {
    return { ownershipValid: true, updatedCount: 0 };
  }

  const res = await SubscriptionMandateModel.updateMany(
    {
      subscriptionId: params.subscriptionId,
      status: { $in: ['CREATED', 'PENDING_AUTHORIZATION', 'ACTIVE', 'PAUSED'] },
    },
    {
      $set: {
        status: params.targetStatus,
        revokedAt: params.now,
        failureReason: params.failureReason,
      },
    },
  );
  return { ownershipValid: true, updatedCount: res.modifiedCount ?? 0 };
}

interface RazorpayWebhookPayload {
  event: string;
  created_at?: number;
  payload?: {
    subscription?: {
      entity?: {
        id: string;
        status?: string;
        current_start?: number | null;
        current_end?: number | null;
        charge_at?: number | null;
        start_at?: number | null;
        ended_at?: number | null;
        customer_id?: string;
        token?: string;
        source?: string;
        reason?: string;
        cancellation_reason?: string;
        cancel_reason?: string;
        status_reason?: string;
      };
    };
    payment?: {
      entity?: {
        id: string;
        amount: number;
        currency?: string;
        status?: string;
        method?: string;
        vpa?: string;
        token_id?: string;
        invoice_id?: string;
        order_id?: string;
        customer_id?: string;
        error_code?: string;
        error_description?: string;
      };
    };
    refund?: {
      entity?: {
        id: string;
        payment_id: string;
        amount: number;
        currency?: string;
        status?: string;
        failure_reason?: string;
        error_description?: string;
      };
    };
    token?: {
      entity?: {
        id: string;
        customer_id?: string;
        status?: string;
        recurring_details?: {
          status?: string;
          failure_reason?: string;
        };
      };
    };
    order?: {
      entity?: {
        id: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
        notes?: Record<string, string | number>;
      };
    };
    dispute?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        reason_description?: string;
      };
    };
  };
}

export const subscriptionWebhookService = {
  async processRazorpayWebhook(params: {
    rawBody: Buffer | string;
    signatureHeader?: string;
    eventIdHeader?: string;
    parsedBody: RazorpayWebhookPayload;
  }): Promise<{
    accepted: boolean;
    status: 'PROCESSED' | 'IGNORED_DUPLICATE' | 'IGNORED_STALE';
    eventId: string;
  }> {
    const valid = verifyRazorpayWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
    });
    if (!valid) {
      logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestError('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const eventName = params.parsedBody?.event || 'unknown';
    const subEntity = params.parsedBody?.payload?.subscription?.entity;
    const payEntity = params.parsedBody?.payload?.payment?.entity;
    const refundEntity = params.parsedBody?.payload?.refund?.entity;
    const tokenEntity = params.parsedBody?.payload?.token?.entity;
    const orderEntity = params.parsedBody?.payload?.order?.entity;
    const disputeEntity = params.parsedBody?.payload?.dispute?.entity;

    const eventId =
      params.eventIdHeader?.trim() ||
      `rzp_hash_${crypto.createHash('sha256').update(params.rawBody).digest('hex').slice(0, 32)}`;
    const eventCreatedAt = params.parsedBody?.created_at
      ? new Date(params.parsedBody.created_at * 1000)
      : new Date();

    // Route non-subscription payment/order/refund/dispute events to Phase 2 Project Milestone Payment
    // ONLY when they are not subscription/token/invoice events and match a project transaction.
    const isSubscriptionScopedEvent =
      eventName.startsWith('subscription.') ||
      eventName.startsWith('token.') ||
      eventName.startsWith('invoice.');

    if (!isSubscriptionScopedEvent) {
      const projResult = await projectPaymentService.processProjectWebhookEvent({
        eventId,
        eventName,
        eventCreatedAt,
        orderId: orderEntity?.id ?? payEntity?.order_id,
        orderEntity,
        paymentEntity: payEntity,
        refundEntity,
        disputeEntity,
      });
      if (projResult.handledAsProjectEvent) {
        return {
          accepted: true,
          status:
            projResult.status === 'IGNORED_DUPLICATE'
              ? 'IGNORED_DUPLICATE'
              : projResult.status === 'IGNORED_STALE'
                ? 'IGNORED_STALE'
                : 'PROCESSED',
          eventId,
        };
      }
    }

    // Idempotent duplicate check using unique eventId index
    let eventDoc;
    try {
      eventDoc = await SubscriptionWebhookEventModel.create({
        eventId,
        eventName,
        provider: 'RAZORPAY',
        providerSubscriptionId: subEntity?.id,
        providerPaymentId: payEntity?.id ?? refundEntity?.payment_id,
        eventCreatedAt,
        processingStatus: 'RECEIVED',
        payloadSummary: {
          subscriptionStatus: subEntity?.status,
          paymentStatus: payEntity?.status,
          refundStatus: refundEntity?.status,
        },
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return { accepted: true, status: 'IGNORED_DUPLICATE', eventId };
      }
      throw err;
    }

    try {
      const cfg = await getOrCreateSubscriptionConfig();
      let sub = subEntity?.id
        ? await SubscriptionModel.findOne({ providerSubscriptionId: subEntity.id })
        : null;

      if (!sub && tokenEntity?.id) {
        const mandate = await SubscriptionMandateModel.findOne({ providerTokenId: tokenEntity.id });
        if (mandate) {
          sub = await SubscriptionModel.findById(mandate.subscriptionId);
        }
      }

      if (!sub && payEntity?.id) {
        const payDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: payEntity.id });
        if (payDoc) {
          sub = await SubscriptionModel.findById(payDoc.subscriptionId);
        }
      }

      // Out-of-order check: ignore older downgrade events when a newer verified webhook already updated this subscription
      if (sub && sub.lastWebhookEventAt && eventCreatedAt < sub.lastWebhookEventAt) {
        if (eventName !== 'refund.processed' && eventName !== 'subscription.charged') {
          eventDoc.processingStatus = 'IGNORED_STALE';
          await eventDoc.save();
          return { accepted: true, status: 'IGNORED_STALE', eventId };
        }
      }

      const now = new Date();

      if (sub) {
        const userId = sub.userId.toString();
        const prevStatus = sub.status;
        let shouldPersistSubUpdate = true;

        const { verifiedCustomerId } = await verifySubscriptionCustomerOwnership({
          userId,
          subscriptionId: sub._id,
          currentStatus: prevStatus,
          storedSubCustomerId: sub.providerCustomerId,
          incomingSubCustomerId: subEntity?.customer_id ?? tokenEntity?.customer_id,
          incomingPayCustomerId: payEntity?.customer_id,
          providerSubscriptionId: sub.providerSubscriptionId,
          source: 'WEBHOOK',
        });

        if (verifiedCustomerId && sub.providerCustomerId !== verifiedCustomerId) {
          sub.providerCustomerId = verifiedCustomerId;
        }

        if (eventName === 'subscription.authenticated') {
          if (payEntity?.token_id) {
            await SubscriptionMandateModel.updateOne(
              { subscriptionId: sub._id },
              {
                $set: {
                  providerTokenId: payEntity.token_id,
                  status: 'ACTIVE',
                  authorizedAt: now,
                  ...(payEntity.vpa ? { upiHandleMasked: payEntity.vpa } : {}),
                },
              },
            );
          }
          sub.mandateStatus = 'ACTIVE';
          sub.mandateAuthorizedAt = sub.mandateAuthorizedAt ?? now;
          // Out-of-order guard: don't downgrade an already ACTIVE paid subscription back to TRIALING
          if (sub.status === 'CREATED' || sub.status === 'AUTHENTICATION_PENDING') {
            if (sub.trialExpiresAt && sub.trialExpiresAt > now) {
              sub.status = 'TRIALING';
              sub.entitlementExpiresAt = sub.trialExpiresAt;
            }
          }
          await notificationService.notify({
            recipientId: userId,
            type: 'MANDATE_ACTIVATED',
            title: 'Mandate Authenticated',
            message: 'Your recurring payment mandate has been confirmed by Razorpay.',
            entityType: 'SUBSCRIPTION_MANDATE',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_mandate_auth:${eventId}`,
          });
        } else if (eventName === 'subscription.activated') {
          sub.status = 'ACTIVE';
          sub.mandateStatus = 'ACTIVE';
          sub.currentPeriodStart = subEntity?.current_start
            ? new Date(subEntity.current_start * 1000)
            : sub.currentPeriodStart ?? now;
          sub.currentPeriodEnd = subEntity?.current_end
            ? new Date(subEntity.current_end * 1000)
            : sub.currentPeriodEnd ?? new Date(now.getTime() + 30 * 86400_000);
          sub.entitlementExpiresAt = sub.currentPeriodEnd;
          sub.nextBillingAt = subEntity?.charge_at
            ? new Date(subEntity.charge_at * 1000)
            : sub.currentPeriodEnd;

          await SubscriptionTrialModel.updateOne(
            { userId, status: { $in: ['ACTIVE', 'EXPIRED'] } },
            { $set: { status: 'CONVERTED', convertedAt: now } },
          );
          await notificationService.notify({
            recipientId: userId,
            type: 'SUBSCRIPTION_ACTIVATED',
            title: 'FIC VYONEX Premium Active',
            message: `Your FIC VYONEX Premium membership is now active through ${sub.currentPeriodEnd.toUTCString()}.`,
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_sub_act:${eventId}`,
          });
        } else if (eventName === 'subscription.charged' && payEntity) {
          const isRenewal = Boolean(sub.firstPaymentAt);
          const methodCategory = mapGatewayMethod(payEntity.method);
          const isNominalAuthCharge =
            payEntity.amount > 0 &&
            payEntity.amount <= 500 &&
            sub.amountPaise > 500 &&
            (subEntity?.status === 'authenticated' ||
              sub.status === 'AUTHENTICATION_PENDING' ||
              sub.status === 'CREATED');
          const pStart = subEntity?.current_start
            ? new Date(subEntity.current_start * 1000)
            : now;
          const pEnd = subEntity?.current_end
            ? new Date(subEntity.current_end * 1000)
            : new Date(now.getTime() + 30 * 86400_000);

          let payDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: payEntity.id });
          if (!payDoc) {
            payDoc = await SubscriptionPaymentModel.create({
              internalPaymentRef: `VX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
              userId,
              subscriptionId: sub._id,
              providerPaymentId: payEntity.id,
              providerOrderId: payEntity.order_id,
              providerInvoiceId: payEntity.invoice_id,
              providerSubscriptionId: sub.providerSubscriptionId,
              amountPaise: payEntity.amount,
              refundedAmountPaise: 0,
              currency: 'INR',
              status: 'CAPTURED',
              paymentMethodCategory: methodCategory,
              billingPeriodStart: isNominalAuthCharge ? undefined : pStart,
              billingPeriodEnd: isNominalAuthCharge ? undefined : pEnd,
              transactionDate: now,
              isAuthorizationCharge: isNominalAuthCharge,
              disclosedPurpose: isNominalAuthCharge
                ? 'Mandate setup verification transaction (distinct from monthly billing)'
                : `${sub.planName} recurring cycle payment`,
            });
          } else if (payDoc.status !== 'CAPTURED') {
            payDoc.status = 'CAPTURED';
            await payDoc.save();
          }

          if (isNominalAuthCharge) {
            sub.mandateStatus = 'ACTIVE';
            sub.mandateAuthorizedAt = sub.mandateAuthorizedAt ?? now;
          } else {
            await createInvoiceForCapturedPayment(payDoc);

            sub.status = 'ACTIVE';
            sub.mandateStatus = 'ACTIVE';
            sub.firstPaymentAt = sub.firstPaymentAt ?? now;
            sub.lastSuccessfulPaymentId = payDoc._id;
            sub.lastSuccessfulPaymentAt = now;
            sub.currentPeriodStart = pStart;
            sub.currentPeriodEnd = pEnd;
            sub.entitlementExpiresAt = pEnd;
            sub.nextBillingAt = subEntity?.charge_at ? new Date(subEntity.charge_at * 1000) : pEnd;
            sub.gracePeriodEndsAt = undefined;
            sub.lastFailureReason = undefined;

            await SubscriptionTrialModel.updateOne(
              { userId, status: { $in: ['ACTIVE', 'EXPIRED'] } },
              { $set: { status: 'CONVERTED', convertedAt: now } },
            );

            await notificationService.notify({
              recipientId: userId,
              type: isRenewal ? 'RENEWAL_SUCCESS' : 'PAYMENT_SUCCESS',
              title: isRenewal ? 'Subscription Renewed' : 'Subscription Payment Confirmed',
              message: `Payment of INR ${(payEntity.amount / 100).toFixed(2)} succeeded (${payEntity.id}). Access valid until ${pEnd.toUTCString()}.`,
              entityType: 'SUBSCRIPTION_PAYMENT',
              entityId: payDoc._id.toString(),
              idempotencyKey: `wh_charged:${payEntity.id}`,
            });

            if (!isRenewal) {
              await rewardScratchCardService
                .triggerAutomatedCardsForEvent({
                  userId,
                  triggerType: 'SUBSCRIPTION_ACTIVE',
                  uniqueEventKey: sub._id.toString(),
                  reason: 'FIC VYONEX Premium membership activated',
                })
                .catch(() => {});
            }
          }
        } else if (eventName === 'payment.failed' || eventName === 'subscription.pending' || eventName === 'subscription.halted') {
          const graceEnd = new Date(now.getTime() + cfg.gracePeriodDays * 86400_000);
          if (payEntity?.id) {
            await SubscriptionPaymentModel.updateOne(
              { providerPaymentId: payEntity.id },
              {
                $setOnInsert: {
                  internalPaymentRef: `VX-PAY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
                  userId,
                  subscriptionId: sub._id,
                  providerPaymentId: payEntity.id,
                  providerSubscriptionId: sub.providerSubscriptionId,
                  amountPaise: payEntity.amount ?? sub.amountPaise,
                  currency: 'INR',
                  status: 'FAILED',
                  paymentMethodCategory: mapGatewayMethod(payEntity.method),
                  transactionDate: now,
                  failureCode: payEntity.error_code,
                  failureReason: payEntity.error_description || 'Recurring debit failed',
                  isAuthorizationCharge: false,
                },
              },
              { upsert: true },
            );
          }

          sub.status = eventName === 'subscription.halted' ? 'PAYMENT_FAILED' : 'PAST_DUE';
          sub.lastFailedPaymentAt = now;
          sub.lastFailureReason =
            payEntity?.error_description || `Provider event ${eventName} reported payment failure`;
          if (!sub.gracePeriodEndsAt || sub.gracePeriodEndsAt < graceEnd) {
            sub.gracePeriodEndsAt = graceEnd;
          }

          await notificationService.notify({
            recipientId: userId,
            type: 'PAYMENT_FAILED',
            title: 'Subscription Payment Failed',
            message: `${sub.lastFailureReason}. Retry payment before ${sub.gracePeriodEndsAt.toUTCString()} to retain Premium access.`,
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_fail:${eventId}`,
          });
        } else if (eventName === 'subscription.cancelled') {
          const mandateEvidence = inspectCancellationMandateEvidence(subEntity, tokenEntity);
          const outcome = resolveSubscriptionCancellationOutcome(sub, now);

          // Uncouple subscription cancellation from mandate state:
          // only transition mandate records to REVOKED when the webhook carries
          // confirmed mandate/token revocation evidence; otherwise preserve actual mandate state.
          const targetMandateStatus = mandateEvidence.confirmedRevocation ? 'REVOKED' : undefined;

          const mandateSync = await syncMandatesForWebhookEvent({
            subscriptionId: sub._id,
            storedProviderCustomerId: sub.providerCustomerId,
            incomingCustomerId: subEntity?.customer_id ?? tokenEntity?.customer_id,
            tokenId: mandateEvidence.tokenId,
            targetStatus: targetMandateStatus,
            failureReason: mandateEvidence.confirmedRevocation
              ? `Mandate revoked via subscription.cancelled (${mandateEvidence.indicator})`
              : undefined,
            now,
          });

          if (!mandateSync.ownershipValid) {
            shouldPersistSubUpdate = false;
          } else {
            sub.status = outcome.nextStatus;
            sub.cancelledAt = sub.cancelledAt ?? now;
            sub.cancelAtCycleEnd = outcome.cancelAtCycleEnd;
            sub.entitlementExpiresAt = outcome.nextEntitlementExpiresAt;
            if (outcome.clearScheduleFields) {
              sub.nextBillingAt = undefined;
              sub.gracePeriodEndsAt = undefined;
            }

            if (mandateEvidence.confirmedRevocation) {
              sub.mandateStatus = 'REVOKED';
              sub.cancellationReason =
                sub.cancellationReason ||
                `Subscription and recurring mandate revoked (${mandateEvidence.indicator})`;
            } else {
              sub.cancellationReason =
                sub.cancellationReason ||
                (outcome.nextStatus === 'CANCEL_PENDING'
                  ? 'Auto-renewal cancelled via payment gateway webhook'
                  : 'Subscription cancelled via payment gateway webhook');
            }

            const hasNewerOpenSubscription = await SubscriptionModel.exists({
              userId,
              _id: { $ne: sub._id },
              status: {
                $in: ['CREATED', 'AUTHENTICATION_PENDING', 'TRIALING', 'ACTIVE', 'CANCEL_PENDING'],
              },
            });

            if (!outcome.preserveTerminal && !hasNewerOpenSubscription) {
              const notifyTitle =
                sub.status === 'CANCEL_PENDING'
                  ? mandateEvidence.confirmedRevocation
                    ? 'Subscription & Mandate Cancelled (Access Retained)'
                    : 'Auto-Renewal Cancelled (Access Retained)'
                  : 'Subscription Cancelled';
              const notifyMessage =
                sub.status === 'CANCEL_PENDING'
                  ? mandateEvidence.confirmedRevocation
                    ? `Your recurring billing mandate was revoked. Paid access continues until ${sub.entitlementExpiresAt?.toUTCString()}, after which renewal will stop.`
                    : `Auto-renewal has been cancelled. You retain FIC VYONEX Premium access until ${sub.entitlementExpiresAt?.toUTCString()}.`
                  : mandateEvidence.confirmedRevocation
                    ? 'Your subscription and recurring billing mandate have been cancelled.'
                    : 'Your subscription has been cancelled and recurring billing is stopped.';

              await notificationService.notify({
                recipientId: userId,
                type: 'SUBSCRIPTION_CANCELLED',
                title: notifyTitle,
                message: notifyMessage,
                entityType: 'SUBSCRIPTION',
                entityId: sub._id.toString(),
                idempotencyKey: `wh_cancel:${eventId}`,
              });
            }
          }
        } else if (eventName === 'subscription.paused') {
          if (!['CANCELLED', 'EXPIRED', 'SUSPENDED', 'CANCEL_PENDING'].includes(prevStatus)) {
            sub.status = 'PAUSED';
            sub.nextBillingAt = undefined;
          }
        } else if (eventName === 'subscription.resumed') {
          const resumeCheck = evaluateResumeWebhookTransition({
            sub,
            subEntity,
            now,
          });
          if (!resumeCheck.canResume) {
            logger.warn('Ignored subscription.resumed webhook transition', {
              subscriptionId: sub._id.toString(),
              providerSubscriptionMasked: maskRazorpayIdentifier(sub.providerSubscriptionId),
              prevStatus,
              reason: resumeCheck.reason,
            });
            shouldPersistSubUpdate = false;
          } else {
            sub.status = 'ACTIVE';
            sub.currentPeriodStart = resumeCheck.currentPeriodStart;
            sub.currentPeriodEnd = resumeCheck.currentPeriodEnd;
            sub.nextBillingAt = resumeCheck.nextBillingAt;
            sub.entitlementExpiresAt = resumeCheck.entitlementExpiresAt;
            sub.gracePeriodEndsAt = undefined;
            sub.lastFailureReason = undefined;
            sub.cancelAtCycleEnd = false;
            sub.cancelledAt = undefined;

            await notificationService.notify({
              recipientId: userId,
              type: 'SUBSCRIPTION_ACTIVATED',
              title: 'Subscription Resumed',
              message: sub.entitlementExpiresAt
                ? `Your FIC VYONEX Premium membership has resumed and is active through ${sub.entitlementExpiresAt.toUTCString()}.`
                : 'Your FIC VYONEX Premium membership has resumed.',
              entityType: 'SUBSCRIPTION',
              entityId: sub._id.toString(),
              idempotencyKey: `wh_resumed:${eventId}`,
            });
          }
        } else if (eventName === 'subscription.completed') {
          sub.status = 'EXPIRED';
          await notificationService.notify({
            recipientId: userId,
            type: 'SUBSCRIPTION_EXPIRED',
            title: 'Subscription Term Completed',
            message: 'Your billing term completed. Renew anytime to keep FIC VYONEX Premium benefits.',
            entityType: 'SUBSCRIPTION',
            entityId: sub._id.toString(),
            idempotencyKey: `wh_completed:${eventId}`,
          });
        } else if (eventName === 'token.cancelled') {
          const mandateSync = await syncMandatesForWebhookEvent({
            subscriptionId: sub._id,
            storedProviderCustomerId: sub.providerCustomerId,
            incomingCustomerId: subEntity?.customer_id ?? tokenEntity?.customer_id,
            tokenId: tokenEntity?.id?.trim() || undefined,
            targetStatus: 'REVOKED',
            failureReason: 'Mandate revoked at bank/provider',
            now,
          });

          if (!mandateSync.ownershipValid) {
            shouldPersistSubUpdate = false;
          } else {
            sub.mandateStatus = 'REVOKED';
            const outcome = resolveSubscriptionCancellationOutcome(sub, now);

            // Never leave subscription ACTIVE after recurring authorization is revoked,
            // and never reopen terminal statuses or shorten/extend an active paid cycle.
            const hasNewerOpenSubscription = await SubscriptionModel.exists({
              userId,
              _id: { $ne: sub._id },
              status: {
                $in: ['CREATED', 'AUTHENTICATION_PENDING', 'TRIALING', 'ACTIVE', 'CANCEL_PENDING'],
              },
            });

            if (!outcome.preserveTerminal && !hasNewerOpenSubscription) {
              sub.status = outcome.nextStatus;
              sub.cancelledAt = sub.cancelledAt ?? now;
              sub.cancelAtCycleEnd = outcome.cancelAtCycleEnd;
              sub.entitlementExpiresAt = outcome.nextEntitlementExpiresAt;
              if (outcome.clearScheduleFields) {
                sub.nextBillingAt = undefined;
                sub.gracePeriodEndsAt = undefined;
              }
              sub.cancellationReason =
                sub.cancellationReason || 'Recurring AutoPay mandate revoked at bank/provider';
            }

            await notificationService.notify({
              recipientId: userId,
              type: 'MANDATE_REVOKED',
              title: 'Recurring Mandate Revoked',
              message:
                sub.status === 'CANCEL_PENDING'
                  ? `Your UPI AutoPay / card mandate was revoked. Paid access continues until ${sub.entitlementExpiresAt?.toUTCString()}, after which renewal will stop.`
                  : 'Your UPI AutoPay / card mandate was cancelled with your bank. Update your payment method to continue renewals.',
              entityType: 'SUBSCRIPTION_MANDATE',
              entityId: sub._id.toString(),
              idempotencyKey: `wh_token_revoked:${eventId}`,
            });
          }
        }

        if (shouldPersistSubUpdate) {
          if (!sub.lastWebhookEventAt || eventCreatedAt >= sub.lastWebhookEventAt) {
            sub.lastWebhookEventAt = eventCreatedAt;
          }
          await sub.save();

          if (prevStatus !== sub.status) {
            await recordSubscriptionHistory({
              subscriptionId: sub._id,
              userId,
              fromStatus: prevStatus,
              toStatus: sub.status,
              reason: `Webhook processed: ${eventName}`,
              actorType: 'WEBHOOK',
              metadata: { eventId },
            });
          }
        }
      }

      let ignoredDuplicateRefund = false;
      if (eventName === 'refund.processed' && refundEntity) {
        const refundId = refundEntity.id?.trim();
        const paymentRefId = refundEntity.payment_id?.trim();
        const refundStatus = refundEntity.status?.trim().toLowerCase();
        const refundAmount = refundEntity.amount;
        const refundCurrency = refundEntity.currency?.trim().toUpperCase();

        const validRefundPayload =
          Boolean(refundId) &&
          Boolean(paymentRefId) &&
          Number.isInteger(refundAmount) &&
          refundAmount > 0 &&
          (!refundStatus || refundStatus === 'processed');

        if (validRefundPayload) {
          const payDoc = await SubscriptionPaymentModel.findOne({
            providerPaymentId: paymentRefId,
          });
          if (
            payDoc &&
            (!refundCurrency || refundCurrency === payDoc.currency.toUpperCase())
          ) {
            const [subExists, linkedRefundDoc] = await Promise.all([
              SubscriptionModel.exists({ _id: payDoc.subscriptionId, userId: payDoc.userId }),
              SubscriptionRefundModel.findOne({ providerRefundId: refundId }).lean(),
            ]);

            const validAssociation =
              Boolean(subExists) &&
              (!linkedRefundDoc ||
                (linkedRefundDoc.paymentId.toString() === payDoc._id.toString() &&
                  linkedRefundDoc.userId.toString() === payDoc.userId.toString()));

            if (validAssociation) {
              const {
                applied,
                reason: refundReason,
                payment: updatedPay,
              } = await applyIdempotentPaymentRefund({
                paymentId: payDoc._id,
                providerRefundId: refundId,
                amountPaise: refundAmount,
              });

              if (applied) {
                if (
                  updatedPay &&
                  updatedPay.status === 'REFUNDED' &&
                  !updatedPay.isAuthorizationCharge
                ) {
                  await revokeSubscriptionEntitlementOnFullRefund({
                    payment: updatedPay,
                    providerRefundId: refundId,
                    actorType: 'WEBHOOK',
                  });
                }

                const updatedByProviderRef = await SubscriptionRefundModel.findOneAndUpdate(
                  { providerRefundId: refundId, paymentId: payDoc._id },
                  { $set: { status: 'PROCESSED', processedAt: now } },
                  { new: true },
                );
                if (!updatedByProviderRef) {
                  await SubscriptionRefundModel.findOneAndUpdate(
                    {
                      paymentId: payDoc._id,
                      userId: payDoc.userId,
                      status: { $in: ['REQUESTED', 'APPROVED', 'PROCESSING'] },
                      $or: [{ providerRefundId: { $exists: false } }, { providerRefundId: null }],
                    },
                    {
                      $set: {
                        providerRefundId: refundId,
                        status: 'PROCESSED',
                        processedAt: now,
                      },
                    },
                    { new: true },
                  );
                }

                await notificationService.notify({
                  recipientId: payDoc.userId.toString(),
                  type: 'REFUND_COMPLETED',
                  title: 'Refund Processed',
                  message: `Refund of INR ${(refundAmount / 100).toFixed(2)} processed (${refundId}).`,
                  entityType: 'SUBSCRIPTION_REFUND',
                  entityId: payDoc._id.toString(),
                  idempotencyKey: `wh_refund:${refundId}`,
                });
              } else if (refundReason === 'DUPLICATE_REFUND') {
                ignoredDuplicateRefund = true;
              } else if (refundReason === 'OVER_LIMIT') {
                throw new ConflictError(
                  'Refund amount exceeds remaining refundable payment balance',
                  'REFUND_OVER_LIMIT',
                );
              }
            }
          }
        }
      }

      if (ignoredDuplicateRefund) {
        eventDoc.processingStatus = 'IGNORED_DUPLICATE';
        await eventDoc.save();
        return { accepted: true, status: 'IGNORED_DUPLICATE', eventId };
      }

      eventDoc.processingStatus = 'PROCESSED';
      await eventDoc.save();
      return { accepted: true, status: 'PROCESSED', eventId };
    } catch (err) {
      eventDoc.processingStatus = 'FAILED';
      eventDoc.errorMessage = err instanceof Error ? err.message : String(err);
      await eventDoc.save();
      throw err;
    }
  },

  /**
   * Reconciles an internal subscription against Razorpay's live subscription state
   * with strict customer/subscription ownership verification, retry/backoff,
   * and per-subscription concurrency deduplication.
   */
  async reconcileFromGateway(
    subscriptionId: string,
    options?: { maxRetries?: number; retryBaseDelayMs?: number },
  ): Promise<ReconcileGatewayResult> {
    const key = subscriptionId.trim();
    const existingFlight = inFlightReconciliations.get(key);
    if (existingFlight) {
      return existingFlight;
    }

    const flightPromise = executeReconcileFromGateway(key, options).finally(() => {
      if (inFlightReconciliations.get(key) === flightPromise) {
        inFlightReconciliations.delete(key);
      }
    });
    inFlightReconciliations.set(key, flightPromise);
    return flightPromise;
  },
};

export interface ReconcileGatewayResult {
  reconciled: boolean;
  outcome:
    | 'UPDATED'
    | 'NO_CHANGE'
    | 'SKIPPED_NO_PROVIDER_SUB'
    | 'REJECTED_PROVIDER_MISMATCH'
    | 'REJECTED_OWNERSHIP_MISMATCH'
    | 'REJECTED_STALE'
    | 'FAILED';
  fromStatus?: SubscriptionStatus;
  toStatus?: SubscriptionStatus;
  reason?: string;
}

const inFlightReconciliations = new Map<string, Promise<ReconcileGatewayResult>>();

function isRetryableGatewayError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; statusCode?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const statusCode = typeof record.statusCode === 'number' ? record.statusCode : undefined;
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : '';

  if (code === 'RAZORPAY_GATEWAY_TIMEOUT') return true;
  if (statusCode !== undefined && statusCode >= 500) return true;
  if (statusCode === 429) return true;

  return (
    msg.includes('timeout') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('socket hang up') ||
    msg.includes('rate limit') ||
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('temporarily unavailable')
  );
}

async function fetchGatewaySubscriptionWithRetry(params: {
  providerSubscriptionId: string;
  maxRetries: number;
  retryBaseDelayMs: number;
}): Promise<RazorpayGatewaySubscriptionResponse> {
  let attempt = 0;
  while (true) {
    try {
      return await getRazorpayGateway().fetchSubscription(params.providerSubscriptionId);
    } catch (err) {
      if (attempt >= params.maxRetries || !isRetryableGatewayError(err)) {
        throw err;
      }
      attempt += 1;
      const delayMs = params.retryBaseDelayMs * Math.pow(2, attempt - 1);
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
}

async function executeReconcileFromGateway(
  subscriptionId: string,
  options?: { maxRetries?: number; retryBaseDelayMs?: number },
): Promise<ReconcileGatewayResult> {
  const env = getEnv();
  const maxRetries = options?.maxRetries ?? env.SUBSCRIPTION_RECONCILIATION_MAX_RETRIES;
  const retryBaseDelayMs = options?.retryBaseDelayMs ?? 200;

  const sub = await SubscriptionModel.findById(subscriptionId);
  if (!sub || !sub.providerSubscriptionId?.trim()) {
    return { reconciled: false, outcome: 'SKIPPED_NO_PROVIDER_SUB' };
  }

  const userId = sub.userId.toString();
  const user = await UserModel.findById(sub.userId).select('email').lean();
  if (!user) {
    return { reconciled: false, outcome: 'SKIPPED_NO_PROVIDER_SUB', reason: 'USER_NOT_FOUND' };
  }

  const gwSub = await fetchGatewaySubscriptionWithRetry({
    providerSubscriptionId: sub.providerSubscriptionId,
    maxRetries,
    retryBaseDelayMs,
  });

  if (!gwSub?.id || gwSub.id.trim() !== sub.providerSubscriptionId.trim()) {
    await recordCustomerOwnershipMismatchAudit({
      userId,
      actorEmail: user.email,
      action: 'RAZORPAY_RECONCILIATION_CUSTOMER_MISMATCH',
      targetType: 'SUBSCRIPTION',
      targetId: sub._id.toString(),
      expectedCustomerId: sub.providerCustomerId,
      actualCustomerId: gwSub?.customer_id,
      providerSubscriptionId: sub.providerSubscriptionId,
      source: 'RECONCILIATION',
      actorType: 'SYSTEM',
      subscriptionId: sub._id,
      currentStatus: sub.status,
      reason: 'Gateway returned mismatched provider subscription ID during reconciliation',
    });
    return {
      reconciled: false,
      outcome: 'REJECTED_PROVIDER_MISMATCH',
      fromStatus: sub.status,
      toStatus: sub.status,
      reason: 'PROVIDER_SUBSCRIPTION_MISMATCH',
    };
  }

  let verifiedCustomerId: string | undefined;
  try {
    const ownership = await verifySubscriptionCustomerOwnership({
      userId,
      subscriptionId: sub._id,
      currentStatus: sub.status,
      storedSubCustomerId: sub.providerCustomerId,
      incomingSubCustomerId: gwSub.customer_id,
      providerSubscriptionId: sub.providerSubscriptionId,
      source: 'RECONCILIATION',
    });
    verifiedCustomerId = ownership.verifiedCustomerId;
  } catch (err) {
    if (err instanceof ConflictError) {
      return {
        reconciled: false,
        outcome: 'REJECTED_OWNERSHIP_MISMATCH',
        fromStatus: sub.status,
        toStatus: sub.status,
        reason: err.code,
      };
    }
    throw err;
  }

  const now = new Date();
  const cfg = await getOrCreateSubscriptionConfig();
  const plan = resolveGatewayStatusTransition({
    sub,
    gwSub,
    gracePeriodDays: cfg.gracePeriodDays,
    now,
  });

  if (!plan.apply) {
    sub.lastReconciledAt = now;
    if (verifiedCustomerId && sub.providerCustomerId !== verifiedCustomerId) {
      sub.providerCustomerId = verifiedCustomerId;
    }
    await sub.save();
    return {
      reconciled: false,
      outcome: plan.ignoreReason === 'STALE_GATEWAY_TIMESTAMP' ? 'REJECTED_STALE' : 'NO_CHANGE',
      fromStatus: sub.status,
      toStatus: sub.status,
      reason: plan.ignoreReason,
    };
  }

  const prevStatus = sub.status;
  let mutated = false;

  if (verifiedCustomerId && sub.providerCustomerId !== verifiedCustomerId) {
    sub.providerCustomerId = verifiedCustomerId;
    mutated = true;
  }

  if (sub.status !== plan.nextStatus) {
    sub.status = plan.nextStatus;
    mutated = true;
  }
  if (plan.nextMandateStatus && sub.mandateStatus !== plan.nextMandateStatus) {
    sub.mandateStatus = plan.nextMandateStatus;
    mutated = true;
  }
  if (
    plan.currentPeriodStart &&
    plan.currentPeriodStart.getTime() !== sub.currentPeriodStart?.getTime()
  ) {
    sub.currentPeriodStart = plan.currentPeriodStart;
    mutated = true;
  }
  if (plan.currentPeriodEnd && plan.currentPeriodEnd.getTime() !== sub.currentPeriodEnd?.getTime()) {
    sub.currentPeriodEnd = plan.currentPeriodEnd;
    mutated = true;
  }
  if (plan.clearNextBillingAt && sub.nextBillingAt !== undefined) {
    sub.nextBillingAt = undefined;
    mutated = true;
  } else if (
    !plan.clearNextBillingAt &&
    plan.nextBillingAt &&
    plan.nextBillingAt.getTime() !== sub.nextBillingAt?.getTime()
  ) {
    sub.nextBillingAt = plan.nextBillingAt;
    mutated = true;
  }
  if (
    plan.entitlementExpiresAt &&
    plan.entitlementExpiresAt.getTime() !== sub.entitlementExpiresAt?.getTime()
  ) {
    sub.entitlementExpiresAt = plan.entitlementExpiresAt;
    mutated = true;
  }
  if (plan.clearGraceAndFailure) {
    if (sub.gracePeriodEndsAt !== undefined || sub.lastFailureReason !== undefined) {
      sub.gracePeriodEndsAt = undefined;
      sub.lastFailureReason = undefined;
      mutated = true;
    }
  } else if (
    plan.gracePeriodEndsAt &&
    plan.gracePeriodEndsAt.getTime() !== sub.gracePeriodEndsAt?.getTime()
  ) {
    sub.gracePeriodEndsAt = plan.gracePeriodEndsAt;
    mutated = true;
  }
  if (plan.cancelAtCycleEnd !== undefined && sub.cancelAtCycleEnd !== plan.cancelAtCycleEnd) {
    sub.cancelAtCycleEnd = plan.cancelAtCycleEnd;
    mutated = true;
  }
  if (plan.cancelledAt && !sub.cancelledAt) {
    sub.cancelledAt = plan.cancelledAt;
    mutated = true;
  }
  if (plan.cancellationReason && sub.cancellationReason !== plan.cancellationReason) {
    sub.cancellationReason = plan.cancellationReason;
    mutated = true;
  }

  sub.lastReconciledAt = now;
  if (
    gwSub.short_url &&
    gwSub.short_url.trim().startsWith('https://') &&
    sub.shortUrl !== gwSub.short_url.trim()
  ) {
    sub.shortUrl = gwSub.short_url.trim();
    mutated = true;
  }
  await sub.save();

  if (prevStatus !== sub.status) {
    await recordSubscriptionHistory({
      subscriptionId: sub._id,
      userId: sub.userId,
      fromStatus: prevStatus,
      toStatus: sub.status,
      reason: `Reconciled subscription state from Razorpay gateway (${gwSub.status})`,
      actorType: 'SYSTEM',
      metadata: {
        providerSubscriptionId: maskRazorpayIdentifier(sub.providerSubscriptionId),
        gatewayStatus: gwSub.status,
      },
    });
  }

  logger.info('Completed Razorpay subscription reconciliation', {
    subscriptionId: sub._id.toString(),
    providerSubscriptionMasked: maskRazorpayIdentifier(sub.providerSubscriptionId),
    fromStatus: prevStatus,
    toStatus: sub.status,
    mutated,
  });

  return {
    reconciled: mutated,
    outcome: mutated ? 'UPDATED' : 'NO_CHANGE',
    fromStatus: prevStatus,
    toStatus: sub.status,
  };
}

export async function runPeriodicGatewayReconciliation(options?: {
  limit?: number;
  intervalMs?: number;
  requestDelayMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}): Promise<{
  checked: number;
  updated: number;
  skipped: number;
  failed: number;
}> {
  const env = getEnv();
  if (!env.SUBSCRIPTION_RECONCILIATION_ENABLED || !hasConfiguredRazorpayCredentials()) {
    return { checked: 0, updated: 0, skipped: 0, failed: 0 };
  }

  const batchSize = Math.min(options?.limit ?? env.SUBSCRIPTION_RECONCILIATION_BATCH_SIZE, 100);
  const intervalMs = options?.intervalMs ?? env.SUBSCRIPTION_RECONCILIATION_INTERVAL_MS;
  const requestDelayMs = options?.requestDelayMs ?? env.SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS;
  const now = new Date();
  const intervalCutoff = new Date(now.getTime() - intervalMs);

  const candidates = await SubscriptionModel.find({
    providerSubscriptionId: { $type: 'string', $ne: '' },
    status: {
      $in: [
        'ACTIVE',
        'TRIALING',
        'AUTHENTICATION_PENDING',
        'PAST_DUE',
        'PAYMENT_FAILED',
        'PAUSED',
        'CANCEL_PENDING',
      ],
    },
    $or: [
      { lastReconciledAt: { $exists: false } },
      { lastReconciledAt: null },
      { lastReconciledAt: { $lte: intervalCutoff } },
    ],
  })
    .sort({ lastReconciledAt: 1, updatedAt: 1 })
    .select('_id')
    .limit(batchSize)
    .lean();

  let checked = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < candidates.length; i += 1) {
    const subId = candidates[i]._id.toString();
    checked += 1;
    try {
      const res = await subscriptionWebhookService.reconcileFromGateway(subId, {
        maxRetries: options?.maxRetries,
        retryBaseDelayMs: options?.retryBaseDelayMs,
      });
      if (res.outcome === 'UPDATED') {
        updated += 1;
      } else {
        skipped += 1;
      }
    } catch (err) {
      failed += 1;
      logger.warn('Periodic gateway reconciliation failed for subscription', {
        subscriptionId: subId,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    if (requestDelayMs > 0 && i < candidates.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, requestDelayMs));
    }
  }

  return { checked, updated, skipped, failed };
}
