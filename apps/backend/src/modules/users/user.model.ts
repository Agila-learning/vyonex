import mongoose, { Document, Schema } from 'mongoose';
import {
  ACCOUNT_ROLES,
  AccountRole,
  AccountStatus,
  AuthProviderType,
  IDENTITY_VERIFICATION_STATUSES,
  IdentityVerificationStatus,
  INDIA_ELIGIBILITY_STATUSES,
  IndiaEligibilityStatus,
  UserLocation,
} from '@vyonex/shared-types';

export interface UserDocument extends Document {
  fullName: string;
  email: string;
  phoneNumber?: string;
  passwordHash: string;
  avatarUrl?: string;
  businessName?: string;
  industry?: string;
  bio?: string;
  website?: string;
  location: UserLocation;
  preferredLanguage: string;
  interests: string[];
  skills: string[];
  roles: AccountRole[];
  activeRole: AccountRole;
  status: AccountStatus;
  isVerified: boolean;
  identityVerificationStatus?: IdentityVerificationStatus;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  onboardingCompleted: boolean;
  indiaEligibilityStatus?: IndiaEligibilityStatus;
  razorpayCustomerId?: string;
  projectPublishingSuspended: boolean;
  campaignPublishingSuspended: boolean;
  messagingSuspended: boolean;
  translationSuspended: boolean;
  languagePreferences?: {
    preferredSubtitleLanguage?: string;
    preferredAudioLanguage?: string;
    fallbackLanguage?: string;
    autoEnableSubtitles?: boolean;
    useTranslatedAudioByDefault?: boolean;
    autoTranslateUploads?: boolean;
    defaultTargetLanguages?: string[];
  };
  authProviders: AuthProviderType[];
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: Date;
  emailOtpHash?: string;
  emailOtpExpiresAt?: Date;
  emailOtpAttempts?: number;
  emailOtpLastSentAt?: Date;
  welcomeEmailSentAt?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  adminMfaEnabled?: boolean;
  adminMfaSecretEncrypted?: string;
  adminMfaPendingSecretEncrypted?: string;
  adminMfaVerifiedAt?: Date;
  adminMfaLastUsedStep?: number;
  privacyConsentVersion?: string;
  privacyConsentAcceptedAt?: Date;
  deletionRequestedAt?: Date;
  deletionScheduledAt?: Date;
  privacyAnonymizedAt?: Date;
  tokenValidAfter?: Date;
  notificationPreferences?: {
    socialInteractions?: boolean;
    projectUpdates?: boolean;
    leadAlerts?: boolean;
    sponsorshipUpdates?: boolean;
    translationUpdates?: boolean;
    rewardUpdates?: boolean;
    billingAndSecurity?: boolean;
    marketingEmails?: boolean;
    hideLockScreenPreviews?: boolean;
  };
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      trim: true,
      default: undefined,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    industry: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    website: {
      type: String,
      trim: true,
    },
    location: {
      country: { type: String, trim: true, maxlength: 80, default: 'India' },
      state: { type: String, trim: true, maxlength: 80 },
      district: { type: String, trim: true, maxlength: 80 },
      city: { type: String, trim: true, maxlength: 80 },
      pinCode: { type: String, trim: true, maxlength: 10 },
    },
    indiaEligibilityStatus: {
      type: String,
      enum: INDIA_ELIGIBILITY_STATUSES,
      default: 'REVIEW_REQUIRED',
      index: true,
    },
    razorpayCustomerId: {
      type: String,
      trim: true,
    },
    preferredLanguage: {
      type: String,
      trim: true,
      default: 'English',
    },
    interests: {
      type: [String],
      default: [],
    },
    skills: {
      type: [String],
      default: [],
    },
    roles: {
      type: [String],
      enum: Object.values(ACCOUNT_ROLES),
      default: [ACCOUNT_ROLES.FREELANCER],
      index: true,
    },
    activeRole: {
      type: String,
      enum: Object.values(ACCOUNT_ROLES),
      default: ACCOUNT_ROLES.FREELANCER,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION'],
      default: 'ACTIVE',
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    identityVerificationStatus: {
      type: String,
      enum: IDENTITY_VERIFICATION_STATUSES,
      default: 'UNVERIFIED',
      index: true,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    isPhoneVerified: {
      type: Boolean,
      default: false,
    },
    onboardingCompleted: {
      type: Boolean,
      default: false,
    },
    projectPublishingSuspended: {
      type: Boolean,
      default: false,
    },
    campaignPublishingSuspended: {
      type: Boolean,
      default: false,
    },
    messagingSuspended: {
      type: Boolean,
      default: false,
    },
    translationSuspended: {
      type: Boolean,
      default: false,
    },
    languagePreferences: {
      preferredSubtitleLanguage: { type: String, default: 'ORIGINAL' },
      preferredAudioLanguage: { type: String, default: 'ORIGINAL' },
      fallbackLanguage: { type: String, default: 'EN' },
      autoEnableSubtitles: { type: Boolean, default: true },
      useTranslatedAudioByDefault: { type: Boolean, default: false },
      autoTranslateUploads: { type: Boolean, default: false },
      defaultTargetLanguages: { type: [String], default: ['EN', 'HI'] },
    },
    authProviders: {
      type: [String],
      enum: ['EMAIL', 'MOBILE_OTP', 'GOOGLE', 'APPLE'],
      default: ['EMAIL'],
    },
    emailVerificationTokenHash: {
      type: String,
      select: false,
    },
    emailVerificationExpiresAt: {
      type: Date,
      select: false,
    },
    emailOtpHash: {
      type: String,
      select: false,
    },
    emailOtpExpiresAt: {
      type: Date,
      select: false,
    },
    emailOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    emailOtpLastSentAt: {
      type: Date,
      select: false,
    },
    welcomeEmailSentAt: {
      type: Date,
    },
    passwordResetTokenHash: {
      type: String,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
      select: false,
    },
    adminMfaEnabled: {
      type: Boolean,
      default: false,
    },
    adminMfaSecretEncrypted: {
      type: String,
      select: false,
    },
    adminMfaPendingSecretEncrypted: {
      type: String,
      select: false,
    },
    adminMfaVerifiedAt: {
      type: Date,
    },
    adminMfaLastUsedStep: {
      type: Number,
      select: false,
    },
    privacyConsentVersion: {
      type: String,
      trim: true,
    },
    privacyConsentAcceptedAt: {
      type: Date,
    },
    deletionRequestedAt: {
      type: Date,
    },
    deletionScheduledAt: {
      type: Date,
    },
    privacyAnonymizedAt: {
      type: Date,
    },
    tokenValidAfter: {
      type: Date,
    },
    notificationPreferences: {
      socialInteractions: { type: Boolean, default: true },
      projectUpdates: { type: Boolean, default: true },
      leadAlerts: { type: Boolean, default: true },
      sponsorshipUpdates: { type: Boolean, default: true },
      translationUpdates: { type: Boolean, default: true },
      rewardUpdates: { type: Boolean, default: true },
      billingAndSecurity: { type: Boolean, default: true },
      marketingEmails: { type: Boolean, default: false },
      hideLockScreenPreviews: { type: Boolean, default: false },
    },
    lastLoginAt: {
      type: Date,
    },
  },
  {
    collection: 'users',
    timestamps: true,
  },
);

userSchema.index(
  { phoneNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { phoneNumber: { $type: 'string' } },
  },
);
userSchema.index(
  { razorpayCustomerId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayCustomerId: { $type: 'string' } },
  },
);
userSchema.index({ createdAt: -1 });
userSchema.index({ 'location.state': 1, 'location.district': 1, 'location.pinCode': 1 });
userSchema.index({ fullName: 'text', email: 'text', businessName: 'text' });

export const UserModel = mongoose.model<UserDocument>('User', userSchema);
