import { z } from 'zod';
import {
  CAMPAIGN_APPLICATION_STATUSES,
  CAMPAIGN_COMPENSATION_TYPES,
  CAMPAIGN_DISCOVERY_SECTIONS,
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_PAYMENT_STATUSES,
  CAMPAIGN_STATUSES,
  CAMPAIGN_WORK_MODES,
  COMMISSION_STATUSES,
  DELIVERABLE_STATUSES,
  SOCIAL_PLATFORMS,
} from '@vyonex/shared-types';
import { indianPinCodeSchema } from './phase1India';
import {
  httpUrlSchema,
  normalizedOptionalHttpUrlSchema,
  optionalHttpUrlSchema,
} from './url';

const objectIdRegex = /^[a-f\d]{24}$/i;

const optionalUrlSchema = optionalHttpUrlSchema();
const flexibleOptionalUrlSchema = normalizedOptionalHttpUrlSchema();

export const campaignAttachmentSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  name: z.string().trim().min(1).max(160),
  url: z.string().trim().min(1).max(500),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.coerce.number().min(0).max(50 * 1024 * 1024).default(0),
});

export const upsertCreatorProfileSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name is required').max(100),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(30)
    .regex(/^[a-z0-9._]+$/)
    .optional(),
  avatarUrl: optionalUrlSchema,
  coverImageUrl: optionalUrlSchema,
  bio: z.string().trim().max(1000).optional(),
  categories: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  niches: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  languages: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  location: z
    .object({
      country: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
    })
    .optional(),
  serviceRegions: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  socialAccounts: z
    .array(
      z.object({
        platform: z.enum(SOCIAL_PLATFORMS),
        handle: z.string().trim().min(1).max(100),
        profileUrl: httpUrlSchema('Valid http:// or https:// social profile URL required'),
        selfReportedFollowers: z.coerce.number().int().min(0).max(500_000_000).default(0),
        selfReportedAvgViews: z.coerce.number().int().min(0).max(500_000_000).optional(),
        selfReportedEngagementRate: z.coerce.number().min(0).max(100).optional(),
      }),
    )
    .max(10)
    .default([]),
  selfReportedTotalFollowers: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  selfReportedAvgViews: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  selfReportedEngagementRate: z.coerce.number().min(0).max(100).optional(),
  audienceDemographics: z
    .object({
      primaryAgeRange: z.string().trim().max(40).optional(),
      topCountries: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
      topIndustries: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
      notes: z.string().trim().max(400).optional(),
    })
    .optional(),
  portfolioItems: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60).optional(),
        title: z.string().trim().min(2).max(120),
        format: z.string().trim().min(2).max(60),
        url: httpUrlSchema('Valid http:// or https:// portfolio URL required'),
        thumbnailUrl: optionalUrlSchema,
        metricsNote: z.string().trim().max(160).optional(),
      }),
    )
    .max(20)
    .default([]),
  previousCollaborations: z
    .array(
      z.object({
        brandName: z.string().trim().min(1).max(100),
        campaignTitle: z.string().trim().min(1).max(120),
        year: z.coerce.number().int().min(2000).max(2035).optional(),
        outcomeSummary: z.string().trim().max(300).optional(),
        referenceUrl: optionalUrlSchema,
      }),
    )
    .max(20)
    .default([]),
  pricingRates: z
    .object({
      currency: z.string().trim().min(3).max(6).default('INR'),
      perVideoRate: z.coerce.number().min(0).max(100_000_000).optional(),
      perPostRate: z.coerce.number().min(0).max(100_000_000).optional(),
      retainerMonthlyRate: z.coerce.number().min(0).max(100_000_000).optional(),
      notes: z.string().trim().max(300).optional(),
    })
    .optional(),
  availabilityStatus: z.enum(['AVAILABLE', 'LIMITED', 'BOOKED']).default('AVAILABLE'),
  preferredCampaignTypes: z.array(z.enum(CAMPAIGN_COMPENSATION_TYPES)).max(7).default([]),
  collaborationPreferences: z.string().trim().max(600).optional(),
  requestVerification: z.boolean().optional(),
});

export const creatorDiscoveryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  language: z.string().trim().max(40).optional(),
  location: z.string().trim().max(80).optional(),
  platform: z.enum(SOCIAL_PLATFORMS).optional(),
  minFollowers: z.coerce.number().int().min(0).optional(),
  verifiedOnly: z.coerce.boolean().optional(),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'BOOKED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const upsertBrandProfileSchema = z.object({
  companyName: z.string().trim().min(2, 'Company or brand name is required').max(120),
  logoUrl: optionalUrlSchema,
  coverImageUrl: optionalUrlSchema,
  description: z.string().trim().max(1200).optional(),
  industry: z.string().trim().max(80).optional(),
  website: flexibleOptionalUrlSchema,
  location: z
    .object({
      country: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
    })
    .optional(),
  contactEmail: z.string().trim().email().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  contactPhone: z.string().trim().max(30).optional(),
  previousCampaignHighlights: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  collaborationPreferences: z.string().trim().max(600).optional(),
  requestVerification: z.boolean().optional(),
});

export const createCampaignSchema = z.object({
  title: z.string().trim().min(5, 'Campaign title must be at least 5 chars').max(140),
  description: z.string().trim().min(20, 'Description must be at least 20 chars').max(5000),
  category: z.string().trim().min(2).max(80),
  industry: z.string().trim().max(80).optional(),
  targetAudience: z.string().trim().max(500).optional(),
  preferredCreatorCategories: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  requiredLanguages: z.array(z.string().trim().min(1).max(40)).max(15).default(['English']),
  targetLocations: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  workMode: z.enum(CAMPAIGN_WORK_MODES).default('REMOTE'),
  minFollowers: z.coerce.number().int().min(0).max(500_000_000).optional(),
  maxFollowers: z.coerce.number().int().min(0).max(500_000_000).optional(),
  minEngagementRate: z.coerce.number().min(0).max(100).optional(),
  budgetAmount: z.coerce.number().min(0).max(500_000_000),
  currency: z.string().trim().min(3).max(6).default('INR'),
  compensationType: z.enum(CAMPAIGN_COMPENSATION_TYPES),
  startDate: z.string().optional(),
  applicationDeadline: z.string().optional(),
  endDate: z.string().optional(),
  deliverablesSummary: z
    .array(z.string().trim().min(2).max(200))
    .min(1, 'List at least one campaign deliverable')
    .max(20),
  creatorsRequired: z.coerce.number().int().min(1).max(100).default(1),
  contentFormats: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  platformRequirements: z.array(z.enum(SOCIAL_PLATFORMS)).min(1, 'Select at least one platform').max(6),
  guidelines: z.string().trim().max(3000).optional(),
  objectives: z.array(z.enum(CAMPAIGN_OBJECTIVES)).max(7).default([]),
  promotedProductOrService: z.string().trim().max(180).optional(),
  promotedVideoId: z.string().regex(objectIdRegex, 'Valid video ID required').optional(),
  indiaTargets: z
    .object({
      panIndia: z.boolean().default(false),
      state: z.string().trim().max(80).optional(),
      district: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      pinCode: indianPinCodeSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    })
    .optional(),
  ownershipAndUsageRights: z
    .object({
      usageLicense: z
        .enum(['NON_EXCLUSIVE_SOCIAL', 'EXCLUSIVE_CAMPAIGN_WINDOW', 'PERPETUAL_BRAND_REPOST'])
        .default('NON_EXCLUSIVE_SOCIAL'),
      exclusivityDays: z.coerce.number().int().min(0).max(365).optional(),
      allowPaidBoosting: z.boolean().default(false),
      creatorRetainsIp: z.boolean().default(true),
      termsNote: z.string().trim().max(800).optional(),
    })
    .optional(),
  attachments: z.array(campaignAttachmentSchema).max(10).default([]),
  submitForReview: z.boolean().default(false),
});

export const campaignLifecycleActionSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const creatorOfferDecisionSchema = z.object({
  accept: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

export const updateCampaignSchema = createCampaignSchema.partial().extend({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'PAUSED', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
});

export const campaignDiscoveryQuerySchema = z.object({
  section: z.enum(CAMPAIGN_DISCOVERY_SECTIONS).default('all'),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  workMode: z.enum(CAMPAIGN_WORK_MODES).optional(),
  platform: z.enum(SOCIAL_PLATFORMS).optional(),
  creatorCategory: z.string().trim().max(60).optional(),
  language: z.string().trim().max(40).optional(),
  compensationType: z.enum(CAMPAIGN_COMPENSATION_TYPES).optional(),
  minBudget: z.coerce.number().min(0).optional(),
  maxBudget: z.coerce.number().min(0).optional(),
  status: z.enum(['APPROVED', 'ACTIVE', 'COMPLETED']).optional(),
  sort: z.enum(['recent', 'budget_high', 'deadline', 'applicants']).default('recent'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const submitCampaignApplicationSchema = z.object({
  introduction: z.string().trim().min(15, 'Introduction must be at least 15 chars').max(2000),
  suitabilityReason: z.string().trim().min(15, 'Explain why you fit this campaign').max(2000),
  proposedPrice: z.coerce.number().min(0).max(500_000_000),
  currency: z.string().trim().min(3).max(6).default('INR'),
  expectedDeliverables: z.array(z.string().trim().min(2).max(200)).min(1).max(20),
  portfolioLinks: z.array(httpUrlSchema('Valid http:// or https:// URL required')).max(10).default([]),
  previousWorkNotes: z.string().trim().max(1500).optional(),
  availability: z.string().trim().min(2).max(150),
  attachments: z.array(campaignAttachmentSchema).max(5).default([]),
});

export const updateCampaignApplicationStatusSchema = z.object({
  status: z.enum(CAMPAIGN_APPLICATION_STATUSES),
  brandNotes: z.string().trim().max(1000).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
  requestedInfoMessage: z.string().trim().max(1000).optional(),
});

export const sendCampaignInvitationSchema = z.object({
  creatorUserId: z.string().regex(objectIdRegex, 'Valid creator user ID required'),
  message: z.string().trim().max(1000).optional(),
  proposedCompensation: z.coerce.number().min(0).max(500_000_000).optional(),
  currency: z.string().trim().min(3).max(6).default('INR'),
});

export const respondCampaignInvitationSchema = z.object({
  accept: z.boolean(),
});

export const negotiationMessageSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000),
  proposedPrice: z.coerce.number().min(0).max(500_000_000).optional(),
  proposedDeliverables: z.array(z.string().trim().min(2).max(200)).max(20).optional(),
  proposedDeadline: z.string().optional(),
  isCounteroffer: z.boolean().default(false),
});

export const acceptNegotiationSchema = z.object({
  accept: z.boolean(),
  contentRequirements: z.string().trim().max(1500).optional(),
  approvalRequirements: z.string().trim().max(1000).optional(),
  cancellationTerms: z.string().trim().max(1000).optional(),
});

export const createDeliverableSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional(),
  format: z.string().trim().min(2).max(60),
  platform: z.enum(SOCIAL_PLATFORMS),
  dueDate: z.string().optional(),
});

export const updateDeliverableSchema = z.object({
  title: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  status: z.enum(DELIVERABLE_STATUSES).optional(),
  dueDate: z.string().nullable().optional(),
});

export const createSubmissionSchema = z.object({
  deliverableId: z.string().regex(objectIdRegex, 'Valid deliverable ID required'),
  submissionType: z.enum(['VIDEO', 'IMAGE', 'DOCUMENT', 'EXTERNAL_LINK']),
  mediaUrl: z.string().trim().min(5, 'Media URL or link is required').max(800),
  linkedVideoId: z.string().regex(objectIdRegex, 'Valid video ID required').optional(),
  caption: z.string().trim().max(1500).optional(),
  notes: z.string().trim().max(1500).optional(),
});

export const reviewSubmissionSchema = z
  .object({
    reviewStatus: z.enum(['APPROVED', 'REVISION_REQUESTED', 'REJECTED']),
    reviewFeedback: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) =>
      data.reviewStatus === 'APPROVED' ||
      (typeof data.reviewFeedback === 'string' && data.reviewFeedback.trim().length >= 5),
    {
      message: 'Rejection or revision requests require clear feedback (at least 5 characters)',
      path: ['reviewFeedback'],
    },
  );

export const adminModerateSubmissionSchema = z.object({
  adminModerationStatus: z.enum(['APPROVED', 'FLAGGED', 'REMOVED']),
  adminNotes: z.string().trim().min(3, 'Moderation note is required').max(800),
});

export const requestCampaignRefundSchema = z.object({
  refundAmountInr: z.coerce.number().positive('Refund amount must be positive').optional(),
  reason: z.string().trim().min(5, 'Refund reason is required').max(500),
});

export const updateCampaignWorkspaceTaskSchema = z.object({
  title: z.string().trim().min(2).max(150).optional(),
  completed: z.boolean().optional(),
  dueDate: z.string().optional(),
});

export const postCollaborationUpdateSchema = z.object({
  content: z.string().trim().min(2).max(2000),
});

export const updateCampaignPaymentSchema = z.object({
  status: z.enum(CAMPAIGN_PAYMENT_STATUSES),
  paymentProvider: z.enum(['NONE', 'MANUAL_EXTERNAL', 'RAZORPAY']).optional(),
  verificationSource: z
    .enum(['UNVERIFIED', 'MANUAL_EXTERNAL_RECORD', 'RAZORPAY_WEBHOOK', 'ADMIN_RECONCILED'])
    .optional(),
  externalReference: z.string().trim().max(150).optional(),
  refundedAmount: z.coerce.number().min(0).optional(),
  note: z.string().trim().min(3, 'Audit note is required').max(500),
  disputeReason: z.string().trim().max(500).optional(),
  refundReason: z.string().trim().max(500).optional(),
});

export const upsertAffiliateProgramSchema = z.object({
  commissionModel: z.enum(['PERCENTAGE', 'FIXED_PER_CONVERSION']),
  commissionValue: z.coerce.number().min(0.1).max(10_000_000),
  currency: z.string().trim().min(3).max(6).default('INR'),
  eligibleProducts: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
  attributionWindowDays: z.coerce.number().int().min(1).max(365).default(30),
  conversionConditions: z.string().trim().min(5).max(500),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  isActive: z.boolean().default(true),
});

export const createAffiliateLinkSchema = z.object({
  destinationUrl: httpUrlSchema('Valid http:// or https:// destination URL required'),
});

export const trackAffiliateConversionSchema = z.object({
  referralCode: z.string().trim().min(4).max(40),
  orderReference: z.string().trim().min(3).max(120),
  saleAmount: z.coerce.number().min(0).max(500_000_000),
});

export const disputeCommissionSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const createCampaignReportSchema = z.object({
  targetType: z.enum(['CAMPAIGN', 'CREATOR_PROFILE', 'BRAND_PROFILE', 'SUBMISSION']),
  targetId: z.string().regex(objectIdRegex, 'Valid target ID required'),
  reason: z.string().trim().min(3).max(160),
  details: z.string().trim().max(1000).optional(),
});

export const adminModerateCampaignSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'REMOVE', 'FEATURE', 'UNFEATURE']),
  reason: z.string().trim().max(500).optional(),
});

export const adminVerifyEntitySchema = z.object({
  verified: z.boolean(),
  verifiedFollowers: z.coerce.number().int().min(0).optional(),
  verifiedAvgViews: z.coerce.number().int().min(0).optional(),
  verifiedEngagementRate: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const adminResolveCampaignReportSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ACTION_TAKEN']),
  resolutionNotes: z.string().trim().max(500).optional(),
});

export const adminResolveCommissionSchema = z.object({
  status: z.enum(COMMISSION_STATUSES),
  resolutionNotes: z.string().trim().max(500).optional(),
});

export const adminSuspendCampaignPrivilegeSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().max(400).optional(),
});

export const adminSponsorshipConfigSchema = z.object({
  categories: z.array(z.string().trim().min(2).max(60)).min(1).max(30).optional(),
  platformCommissionPercent: z.coerce.number().min(0).max(50).optional(),
  minCampaignBudgetInr: z.coerce.number().min(0).max(10_000_000).optional(),
  maxCreatorsPerCampaign: z.coerce.number().int().min(1).max(500).optional(),
  requireBrandVerificationToPublish: z.boolean().optional(),
  autoFlagSuspiciousClicksPerHour: z.coerce.number().int().min(5).max(10000).optional(),
});

export const adminCampaignListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  category: z.string().trim().max(80).optional(),
});
