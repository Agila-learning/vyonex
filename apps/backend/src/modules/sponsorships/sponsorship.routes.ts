import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { PERMISSIONS } from '@vyonex/shared-types';
import {
  acceptNegotiationSchema,
  campaignDiscoveryQuerySchema,
  campaignLifecycleActionSchema,
  createAffiliateLinkSchema,
  createCampaignReportSchema,
  createCampaignSchema,
  createDeliverableSchema,
  createSubmissionSchema,
  creatorDiscoveryQuerySchema,
  creatorOfferDecisionSchema,
  disputeCommissionSchema,
  negotiationMessageSchema,
  postCollaborationUpdateSchema,
  requestCampaignRefundSchema,
  respondCampaignInvitationSchema,
  reviewSubmissionSchema,
  sendCampaignInvitationSchema,
  submitCampaignApplicationSchema,
  trackAffiliateConversionSchema,
  updateCampaignApplicationStatusSchema,
  updateCampaignPaymentSchema,
  updateCampaignSchema,
  updateCampaignWorkspaceTaskSchema,
  updateDeliverableSchema,
  upsertAffiliateProgramSchema,
  upsertBrandProfileSchema,
  upsertCreatorProfileSchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { requirePermissions } from '../roles/role.middleware';
import { requireEntitlement } from '../subscriptions/entitlement.middleware';
import { sponsorshipController } from './sponsorship.controller';

const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid MongoDB ID');
const idParam = z.object({ id: oid });
const appIdParam = z.object({ applicationId: oid });
const invIdParam = z.object({ invitationId: oid });
const negIdParam = z.object({ negotiationId: oid });
const collabIdParam = z.object({ collaborationId: oid });
const deliverableIdParam = z.object({ deliverableId: oid });
const submissionIdParam = z.object({ submissionId: oid });
const paymentIdParam = z.object({ paymentId: oid });
const commissionIdParam = z.object({ commissionId: oid });

const ALLOWED_MEDIA_MIME = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

const uploadSponsorshipMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MEDIA_MIME.has(file.mimetype)) {
      cb(
        new BadRequestError(
          'Unsupported file type. Upload MP4, MOV, WEBM, JPEG, PNG, WEBP, PDF, DOC, DOCX, or TXT.',
          'INVALID_SPONSORSHIP_FILE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const sponsorshipRouter = Router();

// Platform config & public referral click tracking
sponsorshipRouter.get('/config', sponsorshipController.getConfig);
sponsorshipRouter.get('/affiliate/r/:code', sponsorshipController.trackAffiliateRedirect);

// Creator & Brand Profiles
sponsorshipRouter.get('/creators/me', authenticate, sponsorshipController.getMyCreatorProfile);
sponsorshipRouter.put(
  '/creators/me',
  authenticate,
  validateRequest({ body: upsertCreatorProfileSchema }),
  sponsorshipController.upsertMyCreatorProfile,
);
sponsorshipRouter.get(
  '/creators',
  optionalAuthenticate,
  validateRequest({ query: creatorDiscoveryQuerySchema }),
  sponsorshipController.discoverCreators,
);
sponsorshipRouter.get(
  '/creators/:userIdOrUsername',
  optionalAuthenticate,
  sponsorshipController.getCreatorProfile,
);

sponsorshipRouter.get('/brands/me', authenticate, sponsorshipController.getMyBrandProfile);
sponsorshipRouter.put(
  '/brands/me',
  authenticate,
  validateRequest({ body: upsertBrandProfileSchema }),
  sponsorshipController.upsertMyBrandProfile,
);
sponsorshipRouter.get('/brands/:userId', optionalAuthenticate, sponsorshipController.getBrandProfile);

// Analytics Dashboards
sponsorshipRouter.get(
  '/analytics/creator',
  authenticate,
  requireEntitlement('CREATOR_PRO_ANALYTICS'),
  sponsorshipController.getCreatorAnalytics,
);
sponsorshipRouter.get(
  '/analytics/brand',
  authenticate,
  requireEntitlement('BRAND_CAMPAIGN_ANALYTICS'),
  sponsorshipController.getBrandAnalytics,
);

// Campaigns CRUD & Discovery
sponsorshipRouter.get(
  '/campaigns',
  optionalAuthenticate,
  validateRequest({ query: campaignDiscoveryQuerySchema }),
  sponsorshipController.discoverCampaigns,
);
sponsorshipRouter.get('/campaigns/mine', authenticate, sponsorshipController.listMyCampaigns);
sponsorshipRouter.post(
  '/campaigns',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ body: createCampaignSchema }),
  sponsorshipController.createCampaign,
);
sponsorshipRouter.post(
  '/campaigns/:id/attachments',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam }),
  uploadSponsorshipMedia.single('file'),
  sponsorshipController.uploadCampaignAttachment,
);
sponsorshipRouter.get(
  '/campaigns/:id/analytics',
  authenticate,
  requireEntitlement('BRAND_CAMPAIGN_ANALYTICS'),
  validateRequest({ params: idParam }),
  sponsorshipController.getCampaignAnalytics,
);
sponsorshipRouter.get(
  '/campaigns/:id',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  sponsorshipController.getCampaignById,
);
sponsorshipRouter.patch(
  '/campaigns/:id',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: updateCampaignSchema }),
  sponsorshipController.updateCampaign,
);
sponsorshipRouter.post(
  '/campaigns/:id/pause',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: campaignLifecycleActionSchema }),
  sponsorshipController.pauseCampaign,
);
sponsorshipRouter.post(
  '/campaigns/:id/resume',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: campaignLifecycleActionSchema }),
  sponsorshipController.resumeCampaign,
);
sponsorshipRouter.post(
  '/campaigns/:id/close',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: campaignLifecycleActionSchema }),
  sponsorshipController.closeCampaign,
);

// Applications & Invitations
sponsorshipRouter.get('/applications/mine', authenticate, sponsorshipController.listMyApplications);
sponsorshipRouter.post(
  '/campaigns/:id/applications',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_APPLY),
  validateRequest({ params: idParam, body: submitCampaignApplicationSchema }),
  sponsorshipController.submitApplication,
);
sponsorshipRouter.get(
  '/campaigns/:id/applications',
  authenticate,
  validateRequest({ params: idParam }),
  sponsorshipController.listCampaignApplications,
);
sponsorshipRouter.post(
  '/applications/:applicationId/withdraw',
  authenticate,
  validateRequest({ params: appIdParam }),
  sponsorshipController.withdrawApplication,
);
sponsorshipRouter.patch(
  '/applications/:applicationId/status',
  authenticate,
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: appIdParam, body: updateCampaignApplicationStatusSchema }),
  sponsorshipController.updateApplicationStatus,
);
sponsorshipRouter.post(
  '/applications/:applicationId/accept-offer',
  authenticate,
  validateRequest({ params: appIdParam, body: creatorOfferDecisionSchema }),
  sponsorshipController.respondToDirectOffer,
);

sponsorshipRouter.post(
  '/campaigns/:id/invitations',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: sendCampaignInvitationSchema }),
  sponsorshipController.sendInvitation,
);
sponsorshipRouter.get('/invitations/mine', authenticate, sponsorshipController.listMyInvitations);
sponsorshipRouter.post(
  '/invitations/:invitationId/respond',
  authenticate,
  validateRequest({ params: invIdParam, body: respondCampaignInvitationSchema }),
  sponsorshipController.respondInvitation,
);

// Negotiations & Agreements
sponsorshipRouter.get(
  '/applications/:applicationId/negotiation',
  authenticate,
  validateRequest({ params: appIdParam }),
  sponsorshipController.getOrStartNegotiation,
);
sponsorshipRouter.post(
  '/negotiations/:negotiationId/messages',
  authenticate,
  validateRequest({ params: negIdParam, body: negotiationMessageSchema }),
  sponsorshipController.postNegotiationRevision,
);
sponsorshipRouter.post(
  '/negotiations/:negotiationId/decision',
  authenticate,
  validateRequest({ params: negIdParam, body: acceptNegotiationSchema }),
  sponsorshipController.acceptNegotiationTerms,
);

// Collaboration Workspaces, Deliverables & Submissions
sponsorshipRouter.get(
  '/collaborations/mine',
  authenticate,
  sponsorshipController.listMyCollaborations,
);
sponsorshipRouter.get(
  '/collaborations/:collaborationId',
  authenticate,
  validateRequest({ params: collabIdParam }),
  sponsorshipController.getWorkspace,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/deliverables',
  authenticate,
  validateRequest({ params: collabIdParam, body: createDeliverableSchema }),
  sponsorshipController.createDeliverable,
);
sponsorshipRouter.patch(
  '/deliverables/:deliverableId',
  authenticate,
  validateRequest({ params: deliverableIdParam, body: updateDeliverableSchema }),
  sponsorshipController.updateDeliverable,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/media',
  authenticate,
  validateRequest({ params: collabIdParam }),
  uploadSponsorshipMedia.single('file'),
  sponsorshipController.uploadCollaborationMedia,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/submissions',
  authenticate,
  validateRequest({ params: collabIdParam, body: createSubmissionSchema }),
  sponsorshipController.submitContent,
);
sponsorshipRouter.patch(
  '/submissions/:submissionId/review',
  authenticate,
  validateRequest({ params: submissionIdParam, body: reviewSubmissionSchema }),
  sponsorshipController.reviewSubmission,
);
sponsorshipRouter.post(
  '/submissions/:submissionId/publish',
  authenticate,
  validateRequest({ params: submissionIdParam }),
  sponsorshipController.publishSubmissionToPlatform,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/chat',
  authenticate,
  validateRequest({ params: collabIdParam }),
  sponsorshipController.openCollaborationChat,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/tasks',
  authenticate,
  validateRequest({ params: collabIdParam, body: updateCampaignWorkspaceTaskSchema }),
  sponsorshipController.addOrToggleTask,
);
sponsorshipRouter.patch(
  '/collaborations/:collaborationId/tasks/:taskId',
  authenticate,
  validateRequest({
    params: z.object({ collaborationId: oid, taskId: oid }),
    body: updateCampaignWorkspaceTaskSchema,
  }),
  sponsorshipController.addOrToggleTask,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/updates',
  authenticate,
  validateRequest({ params: collabIdParam, body: postCollaborationUpdateSchema }),
  sponsorshipController.postCollaborationUpdate,
);
sponsorshipRouter.post(
  '/collaborations/:collaborationId/complete',
  authenticate,
  validateRequest({ params: collabIdParam }),
  sponsorshipController.completeCollaboration,
);

// Payments & Affiliate System
sponsorshipRouter.get('/payments/mine', authenticate, sponsorshipController.listMyPayments);
sponsorshipRouter.post(
  '/payments/:paymentId/refund-request',
  authenticate,
  validateRequest({ params: paymentIdParam, body: requestCampaignRefundSchema }),
  sponsorshipController.requestPaymentRefund,
);
sponsorshipRouter.patch(
  '/payments/:paymentId',
  authenticate,
  validateRequest({ params: paymentIdParam, body: updateCampaignPaymentSchema }),
  sponsorshipController.updatePaymentRecord,
);

sponsorshipRouter.put(
  '/campaigns/:id/affiliate-program',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_CREATE),
  requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT'),
  validateRequest({ params: idParam, body: upsertAffiliateProgramSchema }),
  sponsorshipController.upsertAffiliateProgram,
);
sponsorshipRouter.get(
  '/campaigns/:id/affiliate-program',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  sponsorshipController.getAffiliateProgram,
);
sponsorshipRouter.post(
  '/campaigns/:id/affiliate-links',
  authenticate,
  requirePermissions(PERMISSIONS.CAMPAIGN_APPLY),
  requireEntitlement('AFFILIATE_PRO_TOOLS'),
  validateRequest({ params: idParam, body: createAffiliateLinkSchema }),
  sponsorshipController.createAffiliateLink,
);
sponsorshipRouter.post(
  '/affiliate/conversions',
  authenticate,
  validateRequest({ body: trackAffiliateConversionSchema }),
  sponsorshipController.recordAffiliateConversion,
);
sponsorshipRouter.get(
  '/affiliate/mine',
  authenticate,
  sponsorshipController.getMyAffiliateDashboard,
);
sponsorshipRouter.post(
  '/affiliate/commissions/:commissionId/dispute',
  authenticate,
  validateRequest({ params: commissionIdParam, body: disputeCommissionSchema }),
  sponsorshipController.disputeCommission,
);

// Reports
sponsorshipRouter.post(
  '/reports',
  authenticate,
  validateRequest({ body: createCampaignReportSchema }),
  sponsorshipController.createReport,
);
