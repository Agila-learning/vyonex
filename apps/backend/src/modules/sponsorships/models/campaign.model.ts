import mongoose, { Document, Schema } from 'mongoose';
import {
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_COMPENSATION_TYPES,
  CAMPAIGN_STATUSES,
  CAMPAIGN_WORK_MODES,
  CampaignAttachment,
  CampaignCompensationType,
  CampaignStatus,
  CampaignWorkMode,
  SOCIAL_PLATFORMS,
  SocialPlatform,
} from '@vyonex/shared-types';

export interface SponsorshipCampaignDocument extends Document {
  brandUserId: mongoose.Types.ObjectId;
  brandProfileId?: mongoose.Types.ObjectId;
  title: string;
  description: string;
  category: string;
  industry?: string;
  targetAudience?: string;
  preferredCreatorCategories: string[];
  requiredLanguages: string[];
  targetLocations: string[];
  workMode: CampaignWorkMode;
  minFollowers?: number;
  maxFollowers?: number;
  minEngagementRate?: number;
  budgetAmount: number;
  currency: string;
  compensationType: CampaignCompensationType;
  startDate?: Date;
  applicationDeadline?: Date;
  endDate?: Date;
  deliverablesSummary: string[];
  creatorsRequired: number;
  acceptedCreatorsCount: number;
  applicantsCount: number;
  contentFormats: string[];
  platformRequirements: SocialPlatform[];
  guidelines?: string;
  attachments: CampaignAttachment[];
  isFeatured: boolean;
  status: CampaignStatus;
  moderationReason?: string;
  moderatedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const sponsorshipCampaignSchema = new Schema<SponsorshipCampaignDocument>(
  {
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    brandProfileId: { type: Schema.Types.ObjectId, ref: 'BrandProfile' },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, required: true, trim: true, index: true },
    industry: { type: String, trim: true, index: true },
    targetAudience: { type: String, trim: true, maxlength: 500 },
    preferredCreatorCategories: { type: [String], default: [], index: true },
    requiredLanguages: { type: [String], default: ['English'], index: true },
    targetLocations: { type: [String], default: [] },
    workMode: { type: String, enum: CAMPAIGN_WORK_MODES, default: 'REMOTE', index: true },
    minFollowers: { type: Number, min: 0 },
    maxFollowers: { type: Number, min: 0 },
    minEngagementRate: { type: Number, min: 0, max: 100 },
    budgetAmount: { type: Number, required: true, min: 0, index: true },
    currency: { type: String, default: 'INR' },
    compensationType: {
      type: String,
      enum: CAMPAIGN_COMPENSATION_TYPES,
      required: true,
      index: true,
    },
    startDate: { type: Date },
    applicationDeadline: { type: Date, index: true },
    endDate: { type: Date },
    deliverablesSummary: { type: [String], default: [] },
    creatorsRequired: { type: Number, default: 1, min: 1 },
    acceptedCreatorsCount: { type: Number, default: 0, min: 0 },
    applicantsCount: { type: Number, default: 0, min: 0 },
    contentFormats: { type: [String], default: [] },
    platformRequirements: { type: [String], enum: SOCIAL_PLATFORMS, default: [] },
    guidelines: { type: String, trim: true, maxlength: 3000 },
    attachments: [
      {
        id: { type: String, required: true },
        name: { type: String, required: true },
        url: { type: String, required: true },
        mimeType: { type: String, required: true },
        sizeBytes: { type: Number, default: 0 },
      },
    ],
    isFeatured: { type: Boolean, default: false, index: true },
    status: { type: String, enum: CAMPAIGN_STATUSES, default: 'DRAFT', index: true },
    moderationReason: { type: String, trim: true },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    publishedAt: { type: Date, index: true },
  },
  { collection: 'sponsorshipCampaigns', timestamps: true },
);

sponsorshipCampaignSchema.index({ status: 1, createdAt: -1 });
sponsorshipCampaignSchema.index({ brandUserId: 1, status: 1, createdAt: -1 });
sponsorshipCampaignSchema.index({ title: 'text', description: 'text', category: 'text', industry: 'text' });

export const SponsorshipCampaignModel = mongoose.model<SponsorshipCampaignDocument>(
  'SponsorshipCampaign',
  sponsorshipCampaignSchema,
);

export interface CampaignReportDocument extends Document {
  reporterId: mongoose.Types.ObjectId;
  targetType: 'CAMPAIGN' | 'CREATOR_PROFILE' | 'BRAND_PROFILE' | 'SUBMISSION';
  targetId: mongoose.Types.ObjectId;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  reviewedBy?: mongoose.Types.ObjectId;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const campaignReportSchema = new Schema<CampaignReportDocument>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: {
      type: String,
      enum: ['CAMPAIGN', 'CREATOR_PROFILE', 'BRAND_PROFILE', 'SUBMISSION'],
      required: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
    reason: { type: String, required: true, trim: true, maxlength: 160 },
    details: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['OPEN', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN'],
      default: 'OPEN',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNotes: { type: String, trim: true, maxlength: 500 },
  },
  { collection: 'campaignReports', timestamps: true },
);

campaignReportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });

export const CampaignReportModel = mongoose.model<CampaignReportDocument>(
  'CampaignReport',
  campaignReportSchema,
);

export interface SponsorshipPlatformConfigDocument extends Document {
  singletonKey: string;
  categories: string[];
  platformCommissionPercent: number;
  minCampaignBudgetInr: number;
  maxCreatorsPerCampaign: number;
  requireBrandVerificationToPublish: boolean;
  autoFlagSuspiciousClicksPerHour: number;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const sponsorshipPlatformConfigSchema = new Schema<SponsorshipPlatformConfigDocument>(
  {
    singletonKey: { type: String, default: 'GLOBAL', unique: true },
    categories: { type: [String], default: [...CAMPAIGN_CATEGORIES] },
    platformCommissionPercent: { type: Number, default: 10, min: 0, max: 50 },
    minCampaignBudgetInr: { type: Number, default: 1000, min: 0 },
    maxCreatorsPerCampaign: { type: Number, default: 50, min: 1 },
    requireBrandVerificationToPublish: { type: Boolean, default: false },
    autoFlagSuspiciousClicksPerHour: { type: Number, default: 100, min: 5 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'sponsorshipPlatformConfigs', timestamps: true },
);

export const SponsorshipPlatformConfigModel = mongoose.model<SponsorshipPlatformConfigDocument>(
  'SponsorshipPlatformConfig',
  sponsorshipPlatformConfigSchema,
);
