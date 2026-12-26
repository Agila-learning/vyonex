import mongoose, { Document, Schema } from 'mongoose';
import {
  COMMISSION_PAYMENT_TYPES,
  CommissionPaymentType,
  DEFAULT_PROJECT_COMMISSION_BPS,
  DEFAULT_PROJECT_COMMISSION_PERCENT,
} from '@vyonex/shared-types';

export interface ProjectCommissionConfigAuditRecord {
  policyVersion: number;
  defaultRatePercent: number;
  defaultRateBps: number;
  enabled: boolean;
  effectiveStartDate: Date;
  effectiveEndDate?: Date;
  applicableCategories: string[];
  applicablePaymentTypes: CommissionPaymentType[];
  modifiedByAdminId: mongoose.Types.ObjectId;
  modifiedByEmail?: string;
  changeNote: string;
  changedAt: Date;
}

export interface ProjectCommissionConfigDocument extends Document {
  configKey: string;
  policyVersion: number;
  defaultRatePercent: number;
  defaultRateBps: number;
  enabled: boolean;
  effectiveStartDate: Date;
  effectiveEndDate?: Date;
  applicableCategories: string[];
  applicablePaymentTypes: CommissionPaymentType[];
  requireAgreementBeforeAcceptance: boolean;
  termsSummary: string;
  updatedByAdminId?: mongoose.Types.ObjectId;
  auditHistory: ProjectCommissionConfigAuditRecord[];
  createdAt: Date;
  updatedAt: Date;
}

const auditSchema = new Schema<ProjectCommissionConfigAuditRecord>(
  {
    policyVersion: { type: Number, required: true },
    defaultRatePercent: { type: Number, required: true },
    defaultRateBps: { type: Number, required: true },
    enabled: { type: Boolean, required: true },
    effectiveStartDate: { type: Date, required: true },
    effectiveEndDate: { type: Date },
    applicableCategories: { type: [String], default: [] },
    applicablePaymentTypes: {
      type: [String],
      enum: COMMISSION_PAYMENT_TYPES,
      default: ['MILESTONE', 'FIXED_BUDGET', 'HOURLY', 'MONTHLY'],
    },
    modifiedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    modifiedByEmail: { type: String, trim: true },
    changeNote: { type: String, required: true, trim: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const projectCommissionConfigSchema = new Schema<ProjectCommissionConfigDocument>(
  {
    configKey: { type: String, required: true, unique: true, default: 'GLOBAL' },
    policyVersion: { type: Number, required: true, default: 1, min: 1 },
    defaultRatePercent: {
      type: Number,
      required: true,
      default: DEFAULT_PROJECT_COMMISSION_PERCENT,
      min: 0,
      max: 50,
    },
    defaultRateBps: {
      type: Number,
      required: true,
      default: DEFAULT_PROJECT_COMMISSION_BPS,
      min: 0,
      max: 5000,
    },
    enabled: { type: Boolean, default: true },
    effectiveStartDate: { type: Date, required: true, default: () => new Date('2026-01-01T00:00:00.000Z') },
    effectiveEndDate: { type: Date },
    applicableCategories: { type: [String], default: [] },
    applicablePaymentTypes: {
      type: [String],
      enum: COMMISSION_PAYMENT_TYPES,
      default: ['MILESTONE', 'FIXED_BUDGET', 'HOURLY', 'MONTHLY'],
    },
    requireAgreementBeforeAcceptance: { type: Boolean, default: true },
    termsSummary: {
      type: String,
      required: true,
      default:
        'VYONEX charges a 5% platform commission (500 bps) only on eligible, verified project milestone payments successfully received through approved payment flows. Manual offline payment logs are not verified gateway settlements. Full or partial refunds adjust commission proportionately via immutable reversal ledger entries. Applicable Indian taxes (GST/TDS where determined) and payment gateway charges are accounted transparently and separately from project commission.',
    },
    updatedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    auditHistory: { type: [auditSchema], default: [] },
  },
  {
    collection: 'projectCommissionConfigs',
    timestamps: true,
  },
);

export const ProjectCommissionConfigModel = mongoose.model<ProjectCommissionConfigDocument>(
  'ProjectCommissionConfig',
  projectCommissionConfigSchema,
);
