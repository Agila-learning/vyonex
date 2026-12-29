import { z } from 'zod';
import { PERMISSIONS } from '@vyonex/shared-types';
import {
  adminUpdateUserSchema,
  allRoleSchema,
  paginationQuerySchema,
} from '@vyonex/validation';

export const adminUsersQuerySchema = paginationQuerySchema.extend({
  role: allRoleSchema.optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION']).optional(),
});

export const userIdParamSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid user ID format'),
});

export const roleKeyParamSchema = z.object({
  roleKey: allRoleSchema,
});

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(Object.values(PERMISSIONS) as [string, ...string[]])).min(1),
});

export const adminAnalyticsQuerySchema = z.object({
  range: z.enum(['today', '7d', '30d', '90d', 'custom']).default('30d'),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
});

export { adminUpdateUserSchema, paginationQuerySchema };
