import mongoose, { Document, Schema } from 'mongoose';
import { PlatformPoliciesConfig, VIDEO_CATEGORIES } from '@vyonex/shared-types';

export interface PlatformPolicyDocument
  extends Document,
    Omit<PlatformPoliciesConfig, 'id' | 'updatedAt'> {
  key: string;
  createdAt: Date;
  updatedAt: Date;
}

const platformPolicySchema = new Schema<PlatformPolicyDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'GLOBAL' },
    indiaEligibility: {
      enforcedCountry: { type: String, default: 'India' },
      callingCode: { type: String, default: '+91' },
      currency: { type: String, default: 'INR' },
      requireIndianStateAndPin: { type: Boolean, default: true },
      requireIndianPhoneVerification: { type: Boolean, default: false },
      allowFutureCountries: { type: Boolean, default: true },
      supportedCountries: { type: [String], default: ['India'] },
      restrictedUserNotice: {
        type: String,
        default:
          'VYONEX currently serves Indian users and businesses operating in India with valid Indian location details.',
      },
      legalReviewRequired: { type: Boolean, default: true },
    },
    businessVerification: {
      requireVerifiedForPublicBadge: { type: Boolean, default: true },
      acceptedDocumentTypes: {
        type: [String],
        default: ['GSTIN', 'Udyam MSME', 'CIN / LLPIN', 'Shop & Establishment'],
      },
      reviewSlaHours: { type: Number, default: 48 },
      verificationGuidelines: {
        type: String,
        default:
          'Business verification checks valid Indian state/district/PIN details, active business description, and optional GST/Udyam registration.',
      },
      legalReviewRequired: { type: Boolean, default: true },
    },
    businessVideoCategories: {
      businessOnlyStrict: { type: Boolean, default: true },
      allowedCategories: { type: [String], default: [...VIDEO_CATEGORIES] },
      requireBusinessDeclaration: { type: Boolean, default: true },
    },
    contentModeration: {
      prePublishApprovalRequired: { type: Boolean, default: true },
      prohibitedContentSummary: {
        type: String,
        default:
          'General entertainment, personal vlogs, misleading financial claims, and non-business uploads are rejected prior to publication.',
      },
      appealWindowDays: { type: Number, default: 14 },
    },
    projectCommissionDisclosure: {
      defaultRateBps: { type: Number, default: 500 },
      disclosureText: {
        type: String,
        default:
          'VYONEX charges a standard 5% platform commission on eligible project payments received under accepted project agreements.',
      },
      legalReviewRequired: { type: Boolean, default: true },
    },
    subscriptionDisclosure: {
      monthlyPricePaise: { type: Number, default: 14900 },
      freeTrialDays: { type: Number, default: 7 },
      enforceMembershipAccessPolicy: { type: Boolean, default: false },
      preserveDataOnExpiry: { type: Boolean, default: true },
      disclosureText: {
        type: String,
        default:
          'VYONEX Premium membership is ₹149/month (INR) following a 7-day eligible trial. Cancelling stops renewal while preserving access until period end and preserving account data.',
      },
    },
    rewardPointsPolicy: {
      pointsNonCashNotice: {
        type: String,
        default:
          'Owner Royalty Reward Points reflect platform achievements and partner benefits only and do not constitute cash, equity, or guaranteed monetary royalty.',
      },
      requireAdminApprovalAbovePoints: { type: Number, default: 2500 },
      legalReviewRequired: { type: Boolean, default: true },
    },
    dataPrivacyConsent: {
      activePolicyVersion: { type: String, default: '2026-IN-DPDP-v1' },
      dpdpConsentSummary: {
        type: String,
        default:
          'Personal contact details stay private by default unless explicitly permitted; users may export or delete account data per DPDP safeguards.',
      },
      protectPrivateContactsByDefault: { type: Boolean, default: true },
      legalReviewRequired: { type: Boolean, default: true },
    },
  },
  {
    collection: 'platformPolicies',
    timestamps: true,
  },
);

export const PlatformPolicyModel = mongoose.model<PlatformPolicyDocument>(
  'PlatformPolicy',
  platformPolicySchema,
);
