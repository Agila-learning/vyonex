import { z } from 'zod';
import {
  LEAD_CONTACT_METHODS,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from '@vyonex/shared-types';
import { indianPinCodeSchema } from './phase1India';

const indianPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, ''))
  .refine(
    (v) => /^(?:\+?91)?[6-9]\d{9}$/.test(v),
    'Enter a valid 10-digit Indian mobile number (e.g., +919876543210 or 9876543210)',
  );

export const createEnquirySchema = z.object({
  businessUserId: z.string().trim().min(8, 'Valid business identifier is required'),
  source: z.enum(LEAD_SOURCES),
  sourceEntityId: z.string().trim().min(4).max(120).optional(),
  sourceLabel: z.string().trim().max(160).optional(),
  customerName: z.string().trim().min(2, 'Enter your full name').max(120),
  customerPhone: indianPhoneSchema,
  customerEmail: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(160)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  customerCompany: z.string().trim().max(160).optional(),
  location: z
    .object({
      country: z.string().trim().max(80).default('India'),
      state: z.string().trim().max(80).optional(),
      district: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      pinCode: indianPinCodeSchema
        .optional()
        .or(z.literal(''))
        .transform((v) => (v ? v : undefined)),
    })
    .default({ country: 'India' }),
  enquiryCategory: z.string().trim().max(100).optional(),
  productOrService: z.string().trim().max(160).optional(),
  budgetRange: z.string().trim().max(100).optional(),
  requirementDescription: z
    .string()
    .trim()
    .min(10, 'Describe your requirement in at least 10 characters')
    .max(3000),
  preferredContactMethod: z.enum(LEAD_CONTACT_METHODS).default('VYONEX_CHAT'),
  preferredContactTime: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const updateLeadSchema = z.object({
  enquiryTitle: z.string().trim().min(3).max(160).optional(),
  enquiryCategory: z.string().trim().max(100).optional(),
  productOrService: z.string().trim().max(160).optional(),
  budgetRange: z.string().trim().max(100).optional(),
  estimatedDealValuePaise: z.coerce.number().int().min(0).max(1_000_000_000_00).optional(),
  nextFollowUpAt: z.string().datetime().optional().or(z.null()),
  internalNotes: z.string().trim().max(4000).optional(),
  customerVisibleResponse: z.string().trim().max(2000).optional(),
  linkedProjectId: z.string().trim().max(80).optional(),
  linkedPaymentReference: z.string().trim().max(160).optional(),
});

export const updateLeadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  reason: z.string().trim().max(600).optional(),
  lostReason: z.string().trim().max(600).optional(),
  customerVisibleResponse: z.string().trim().max(2000).optional(),
  actualConvertedValuePaise: z.coerce.number().int().min(0).max(1_000_000_000_00).optional(),
});

export const updateLeadPrioritySchema = z.object({
  priority: z.enum(LEAD_PRIORITIES),
});

export const assignLeadSchema = z.object({
  assignedToUserId: z.string().trim().min(8).or(z.null()),
  note: z.string().trim().max(400).optional(),
});

export const createLeadActivitySchema = z.object({
  activityType: z.enum(LEAD_FOLLOW_UP_TYPES),
  description: z.string().trim().min(3, 'Activity description required').max(1200),
  outcome: z.string().trim().max(600).optional(),
  scheduledAt: z.string().datetime().optional(),
  isCompleted: z.boolean().default(false),
});

export const completeLeadFollowUpSchema = z.object({
  isCompleted: z.boolean(),
  outcome: z.string().trim().max(600).optional(),
  nextFollowUpAt: z.string().datetime().optional().or(z.null()),
});

export const convertLeadSchema = z.object({
  actualConvertedValuePaise: z.coerce
    .number()
    .int()
    .min(1, 'Converted deal value in paise is required (or explicit >= 1)')
    .max(1_000_000_000_00),
  customerVisibleResponse: z.string().trim().max(2000).optional(),
  linkedProjectId: z.string().trim().max(80).optional(),
  linkedPaymentReference: z.string().trim().max(160).optional(),
  note: z.string().trim().max(600).optional(),
});

export const updateEnquirySettingsSchema = z.object({
  enquiriesEnabled: z.boolean().optional(),
  allowVideoEnquiriesByDefault: z.boolean().optional(),
  duplicateWindowHours: z.coerce.number().int().min(1).max(720).optional(),
  maxEnquiriesPerSenderPerDay: z.coerce.number().int().min(1).max(50).optional(),
  responseWindowNote: z.string().trim().max(240).optional(),
  autoNotifyTeamOnNewLead: z.boolean().optional(),
});

export const addTeamMemberSchema = z.object({
  memberUserId: z.string().trim().min(8, 'Select a valid team member user').optional(),
  memberEmail: z.string().trim().email().optional(),
  memberRoleTitle: z.string().trim().max(80).optional(),
  canViewAllLeads: z.boolean().default(false),
  canEditAssignedLeads: z.boolean().default(true),
  canAssignLeads: z.boolean().default(false),
  canViewAnalytics: z.boolean().default(false),
});

export const leadReportSchema = z.object({
  reason: z.string().trim().min(3, 'Provide report reason').max(120),
  details: z.string().trim().max(1200).optional(),
});

export const resolveLeadReportSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ACTION_TAKEN']),
  resolutionNotes: z.string().trim().min(3).max(800),
  markLeadAsSpam: z.boolean().default(false),
});
