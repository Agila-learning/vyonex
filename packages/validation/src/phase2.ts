import { z } from 'zod';
import {
  SUPPORTED_LANGUAGES,
  VIDEO_CATEGORIES,
} from '@vyonex/shared-types';
import { allRoleSchema } from './roles';

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must not exceed 30 characters')
  .regex(/^[a-z0-9._]+$/, 'Username may contain only lowercase letters, numbers, dots, and underscores');

const optionalUrlSchema = z
  .string()
  .trim()
  .url('Enter a valid URL starting with http:// or https://')
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : undefined));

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
  bio: z.string().trim().max(600).optional(),
  location: z
    .object({
      country: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
    })
    .optional(),
  professionalCategory: z.string().trim().max(80).optional(),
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
      allowMessagesFrom: z.enum(['EVERYONE', 'FOLLOWERS', 'NONE']).optional(),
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
});

export const updateVideoSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  hashtags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  originalLanguage: z.string().trim().min(2).max(40).optional(),
  status: z.enum(['ARCHIVED']).optional(),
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
  targetType: z.enum(['VIDEO', 'COMMENT', 'PROFILE']),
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
  type: z.enum(['all', 'videos', 'users', 'companies', 'hashtags']).default('all'),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  language: z.string().trim().max(40).optional(),
  role: allRoleSchema.optional(),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});
