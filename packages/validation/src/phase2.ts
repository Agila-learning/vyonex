import { z } from 'zod';
import {
  SUPPORTED_LANGUAGES,
  VIDEO_CATEGORIES,
} from '@vyonex/shared-types';
import {
  businessOperatingAddressSchema,
  businessProfileTypeEnumSchema,
  businessServiceAreasSchema,
  indianPinCodeSchema,
} from './phase1India';
import { allRoleSchema } from './roles';
import { optionalHttpUrlSchema } from './url';

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must not exceed 30 characters')
  .regex(/^[a-z0-9._]+$/, 'Username may contain only lowercase letters, numbers, dots, and underscores');

const optionalUrlSchema = optionalHttpUrlSchema();

export const portfolioItemSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).optional(),
  url: optionalUrlSchema,
  imageUrl: optionalUrlSchema,
  category: z.string().trim().max(60).optional(),
  year: z.coerce.number().int().min(1980).max(2035).optional(),
});

export const upsertProfessionalProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  username: usernameSchema.optional(),
  avatarUrl: optionalUrlSchema,
  coverImageUrl: optionalUrlSchema,
  headline: z.string().trim().max(140).optional(),
  about: z.string().trim().max(3000).optional(),
  bio: z.string().trim().max(600).optional(),
  servicesOffered: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  openToWork: z.boolean().optional(),
  location: z
    .object({
      country: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      district: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      pinCode: indianPinCodeSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    })
    .optional(),
  professionalCategory: z.string().trim().max(80).optional(),
  businessProfileType: businessProfileTypeEnumSchema.optional(),
  businessCategorySlug: z.string().trim().max(100).optional(),
  businessSubcategory: z.string().trim().max(80).optional(),
  productsAndServices: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  operatingAddress: businessOperatingAddressSchema.optional(),
  serviceAreas: businessServiceAreasSchema.optional(),
  businessIntroVideoId: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'Invalid intro video ID')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  industry: z.string().trim().max(80).optional(),
  skills: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  companyDetails: z
    .object({
      companyName: z.string().trim().max(120).optional(),
      registrationType: z.string().trim().max(60).optional(),
      teamSize: z.string().trim().max(40).optional(),
      foundedYear: z.coerce.number().int().min(1850).max(2035).optional(),
      headquarters: z.string().trim().max(120).optional(),
      gstOrTaxId: z.string().trim().max(50).optional(),
    })
    .optional(),
  website: optionalUrlSchema,
  socialLinks: z
    .object({
      linkedin: optionalUrlSchema,
      twitter: optionalUrlSchema,
      youtube: optionalUrlSchema,
      instagram: optionalUrlSchema,
      github: optionalUrlSchema,
      website: optionalUrlSchema,
    })
    .optional(),
  portfolio: z.array(portfolioItemSchema).max(20).optional(),
  privacy: z
    .object({
      showEmail: z.boolean().optional(),
      showPhone: z.boolean().optional(),
      allowMessagesFrom: z.enum(['EVERYONE', 'CONNECTIONS_ONLY', 'FOLLOWERS', 'NONE']).optional(),
      profileViewVisibility: z.enum(['FULL', 'ROLE_SUMMARY', 'PRIVATE']).optional(),
      profileVisibility: z.enum(['PUBLIC', 'FOLLOWERS_ONLY', 'CONNECTIONS_ONLY', 'PRIVATE']).optional(),
      showPortfolio: z.boolean().optional(),
      showServices: z.boolean().optional(),
      showAvailability: z.boolean().optional(),
      showLocationDetails: z.boolean().optional(),
    })
    .optional(),
});

export const createVideoSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  category: z.enum(VIDEO_CATEGORIES),
  hashtags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  originalLanguage: z.string().trim().min(2).max(40).default(SUPPORTED_LANGUAGES[0]),
  durationSeconds: z.coerce.number().min(0).max(3600).default(0),
  trimStartSeconds: z.coerce.number().min(0).max(3600).optional(),
  trimEndSeconds: z.coerce.number().min(0).max(3600).optional(),
  enquiriesEnabled: z.boolean().optional(),
});

export const updateVideoSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  hashtags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  originalLanguage: z.string().trim().min(2).max(40).optional(),
  trimStartSeconds: z.coerce.number().min(0).max(3600).optional(),
  trimEndSeconds: z.coerce.number().min(0).max(3600).optional(),
  status: z.enum(['ARCHIVED']).optional(),
  enquiriesEnabled: z.boolean().optional(),
});

export const appealVideoSchema = z.object({
  appealMessage: z.string().trim().min(10, 'Provide an appeal explanation (min 10 chars)').max(1000),
});

export const videoFeedQuerySchema = z.object({
  tab: z
    .enum([
      'for_you',
      'following',
      'trending',
      'business_ideas',
      'technology',
      'projects',
      'learning',
    ])
    .default('for_you'),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  language: z.string().trim().max(40).optional(),
});

export const moderationApproveSchema = z.object({
  notes: z.string().trim().max(500).optional(),
  publishImmediately: z.boolean().default(true),
});

export const moderationRejectSchema = z.object({
  reason: z.string().trim().min(5, 'Rejection reason is required (min 5 chars)').max(500),
  notes: z.string().trim().max(500).optional(),
});

export const moderationRemoveSchema = z.object({
  reason: z.string().trim().min(5, 'Removal reason is required').max(500),
});

export const adminRemoveCommentSchema = z.object({
  reason: z.string().trim().min(5, 'Moderation reason must be at least 5 characters').max(500),
  reportId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid report ID').optional(),
});

export const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(1000),
  parentCommentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid parent comment ID').optional(),
});

export const updateCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(1000),
});

export const recordVideoAnalyticsSchema = z.object({
  eventType: z.enum(['IMPRESSION', 'START', 'QUALIFIED_VIEW', 'HEARTBEAT', 'COMPLETE']),
  watchDurationSeconds: z.coerce.number().min(0).max(3600).default(0),
  sessionKey: z.string().trim().min(4).max(120),
});

export const createReportSchema = z.object({
  targetType: z.enum(['VIDEO', 'COMMENT', 'PROFILE', 'STORY', 'POST', 'JOB']),
  targetId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid target ID'),
  reason: z.string().trim().min(3, 'Reason is required').max(150),
  details: z.string().trim().max(1000).optional(),
});

export const resolveReportSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ACTION_TAKEN']),
  resolutionNotes: z.string().trim().max(500).optional(),
});

export const discoverQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(['all', 'videos', 'users', 'companies', 'hashtags', 'businesses']).default('all'),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  businessCategory: z.string().trim().max(100).optional(),
  businessProfileType: businessProfileTypeEnumSchema.optional(),
  productOrService: z.string().trim().max(80).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  pinCode: z.string().trim().max(12).optional(),
  indiaOnly: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
  language: z.string().trim().max(40).optional(),
  role: allRoleSchema.optional(),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});

export const retryVideoProcessingSchema = z.object({
  trimStartSeconds: z.coerce.number().min(0).max(3600).optional(),
  trimEndSeconds: z.coerce.number().min(0).max(3600).optional(),
  submitForReview: z.boolean().default(true),
});

export const updateNotificationPreferencesSchema = z
  .object({
    socialInteractions: z.boolean().optional(),
    projectUpdates: z.boolean().optional(),
    leadAlerts: z.boolean().optional(),
    sponsorshipUpdates: z.boolean().optional(),
    translationUpdates: z.boolean().optional(),
    rewardUpdates: z.boolean().optional(),
    billingAndSecurity: z.boolean().optional(),
    marketingEmails: z.boolean().optional(),
    hideLockScreenPreviews: z.boolean().optional(),
  })
  .strict();

export const registerPushDeviceSchema = z
  .object({
    token: z.string().trim().min(10).max(4096),
    platform: z.enum(['ANDROID', 'IOS', 'WEB']),
    appTarget: z.enum(['USER_MOBILE', 'ADMIN_MOBILE', 'ADMIN_WEB']),
    provider: z.enum(['FCM', 'EXPO']).default('FCM'),
    deviceName: z.string().trim().max(120).optional(),
  })
  .superRefine((data, ctx) => {
    const trimmed = data.token.trim();
    const isExpoFormat = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(trimmed);
    const isRawApnsHex = /^[a-fA-F0-9]{64}$/.test(trimmed);

    if (data.provider === 'EXPO' && !isExpoFormat) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expo push provider requires an ExponentPushToken[...] token',
        path: ['token'],
      });
    }
    if (data.provider === 'FCM' && isExpoFormat) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expo push tokens cannot be registered under the native FCM provider',
        path: ['token'],
      });
    }
    if (data.provider === 'FCM' && isRawApnsHex) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Raw APNs hex device tokens cannot be sent via FCM directly; register a Firebase Messaging FCM token',
        path: ['token'],
      });
    }
  });

export const unregisterPushDeviceSchema = z.object({
  token: z.string().trim().min(10).max(4096),
});
