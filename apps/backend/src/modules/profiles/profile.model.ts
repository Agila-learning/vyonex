import mongoose, { Document, Schema } from 'mongoose';
import {
  BUSINESS_PROFILE_TYPES,
  BUSINESS_SERVICE_SCOPES,
  BUSINESS_VERIFICATION_STATUSES,
  BusinessOperatingAddress,
  BusinessProfileType,
  BusinessServiceAreas,
  BusinessVerificationStatus,
  CompanyDetails,
  PortfolioItem,
  ProfilePrivacySettings,
  SocialLinks,
} from '@vyonex/shared-types';

export interface ProfileDocument extends Document {
  userId: mongoose.Types.ObjectId;
  username: string;
  coverImageUrl?: string;
  headline?: string;
  about?: string;
  servicesOffered: string[];
  openToWork: boolean;
  professionalCategory?: string;
  businessProfileType?: BusinessProfileType;
  businessCategorySlug?: string;
  businessSubcategory?: string;
  productsAndServices: string[];
  operatingAddress?: BusinessOperatingAddress;
  serviceAreas?: BusinessServiceAreas;
  businessIntroVideoId?: mongoose.Types.ObjectId;
  businessVerificationStatus: BusinessVerificationStatus;
  businessVerificationNotes?: string;
  verifiedAt?: Date;
  companyDetails?: CompanyDetails;
  socialLinks: SocialLinks;
  portfolio: PortfolioItem[];
  followersCount: number;
  followingCount: number;
  connectionsCount: number;
  publishedVideosCount: number;
  statusMessage?: string;
  statusEmoji?: string;
  statusUpdatedAt?: Date;
  statusExpiresAt?: Date;
  privacy: ProfilePrivacySettings;
  createdAt: Date;
  updatedAt: Date;
}

const portfolioItemSchema = new Schema<PortfolioItem>(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 400 },
    url: { type: String, trim: true },
    imageUrl: { type: String, trim: true },
    category: { type: String, trim: true, maxlength: 60 },
    year: { type: Number },
  },
  { _id: false },
);

const profileSchema = new Schema<ProfileDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },
    coverImageUrl: { type: String, trim: true },
    professionalCategory: { type: String, trim: true, maxlength: 80, index: true },
    businessProfileType: {
      type: String,
      enum: BUSINESS_PROFILE_TYPES,
      default: 'INDIVIDUAL_PROFESSIONAL',
      index: true,
    },
    businessCategorySlug: { type: String, trim: true, lowercase: true, maxlength: 100, index: true },
    businessSubcategory: { type: String, trim: true, maxlength: 80 },
    productsAndServices: { type: [String], default: [], index: true },
    operatingAddress: {
      addressLine: { type: String, trim: true, maxlength: 240 },
      country: { type: String, trim: true, maxlength: 80, default: 'India' },
      state: { type: String, trim: true, maxlength: 80 },
      district: { type: String, trim: true, maxlength: 80 },
      city: { type: String, trim: true, maxlength: 80 },
      pinCode: { type: String, trim: true, maxlength: 10 },
    },
    serviceAreas: {
      scope: { type: String, enum: BUSINESS_SERVICE_SCOPES, default: 'STATE' },
      states: { type: [String], default: [] },
      districts: { type: [String], default: [] },
      cities: { type: [String], default: [] },
    },
    businessIntroVideoId: { type: Schema.Types.ObjectId, ref: 'Video' },
    businessVerificationStatus: {
      type: String,
      enum: BUSINESS_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
      index: true,
    },
    businessVerificationNotes: { type: String, trim: true, maxlength: 500 },
    verifiedAt: { type: Date },
    companyDetails: {
      companyName: { type: String, trim: true, maxlength: 120 },
      registrationType: { type: String, trim: true, maxlength: 60 },
      teamSize: { type: String, trim: true, maxlength: 40 },
      foundedYear: { type: Number },
      headquarters: { type: String, trim: true, maxlength: 120 },
      gstOrTaxId: { type: String, trim: true, maxlength: 50 },
    },
    socialLinks: {
      linkedin: { type: String, trim: true },
      twitter: { type: String, trim: true },
      youtube: { type: String, trim: true },
      instagram: { type: String, trim: true },
      github: { type: String, trim: true },
      website: { type: String, trim: true },
    },
    portfolio: {
      type: [portfolioItemSchema],
      default: [],
    },
    followersCount: { type: Number, default: 0, min: 0 },
    followingCount: { type: Number, default: 0, min: 0 },
    connectionsCount: { type: Number, default: 0, min: 0 },
    publishedVideosCount: { type: Number, default: 0, min: 0 },
    headline: { type: String, trim: true, maxlength: 140 },
    about: { type: String, trim: true, maxlength: 3000 },
    servicesOffered: { type: [String], default: [] },
    openToWork: { type: Boolean, default: false, index: true },
    statusMessage: { type: String, trim: true, maxlength: 140 },
    statusEmoji: { type: String, trim: true, maxlength: 8 },
    statusUpdatedAt: { type: Date },
    statusExpiresAt: { type: Date },
    privacy: {
      showEmail: { type: Boolean, default: false },
      showPhone: { type: Boolean, default: false },
      allowMessagesFrom: {
        type: String,
        enum: ['EVERYONE', 'CONNECTIONS_ONLY', 'FOLLOWERS', 'NONE'],
        default: 'EVERYONE',
      },
      profileViewVisibility: {
        type: String,
        enum: ['FULL', 'ROLE_SUMMARY', 'PRIVATE'],
        default: 'FULL',
      },
      profileVisibility: {
        type: String,
        enum: ['PUBLIC', 'FOLLOWERS_ONLY', 'CONNECTIONS_ONLY', 'PRIVATE'],
        default: 'PUBLIC',
      },
      showPortfolio: { type: Boolean, default: true },
      showServices: { type: Boolean, default: true },
      showAvailability: { type: Boolean, default: true },
      showLocationDetails: { type: Boolean, default: true },
    },
  },
  {
    collection: 'profiles',
    timestamps: true,
  },
);

profileSchema.index({ followersCount: -1 });
profileSchema.index({ createdAt: -1 });
profileSchema.index({ 'operatingAddress.state': 1, 'operatingAddress.district': 1, 'operatingAddress.pinCode': 1 });

export const ProfileModel = mongoose.model<ProfileDocument>('Profile', profileSchema);
