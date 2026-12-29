import mongoose, { Document, Schema } from 'mongoose';
import {
  PROJECT_PAYMENT_STATUSES,
  PROJECT_PAYMENT_VERIFICATION_STATUSES,
  PROJECT_SETTLEMENT_STATUSES,
  ProjectPaymentStatus,
  ProjectPaymentVerificationStatus,
  ProjectSettlementStatus,
} from '@vyonex/shared-types';

export interface ProjectPaymentTransactionDocument extends Document {
  internalTransactionRef: string;
  projectId: mongoose.Types.ObjectId;
  milestoneId: mongoose.Types.ObjectId;
  payerId: mongoose.Types.ObjectId;
  payeeId: mongoose.Types.ObjectId;
  agreementId?: mongoose.Types.ObjectId;
  grossAmountPaise: number;
  refundedAmountPaise: number;
  commissionBpsApplied: number;
  commissionAmountPaise: number;
  netOwnerAmountPaise: number;
  commissionPolicyVersion: number;
  currency: string;
  paymentProvider: 'RAZORPAY' | 'MANUAL_RECORD';
  providerOrderId?: string;
  providerPaymentId?: string;
  providerEventId?: string;
  status: ProjectPaymentStatus;
  verificationStatus: ProjectPaymentVerificationStatus;
  settlementStatus: ProjectSettlementStatus;
  idempotencyKey: string;
  initiatedAt: Date;
  verifiedAt?: Date;
  failedAt?: Date;
  failureReason?: string;
  disputeReason?: string;
  processedRefundIds: string[];
  lastWebhookEventAt?: Date;
  disputeRecords?: Array<{
    disputeId: string;
    status: 'CREATED' | 'LOST';
    amountPaise?: number;
    reason?: string;
    createdAt: Date;
    updatedAt: Date;
    resolvedAt?: Date;
    reversedLedgerId?: mongoose.Types.ObjectId;
  }>;
  refundRefs: mongoose.Types.ObjectId[];
  auditMetadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const projectPaymentTransactionSchema = new Schema<ProjectPaymentTransactionDocument>(
  {
    internalTransactionRef: { type: String, required: true, unique: true, trim: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    milestoneId: { type: Schema.Types.ObjectId, ref: 'ProjectMilestone', required: true, index: true },
    payerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    payeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    agreementId: { type: Schema.Types.ObjectId, ref: 'ProjectCommissionAgreement' },
    grossAmountPaise: { type: Number, required: true, min: 0 },
    refundedAmountPaise: { type: Number, default: 0, min: 0 },
    commissionBpsApplied: { type: Number, required: true, min: 0, max: 5000 },
    commissionAmountPaise: { type: Number, default: 0, min: 0 },
    netOwnerAmountPaise: { type: Number, default: 0, min: 0 },
    commissionPolicyVersion: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR' },
    paymentProvider: { type: String, enum: ['RAZORPAY', 'MANUAL_RECORD'], required: true },
    providerOrderId: { type: String, trim: true, index: true },
    providerPaymentId: { type: String, trim: true, sparse: true, index: true },
    providerEventId: { type: String, trim: true },
    status: {
      type: String,
      enum: PROJECT_PAYMENT_STATUSES,
      default: 'INITIATED',
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: PROJECT_PAYMENT_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
      index: true,
    },
    settlementStatus: {
      type: String,
      enum: PROJECT_SETTLEMENT_STATUSES,
      default: 'SETTLEMENT_PENDING_MANUAL_OR_ROUTE',
    },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    initiatedAt: { type: Date, default: Date.now },
    verifiedAt: { type: Date },
    failedAt: { type: Date },
    failureReason: { type: String, trim: true, maxlength: 500 },
    disputeReason: { type: String, trim: true, maxlength: 500 },
    processedRefundIds: { type: [String], default: [] },
    lastWebhookEventAt: { type: Date },
    disputeRecords: {
      type: [
        {
          disputeId: { type: String, required: true, trim: true },
          status: { type: String, enum: ['CREATED', 'LOST'], required: true },
          amountPaise: { type: Number, min: 0 },
          reason: { type: String, trim: true, maxlength: 500 },
          createdAt: { type: Date, required: true },
          updatedAt: { type: Date, required: true },
          resolvedAt: { type: Date },
          reversedLedgerId: { type: Schema.Types.ObjectId, ref: 'ProjectCommissionLedger' },
        },
      ],
      default: [],
    },
    refundRefs: [{ type: Schema.Types.ObjectId, ref: 'ProjectPaymentRefund' }],
    auditMetadata: { type: Schema.Types.Mixed },
  },
  {
    collection: 'projectPaymentTransactions',
    timestamps: true,
  },
);

projectPaymentTransactionSchema.index({ projectId: 1, milestoneId: 1, createdAt: -1 });

export const ProjectPaymentTransactionModel = mongoose.model<ProjectPaymentTransactionDocument>(
  'ProjectPaymentTransaction',
  projectPaymentTransactionSchema,
);
