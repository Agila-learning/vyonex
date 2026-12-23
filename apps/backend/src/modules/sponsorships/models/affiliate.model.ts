import mongoose, { Document, Schema } from 'mongoose';
import { COMMISSION_STATUSES, CommissionStatus } from '@vyonex/shared-types';

export interface AffiliateProgramDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  commissionModel: 'PERCENTAGE' | 'FIXED_PER_CONVERSION';
  commissionValue: number;
  currency: string;
  eligibleProducts: string[];
  attributionWindowDays: number;
  conversionConditions: string;
  startDate?: Date;
  endDate?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const affiliateProgramSchema = new Schema<AffiliateProgramDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, unique: true },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    commissionModel: { type: String, enum: ['PERCENTAGE', 'FIXED_PER_CONVERSION'], required: true },
    commissionValue: { type: Number, required: true, min: 0.1 },
    currency: { type: String, default: 'INR' },
    eligibleProducts: { type: [String], default: [] },
    attributionWindowDays: { type: Number, default: 30, min: 1 },
    conversionConditions: { type: String, required: true, trim: true },
    startDate: { type: Date },
    endDate: { type: Date },
    isActive: { type: Boolean, default: true, index: true },
  },
  { collection: 'affiliatePrograms', timestamps: true },
);

export const AffiliateProgramModel = mongoose.model<AffiliateProgramDocument>(
  'AffiliateProgram',
  affiliateProgramSchema,
);

export interface AffiliateLinkDocument extends Document {
  programId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  code: string;
  destinationUrl: string;
  clicksCount: number;
  uniqueClicksCount: number;
  conversionsCount: number;
  totalCommissionEarned: number;
  createdAt: Date;
  updatedAt: Date;
}

const affiliateLinkSchema = new Schema<AffiliateLinkDocument>(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'AffiliateProgram', required: true, index: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    code: { type: String, required: true, unique: true, trim: true },
    destinationUrl: { type: String, required: true, trim: true },
    clicksCount: { type: Number, default: 0, min: 0 },
    uniqueClicksCount: { type: Number, default: 0, min: 0 },
    conversionsCount: { type: Number, default: 0, min: 0 },
    totalCommissionEarned: { type: Number, default: 0, min: 0 },
  },
  { collection: 'affiliateLinks', timestamps: true },
);

affiliateLinkSchema.index({ programId: 1, creatorUserId: 1 }, { unique: true });

export const AffiliateLinkModel = mongoose.model<AffiliateLinkDocument>(
  'AffiliateLink',
  affiliateLinkSchema,
);

export interface AffiliateClickDocument extends Document {
  linkId: mongoose.Types.ObjectId;
  programId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  visitorHash: string;
  referrerHost?: string;
  isUniqueVisitor: boolean;
  suspiciousFlag: boolean;
  createdAt: Date;
}

const affiliateClickSchema = new Schema<AffiliateClickDocument>(
  {
    linkId: { type: Schema.Types.ObjectId, ref: 'AffiliateLink', required: true, index: true },
    programId: { type: Schema.Types.ObjectId, ref: 'AffiliateProgram', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visitorHash: { type: String, required: true },
    referrerHost: { type: String },
    isUniqueVisitor: { type: Boolean, default: true },
    suspiciousFlag: { type: Boolean, default: false },
  },
  { collection: 'affiliateClicks', timestamps: { createdAt: true, updatedAt: false } },
);

affiliateClickSchema.index({ linkId: 1, visitorHash: 1 });
affiliateClickSchema.index({ linkId: 1, createdAt: -1 });

export const AffiliateClickModel = mongoose.model<AffiliateClickDocument>(
  'AffiliateClick',
  affiliateClickSchema,
);

export interface AffiliateConversionDocument extends Document {
  programId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  linkId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  orderReference: string;
  saleAmount: number;
  currency: string;
  attributedAt: Date;
  createdAt: Date;
}

const affiliateConversionSchema = new Schema<AffiliateConversionDocument>(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'AffiliateProgram', required: true, index: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true },
    linkId: { type: Schema.Types.ObjectId, ref: 'AffiliateLink', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderReference: { type: String, required: true, trim: true },
    saleAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    attributedAt: { type: Date, default: Date.now },
  },
  { collection: 'affiliateConversions', timestamps: { createdAt: true, updatedAt: false } },
);

affiliateConversionSchema.index({ programId: 1, orderReference: 1 }, { unique: true });

export const AffiliateConversionModel = mongoose.model<AffiliateConversionDocument>(
  'AffiliateConversion',
  affiliateConversionSchema,
);

export interface AffiliateCommissionDocument extends Document {
  programId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  linkId: mongoose.Types.ObjectId;
  conversionId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  amount: number;
  currency: string;
  status: CommissionStatus;
  fraudFlagged: boolean;
  fraudReason?: string;
  disputeReason?: string;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const affiliateCommissionSchema = new Schema<AffiliateCommissionDocument>(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'AffiliateProgram', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    linkId: { type: Schema.Types.ObjectId, ref: 'AffiliateLink', required: true },
    conversionId: { type: Schema.Types.ObjectId, ref: 'AffiliateConversion', required: true, unique: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: COMMISSION_STATUSES, default: 'PENDING', index: true },
    fraudFlagged: { type: Boolean, default: false, index: true },
    fraudReason: { type: String },
    disputeReason: { type: String },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNotes: { type: String },
  },
  { collection: 'affiliateCommissions', timestamps: true },
);

export const AffiliateCommissionModel = mongoose.model<AffiliateCommissionDocument>(
  'AffiliateCommission',
  affiliateCommissionSchema,
);
