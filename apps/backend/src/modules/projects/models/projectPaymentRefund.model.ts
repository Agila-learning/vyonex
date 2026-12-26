import mongoose, { Document, Schema } from 'mongoose';
import {
  PROJECT_REFUND_STATUSES,
  ProjectRefundStatus,
} from '@vyonex/shared-types';

export interface ProjectPaymentRefundDocument extends Document {
  paymentTransactionId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  milestoneId: mongoose.Types.ObjectId;
  requestedByUserId: mongoose.Types.ObjectId;
  approvedByAdminId?: mongoose.Types.ObjectId;
  refundAmountPaise: number;
  commissionAdjustmentPaise: number;
  netOwnerAdjustmentPaise: number;
  reason: string;
  refundType: 'FULL' | 'PARTIAL' | 'DISPUTE_REVERSAL';
  status: ProjectRefundStatus;
  providerRefundId?: string;
  idempotencyKey: string;
  failureReason?: string;
  adminNotes?: string;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectPaymentRefundSchema = new Schema<ProjectPaymentRefundDocument>(
  {
    paymentTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectPaymentTransaction',
      required: true,
      index: true,
    },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    milestoneId: { type: Schema.Types.ObjectId, ref: 'ProjectMilestone', required: true },
    requestedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    refundAmountPaise: { type: Number, required: true, min: 1 },
    commissionAdjustmentPaise: { type: Number, required: true, min: 0 },
    netOwnerAdjustmentPaise: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    refundType: {
      type: String,
      enum: ['FULL', 'PARTIAL', 'DISPUTE_REVERSAL'],
      required: true,
    },
    status: {
      type: String,
      enum: PROJECT_REFUND_STATUSES,
      default: 'REQUESTED',
      index: true,
    },
    providerRefundId: { type: String, trim: true, sparse: true, index: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    failureReason: { type: String, trim: true, maxlength: 500 },
    adminNotes: { type: String, trim: true, maxlength: 500 },
    processedAt: { type: Date },
  },
  {
    collection: 'projectPaymentRefunds',
    timestamps: true,
  },
);

export const ProjectPaymentRefundModel = mongoose.model<ProjectPaymentRefundDocument>(
  'ProjectPaymentRefund',
  projectPaymentRefundSchema,
);
