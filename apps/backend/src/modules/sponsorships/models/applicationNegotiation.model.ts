import mongoose, { Document, Schema } from 'mongoose';
import {
  CAMPAIGN_APPLICATION_STATUSES,
  CAMPAIGN_COMPENSATION_TYPES,
  CampaignApplicationStatus,
  CampaignAttachment,
  CampaignCompensationType,
  CampaignOwnershipRights,
} from '@vyonex/shared-types';

export interface CampaignApplicationDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  introduction: string;
  suitabilityReason: string;
  proposedPrice: number;
  currency: string;
  expectedDeliverables: string[];
  portfolioLinks: string[];
  previousWorkNotes?: string;
  availability: string;
  attachments: CampaignAttachment[];
  status: CampaignApplicationStatus;
  brandNotes?: string;
  rejectionReason?: string;
  requestedInfoMessage?: string;
  statusHistory: Array<{
    status: CampaignApplicationStatus;
    note?: string;
    changedBy: mongoose.Types.ObjectId;
    changedAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const campaignApplicationSchema = new Schema<CampaignApplicationDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    introduction: { type: String, required: true, trim: true, maxlength: 2000 },
    suitabilityReason: { type: String, required: true, trim: true, maxlength: 2000 },
    proposedPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    expectedDeliverables: { type: [String], default: [] },
    portfolioLinks: { type: [String], default: [] },
    previousWorkNotes: { type: String, trim: true, maxlength: 1500 },
    availability: { type: String, required: true, trim: true, maxlength: 150 },
    attachments: [
      {
        id: { type: String, required: true },
        name: { type: String, required: true },
        url: { type: String, required: true },
        mimeType: { type: String, required: true },
        sizeBytes: { type: Number, default: 0 },
      },
    ],
    status: {
      type: String,
      enum: CAMPAIGN_APPLICATION_STATUSES,
      default: 'SUBMITTED',
      index: true,
    },
    brandNotes: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
    requestedInfoMessage: { type: String, trim: true },
    statusHistory: [
      {
        status: { type: String, enum: CAMPAIGN_APPLICATION_STATUSES, required: true },
        note: { type: String },
        changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        changedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { collection: 'campaignApplications', timestamps: true },
);

campaignApplicationSchema.index(
  { campaignId: 1, creatorUserId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'NEGOTIATION', 'ACCEPTED'] },
    },
  },
);

export const CampaignApplicationModel = mongoose.model<CampaignApplicationDocument>(
  'CampaignApplication',
  campaignApplicationSchema,
);

export interface CampaignInvitationDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  message?: string;
  proposedCompensation?: number;
  currency: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaignInvitationSchema = new Schema<CampaignInvitationDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    message: { type: String, trim: true, maxlength: 1000 },
    proposedCompensation: { type: Number, min: 0 },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['PENDING', 'ACCEPTED', 'DECLINED'], default: 'PENDING', index: true },
    respondedAt: { type: Date },
  },
  { collection: 'campaignInvitations', timestamps: true },
);

campaignInvitationSchema.index(
  { campaignId: 1, creatorUserId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);

export const CampaignInvitationModel = mongoose.model<CampaignInvitationDocument>(
  'CampaignInvitation',
  campaignInvitationSchema,
);

export interface CampaignNegotiationDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  currentProposedPrice: number;
  currency: string;
  currentDeliverables: string[];
  currentDeadline?: Date;
  status: 'OPEN' | 'AGREED' | 'DECLINED';
  brandAcceptedTerms: boolean;
  creatorAcceptedTerms: boolean;
  brandAcceptedAt?: Date;
  creatorAcceptedAt?: Date;
  revisions: Array<{
    _id: mongoose.Types.ObjectId;
    actorUserId: mongoose.Types.ObjectId;
    actorName: string;
    actorRole: 'BRAND' | 'CREATOR';
    message: string;
    proposedPrice?: number;
    proposedDeliverables?: string[];
    proposedDeadline?: Date;
    isCounteroffer: boolean;
    createdAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const campaignNegotiationSchema = new Schema<CampaignNegotiationDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'CampaignApplication', required: true, unique: true },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    currentProposedPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    currentDeliverables: { type: [String], default: [] },
    currentDeadline: { type: Date },
    status: { type: String, enum: ['OPEN', 'AGREED', 'DECLINED'], default: 'OPEN', index: true },
    brandAcceptedTerms: { type: Boolean, default: false },
    creatorAcceptedTerms: { type: Boolean, default: false },
    brandAcceptedAt: { type: Date },
    creatorAcceptedAt: { type: Date },
    revisions: [
      {
        actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        actorName: { type: String, required: true },
        actorRole: { type: String, enum: ['BRAND', 'CREATOR'], required: true },
        message: { type: String, required: true, trim: true, maxlength: 2000 },
        proposedPrice: { type: Number, min: 0 },
        proposedDeliverables: { type: [String] },
        proposedDeadline: { type: Date },
        isCounteroffer: { type: Boolean, default: false },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { collection: 'campaignNegotiations', timestamps: true },
);

export const CampaignNegotiationModel = mongoose.model<CampaignNegotiationDocument>(
  'CampaignNegotiation',
  campaignNegotiationSchema,
);

export interface CampaignAgreementDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  negotiationId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  brandCompanyName: string;
  creatorUserId: mongoose.Types.ObjectId;
  creatorDisplayName: string;
  agreementVersion: number;
  finalCompensation: number;
  currency: string;
  compensationType: CampaignCompensationType;
  deliverables: string[];
  startDate?: Date;
  endDate?: Date;
  contentRequirements?: string;
  ownershipAndUsageRights?: CampaignOwnershipRights;
  approvalRequirements: string;
  cancellationTerms: string;
  disclaimerNote: string;
  brandAcceptedAt: Date;
  creatorAcceptedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaignAgreementSchema = new Schema<CampaignAgreementDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    negotiationId: { type: Schema.Types.ObjectId, ref: 'CampaignNegotiation', required: true, unique: true },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    brandCompanyName: { type: String, required: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorDisplayName: { type: String, required: true },
    agreementVersion: { type: Number, default: 1, min: 1 },
    finalCompensation: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    compensationType: { type: String, enum: CAMPAIGN_COMPENSATION_TYPES, required: true },
    deliverables: { type: [String], default: [] },
    startDate: { type: Date },
    endDate: { type: Date },
    contentRequirements: { type: String, trim: true },
    ownershipAndUsageRights: {
      usageLicense: {
        type: String,
        enum: ['NON_EXCLUSIVE_SOCIAL', 'EXCLUSIVE_CAMPAIGN_WINDOW', 'PERPETUAL_BRAND_REPOST'],
        default: 'NON_EXCLUSIVE_SOCIAL',
      },
      exclusivityDays: { type: Number, min: 0 },
      allowPaidBoosting: { type: Boolean, default: false },
      creatorRetainsIp: { type: Boolean, default: true },
      termsNote: { type: String, trim: true },
    },
    approvalRequirements: {
      type: String,
      default: 'Deliverables must be reviewed and approved by the brand before completion.',
    },
    cancellationTerms: {
      type: String,
      default: 'Either party may raise a dispute for Super Admin mediation prior to completion.',
    },
    disclaimerNote: {
      type: String,
      default:
        'Platform collaboration agreement record confirming mutually accepted terms on VYONEX. Not a substitute for independent legal counsel.',
    },
    brandAcceptedAt: { type: Date, required: true },
    creatorAcceptedAt: { type: Date },
  },
  { collection: 'campaignAgreements', timestamps: true },
);

export const CampaignAgreementModel = mongoose.model<CampaignAgreementDocument>(
  'CampaignAgreement',
  campaignAgreementSchema,
);
