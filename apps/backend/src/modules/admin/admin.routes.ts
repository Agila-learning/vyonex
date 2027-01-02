import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@vyonex/shared-types';
import { ForbiddenError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { UserModel } from '../users/user.model';
import {
  adminAdjustPointsSchema,
  adminCampaignListQuerySchema,
  adminModerateCampaignSchema,
  adminModeratePostOrJobSchema,
  adminModerateSubmissionSchema,
  adminRemoveCommentSchema,
  adminProcessRefundSchema,
  adminProjectConfigSchema,
  adminProjectListQuerySchema,
  adminProjectCommissionQuerySchema,
  adminProjectRefundQuerySchema,
  adminRemoveProjectSchema,
  adminReviewMilestoneRefundSchema,
  adminResolveCampaignReportSchema,
  adminResolveCommissionSchema,
  adminReviewRedemptionSchema,
  adminSponsorshipConfigSchema,
  adminSubscriptionConfigSchema,
  adminSubscriptionsQuerySchema,
  adminSuspendCampaignPrivilegeSchema,
  adminSuspendPublishingSchema,
  adminSuspendTranslationPrivilegeSchema,
  adminToggleTranslationTrackSchema,
  adminTranslationJobsQuerySchema,
  adminResolveTranslationReportSchema,
  adminUpdateCommissionConfigSchema,
  adminUpdateEntitlementSchema,
  adminUpdateLanguagesSchema,
  adminUpdatePlanSchema,
  adminUpdateProviderConfigSchema,
  adminUpdateSubscriptionStatusSchema,
  adminVerifyBusinessSchema,
  adminVerifyEntitySchema,
  createBusinessCategorySchema,
  createCouponSchema,
  createOrUpdateCatalogRewardSchema,
  createReferralCampaignSchema,
  createScratchCampaignSchema,
  grantScratchCardSchema,
  moderateStorySchema,
  moderationApproveSchema,
  moderationRejectSchema,
  resolveLeadReportSchema,
  moderationRemoveSchema,
  reorderBusinessCategoriesSchema,
  resolveFraudCaseSchema,
  resolveMessageReportSchema,
  resolveReportSchema,
  reviewExperienceApplicationSchema,
  suspendMessagingSchema,
  updateBusinessCategorySchema,
  updateCatalogRewardSchema,
  updateCampaignPaymentSchema,
  updateIndiaLocationSchema,
  updatePlatformPoliciesSchema,
  updatePointRuleSchema,
  updateRewardLevelSchema,
  updateRewardPlatformConfigSchema,
  upsertPointRuleSchema,
} from '@vyonex/validation';
import { createAuthRateLimiter } from '../../common/middleware/rateLimiter';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { adminRegisterSchema, loginSchema } from '@vyonex/validation';
import { requirePermissions, requireSuperAdmin } from '../roles/role.middleware';
import { adminController } from './admin.controller';
import {
  adminAnalyticsQuerySchema,
  adminUpdateUserSchema,
  adminUsersQuerySchema,
  paginationQuerySchema,
  roleKeyParamSchema,
  updateRolePermissionsSchema,
  userIdParamSchema,
} from './admin.validation';
import {
  adminListRoleVerificationsQuerySchema,
  adminReviewRoleVerificationSchema,
} from '@vyonex/validation';
import { roleVerificationController } from '../roleVerifications/roleVerification.controller';

export const adminRouter = Router();
const authLimiter = createAuthRateLimiter();

// Separate administrative authentication endpoints
adminRouter.get('/auth/bootstrap-status', adminController.bootstrapStatus);

adminRouter.post(
  '/auth/register',
  authLimiter,
  validateRequest({ body: adminRegisterSchema }),
  adminController.register,
);

adminRouter.post(
  '/auth/login',
  authLimiter,
  validateRequest({ body: loginSchema }),
  adminController.login,
);

// All subsequent admin routes require ADMIN scope + SUPER_ADMIN role
adminRouter.use(authenticate, requireSuperAdmin);

// Enforce mandatory Super Admin TOTP MFA when ADMIN_MFA_REQUIRED=true (staging/production)
adminRouter.use(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const env = getEnv();
    if (!env.ADMIN_MFA_REQUIRED) {
      return next();
    }
    if (req.path === '/auth/mfa/setup' || req.path === '/auth/mfa/enable') {
      return next();
    }
    if (req.path === '/auth/mfa/disable') {
      return next(
        new ForbiddenError(
          'Super Admin TOTP MFA is mandatory in this environment and cannot be disabled',
          'MFA_MANDATORY',
        ),
      );
    }
    const adminUser = await UserModel.findById(req.auth!.userId)
      .select('adminMfaEnabled')
      .lean();
    if (!adminUser?.adminMfaEnabled) {
      return next(
        new ForbiddenError(
          'Super Admin TOTP MFA enrollment is required before accessing administrative operations',
          'MFA_ENROLLMENT_REQUIRED',
        ),
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
});

adminRouter.get(
  '/dashboard',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getDashboard,
);

adminRouter.get(
  '/analytics/overview',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ query: adminAnalyticsQuerySchema }),
  adminController.getVisualAnalyticsOverview,
);

adminRouter.get(
  '/users',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ query: adminUsersQuerySchema }),
  adminController.listUsers,
);

adminRouter.get(
  '/users/:userId',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ params: userIdParamSchema }),
  adminController.getUserById,
);

adminRouter.patch(
  '/users/:userId',
  requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE),
  validateRequest({ params: userIdParamSchema, body: adminUpdateUserSchema }),
  adminController.updateUser,
);

adminRouter.get(
  '/roles',
  requirePermissions(PERMISSIONS.ADMIN_ROLE_MANAGE),
  adminController.listRoles,
);

adminRouter.patch(
  '/roles/:roleKey/permissions',
  requirePermissions(PERMISSIONS.ADMIN_ROLE_MANAGE),
  validateRequest({ params: roleKeyParamSchema, body: updateRolePermissionsSchema }),
  adminController.updateRolePermissions,
);

adminRouter.get(
  '/audit-logs',
  requirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW),
  validateRequest({ query: paginationQuerySchema }),
  adminController.listAuditLogs,
);

const videoIdParam = z.object({
  videoId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID'),
});

const reportIdParam = z.object({
  reportId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid report ID'),
});

adminRouter.get(
  '/videos/pending',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listPendingVideos,
);

adminRouter.get(
  '/videos/analytics',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.getVideoAnalyticsOverview,
);

adminRouter.get(
  '/videos',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listVideos,
);

adminRouter.get(
  '/videos/:videoId/history',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: videoIdParam }),
  adminController.getVideoModerationHistory,
);

adminRouter.post(
  '/videos/:videoId/approve',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: videoIdParam, body: moderationApproveSchema }),
  adminController.approveVideo,
);

adminRouter.post(
  '/videos/:videoId/reject',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: videoIdParam, body: moderationRejectSchema }),
  adminController.rejectVideo,
);

adminRouter.post(
  '/videos/:videoId/remove',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: videoIdParam, body: moderationRemoveSchema }),
  adminController.removeVideo,
);

adminRouter.get(
  '/reports',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listReports,
);

adminRouter.patch(
  '/reports/:reportId/resolve',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: reportIdParam, body: resolveReportSchema }),
  adminController.resolveReport,
);

const commentIdParam = z.object({
  commentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid comment ID'),
});

adminRouter.post(
  '/comments/:commentId/remove',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: commentIdParam, body: adminRemoveCommentSchema }),
  adminController.removeComment,
);

const projectIdParam = z.object({
  projectId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID'),
});

adminRouter.get(
  '/projects/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getProjectAnalytics,
);

adminRouter.get(
  '/projects/reports',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  adminController.listProjectReports,
);

adminRouter.patch(
  '/projects/reports/:reportId/resolve',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: reportIdParam, body: resolveReportSchema }),
  adminController.resolveProjectReport,
);

adminRouter.get(
  '/projects/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getProjectConfig,
);

adminRouter.patch(
  '/projects/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminProjectConfigSchema }),
  adminController.updateProjectConfig,
);

adminRouter.get(
  '/projects',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ query: adminProjectListQuerySchema }),
  adminController.listProjects,
);

adminRouter.post(
  '/projects/:projectId/remove',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: projectIdParam, body: adminRemoveProjectSchema }),
  adminController.removeProject,
);

adminRouter.patch(
  '/users/:userId/project-privileges',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: userIdParamSchema, body: adminSuspendPublishingSchema }),
  adminController.setProjectPublishingPrivilege,
);

// --- Phase 4: Messaging Governance ---
adminRouter.get(
  '/messages/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getMessagingAnalytics,
);

adminRouter.get(
  '/messages/reports',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  adminController.listMessageReports,
);

adminRouter.get(
  '/messages/reports/:reportId/context',
  requirePermissions(PERMISSIONS.ADMIN_AUDIT_VIEW, PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ params: reportIdParam }),
  adminController.inspectReportedMessageContext,
);

adminRouter.patch(
  '/messages/reports/:reportId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: reportIdParam, body: resolveMessageReportSchema }),
  adminController.resolveMessageReport,
);

adminRouter.patch(
  '/users/:userId/messaging-privileges',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: userIdParamSchema, body: suspendMessagingSchema }),
  adminController.setMessagingPrivilege,
);

// --- Phase 5: Sponsorship & Influencer Marketplace Governance ---
const campaignIdParam = z.object({
  campaignId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid campaign ID'),
});
const paymentIdAdminParam = z.object({
  paymentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid payment ID'),
});
const commissionIdAdminParam = z.object({
  commissionId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid commission ID'),
});

adminRouter.get(
  '/sponsorships/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getSponsorshipAnalytics,
);

adminRouter.get(
  '/sponsorships/campaigns',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  validateRequest({ query: adminCampaignListQuerySchema }),
  adminController.listAdminCampaigns,
);

adminRouter.post(
  '/sponsorships/campaigns/:campaignId/moderate',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  validateRequest({ params: campaignIdParam, body: adminModerateCampaignSchema }),
  adminController.moderateCampaign,
);

adminRouter.get(
  '/sponsorships/creators',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  adminController.listAdminCreators,
);

adminRouter.patch(
  '/sponsorships/creators/:userId/verify',
  requirePermissions(PERMISSIONS.ADMIN_USER_VERIFY),
  validateRequest({ params: userIdParamSchema, body: adminVerifyEntitySchema }),
  adminController.verifyCreatorProfile,
);

adminRouter.get(
  '/sponsorships/brands',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  adminController.listAdminBrands,
);

adminRouter.patch(
  '/sponsorships/brands/:userId/verify',
  requirePermissions(PERMISSIONS.ADMIN_USER_VERIFY),
  validateRequest({ params: userIdParamSchema, body: adminVerifyEntitySchema }),
  adminController.verifyBrandProfile,
);

adminRouter.get(
  '/sponsorships/payments',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listAdminCampaignPayments,
);

adminRouter.patch(
  '/sponsorships/payments/:paymentId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: paymentIdAdminParam, body: updateCampaignPaymentSchema }),
  adminController.reconcileCampaignPayment,
);

adminRouter.get(
  '/sponsorships/commissions',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listAdminAffiliateCommissions,
);

adminRouter.patch(
  '/sponsorships/commissions/:commissionId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: commissionIdAdminParam, body: adminResolveCommissionSchema }),
  adminController.resolveAffiliateCommission,
);

adminRouter.get(
  '/sponsorships/reports',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  adminController.listAdminCampaignReports,
);

adminRouter.patch(
  '/sponsorships/reports/:reportId',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  validateRequest({ params: reportIdParam, body: adminResolveCampaignReportSchema }),
  adminController.resolveAdminCampaignReport,
);

const submissionIdAdminParam = z.object({
  submissionId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid submission ID'),
});

adminRouter.get(
  '/sponsorships/submissions',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  adminController.listAdminSubmissions,
);

adminRouter.patch(
  '/sponsorships/submissions/:submissionId/moderate',
  requirePermissions(PERMISSIONS.CAMPAIGN_MODERATE),
  validateRequest({ params: submissionIdAdminParam, body: adminModerateSubmissionSchema }),
  adminController.moderateCampaignSubmission,
);

adminRouter.patch(
  '/users/:userId/campaign-privileges',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: userIdParamSchema, body: adminSuspendCampaignPrivilegeSchema }),
  adminController.setCampaignPublishingPrivilege,
);

adminRouter.get(
  '/sponsorships/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getSponsorshipConfig,
);

adminRouter.patch(
  '/sponsorships/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminSponsorshipConfigSchema }),
  adminController.updateSponsorshipConfig,
);

// --- Phase 6A: Super Admin Subscription Management ---
const subIdAdminParam = z.object({
  subscriptionId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid subscription ID'),
});
const refundIdAdminParam = z.object({
  refundId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid refund ID'),
});
const planIdAdminParam = z.object({
  planId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid plan ID'),
});

adminRouter.get(
  '/subscriptions/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getSubscriptionAnalytics,
);

adminRouter.get(
  '/subscriptions/payments',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listAdminSubscriptionPayments,
);

adminRouter.get(
  '/subscriptions/mandates',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listAdminSubscriptionMandates,
);

adminRouter.get(
  '/subscriptions/refunds',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listAdminSubscriptionRefunds,
);

adminRouter.post(
  '/subscriptions/refunds/:refundId/process',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: refundIdAdminParam, body: adminProcessRefundSchema }),
  adminController.processAdminSubscriptionRefund,
);

adminRouter.get(
  '/subscriptions/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getSubscriptionConfig,
);

adminRouter.patch(
  '/subscriptions/config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminSubscriptionConfigSchema }),
  adminController.updateSubscriptionConfig,
);

adminRouter.get(
  '/subscriptions/plans',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listAdminSubscriptionPlans,
);

adminRouter.patch(
  '/subscriptions/plans/:planId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: planIdAdminParam, body: adminUpdatePlanSchema }),
  adminController.updateAdminSubscriptionPlan,
);

adminRouter.get(
  '/subscriptions/entitlements',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listAdminEntitlements,
);

adminRouter.patch(
  '/subscriptions/entitlements/:featureKey',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminUpdateEntitlementSchema }),
  adminController.updateAdminEntitlement,
);

adminRouter.get(
  '/subscriptions/reports',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.exportSubscriptionReport,
);

adminRouter.get(
  '/subscriptions',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ query: adminSubscriptionsQuerySchema }),
  adminController.listAdminSubscriptions,
);

adminRouter.get(
  '/subscriptions/:subscriptionId',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ params: subIdAdminParam }),
  adminController.getAdminSubscriptionDetail,
);

adminRouter.patch(
  '/subscriptions/:subscriptionId/status',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: subIdAdminParam, body: adminUpdateSubscriptionStatusSchema }),
  adminController.updateAdminSubscriptionStatus,
);

// --- Phase 6B: Super Admin Video Translation Governance ---
const trJobIdParam = z.object({ jobId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid job ID') });
const trIdParam = z.object({
  translationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid translation ID'),
});
const trReportIdParam = z.object({
  reportId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid report ID'),
});

adminRouter.get(
  '/video-translations/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getTranslationAnalytics,
);

adminRouter.get(
  '/video-translations/jobs',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ query: adminTranslationJobsQuerySchema }),
  adminController.listTranslationJobs,
);

adminRouter.get(
  '/video-translations/jobs/:jobId',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: trJobIdParam }),
  adminController.getTranslationJobDetail,
);

adminRouter.post(
  '/video-translations/jobs/:jobId/retry',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: trJobIdParam }),
  adminController.retryTranslationJob,
);

adminRouter.post(
  '/video-translations/jobs/:jobId/cancel',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: trJobIdParam }),
  adminController.cancelTranslationJob,
);

adminRouter.get(
  '/video-translations/providers',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getTranslationProviders,
);

adminRouter.patch(
  '/video-translations/providers',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminUpdateProviderConfigSchema }),
  adminController.updateTranslationProviders,
);

adminRouter.get(
  '/video-translations/languages',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getTranslationLanguages,
);

adminRouter.patch(
  '/video-translations/languages',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminUpdateLanguagesSchema }),
  adminController.updateTranslationLanguages,
);

adminRouter.get(
  '/video-translations/usage',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listTranslationUsage,
);

adminRouter.get(
  '/video-translations/reports',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listTranslationReports,
);

adminRouter.patch(
  '/video-translations/reports/:reportId',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: trReportIdParam, body: adminResolveTranslationReportSchema }),
  adminController.resolveTranslationReport,
);

adminRouter.patch(
  '/video-translations/tracks/:translationId',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: trIdParam, body: adminToggleTranslationTrackSchema }),
  adminController.toggleTranslationTrack,
);

adminRouter.patch(
  '/users/:userId/translation-privileges',
  requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND),
  validateRequest({ params: userIdParamSchema, body: adminSuspendTranslationPrivilegeSchema }),
  adminController.setUserTranslationPrivilege,
);

// --- Phase 6C: Super Admin Rewards & Loyalty Ecosystem ---
const rwIdParam = z.object({ rewardId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const rwLevelParam = z.object({ levelId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const rwRuleParam = z.object({ ruleId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const rwRedemptionParam = z.object({ redemptionId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const rwAppParam = z.object({ appId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const rwCaseParam = z.object({ caseId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });

adminRouter.get('/rewards/analytics', requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW), adminController.getRewardsAnalytics);
adminRouter.get('/rewards/levels', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listRewardLevels);
adminRouter.patch('/rewards/levels/:levelId', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ params: rwLevelParam, body: updateRewardLevelSchema }), adminController.updateRewardLevel);
adminRouter.get('/rewards/rules', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listRewardRules);
adminRouter.post('/rewards/rules', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: upsertPointRuleSchema }), adminController.createRewardRule);
adminRouter.patch('/rewards/rules/:ruleId', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ params: rwRuleParam, body: updatePointRuleSchema }), adminController.updateRewardRule);
adminRouter.get('/rewards/users', requirePermissions(PERMISSIONS.ADMIN_USER_READ), adminController.listRewardUsers);
adminRouter.get('/rewards/users/:userId', requirePermissions(PERMISSIONS.ADMIN_USER_READ), validateRequest({ params: userIdParamSchema }), adminController.getRewardUserDetail);
adminRouter.post('/rewards/users/:userId/adjust-points', requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE), validateRequest({ params: userIdParamSchema, body: adminAdjustPointsSchema }), adminController.adjustUserRewardPoints);
adminRouter.patch('/rewards/users/:userId/suspend', requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND), validateRequest({ params: userIdParamSchema, body: adminSuspendPublishingSchema }), adminController.setUserRewardPrivilege);
adminRouter.get('/rewards/transactions', requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW), adminController.listAdminRewardTransactions);
adminRouter.get('/rewards/catalog', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listAdminRewardCatalog);
adminRouter.post('/rewards/catalog', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: createOrUpdateCatalogRewardSchema }), adminController.createRewardCatalogItem);
adminRouter.patch('/rewards/catalog/:rewardId', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ params: rwIdParam, body: updateCatalogRewardSchema }), adminController.updateRewardCatalogItem);
adminRouter.get('/rewards/redemptions', requirePermissions(PERMISSIONS.ADMIN_USER_READ), adminController.listAdminRewardRedemptions);
adminRouter.post('/rewards/redemptions/:redemptionId/approve', requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE), validateRequest({ params: rwRedemptionParam, body: adminReviewRedemptionSchema }), adminController.approveRedemption);
adminRouter.post('/rewards/redemptions/:redemptionId/reject', requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE), validateRequest({ params: rwRedemptionParam, body: adminReviewRedemptionSchema }), adminController.rejectRedemption);
adminRouter.get('/rewards/coupons', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listAdminCoupons);
adminRouter.post('/rewards/coupons', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: createCouponSchema }), adminController.createAdminCoupon);
adminRouter.get('/rewards/referrals', requirePermissions(PERMISSIONS.ADMIN_USER_READ), adminController.listAdminReferrals);
adminRouter.get('/rewards/referral-campaigns', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listAdminReferralCampaigns);
adminRouter.post('/rewards/referral-campaigns', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: createReferralCampaignSchema }), adminController.createAdminReferralCampaign);
const scratchCampaignParam = z.object({ campaignId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid campaign ID') });
const scratchCampaignUpdateSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().min(5).max(500).optional(),
  isActive: z.boolean().optional(),
  endDate: z.string().datetime().nullable().optional(),
});
adminRouter.get('/rewards/scratch-campaigns', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.listScratchCampaigns);
adminRouter.post('/rewards/scratch-campaigns', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: createScratchCampaignSchema }), adminController.createScratchCampaign);
adminRouter.patch('/rewards/scratch-campaigns/:campaignId', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ params: scratchCampaignParam, body: scratchCampaignUpdateSchema }), adminController.updateScratchCampaign);
adminRouter.post('/rewards/scratch-cards/grant', requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE), validateRequest({ body: grantScratchCardSchema }), adminController.grantScratchCard);
adminRouter.get('/rewards/experience-applications', requirePermissions(PERMISSIONS.ADMIN_USER_READ), adminController.listAdminExperienceApplications);
adminRouter.patch('/rewards/experience-applications/:appId', requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE), validateRequest({ params: rwAppParam, body: reviewExperienceApplicationSchema }), adminController.reviewExperienceApplication);
adminRouter.get('/rewards/fraud-cases', requirePermissions(PERMISSIONS.ADMIN_USER_READ), adminController.listRewardFraudCases);
adminRouter.post('/rewards/fraud-cases/:caseId/resolve', requirePermissions(PERMISSIONS.ADMIN_USER_SUSPEND), validateRequest({ params: rwCaseParam, body: resolveFraudCaseSchema }), adminController.resolveRewardFraudCase);
adminRouter.get('/rewards/config', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), adminController.getRewardPlatformConfig);
adminRouter.patch('/rewards/config', requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE), validateRequest({ body: updateRewardPlatformConfigSchema }), adminController.updateRewardPlatformConfig);
adminRouter.get('/rewards/reports', requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW), adminController.exportRewardReport);
adminRouter.get('/rewards/reconcile', requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW), adminController.reconcileRewardsLedger);

// --- Phase 7: Super Admin MFA & Operational Health Monitoring ---
const mfaCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, '6-digit TOTP code required') });
adminRouter.post('/auth/mfa/setup', adminController.setupMfa);
adminRouter.post('/auth/mfa/enable', validateRequest({ body: mfaCodeSchema }), adminController.enableMfa);
adminRouter.post('/auth/mfa/disable', validateRequest({ body: mfaCodeSchema }), adminController.disableMfa);
adminRouter.get('/operations/health', requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW), adminController.getOperationsHealth);
adminRouter.post(
  '/operations/run-maintenance',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.runOperationsMaintenance,
);

// Phase 1: Business Categories, India Locations, Platform Policies & Business Verification
adminRouter.get(
  '/platform/business-categories',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listAdminBusinessCategories,
);
adminRouter.post(
  '/platform/business-categories',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: createBusinessCategorySchema }),
  adminController.createBusinessCategory,
);
adminRouter.patch(
  '/platform/business-categories/reorder',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: reorderBusinessCategoriesSchema }),
  adminController.reorderBusinessCategories,
);
adminRouter.patch(
  '/platform/business-categories/:categoryId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: updateBusinessCategorySchema }),
  adminController.updateBusinessCategory,
);
adminRouter.get(
  '/platform/india-locations',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listAdminIndiaLocations,
);
adminRouter.patch(
  '/platform/india-locations/:locationId',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: updateIndiaLocationSchema }),
  adminController.updateIndiaLocation,
);
adminRouter.get(
  '/platform/policies',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getAdminPlatformPolicies,
);
adminRouter.patch(
  '/platform/policies',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: updatePlatformPoliciesSchema }),
  adminController.updateAdminPlatformPolicies,
);
adminRouter.post(
  '/platform/businesses/:userId/verify',
  requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE),
  validateRequest({ params: userIdParamSchema, body: adminVerifyBusinessSchema }),
  adminController.verifyBusinessProfile,
);

// Phase 2: Project Commission Policy, Immutable Ledger, Payments, Agreements & Refunds
const projectRefundIdParamSchema = z.object({
  refundId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid refund ID'),
});

adminRouter.get(
  '/projects/commission-config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.getProjectCommissionConfig,
);
adminRouter.patch(
  '/projects/commission-config',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ body: adminUpdateCommissionConfigSchema }),
  adminController.updateProjectCommissionConfig,
);
adminRouter.get(
  '/projects/commission-ledger',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ query: adminProjectCommissionQuerySchema }),
  adminController.listAdminProjectCommissionLedger,
);
adminRouter.get(
  '/projects/payments',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ query: adminProjectCommissionQuerySchema }),
  adminController.listAdminProjectPayments,
);
adminRouter.get(
  '/projects/agreements',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ query: adminProjectCommissionQuerySchema }),
  adminController.listAdminProjectAgreements,
);
adminRouter.get(
  '/projects/refunds',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ query: adminProjectRefundQuerySchema }),
  adminController.listAdminProjectRefunds,
);
adminRouter.post(
  '/projects/refunds/:refundId/review',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: projectRefundIdParamSchema, body: adminReviewMilestoneRefundSchema }),
  adminController.reviewProjectRefund,
);

// Phase 3: Lead Management & Client Acquisition CRM Admin Routes
const adminLeadIdParamSchema = z.object({
  leadId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid lead ID'),
});
const adminLeadReportIdParamSchema = z.object({
  reportId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid lead report ID'),
});
const adminRevealContactSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(400),
});

adminRouter.get(
  '/leads/analytics',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.getLeadAnalytics,
);
adminRouter.get(
  '/leads/reports',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  adminController.listLeadReports,
);
adminRouter.patch(
  '/leads/reports/:reportId/resolve',
  requirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validateRequest({ params: adminLeadReportIdParamSchema, body: resolveLeadReportSchema }),
  adminController.resolveLeadReport,
);
adminRouter.get(
  '/leads',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  adminController.listAdminLeads,
);
adminRouter.get(
  '/leads/:leadId',
  requirePermissions(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  validateRequest({ params: adminLeadIdParamSchema }),
  adminController.getAdminLeadById,
);
adminRouter.post(
  '/leads/:leadId/reveal-contact',
  requirePermissions(PERMISSIONS.ADMIN_USER_UPDATE),
  validateRequest({ params: adminLeadIdParamSchema, body: adminRevealContactSchema }),
  adminController.revealAdminLeadContact,
);

// Stage 13 Phase D (NEW-05): Per-Role Professional Verification Governance
const adminVerificationIdParamSchema = z.object({
  verificationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid verification ID'),
});

adminRouter.get(
  '/role-verifications',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ query: adminListRoleVerificationsQuerySchema }),
  roleVerificationController.adminListVerifications,
);
adminRouter.get(
  '/role-verifications/:verificationId',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ params: adminVerificationIdParamSchema }),
  roleVerificationController.adminGetById,
);
adminRouter.post(
  '/role-verifications/:verificationId/review',
  requirePermissions(PERMISSIONS.ADMIN_USER_VERIFY),
  validateRequest({
    params: adminVerificationIdParamSchema,
    body: adminReviewRoleVerificationSchema,
  }),
  roleVerificationController.adminReview,
);
adminRouter.post(
  '/role-verifications/:verificationId/evidence-links',
  requirePermissions(PERMISSIONS.ADMIN_USER_READ),
  validateRequest({ params: adminVerificationIdParamSchema }),
  roleVerificationController.adminGetEvidenceLinks,
);

const adminStoryParamSchema = z.object({
  storyId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid story ID'),
});
adminRouter.get(
  '/stories',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listAdminStories,
);
adminRouter.patch(
  '/stories/:storyId/moderate',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: adminStoryParamSchema, body: moderateStorySchema }),
  adminController.moderateAdminStory,
);

const adminJobParamSchema = z.object({
  jobId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid job ID'),
});
adminRouter.get(
  '/jobs',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listAdminJobs,
);
adminRouter.patch(
  '/jobs/:jobId/moderate',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: adminJobParamSchema, body: adminModeratePostOrJobSchema }),
  adminController.moderateAdminJob,
);

const adminPostParamSchema = z.object({
  postId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid post ID'),
});
adminRouter.get(
  '/posts',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  adminController.listAdminPosts,
);
adminRouter.patch(
  '/posts/:postId/moderate',
  requirePermissions(PERMISSIONS.VIDEO_MODERATE),
  validateRequest({ params: adminPostParamSchema, body: adminModeratePostOrJobSchema }),
  adminController.moderateAdminPost,
);
