import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  addTeamMemberSchema,
  assignLeadSchema,
  completeLeadFollowUpSchema,
  convertLeadSchema,
  createEnquirySchema,
  createLeadActivitySchema,
  leadReportSchema,
  updateEnquirySettingsSchema,
  updateLeadPrioritySchema,
  updateLeadSchema,
  updateLeadStatusSchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { requireEntitlement } from '../subscriptions/entitlement.middleware';
import { leadController } from './lead.controller';

const objectIdParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid lead ID'),
});

const activityParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid lead ID'),
  activityId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid activity ID'),
});

const memberParam = z.object({
  memberUserId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid member user ID'),
});

export function createEnquirySpamRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: () => Number(process.env.RATE_LIMIT_ENQUIRY_MAX ?? 20),
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test' && !process.env.ENABLE_TEST_ENQUIRY_RATE_LIMIT,
    message: {
      success: false,
      code: 'ENQUIRY_RATE_LIMIT_EXCEEDED',
      message: 'Too many enquiries submitted recently. Please try again later.',
    },
  });
}

export const leadRouter = Router();
const enquiryLimiter = createEnquirySpamRateLimiter();

// ─── Public / Customer Enquiry Routes (NO CRM subscription gate!) ───
leadRouter.post(
  '/enquiries',
  enquiryLimiter,
  optionalAuthenticate,
  validateRequest({ body: createEnquirySchema }),
  leadController.submitEnquiry,
);

leadRouter.get(
  '/enquiries/mine',
  authenticate,
  leadController.getMyEnquiries,
);

leadRouter.get(
  '/enquiries/reference/:ref',
  enquiryLimiter,
  optionalAuthenticate,
  leadController.getEnquiryByReference,
);

// ─── Protected Business CRM Routes (Requires active membership / trial or SUPER_ADMIN) ───
leadRouter.use(authenticate, requireEntitlement('BUSINESS_LEAD_CRM'));

leadRouter.get('/analytics/overview', leadController.getAnalyticsOverview);
leadRouter.get('/analytics/sources', leadController.getAnalyticsBySource);

leadRouter.get('/settings', leadController.getSettings);
leadRouter.patch(
  '/settings',
  validateRequest({ body: updateEnquirySettingsSchema }),
  leadController.updateSettings,
);

leadRouter.get('/team', leadController.listTeamMembers);
leadRouter.post(
  '/team',
  validateRequest({ body: addTeamMemberSchema }),
  leadController.addTeamMember,
);
leadRouter.delete(
  '/team/:memberUserId',
  validateRequest({ params: memberParam }),
  leadController.revokeTeamMember,
);

leadRouter.get('/', leadController.listLeads);

leadRouter.get(
  '/:id',
  validateRequest({ params: objectIdParam }),
  leadController.getLeadById,
);

leadRouter.patch(
  '/:id',
  validateRequest({ params: objectIdParam, body: updateLeadSchema }),
  leadController.updateLead,
);

leadRouter.patch(
  '/:id/status',
  validateRequest({ params: objectIdParam, body: updateLeadStatusSchema }),
  leadController.updateLeadStatus,
);

leadRouter.patch(
  '/:id/priority',
  validateRequest({ params: objectIdParam, body: updateLeadPrioritySchema }),
  leadController.updateLeadPriority,
);

leadRouter.post(
  '/:id/assign',
  validateRequest({ params: objectIdParam, body: assignLeadSchema }),
  leadController.assignLead,
);

leadRouter.post(
  '/:id/activities',
  validateRequest({ params: objectIdParam, body: createLeadActivitySchema }),
  leadController.addActivity,
);

leadRouter.patch(
  '/:id/follow-ups/:activityId',
  validateRequest({ params: activityParam, body: completeLeadFollowUpSchema }),
  leadController.updateFollowUp,
);

leadRouter.post(
  '/:id/convert',
  validateRequest({ params: objectIdParam, body: convertLeadSchema }),
  leadController.convertLead,
);

leadRouter.post(
  '/:id/chat',
  validateRequest({ params: objectIdParam }),
  leadController.openLeadChat,
);

leadRouter.post(
  '/:id/report',
  validateRequest({ params: objectIdParam, body: leadReportSchema }),
  leadController.reportLead,
);
