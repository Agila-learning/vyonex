import mongoose, { Document, Schema } from 'mongoose';
import { MILESTONE_STATUSES, MilestoneStatus } from '@vyonex/shared-types';

export interface ProjectMilestoneDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  amount: number;
  currency: string;
  dueDate?: Date;
  assignedMemberId?: mongoose.Types.ObjectId;
  deliverables?: string;
  submissionNotes?: string;
  status: MilestoneStatus;
  approvalNotes?: string;
  paymentProvider: 'NONE' | 'MANUAL_RECORD' | 'RAZORPAY';
  paymentTrackingStatus:
    | 'NOT_APPLICABLE'
    | 'PENDING_CONFIRMATION'
    | 'CONFIRMED_EXTERNALLY'
    | 'PROCESSING'
    | 'VERIFIED'
    | 'FAILED'
    | 'REFUND_PENDING'
    | 'PARTIALLY_REFUNDED'
    | 'REFUNDED'
    | 'REVERSED';
  externalPaymentRef?: string;
  verifiedTransactionId?: mongoose.Types.ObjectId;
  paidAmountPaise?: number;
  commissionAmountPaise?: number;
  netOwnerAmountPaise?: number;
  approvedAt?: Date;
  paidRecordedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectMilestoneSchema = new Schema<ProjectMilestoneDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000 },
    amount: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'INR' },
    dueDate: { type: Date },
    assignedMemberId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    deliverables: { type: String, trim: true, maxlength: 2000 },
    submissionNotes: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: MILESTONE_STATUSES, default: 'PENDING', index: true },
    approvalNotes: { type: String, trim: true, maxlength: 1000 },
    paymentProvider: {
      type: String,
      enum: ['NONE', 'MANUAL_RECORD', 'RAZORPAY'],
      default: 'NONE',
    },
    paymentTrackingStatus: {
      type: String,
      enum: [
        'NOT_APPLICABLE',
        'PENDING_CONFIRMATION',
        'CONFIRMED_EXTERNALLY',
        'PROCESSING',
        'VERIFIED',
        'FAILED',
        'REFUND_PENDING',
        'PARTIALLY_REFUNDED',
        'REFUNDED',
        'REVERSED',
      ],
      default: 'NOT_APPLICABLE',
    },
    externalPaymentRef: { type: String, trim: true, maxlength: 120 },
    verifiedTransactionId: { type: Schema.Types.ObjectId, ref: 'ProjectPaymentTransaction' },
    paidAmountPaise: { type: Number, min: 0 },
    commissionAmountPaise: { type: Number, min: 0 },
    netOwnerAmountPaise: { type: Number, min: 0 },
    approvedAt: { type: Date },
    paidRecordedAt: { type: Date },
  },
  {
    collection: 'projectMilestones',
    timestamps: true,
  },
);

projectMilestoneSchema.index({ projectId: 1, createdAt: 1 });

export const ProjectMilestoneModel = mongoose.model<ProjectMilestoneDocument>(
  'ProjectMilestone',
  projectMilestoneSchema,
);
