import mongoose, { Document, Schema } from 'mongoose';
import {
  PAYMENT_METHOD_CATEGORIES,
  PaymentMethodCategory,
  REFUND_STATUSES,
  RefundStatus,
  SUBSCRIPTION_PAYMENT_STATUSES,
  SubscriptionPaymentStatus,
} from '@vyonex/shared-types';

export interface SubscriptionPaymentDocument extends Document {
  internalPaymentRef: string;
  userId: mongoose.Types.ObjectId;
  subscriptionId: mongoose.Types.ObjectId;
  providerPaymentId?: string;
  providerOrderId?: string;
  providerInvoiceId?: string;
  providerSubscriptionId?: string;
  amountPaise: number;
  refundedAmountPaise: number;
  processedRefundIds: string[];
  currency: 'INR';
  status: SubscriptionPaymentStatus;
  paymentMethodCategory: PaymentMethodCategory;
  billingPeriodStart?: Date;
  billingPeriodEnd?: Date;
  transactionDate: Date;
  failureCode?: string;
  failureReason?: string;
  isAuthorizationCharge: boolean;
  disclosedPurpose?: string;
  providerMetadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPaymentSchema = new Schema<SubscriptionPaymentDocument>(
  {
    internalPaymentRef: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
    providerPaymentId: { type: String, trim: true },
    providerOrderId: { type: String, trim: true },
    providerInvoiceId: { type: String, trim: true },
    providerSubscriptionId: { type: String, trim: true, index: true },
    amountPaise: { type: Number, required: true, min: 0 },
    refundedAmountPaise: { type: Number, default: 0, min: 0 },
    processedRefundIds: { type: [String], default: [] },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    status: { type: String, enum: SUBSCRIPTION_PAYMENT_STATUSES, required: true, index: true },
    paymentMethodCategory: {
      type: String,
      enum: PAYMENT_METHOD_CATEGORIES,
      default: 'UPI_AUTOPAY',
    },
    billingPeriodStart: { type: Date },
    billingPeriodEnd: { type: Date },
    transactionDate: { type: Date, default: Date.now, index: true },
    failureCode: { type: String, trim: true },
    failureReason: { type: String, trim: true },
    isAuthorizationCharge: { type: Boolean, default: false },
    disclosedPurpose: { type: String, trim: true },
    providerMetadata: { type: Schema.Types.Mixed },
  },
  { collection: 'subscriptionPayments', timestamps: true },
);

subscriptionPaymentSchema.index(
  { providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } } },
);
subscriptionPaymentSchema.index({ billingPeriodStart: 1, billingPeriodEnd: 1 });

export const SubscriptionPaymentModel = mongoose.model<SubscriptionPaymentDocument>(
  'SubscriptionPayment',
  subscriptionPaymentSchema,
);

export interface SubscriptionInvoiceDocument extends Document {
  invoiceNumber: string;
  userId: mongoose.Types.ObjectId;
  subscriptionId: mongoose.Types.ObjectId;
  paymentId: mongoose.Types.ObjectId;
  customerName: string;
  customerEmail: string;
  planName: string;
  billingPeriodStart?: Date;
  billingPeriodEnd?: Date;
  subtotalPaise: number;
  taxPercent: number;
  taxAmountPaise: number;
  totalAmountPaise: number;
  currency: 'INR';
  paymentReference: string;
  paymentStatus: SubscriptionPaymentStatus;
  issuedAt: Date;
  merchantLegalName: string;
  merchantGstin?: string;
  merchantAddress?: string;
  createdAt: Date;
}

const subscriptionInvoiceSchema = new Schema<SubscriptionInvoiceDocument>(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'SubscriptionPayment',
      required: true,
      unique: true,
    },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    planName: { type: String, required: true },
    billingPeriodStart: { type: Date },
    billingPeriodEnd: { type: Date },
    subtotalPaise: { type: Number, required: true, min: 0 },
    taxPercent: { type: Number, default: 0, min: 0 },
    taxAmountPaise: { type: Number, default: 0, min: 0 },
    totalAmountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    paymentReference: { type: String, required: true },
    paymentStatus: { type: String, enum: SUBSCRIPTION_PAYMENT_STATUSES, required: true },
    issuedAt: { type: Date, default: Date.now },
    merchantLegalName: { type: String, required: true },
    merchantGstin: { type: String, trim: true },
    merchantAddress: { type: String, trim: true },
  },
  { collection: 'subscriptionInvoices', timestamps: { createdAt: true, updatedAt: false } },
);

export const SubscriptionInvoiceModel = mongoose.model<SubscriptionInvoiceDocument>(
  'SubscriptionInvoice',
  subscriptionInvoiceSchema,
);

export interface SubscriptionRefundDocument extends Document {
  userId: mongoose.Types.ObjectId;
  subscriptionId: mongoose.Types.ObjectId;
  paymentId: mongoose.Types.ObjectId;
  providerRefundId?: string;
  amountPaise: number;
  currency: 'INR';
  reason: string;
  status: RefundStatus;
  adminNotes?: string;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionRefundSchema = new Schema<SubscriptionRefundDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPayment', required: true, index: true },
    providerRefundId: { type: String, trim: true },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: REFUND_STATUSES, default: 'REQUESTED', index: true },
    adminNotes: { type: String, trim: true },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: { type: Date },
  },
  { collection: 'subscriptionRefunds', timestamps: true },
);

subscriptionRefundSchema.index(
  { providerRefundId: 1 },
  { unique: true, partialFilterExpression: { providerRefundId: { $type: 'string' } } },
);

export const SubscriptionRefundModel = mongoose.model<SubscriptionRefundDocument>(
  'SubscriptionRefund',
  subscriptionRefundSchema,
);

export interface SubscriptionWebhookEventDocument extends Document {
  eventId: string;
  eventName: string;
  provider: 'RAZORPAY';
  providerSubscriptionId?: string;
  providerPaymentId?: string;
  eventCreatedAt?: Date;
  processingStatus: 'RECEIVED' | 'PROCESSED' | 'IGNORED_DUPLICATE' | 'IGNORED_STALE' | 'FAILED';
  errorMessage?: string;
  payloadSummary?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionWebhookEventSchema = new Schema<SubscriptionWebhookEventDocument>(
  {
    eventId: { type: String, required: true, unique: true },
    eventName: { type: String, required: true, index: true },
    provider: { type: String, enum: ['RAZORPAY'], default: 'RAZORPAY' },
    providerSubscriptionId: { type: String, trim: true, index: true },
    providerPaymentId: { type: String, trim: true, index: true },
    eventCreatedAt: { type: Date },
    processingStatus: {
      type: String,
      enum: ['RECEIVED', 'PROCESSED', 'IGNORED_DUPLICATE', 'IGNORED_STALE', 'FAILED'],
      default: 'RECEIVED',
      index: true,
    },
    errorMessage: { type: String },
    payloadSummary: { type: Schema.Types.Mixed },
  },
  { collection: 'subscriptionWebhookEvents', timestamps: true },
);

export const SubscriptionWebhookEventModel = mongoose.model<SubscriptionWebhookEventDocument>(
  'SubscriptionWebhookEvent',
  subscriptionWebhookEventSchema,
);
