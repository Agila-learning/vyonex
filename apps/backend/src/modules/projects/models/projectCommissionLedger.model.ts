import mongoose, { Document, Schema } from 'mongoose';
import {
  PROJECT_COMMISSION_LEDGER_TYPES,
  ProjectCommissionLedgerType,
} from '@vyonex/shared-types';

export interface ProjectCommissionLedgerDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  milestoneId: mongoose.Types.ObjectId;
  paymentTransactionId: mongoose.Types.ObjectId;
  agreementId?: mongoose.Types.ObjectId;
  payerId: mongoose.Types.ObjectId;
  payeeId: mongoose.Types.ObjectId;
  entryType: ProjectCommissionLedgerType;
  grossEligibleAmountPaise: number;
  commissionPercentage: number;
  commissionBasisPoints: number;
  commissionAmountPaise: number;
  gstAmountPaise: number;
  gatewayFeePaise: number;
  netOwnerAmountPaise: number;
  currency: string;
  commissionPolicyVersion: number;
  originalLedgerEntryId?: mongoose.Types.ObjectId;
  paymentVerificationReference: string;
  idempotencyKey: string;
  notes?: string;
  createdByActorId: mongoose.Types.ObjectId;
  createdAt: Date;
}

const projectCommissionLedgerSchema = new Schema<ProjectCommissionLedgerDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    milestoneId: { type: Schema.Types.ObjectId, ref: 'ProjectMilestone', required: true, index: true },
    paymentTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectPaymentTransaction',
      required: true,
      index: true,
    },
    agreementId: { type: Schema.Types.ObjectId, ref: 'ProjectCommissionAgreement' },
    payerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    payeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    entryType: {
      type: String,
      enum: PROJECT_COMMISSION_LEDGER_TYPES,
      required: true,
      index: true,
    },
    grossEligibleAmountPaise: { type: Number, required: true },
    commissionPercentage: { type: Number, required: true },
    commissionBasisPoints: { type: Number, required: true },
    commissionAmountPaise: { type: Number, required: true },
    gstAmountPaise: { type: Number, default: 0 },
    gatewayFeePaise: { type: Number, default: 0 },
    netOwnerAmountPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    commissionPolicyVersion: { type: Number, required: true, min: 1 },
    originalLedgerEntryId: { type: Schema.Types.ObjectId, ref: 'ProjectCommissionLedger' },
    paymentVerificationReference: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    notes: { type: String, trim: true, maxlength: 500 },
    createdByActorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'projectCommissionLedgers',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

projectCommissionLedgerSchema.index({ projectId: 1, createdAt: -1 });

// Enforce append-only immutability at schema level
projectCommissionLedgerSchema.pre('updateOne', () => {
  throw new Error('ProjectCommissionLedger is append-only and cannot be updated');
});
projectCommissionLedgerSchema.pre('findOneAndUpdate', () => {
  throw new Error('ProjectCommissionLedger is append-only and cannot be updated');
});
projectCommissionLedgerSchema.pre('deleteOne', () => {
  throw new Error('ProjectCommissionLedger is append-only and cannot be deleted');
});

export const ProjectCommissionLedgerModel = mongoose.model<ProjectCommissionLedgerDocument>(
  'ProjectCommissionLedger',
  projectCommissionLedgerSchema,
);
