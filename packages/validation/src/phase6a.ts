import { z } from 'zod';
import {
  PAYMENT_METHOD_CATEGORIES,
  SUBSCRIPTION_PLAN_TIERS,
  SUBSCRIPTION_STATUSES,
} from '@vyonex/shared-types';

const oidRegex = /^[a-f\d]{24}$/i;

export const createSubscriptionSchema = z.object({
  planId: z.string().regex(oidRegex, 'Valid plan ID required').optional(),
  planCode: z.string().trim().min(2).max(50).optional(),
  preferredPaymentMethod: z.enum(PAYMENT_METHOD_CATEGORIES).default('UPI_AUTOPAY'),
  upiApp: z.string().trim().max(40).optional(),
  replacePendingCheckout: z.boolean().optional(),
  consentAccepted: z
    .boolean()
    .refine((v) => v === true, 'Explicit mandate & recurring billing consent is required'),
});

export const verifySubscriptionCheckoutSchema = z.object({
  razorpayPaymentId: z.string().trim().min(4, 'razorpayPaymentId is required').max(120),
  razorpaySignature: z.string().trim().min(10, 'razorpaySignature is required').max(256),
  razorpaySubscriptionId: z.string().trim().max(120).optional(),
  paymentMethodCategory: z.enum(PAYMENT_METHOD_CATEGORIES).default('UPI_AUTOPAY'),
  upiHandleMasked: z.string().trim().max(100).optional(),
  upiApp: z.string().trim().max(40).optional(),
});

export const cancelSubscriptionSchema = z.object({
  cancelAtCycleEnd: z.boolean().default(true),
  reason: z.string().trim().min(3, 'Please provide a brief cancellation reason').max(500),
  confirmCancellation: z
    .boolean()
    .refine((v) => v === true, 'Explicit cancellation confirmation is required'),
});

export const refundRequestSchema = z.object({
  reason: z.string().trim().min(5, 'Explain refund reason (min 5 chars)').max(500),
});

export const adminUpdateSubscriptionStatusSchema = z.object({
  status: z.enum(SUBSCRIPTION_STATUSES),
  reason: z.string().trim().min(3).max(500),
});

export const adminProcessRefundSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  adminNotes: z.string().trim().min(3).max(500),
});

export const adminSubscriptionConfigSchema = z.object({
  defaultTrialDays: z.coerce.number().int().min(1).max(90).optional(),
  gracePeriodDays: z.coerce.number().int().min(0).max(30).optional(),
  monthlyPricePaise: z.coerce.number().int().min(100).max(10_000_000).optional(),
  upiAutoPayEnabled: z.boolean().optional(),
  cardsRecurringEnabled: z.boolean().optional(),
  emandateEnabled: z.boolean().optional(),
  gstEnabled: z.boolean().optional(),
  gstPercent: z.coerce.number().min(0).max(28).optional(),
  merchantLegalName: z.string().trim().min(2).max(140).optional(),
  merchantGstin: z.string().trim().max(30).optional(),
  merchantAddress: z.string().trim().max(300).optional(),
  benefitsList: z.array(z.string().trim().min(2).max(160)).min(1).max(20).optional(),
  cancellationPolicySummary: z.string().trim().min(5).max(500).optional(),
  trialCancellationEndsImmediately: z.boolean().optional(),
});

export const adminUpdatePlanSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(5).max(400).optional(),
  amountPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  trialDays: z.coerce.number().int().min(0).max(90).optional(),
  razorpayPlanId: z.string().trim().max(120).optional(),
  benefits: z.array(z.string().trim().min(2).max(160)).max(20).optional(),
  isActive: z.boolean().optional(),
});

export const adminUpdateEntitlementSchema = z.object({
  requiredTier: z.enum(SUBSCRIPTION_PLAN_TIERS),
  isEnforced: z.boolean(),
});

export const adminSubscriptionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
});
