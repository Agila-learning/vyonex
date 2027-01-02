import { z } from 'zod';
import {
  ACCOUNT_ROLES,
  ROLE_VERIFICATION_EVIDENCE_TYPES,
  ROLE_VERIFICATION_STATUSES,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { allRoleSchema, userAssignableRoleSchema } from './roles';
import { optionalHttpUrlSchema } from './url';

export { allRoleSchema, userAssignableRoleSchema } from './roles';
export {
  isSafeHttpUrl,
  normalizeHttpUrlString,
  httpUrlSchema,
  optionalHttpUrlSchema,
  normalizedOptionalHttpUrlSchema,
} from './url';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const phoneNumberSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{6,14}$/, 'Enter a valid international phone number (e.g., +919876543210)');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: passwordSchema,
  phoneNumber: phoneNumberSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  preferredLanguage: z.string().trim().min(2).max(40).default('English'),
  referralCode: z.string().trim().max(32).optional(),
  sendEmailOtp: z.boolean().optional(),
  roles: z
    .array(userAssignableRoleSchema)
    .min(1, 'Select at least one business role')
    .max(USER_ASSIGNABLE_ROLES.length)
    .default([ACCOUNT_ROLES.FREELANCER]),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  mfaCode: z.string().trim().regex(/^\d{6}$/, 'MFA code must be 6 digits').optional(),
});

export const adminRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid administrator email is required').toLowerCase(),
  password: passwordSchema,
  inviteCode: z
    .string()
    .trim()
    .max(128)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20, 'Refresh token is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20, 'Reset token is required'),
  newPassword: passwordSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(20, 'Verification token is required'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase().optional(),
});

export const requestEmailOtpSchema = z.object({
  purpose: z.enum(['EMAIL_VERIFICATION']).default('EMAIL_VERIFICATION'),
});

export const verifyEmailOtpSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit email verification OTP'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phoneNumber: phoneNumberSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  businessName: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(80).optional(),
  bio: z.string().trim().max(500).optional(),
  website: optionalHttpUrlSchema('Enter a valid URL starting with https:// or http://'),
  preferredLanguage: z.string().trim().min(2).max(40).optional(),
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
    .optional(),
  interests: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  skills: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export const switchRoleSchema = z.object({
  activeRole: allRoleSchema,
});

export const selfAssignRolesSchema = z.object({
  roles: z
    .array(userAssignableRoleSchema)
    .min(1, 'At least one business role is required')
    .max(USER_ASSIGNABLE_ROLES.length),
});

export const adminUpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION']).optional(),
    isVerified: z.boolean().optional(),
    roles: z.array(allRoleSchema).min(1).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.status !== undefined ||
      data.isVerified !== undefined ||
      data.roles !== undefined,
    {
      message: 'At least one editable field (fullName, status, isVerified, or roles) is required',
    },
  );

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AdminRegisterInput = z.infer<typeof adminRegisterSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type SwitchRoleInput = z.infer<typeof switchRoleSchema>;
export type SelfAssignRolesInput = z.infer<typeof selfAssignRolesSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const roleVerificationEvidenceRefSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    fileName: z.string().trim().max(180).optional(),
    mimeType: z.string().trim().max(120).optional(),
    sizeBytes: z.number().int().min(0).max(15 * 1024 * 1024).optional(),
    storageKey: z.string().trim().max(260).optional(),
    externalUrl: optionalHttpUrlSchema(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((ref) => Boolean(ref.storageKey || ref.externalUrl), {
    message: 'Each evidence item must provide an uploaded file reference or an external URL',
  });

export const submitRoleVerificationSchema = z.object({
  accountRole: userAssignableRoleSchema,
  evidenceType: z.enum(ROLE_VERIFICATION_EVIDENCE_TYPES),
  summary: z.string().trim().min(10, 'Provide a clear summary of your verification evidence (at least 10 characters)').max(1200),
  organizationOrHandle: z.string().trim().min(2).max(160).optional(),
  evidenceReferences: z.array(roleVerificationEvidenceRefSchema).max(6).default([]),
  submitForReview: z.boolean().default(true),
});

export const adminReviewRoleVerificationSchema = z
  .object({
    action: z.enum(['MARK_UNDER_REVIEW', 'APPROVE', 'REJECT', 'REQUEST_RESUBMISSION']),
    reason: z.string().trim().max(600).optional(),
  })
  .refine(
    (data) =>
      data.action === 'MARK_UNDER_REVIEW' ||
      data.action === 'APPROVE' ||
      Boolean(data.reason && data.reason.trim().length >= 5),
    {
      message: 'A clear reason (at least 5 characters) is required when rejecting or requesting resubmission',
    },
  );

export const adminListRoleVerificationsQuerySchema = paginationQuerySchema.extend({
  accountRole: userAssignableRoleSchema.optional(),
  status: z.enum(ROLE_VERIFICATION_STATUSES).optional(),
});

export type SubmitRoleVerificationInput = z.infer<typeof submitRoleVerificationSchema>;
export type AdminReviewRoleVerificationInput = z.infer<typeof adminReviewRoleVerificationSchema>;

export * from './phase1India';
export * from './phase2';
export * from './phase2Commission';
export * from './phase3';
export * from './phase4';
export * from './phase5';
export * from './phase6a';
export * from './phase6b';
export * from './phase6c';
export * from './stories';
export * from './phase3Crm';
export * from './stage17Networking';
