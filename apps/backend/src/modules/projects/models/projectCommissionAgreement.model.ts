import mongoose, { Document, Schema } from 'mongoose';
import {
  PROJECT_AGREEMENT_STATUSES,
  ProjectAgreementStatus,
} from '@vyonex/shared-types';

export interface ProjectCommissionAgreementDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  projectOwnerId: mongoose.Types.ObjectId;
  participatingUserIds: mongoose.Types.ObjectId[];
  applicationId?: mongoose.Types.ObjectId;
  agreementVersion: number;
  commissionRatePercent: number;
  commissionRateBps: number;
  termsSnapshot: string;
  policySnapshot: Record<string, unknown>;
  acceptedAt: Date;
  acceptingUserId: mongoose.Types.ObjectId;
  ipAddress?: string;
  userAgent?: string;
  status: ProjectAgreementStatus;
  createdAt: Date;
  updatedAt: Date;
}

const projectCommissionAgreementSchema = new Schema<ProjectCommissionAgreementDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    projectOwnerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    participatingUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    applicationId: { type: Schema.Types.ObjectId, ref: 'ProjectApplication' },
    agreementVersion: { type: Number, required: true, min: 1 },
    commissionRatePercent: { type: Number, required: true, min: 0, max: 50 },
    commissionRateBps: { type: Number, required: true, min: 0, max: 5000 },
    termsSnapshot: { type: String, required: true },
    policySnapshot: { type: Schema.Types.Mixed, default: {} },
    acceptedAt: { type: Date, required: true, default: Date.now },
    acceptingUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ipAddress: { type: String, trim: true, maxlength: 120 },
    userAgent: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: PROJECT_AGREEMENT_STATUSES,
      default: 'ACTIVE',
      index: true,
    },
  },
  {
    collection: 'projectCommissionAgreements',
    timestamps: true,
  },
);

projectCommissionAgreementSchema.index({ projectId: 1, status: 1, agreementVersion: -1 });

export const ProjectCommissionAgreementModel = mongoose.model<ProjectCommissionAgreementDocument>(
  'ProjectCommissionAgreement',
  projectCommissionAgreementSchema,
);
