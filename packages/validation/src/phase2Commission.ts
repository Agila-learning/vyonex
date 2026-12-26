import { z } from 'zod';
import {
  COMMISSION_PAYMENT_TYPES,
  PROJECT_PAYMENT_STATUSES,
  PROJECT_REFUND_STATUSES,
} from '@vyonex/shared-types';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const acceptCommissionAgreementSchema = z.object({
  accepted: z.literal(true, {
    errorMap: () => ({ message: 'You must explicitly accept the project commission disclosure' }),
  }),
  applicationId: z.string().regex(objectIdRegex).optional(),
  participatingUserIds: z.array(z.string().regex(objectIdRegex)).max(50).optional(),
});

export const initiateMilestonePaymentSchema = z.object({
  idempotencyKey: z.string().trim().min(6, 'Idempotency key is required').max(120),
});

export const verifyMilestonePaymentSchema = z.object({
  paymentTransactionId: z.string().regex(objectIdRegex, 'Valid transaction ID required'),
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(10).max(256),
});

export const requestMilestoneRefundSchema = z.object({
  paymentTransactionId: z.string().regex(objectIdRegex, 'Valid transaction ID required'),
  refundAmountPaise: z.coerce.number().int().min(100, 'Minimum refund is 100 paise (₹1)'),
  reason: z.string().trim().min(5, 'Refund reason required').max(500),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const adminUpdateCommissionConfigSchema = z.object({
  defaultRatePercent: z.coerce.number().min(0).max(50).optional(),
  defaultRateBps: z.coerce.number().int().min(0).max(5000).optional(),
  enabled: z.boolean().optional(),
  effectiveStartDate: z.string().datetime().optional(),
  effectiveEndDate: z.string().datetime().nullable().optional(),
  applicableCategories: z.array(z.string().trim().min(2).max(80)).max(50).optional(),
  applicablePaymentTypes: z.array(z.enum(COMMISSION_PAYMENT_TYPES)).min(1).optional(),
  requireAgreementBeforeAcceptance: z.boolean().optional(),
  termsSummary: z.string().trim().min(20).max(4000).optional(),
  changeNote: z.string().trim().min(5, 'Provide audit note describing this change').max(500),
});

export const adminReviewMilestoneRefundSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  adminNotes: z.string().trim().min(3, 'Admin notes are required').max(500),
});

export const adminProjectCommissionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  projectId: z.string().regex(objectIdRegex).optional(),
  status: z.enum(PROJECT_PAYMENT_STATUSES).optional(),
});

export const adminProjectRefundQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(PROJECT_REFUND_STATUSES).optional(),
});
