import { z } from 'zod';
import {
  FEED_POST_FORMATS,
  FEED_POST_MEDIA_TYPES,
  JOB_APPLICATION_STATUSES,
  JOB_EMPLOYMENT_TYPES,
  JOB_EXPERIENCE_LEVELS,
  JOB_SALARY_PERIODS,
  JOB_STATUSES,
  JOB_WORK_MODES,
  PROFILE_VIEW_VISIBILITIES,
  RECOMMENDATION_DISMISS_TARGETS,
  RECOMMENDATION_SECTIONS,
  USER_SELECTABLE_AVAILABILITIES,
} from '@vyonex/shared-types';
import { allRoleSchema } from './roles';
import { optionalHttpUrlSchema } from './url';

const objectIdRegex = /^[a-f\d]{24}$/i;
const optionalUrl = optionalHttpUrlSchema();

export const sendConnectionRequestSchema = z.object({
  recipientId: z.string().regex(objectIdRegex, 'Valid recipient user ID is required'),
  note: z.string().trim().max(300, 'Connection note must not exceed 300 characters').optional(),
});

export const respondConnectionRequestSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT', 'WITHDRAW']),
});

export const updateStatusNoteSchema = z.object({
  statusMessage: z.string().trim().max(140, 'Status message must not exceed 140 characters').default(''),
  statusEmoji: z.string().trim().max(8).optional(),
  expiresInHours: z.coerce.number().int().min(1).max(720).optional(),
  clear: z.boolean().optional(),
});

export const updateAvailabilitySchema = z.object({
  availability: z.enum(USER_SELECTABLE_AVAILABILITIES),
  dndUntil: z.string().datetime().optional().nullable(),
  showOnlineStatus: z.boolean().optional(),
  showLastSeen: z.boolean().optional(),
});

export const updateProfileViewPrivacySchema = z.object({
  profileViewVisibility: z.enum(PROFILE_VIEW_VISIBILITIES),
});

export const createJobSchema = z
  .object({
    companyName: z.string().trim().min(2, 'Company name is required').max(120),
    title: z.string().trim().min(4, 'Job title must be at least 4 characters').max(140),
    description: z.string().trim().min(20, 'Description must be at least 20 characters').max(4000),
    workMode: z.enum(JOB_WORK_MODES).default('HYBRID'),
    employmentType: z.enum(JOB_EMPLOYMENT_TYPES).default('FULL_TIME'),
    experienceLevel: z.enum(JOB_EXPERIENCE_LEVELS).default('MID'),
    category: z.string().trim().min(2).max(80).default('Technology'),
    requiredSkills: z.array(z.string().trim().min(1).max(50)).max(25).default([]),
    salaryMin: z.coerce.number().min(0).max(100_000_000).optional(),
    salaryMax: z.coerce.number().min(0).max(100_000_000).optional(),
    salaryCurrency: z.string().trim().min(3).max(6).default('INR'),
    salaryPeriod: z.enum(JOB_SALARY_PERIODS).default('MONTHLY'),
    location: z
      .object({
        country: z.string().trim().max(80).optional(),
        state: z.string().trim().max(80).optional(),
        district: z.string().trim().max(80).optional(),
        city: z.string().trim().max(80).optional(),
      })
      .optional(),
    expiresInDays: z.coerce.number().int().min(1).max(180).optional(),
  })
  .refine(
    (d) => d.salaryMin === undefined || d.salaryMax === undefined || d.salaryMax >= d.salaryMin,
    { message: 'Maximum salary must be greater than or equal to minimum salary', path: ['salaryMax'] },
  );

export const updateJobSchema = z.object({
  title: z.string().trim().min(4).max(140).optional(),
  description: z.string().trim().min(20).max(4000).optional(),
  workMode: z.enum(JOB_WORK_MODES).optional(),
  employmentType: z.enum(JOB_EMPLOYMENT_TYPES).optional(),
  experienceLevel: z.enum(JOB_EXPERIENCE_LEVELS).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(50)).max(25).optional(),
  salaryMin: z.coerce.number().min(0).max(100_000_000).optional(),
  salaryMax: z.coerce.number().min(0).max(100_000_000).optional(),
  salaryPeriod: z.enum(JOB_SALARY_PERIODS).optional(),
  status: z.enum(['OPEN', 'PAUSED', 'CLOSED']).optional(),
});

export const applyJobSchema = z.object({
  coverNote: z.string().trim().max(2000).optional(),
  portfolioUrl: optionalUrl,
  expectedCompensation: z.string().trim().max(100).optional(),
  resumeFileName: z.string().trim().max(200).optional(),
  resumeMimeType: z.string().trim().max(120).optional(),
  resumeSizeBytes: z.coerce.number().int().min(1).max(5 * 1024 * 1024).optional(),
  resumeStorageKey: z.string().trim().max(300).optional(),
});

export const updateJobApplicationStatusSchema = z.object({
  status: z.enum(JOB_APPLICATION_STATUSES),
  posterNotes: z.string().trim().max(500).optional(),
});

export const listJobsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  workMode: z.enum(JOB_WORK_MODES).optional(),
  employmentType: z.enum(JOB_EMPLOYMENT_TYPES).optional(),
  experienceLevel: z.enum(JOB_EXPERIENCE_LEVELS).optional(),
  category: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  skill: z.string().trim().max(50).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(40).default(15),
});

export const createFeedPostSchema = z
  .object({
    format: z.enum(FEED_POST_FORMATS).default('TEXT'),
    title: z.string().trim().max(140).optional(),
    content: z.string().trim().min(2, 'Post content is required').max(4000),
    category: z.string().trim().max(80).optional(),
    hashtags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
    externalUrl: optionalUrl,
    attachments: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(80),
          mediaType: z.enum(FEED_POST_MEDIA_TYPES),
          storageKey: z.string().trim().min(4).max(300),
          storageProvider: z.enum(['local', 's3', 'cloudinary']),
          url: z.string().trim().min(1).max(1200),
          mimeType: z.string().trim().max(120).optional(),
          sizeBytes: z.coerce.number().int().min(1).optional(),
        }),
      )
      .max(6)
      .default([]),
  })
  .refine(
    (d) => d.format === 'TEXT' || d.attachments.length > 0,
    { message: 'Media posts require at least one image or video attachment', path: ['attachments'] },
  );

export const createPostCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(1000),
});

export const listPostsQuerySchema = z.object({
  tab: z.enum(['for_you', 'following', 'trending']).default('for_you'),
  format: z.enum(FEED_POST_FORMATS).optional(),
  category: z.string().trim().max(80).optional(),
  authorId: z.string().regex(objectIdRegex).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const adminModeratePostOrJobSchema = z.object({
  action: z.enum(['REMOVE', 'RESTORE']),
  reason: z.string().trim().min(5, 'Moderation reason must be at least 5 characters').max(500),
});

export const discoverStage17QuerySchema = z.object({
  role: allRoleSchema.optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export const recommendationSectionQuerySchema = z.object({
  section: z.enum(RECOMMENDATION_SECTIONS),
  cursor: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export const recommendationDismissSchema = z.object({
  targetType: z.enum(RECOMMENDATION_DISMISS_TARGETS),
  targetId: z.string().regex(objectIdRegex, 'Valid targetId is required'),
});
