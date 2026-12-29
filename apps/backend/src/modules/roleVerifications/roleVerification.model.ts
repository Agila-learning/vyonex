import mongoose, { Document, Schema } from 'mongoose';
import {
  AccountRole,
  ROLE_VERIFICATION_EVIDENCE_TYPES,
  ROLE_VERIFICATION_STATUSES,
  RoleVerificationEvidenceType,
  RoleVerificationStatus,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';

export interface RoleVerificationEvidenceSubdoc {
  id: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storageKey?: string;
  externalUrl?: string;
  note?: string;
  uploadedAt: Date;
}

export interface RoleVerificationHistorySubdoc {
  fromStatus?: RoleVerificationStatus;
  toStatus: RoleVerificationStatus;
  actorId: mongoose.Types.ObjectId;
  actorEmail?: string;
  note?: string;
  changedAt: Date;
}

export interface RoleVerificationDocument extends Document {
  userId: mongoose.Types.ObjectId;
  accountRole: AccountRole;
  verificationStatus: RoleVerificationStatus;
  evidenceType: RoleVerificationEvidenceType;
  summary: string;
  organizationOrHandle?: string;
  evidenceReferences: RoleVerificationEvidenceSubdoc[];
  verificationVersion: number;
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewerEmail?: string;
  rejectionReason?: string;
  expiryDate?: Date;
  history: RoleVerificationHistorySubdoc[];
  auditMetadata?: {
    lastSubmissionIp?: string;
    lastReviewIp?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const evidenceRefSchema = new Schema<RoleVerificationEvidenceSubdoc>(
  {
    id: { type: String, required: true },
    fileName: { type: String, trim: true, maxlength: 180 },
    mimeType: { type: String, trim: true, maxlength: 120 },
    sizeBytes: { type: Number, min: 0 },
    storageKey: { type: String, trim: true, maxlength: 260 },
    externalUrl: { type: String, trim: true, maxlength: 500 },
    note: { type: String, trim: true, maxlength: 300 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const historySchema = new Schema<RoleVerificationHistorySubdoc>(
  {
    fromStatus: { type: String, enum: ROLE_VERIFICATION_STATUSES },
    toStatus: { type: String, enum: ROLE_VERIFICATION_STATUSES, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorEmail: { type: String, trim: true },
    note: { type: String, trim: true, maxlength: 600 },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const roleVerificationSchema = new Schema<RoleVerificationDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    accountRole: {
      type: String,
      enum: USER_ASSIGNABLE_ROLES,
      required: true,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ROLE_VERIFICATION_STATUSES,
      default: 'DRAFT',
      index: true,
    },
    evidenceType: {
      type: String,
      enum: ROLE_VERIFICATION_EVIDENCE_TYPES,
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1200,
    },
    organizationOrHandle: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    evidenceReferences: {
      type: [evidenceRefSchema],
      default: [],
    },
    verificationVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    submittedAt: { type: Date, index: true },
    reviewedAt: { type: Date },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewerEmail: { type: String, trim: true },
    rejectionReason: { type: String, trim: true, maxlength: 600 },
    expiryDate: { type: Date, index: true },
    history: {
      type: [historySchema],
      default: [],
    },
    auditMetadata: {
      lastSubmissionIp: { type: String, trim: true },
      lastReviewIp: { type: String, trim: true },
    },
  },
  {
    collection: 'roleVerifications',
    timestamps: true,
  },
);

roleVerificationSchema.index({ userId: 1, accountRole: 1 }, { unique: true });
roleVerificationSchema.index({ verificationStatus: 1, accountRole: 1, submittedAt: -1 });
roleVerificationSchema.index({ verificationStatus: 1, expiryDate: 1 });

export const RoleVerificationModel = mongoose.model<RoleVerificationDocument>(
  'RoleVerification',
  roleVerificationSchema,
);
