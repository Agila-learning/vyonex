import mongoose, { Document, Schema } from 'mongoose';
import {
  CAMPAIGN_COMPENSATION_TYPES,
  CampaignCompensationType,
  SOCIAL_PLATFORMS,
  SocialPlatform,
  UserLocation,
} from '@vyonex/shared-types';

export interface CreatorProfileDocument extends Document {
  userId: mongoose.Types.ObjectId;
  displayName: string;
  username: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  bio?: string;
  categories: string[];
  niches: string[];
  languages: string[];
  location: UserLocation;
  serviceRegions: string[];
  socialAccounts: Array<{
    platform: SocialPlatform;
    handle: string;
    profileUrl: string;
    selfReportedFollowers: number;
    selfReportedAvgViews?: number;
    selfReportedEngagementRate?: number;
    verifiedFollowerCount?: number;
    verificationSource: 'SELF_REPORTED' | 'ADMIN_VERIFIED';
    verifiedAt?: Date;
  }>;
  selfReportedTotalFollowers: number;
  selfReportedAvgViews: number;
  selfReportedEngagementRate: number;
  verifiedMetrics: {
    verifiedFollowers?: number;
    verifiedAvgViews?: number;
    verifiedEngagementRate?: number;
    verifiedByAdminId?: mongoose.Types.ObjectId;
    verifiedAt?: Date;
    verificationNotes?: string;
  };
  audienceDemographics?: {
    primaryAgeRange?: string;
    topCountries: string[];
    topIndustries: string[];
    notes?: string;
    source: 'SELF_REPORTED' | 'ADMIN_VERIFIED';
  };
  portfolioItems: Array<{
    id: string;
    title: string;
    format: string;
    url: string;
    thumbnailUrl?: string;
    metricsNote?: string;
  }>;
  previousCollaborations: Array<{
    brandName: string;
    campaignTitle: string;
    year?: number;
    outcomeSummary?: string;
    referenceUrl?: string;
  }>;
  pricingRates: {
    currency: string;
    perVideoRate?: number;
    perPostRate?: number;
    retainerMonthlyRate?: number;
    notes?: string;
  };
  availabilityStatus: 'AVAILABLE' | 'LIMITED' | 'BOOKED';
  preferredCampaignTypes: CampaignCompensationType[];
  collaborationPreferences?: string;
  isVerified: boolean;
  verificationRequested: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const creatorProfileSchema = new Schema<CreatorProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    avatarUrl: { type: String, trim: true },
    coverImageUrl: { type: String, trim: true },
    bio: { type: String, trim: true, maxlength: 1000 },
    categories: { type: [String], default: [], index: true },
    niches: { type: [String], default: [] },
    languages: { type: [String], default: ['English'], index: true },
    location: {
      country: { type: String, trim: true },
      state: { type: String, trim: true },
      city: { type: String, trim: true },
    },
    serviceRegions: { type: [String], default: [] },
    socialAccounts: [
      {
        platform: { type: String, enum: SOCIAL_PLATFORMS, required: true },
        handle: { type: String, required: true, trim: true },
        profileUrl: { type: String, required: true, trim: true },
        selfReportedFollowers: { type: Number, default: 0, min: 0 },
        selfReportedAvgViews: { type: Number, min: 0 },
        selfReportedEngagementRate: { type: Number, min: 0, max: 100 },
        verifiedFollowerCount: { type: Number, min: 0 },
        verificationSource: {
          type: String,
          enum: ['SELF_REPORTED', 'ADMIN_VERIFIED'],
          default: 'SELF_REPORTED',
        },
        verifiedAt: { type: Date },
      },
    ],
    selfReportedTotalFollowers: { type: Number, default: 0, min: 0, index: true },
    selfReportedAvgViews: { type: Number, default: 0, min: 0 },
    selfReportedEngagementRate: { type: Number, default: 0, min: 0, max: 100 },
    verifiedMetrics: {
      verifiedFollowers: { type: Number, min: 0 },
      verifiedAvgViews: { type: Number, min: 0 },
      verifiedEngagementRate: { type: Number, min: 0, max: 100 },
      verifiedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
      verifiedAt: { type: Date },
      verificationNotes: { type: String, trim: true },
    },
    audienceDemographics: {
      primaryAgeRange: { type: String, trim: true },
      topCountries: { type: [String], default: [] },
      topIndustries: { type: [String], default: [] },
      notes: { type: String, trim: true },
      source: {
        type: String,
        enum: ['SELF_REPORTED', 'ADMIN_VERIFIED'],
        default: 'SELF_REPORTED',
      },
    },
    portfolioItems: [
      {
        id: { type: String, required: true },
        title: { type: String, required: true, trim: true },
        format: { type: String, required: true, trim: true },
        url: { type: String, required: true, trim: true },
        thumbnailUrl: { type: String, trim: true },
        metricsNote: { type: String, trim: true },
      },
    ],
    previousCollaborations: [
      {
        brandName: { type: String, required: true, trim: true },
        campaignTitle: { type: String, required: true, trim: true },
        year: { type: Number },
        outcomeSummary: { type: String, trim: true },
        referenceUrl: { type: String, trim: true },
      },
    ],
    pricingRates: {
      currency: { type: String, default: 'INR' },
      perVideoRate: { type: Number, min: 0 },
      perPostRate: { type: Number, min: 0 },
      retainerMonthlyRate: { type: Number, min: 0 },
      notes: { type: String, trim: true },
    },
    availabilityStatus: {
      type: String,
      enum: ['AVAILABLE', 'LIMITED', 'BOOKED'],
      default: 'AVAILABLE',
      index: true,
    },
    preferredCampaignTypes: {
      type: [String],
      enum: CAMPAIGN_COMPENSATION_TYPES,
      default: [],
    },
    collaborationPreferences: { type: String, trim: true },
    isVerified: { type: Boolean, default: false, index: true },
    verificationRequested: { type: Boolean, default: false },
  },
  { collection: 'creatorProfiles', timestamps: true },
);

creatorProfileSchema.index({
  displayName: 'text',
  username: 'text',
  bio: 'text',
  categories: 'text',
  niches: 'text',
});

export const CreatorProfileModel = mongoose.model<CreatorProfileDocument>(
  'CreatorProfile',
  creatorProfileSchema,
);

export interface BrandProfileDocument extends Document {
  userId: mongoose.Types.ObjectId;
  companyName: string;
  logoUrl?: string;
  coverImageUrl?: string;
  description?: string;
  industry?: string;
  website?: string;
  location: UserLocation;
  contactEmail?: string;
  contactPhone?: string;
  previousCampaignHighlights: string[];
  collaborationPreferences?: string;
  isVerified: boolean;
  verificationRequested: boolean;
  verifiedByAdminId?: mongoose.Types.ObjectId;
  verifiedAt?: Date;
  verificationNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const brandProfileSchema = new Schema<BrandProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    companyName: { type: String, required: true, trim: true, maxlength: 120 },
    logoUrl: { type: String, trim: true },
    coverImageUrl: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 1200 },
    industry: { type: String, trim: true, index: true },
    website: { type: String, trim: true },
    location: {
      country: { type: String, trim: true },
      state: { type: String, trim: true },
      city: { type: String, trim: true },
    },
    contactEmail: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
    previousCampaignHighlights: { type: [String], default: [] },
    collaborationPreferences: { type: String, trim: true },
    isVerified: { type: Boolean, default: false, index: true },
    verificationRequested: { type: Boolean, default: false },
    verifiedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    verificationNotes: { type: String, trim: true },
  },
  { collection: 'brandProfiles', timestamps: true },
);

brandProfileSchema.index({ companyName: 'text', industry: 'text', description: 'text' });

export const BrandProfileModel = mongoose.model<BrandProfileDocument>(
  'BrandProfile',
  brandProfileSchema,
);
