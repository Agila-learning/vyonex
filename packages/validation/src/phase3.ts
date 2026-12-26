import { z } from 'zod';
import {
  APPLICATION_STATUSES,
  COMPENSATION_TYPES,
  EXPERIENCE_LEVELS,
  MILESTONE_STATUSES,
  PROJECT_PARTICIPATION_ROLES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  WORK_MODES,
} from '@vyonex/shared-types';
import { httpUrlSchema } from './url';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const projectAttachmentInputSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(160),
  url: httpUrlSchema('Attachment URL must use http:// or https://'),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.coerce.number().int().min(0),
  storageKey: z.string().optional(),
});

export const createProjectSchema = z.object({
  title: z.string().trim().min(4, 'Project title must be at least 4 characters').max(140),
  shortDescription: z
    .string()
    .trim()
    .min(10, 'Short description must be at least 10 characters')
    .max(280),
  detailedDescription: z
    .string()
    .trim()
    .min(20, 'Detailed description must be at least 20 characters')
    .max(5000),
  category: z.string().trim().min(2).max(80),
  industry: z.string().trim().max(80).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(50)).max(25).default([]),
  location: z
    .object({
      country: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      district: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      pinCode: z
        .string()
        .trim()
        .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code')
        .optional()
        .or(z.literal(''))
        .transform((v) => (v ? v : undefined)),
    })
    .default({}),
  workMode: z.enum(WORK_MODES).default('REMOTE'),
  budgetRange: z
    .object({
      min: z.coerce.number().min(0).optional(),
      max: z.coerce.number().min(0).optional(),
      currency: z.string().trim().min(3).max(6).default('INR'),
    })
    .default({ currency: 'INR' }),
  compensationType: z.enum(COMPENSATION_TYPES).default('FIXED_BUDGET'),
  expectedDuration: z.string().trim().min(2, 'Expected duration is required').max(80),
  collaboratorsNeeded: z.coerce.number().int().min(1).max(100).default(1),
  requiredRoles: z
    .array(z.enum(PROJECT_PARTICIPATION_ROLES))
    .min(1, 'Select at least one required participation role')
    .max(10),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).default('ANY'),
  startDate: z.string().datetime().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  applicationDeadline: z
    .string()
    .datetime()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  attachments: z.array(projectAttachmentInputSchema).max(10).default([]),
  visibility: z.enum(PROJECT_VISIBILITIES).default('PUBLIC'),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
  allowMultipleApplicationsPerUser: z.boolean().default(false),
  commissionRequiredForAcceptance: z.boolean().optional(),
});

export const updateProjectSchema = createProjectSchema.partial().extend({
  status: z
    .enum(['DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'ARCHIVED'])
    .optional(),
  progressPercent: z.coerce.number().min(0).max(100).optional(),
});

export const projectDiscoveryQuerySchema = z.object({
  section: z
    .enum([
      'all',
      'featured',
      'recent',
      'recommended',
      'trending',
      'nearby',
      'remote',
      'matching_skills',
      'seeking_partners',
      'seeking_freelancers',
      'seeking_investors',
    ])
    .default('all'),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional(),
  pinCode: z.string().trim().max(12).optional(),
  workMode: z.enum(WORK_MODES).optional(),
  compensationType: z.enum(COMPENSATION_TYPES).optional(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
  skill: z.string().trim().max(60).optional(),
  duration: z.string().trim().max(60).optional(),
  minBudget: z.coerce.number().min(0).optional(),
  maxBudget: z.coerce.number().min(0).optional(),
  status: z.enum(['PUBLISHED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  sort: z.enum(['recent', 'budget_high', 'applicants', 'deadline']).default('recent'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const submitApplicationSchema = z.object({
  appliedRole: z.enum(PROJECT_PARTICIPATION_ROLES),
  introduction: z.string().trim().min(15, 'Introduction must be at least 15 characters').max(2000),
  relevantExperience: z
    .string()
    .trim()
    .min(10, 'Explain your relevant experience (min 10 chars)')
    .max(3000),
  portfolioLinks: z
    .array(httpUrlSchema('Portfolio link must be a valid http:// or https:// URL'))
    .max(10)
    .default([]),
  attachments: z.array(projectAttachmentInputSchema).max(5).default([]),
  expectedCompensation: z.string().trim().max(120).optional(),
  availability: z.string().trim().min(2, 'Specify your availability').max(120),
});

export const updateApplicationSchema = submitApplicationSchema.partial();

export const updateApplicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  ownerNotes: z.string().trim().max(1000).optional(),
  requestedInfoMessage: z.string().trim().max(1000).optional(),
  acceptCommissionAgreement: z.boolean().optional(),
});

export const createInvitationSchema = z.object({
  inviteeId: z.string().regex(objectIdRegex, 'Valid invitee user ID is required'),
  role: z.enum(PROJECT_PARTICIPATION_ROLES),
  message: z.string().trim().max(1000).optional(),
});

export const respondInvitationSchema = z.object({
  accept: z.boolean(),
  acceptCommissionAgreement: z.boolean().optional(),
});

export const updateMemberPermissionsSchema = z.object({
  role: z.enum(PROJECT_PARTICIPATION_ROLES).optional(),
  canManageTasks: z.boolean().optional(),
  canManageMilestones: z.boolean().optional(),
  canInviteMembers: z.boolean().optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required').max(160),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  assignedToId: z
    .string()
    .regex(objectIdRegex, 'Invalid assignee ID')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  dueDate: z.string().datetime().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assignedToId: z.string().regex(objectIdRegex).nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(2, 'Milestone title is required').max(160),
  description: z.string().trim().max(2000).optional(),
  amount: z.coerce.number().min(0).default(0),
  currency: z.string().trim().min(3).max(6).default('INR'),
  dueDate: z.string().datetime().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  assignedMemberId: z
    .string()
    .regex(objectIdRegex, 'Invalid assigned member ID')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  deliverables: z.string().trim().max(2000).optional(),
});

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  amount: z.coerce.number().min(0).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  assignedMemberId: z.string().regex(objectIdRegex).nullable().optional(),
  deliverables: z.string().trim().max(2000).optional(),
  submissionNotes: z.string().trim().max(2000).optional(),
  status: z.enum(MILESTONE_STATUSES).optional(),
  approvalNotes: z.string().trim().max(1000).optional(),
  paymentProvider: z.enum(['NONE', 'MANUAL_RECORD', 'RAZORPAY']).optional(),
  paymentTrackingStatus: z
    .enum([
      'NOT_APPLICABLE',
      'PENDING_CONFIRMATION',
      'CONFIRMED_EXTERNALLY',
      'PROCESSING',
      'VERIFIED',
      'FAILED',
      'REFUND_PENDING',
      'PARTIALLY_REFUNDED',
      'REFUNDED',
      'REVERSED',
    ])
    .optional(),
  externalPaymentRef: z.string().trim().max(120).optional(),
});

export const createProjectUpdateSchema = z.object({
  title: z.string().trim().min(2, 'Update title is required').max(160),
  content: z.string().trim().min(5, 'Update content is required').max(3000),
  attachments: z.array(projectAttachmentInputSchema).max(5).default([]),
});

export const createProjectReportSchema = z.object({
  reason: z.string().trim().min(3, 'Reason is required').max(150),
  details: z.string().trim().max(1000).optional(),
});

export const adminRemoveProjectSchema = z.object({
  reason: z.string().trim().min(5, 'Removal reason is required').max(500),
});

export const adminProjectListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
});

export const adminProjectConfigSchema = z.object({
  categories: z.array(z.string().trim().min(2).max(80)).min(1).max(40).optional(),
  maxAttachmentsPerProject: z.coerce.number().int().min(1).max(25).optional(),
  maxAttachmentSizeMb: z.coerce.number().int().min(1).max(100).optional(),
  requireVerifiedToPublish: z.boolean().optional(),
});

export const adminSuspendPublishingSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().max(400).optional(),
});
