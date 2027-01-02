import { Request, Response } from 'express';
import {
  AccountRole,
  AccountStatus,
  CampaignStatus,
  CommissionStatus,
  ContentReportStatus,
  ExperienceAppStatus,
  FeedPostStatus,
  FraudCaseStatus,
  JobStatus,
  LeadSource,
  LeadStatus,
  PermissionKey,
  ProjectPaymentStatus,
  ProjectRefundStatus,
  ProjectStatus,
  RedemptionStatus,
  RewardLevelKey,
  StoryStatus,
  SubscriptionStatus,
  TranslationJobStatus,
  VideoStatus,
} from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { runScheduledHousekeeping } from '../../common/workers/housekeeping.service';
import { WorkerHeartbeatModel } from '../../common/workers/workerCoordinator';
import { getDatabaseHealth } from '../../config/database';
import { getEnv } from '../../config/env';
import { monitoringService } from '../../config/monitoring';
import { analyticsService } from '../analytics/analytics.service';
import { authService } from '../auth/auth.service';
import { interactionService } from '../interactions/interaction.service';
import { messagingAdminService } from '../messaging/messagingAdmin.service';
import { platformService } from '../platform/platform.service';
import { projectAdminService } from '../projects/services/projectAdmin.service';
import { projectCommissionService } from '../projects/services/projectCommission.service';
import { projectPaymentService } from '../projects/services/projectPayment.service';
import { reportService } from '../reports/report.service';
import { rewardAdminService } from '../rewards/services/rewardAdmin.service';
import { rewardReconciliationService } from '../rewards/services/rewardReconciliation.service';
import { rewardScratchCardService } from '../rewards/services/rewardScratchCard.service';
import { rewardWalletService } from '../rewards/services/rewardWallet.service';
import { sponsorshipAdminService } from '../sponsorships/services/sponsorshipAdmin.service';
import { jobService } from '../jobs/job.service';
import { feedPostService } from '../posts/feedPost.service';
import { storyService } from '../stories/story.service';
import { entitlementService } from '../subscriptions/entitlement.service';
import { subscriptionService } from '../subscriptions/subscription.service';
import { subscriptionAdminService } from '../subscriptions/subscriptionAdmin.service';
import { VideoTranslationJobModel } from '../videoTranslations/models/translationConfigAndJobs.model';
import { translationAdminService } from '../videoTranslations/translationAdmin.service';
import { videoService } from '../videos/video.service';
import { adminService, AuditActor } from './admin.service';
import { adminAnalyticsService } from './adminAnalytics.service';
import { leadAdminService } from '../leads/services/leadAdmin.service';

function getActor(req: Request): AuditActor {
  return {
    userId: req.auth!.userId,
    email: req.auth!.email,
    ipAddress: req.ip,
  };
}

export const adminController = {
  bootstrapStatus: asyncHandler(async (_req: Request, res: Response) => {
    const status = await authService.getAdminBootstrapStatus();
    return sendSuccess(res, status, 'Admin bootstrap status retrieved');
  }),

  register: asyncHandler(async (req: Request, res: Response) => {
    const session = await authService.registerAdmin(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    await adminService.recordAuditLog({
      actor: {
        userId: session.user.id,
        email: session.user.email,
        ipAddress: req.ip,
      },
      action: 'ADMIN_REGISTER',
      targetType: 'AUTH',
      targetId: session.user.id,
    });

    return sendSuccess(res, session, 'Super Admin account created successfully', 201);
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const session = await authService.login(req.body, 'ADMIN', {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    await adminService.recordAuditLog({
      actor: {
        userId: session.user.id,
        email: session.user.email,
        ipAddress: req.ip,
      },
      action: 'ADMIN_LOGIN',
      targetType: 'AUTH',
      targetId: session.user.id,
    });

    return sendSuccess(res, session, 'Super Admin authenticated successfully');
  }),

  getDashboard: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await adminService.getDashboardSummary();
    return sendSuccess(res, summary, 'Admin dashboard summary retrieved');
  }),

  getVisualAnalyticsOverview: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      range?: 'today' | '7d' | '30d' | '90d' | 'custom';
      startDate?: string;
      endDate?: string;
    };
    const analytics = await adminAnalyticsService.getVisualAnalyticsOverview(query);
    return sendSuccess(res, analytics, 'Admin visual analytics overview retrieved');
  }),

  listUsers: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      role?: AccountRole;
      status?: AccountStatus;
    };
    const result = await adminService.listUsers(query);
    return sendSuccess(res, result, 'Users retrieved successfully');
  }),

  getUserById: asyncHandler(async (req: Request, res: Response) => {
    const user = await adminService.getUserById(String(req.params.userId));
    return sendSuccess(res, user, 'User details retrieved');
  }),

  updateUser: asyncHandler(async (req: Request, res: Response) => {
    const updated = await adminService.updateUser(
      getActor(req),
      String(req.params.userId),
      req.body,
    );
    return sendSuccess(res, updated, 'User updated successfully');
  }),

  listRoles: asyncHandler(async (_req: Request, res: Response) => {
    const roles = await adminService.listAllRoles();
    return sendSuccess(res, roles, 'All platform roles retrieved');
  }),

  updateRolePermissions: asyncHandler(async (req: Request, res: Response) => {
    const updated = await adminService.updateRolePermissions(
      getActor(req),
      req.params.roleKey as AccountRole,
      req.body.permissions as PermissionKey[],
    );
    return sendSuccess(res, updated, 'Role permissions updated');
  }),

  listAuditLogs: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as { page: number; limit: number };
    const logs = await adminService.listAuditLogs(query.page, query.limit);
    return sendSuccess(res, logs, 'Audit logs retrieved');
  }),

  listPendingVideos: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await videoService.listVideosForAdmin('PENDING_REVIEW', page, limit);
    return sendSuccess(res, result, 'Pending moderation videos retrieved');
  }),

  listVideos: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const status = req.query.status ? (String(req.query.status) as VideoStatus) : undefined;
    const result = await videoService.listVideosForAdmin(status, page, limit);
    return sendSuccess(res, result, 'Videos retrieved for moderation');
  }),

  getVideoModerationHistory: asyncHandler(async (req: Request, res: Response) => {
    const history = await videoService.getModerationHistory(String(req.params.videoId));
    return sendSuccess(res, history, 'Moderation history retrieved');
  }),

  approveVideo: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.approveVideo({
      videoId: String(req.params.videoId),
      adminId: req.auth!.userId,
      adminEmail: req.auth!.email,
      notes: req.body?.notes,
      publishImmediately: req.body?.publishImmediately,
    });
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_VIDEO_APPROVED',
      targetType: 'VIDEO',
      targetId: video.id,
      metadata: { status: video.status, notes: req.body?.notes },
    });
    return sendSuccess(res, video, 'Video approved successfully');
  }),

  rejectVideo: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.rejectVideo({
      videoId: String(req.params.videoId),
      adminId: req.auth!.userId,
      adminEmail: req.auth!.email,
      reason: req.body.reason,
      notes: req.body?.notes,
    });
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_VIDEO_REJECTED',
      targetType: 'VIDEO',
      targetId: video.id,
      metadata: { reason: req.body.reason },
    });
    return sendSuccess(res, video, 'Video rejected');
  }),

  removeVideo: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.removePublishedVideo({
      videoId: String(req.params.videoId),
      adminId: req.auth!.userId,
      adminEmail: req.auth!.email,
      reason: req.body.reason,
    });
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_VIDEO_REMOVED',
      targetType: 'VIDEO',
      targetId: video.id,
      metadata: { reason: req.body.reason },
    });
    return sendSuccess(res, video, 'Video removed from public visibility');
  }),

  getVideoAnalyticsOverview: asyncHandler(async (_req: Request, res: Response) => {
    const overview = await analyticsService.getPlatformAnalyticsOverview();
    return sendSuccess(res, overview, 'Platform video analytics overview retrieved');
  }),

  listReports: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const status = req.query.status ? (String(req.query.status) as ContentReportStatus) : undefined;
    const result = await reportService.listReports(status, page, limit);
    return sendSuccess(res, result, 'Content reports retrieved');
  }),

  resolveReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await reportService.resolveReport({
      reportId: String(req.params.reportId),
      adminId: req.auth!.userId,
      status: req.body.status,
      resolutionNotes: req.body?.resolutionNotes,
    });
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_REPORT_RESOLVED',
      targetType: 'REPORT',
      targetId: report.id,
      metadata: {
        status: report.status,
        targetType: report.targetType,
        targetId: report.targetId,
        resolutionNotes: req.body?.resolutionNotes,
      },
    });
    return sendSuccess(res, report, 'Report resolved');
  }),

  removeComment: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.adminRemoveComment({
      commentId: String(req.params.commentId),
      actor: getActor(req),
      reason: req.body.reason,
      reportId: req.body?.reportId,
    });
    return sendSuccess(res, result, 'Reported comment removed by moderation');
  }),

  // --- Phase 3: Admin Project Marketplace Governance ---
  listProjects: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      category?: string;
      status?: ProjectStatus;
    };
    const result = await projectAdminService.listProjects(query);
    return sendSuccess(res, result, 'Projects retrieved for administration');
  }),

  getProjectAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await projectAdminService.getProjectAnalytics();
    return sendSuccess(res, summary, 'Project marketplace analytics retrieved');
  }),

  removeProject: asyncHandler(async (req: Request, res: Response) => {
    const removed = await projectAdminService.removeProject(
      getActor(req),
      String(req.params.projectId),
      req.body.reason,
    );
    return sendSuccess(res, removed, 'Project removed by moderation');
  }),

  listProjectReports: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const status = req.query.status ? (String(req.query.status) as ContentReportStatus) : undefined;
    const result = await projectAdminService.listReports(status, page, limit);
    return sendSuccess(res, result, 'Project reports retrieved');
  }),

  resolveProjectReport: asyncHandler(async (req: Request, res: Response) => {
    const resolved = await projectAdminService.resolveReport(
      getActor(req),
      String(req.params.reportId),
      req.body.status,
      req.body.resolutionNotes,
    );
    return sendSuccess(res, resolved, 'Project report resolved');
  }),

  getProjectConfig: asyncHandler(async (_req: Request, res: Response) => {
    const config = await projectAdminService.getConfig();
    return sendSuccess(res, config, 'Project platform settings retrieved');
  }),

  updateProjectConfig: asyncHandler(async (req: Request, res: Response) => {
    const config = await projectAdminService.updateConfig(getActor(req), req.body);
    return sendSuccess(res, config, 'Project platform settings updated');
  }),

  setProjectPublishingPrivilege: asyncHandler(async (req: Request, res: Response) => {
    const user = await projectAdminService.setProjectPublishingPrivilege(
      getActor(req),
      String(req.params.userId),
      req.body.suspended,
      req.body.reason,
    );
    return sendSuccess(res, user, 'User project publishing privilege updated');
  }),

  // --- Phase 4: Messaging Governance ---
  getMessagingAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await messagingAdminService.getAnalytics();
    return sendSuccess(res, summary, 'Messaging analytics retrieved');
  }),

  listMessageReports: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const status = req.query.status ? (String(req.query.status) as ContentReportStatus) : undefined;
    const result = await messagingAdminService.listReports(status, page, limit);
    return sendSuccess(res, result, 'Message reports retrieved');
  }),

  inspectReportedMessageContext: asyncHandler(async (req: Request, res: Response) => {
    const context = await messagingAdminService.inspectReportedContext(
      getActor(req),
      String(req.params.reportId),
      typeof req.query.reason === 'string' ? req.query.reason : undefined,
    );
    return sendSuccess(
      res,
      context,
      'Privileged reported message context retrieved and audit-logged',
    );
  }),

  resolveMessageReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await messagingAdminService.resolveReport(
      getActor(req),
      String(req.params.reportId),
      req.body.status,
      req.body.resolutionNotes,
    );
    return sendSuccess(res, report, 'Message report resolved');
  }),

  setMessagingPrivilege: asyncHandler(async (req: Request, res: Response) => {
    const user = await messagingAdminService.setMessagingPrivilege(
      getActor(req),
      String(req.params.userId),
      req.body.suspended,
      req.body.reason,
    );
    return sendSuccess(res, user, 'User messaging privilege updated');
  }),

  // --- Phase 5: Sponsorship & Influencer Marketplace Governance ---
  getSponsorshipAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await sponsorshipAdminService.getAnalytics();
    return sendSuccess(res, summary, 'Sponsorship marketplace analytics retrieved');
  }),

  listAdminCampaigns: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      status?: CampaignStatus;
      category?: string;
    };
    const result = await sponsorshipAdminService.listCampaigns(query);
    return sendSuccess(res, result, 'Sponsorship campaigns retrieved');
  }),

  moderateCampaign: asyncHandler(async (req: Request, res: Response) => {
    const updated = await sponsorshipAdminService.moderateCampaign(
      getActor(req),
      String(req.params.campaignId),
      req.body.action,
      req.body.reason,
    );
    return sendSuccess(res, updated, 'Campaign moderation action applied');
  }),

  listAdminCreators: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await sponsorshipAdminService.listCreatorsForAdmin(page, limit);
    return sendSuccess(res, result, 'Creator profiles retrieved');
  }),

  verifyCreatorProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipAdminService.verifyCreatorProfile(
      getActor(req),
      String(req.params.userId),
      req.body,
    );
    return sendSuccess(res, profile, 'Creator verification updated');
  }),

  listAdminBrands: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await sponsorshipAdminService.listBrandsForAdmin(page, limit);
    return sendSuccess(res, result, 'Brand profiles retrieved');
  }),

  verifyBrandProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipAdminService.verifyBrandProfile(
      getActor(req),
      String(req.params.userId),
      req.body,
    );
    return sendSuccess(res, profile, 'Brand verification updated');
  }),

  listAdminCampaignPayments: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await sponsorshipAdminService.listPaymentsForAdmin(page, limit);
    return sendSuccess(res, result, 'Campaign payment records retrieved');
  }),

  reconcileCampaignPayment: asyncHandler(async (req: Request, res: Response) => {
    const payment = await sponsorshipAdminService.reconcilePaymentAsAdmin(
      getActor(req),
      String(req.params.paymentId),
      req.body,
    );
    return sendSuccess(res, payment, 'Campaign payment reconciled');
  }),

  listAdminAffiliateCommissions: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await sponsorshipAdminService.listCommissionsForAdmin(page, limit);
    return sendSuccess(res, result, 'Affiliate commission records retrieved');
  }),

  resolveAffiliateCommission: asyncHandler(async (req: Request, res: Response) => {
    const commission = await sponsorshipAdminService.resolveCommission(
      getActor(req),
      String(req.params.commissionId),
      req.body.status as CommissionStatus,
      req.body.resolutionNotes,
    );
    return sendSuccess(res, commission, 'Affiliate commission resolved');
  }),

  listAdminCampaignReports: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? (String(req.query.status) as ContentReportStatus) : undefined;
    const result = await sponsorshipAdminService.listReports(status, page, limit);
    return sendSuccess(res, result, 'Sponsorship reports retrieved');
  }),

  resolveAdminCampaignReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await sponsorshipAdminService.resolveReport(
      getActor(req),
      String(req.params.reportId),
      req.body.status,
      req.body.resolutionNotes,
    );
    return sendSuccess(res, report, 'Sponsorship report resolved');
  }),

  listAdminSubmissions: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status
      ? (String(req.query.status) as 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REMOVED')
      : undefined;
    const result = await sponsorshipAdminService.listSubmissionsForAdmin(page, limit, status);
    return sendSuccess(res, result, 'Campaign submissions retrieved');
  }),

  moderateCampaignSubmission: asyncHandler(async (req: Request, res: Response) => {
    const submission = await sponsorshipAdminService.moderateSubmission(
      getActor(req),
      String(req.params.submissionId),
      req.body,
    );
    return sendSuccess(res, submission, 'Campaign submission moderated');
  }),

  setCampaignPublishingPrivilege: asyncHandler(async (req: Request, res: Response) => {
    const user = await sponsorshipAdminService.setCampaignPublishingPrivilege(
      getActor(req),
      String(req.params.userId),
      req.body.suspended,
      req.body.reason,
    );
    return sendSuccess(res, user, 'User campaign publishing privilege updated');
  }),

  getSponsorshipConfig: asyncHandler(async (_req: Request, res: Response) => {
    const config = await sponsorshipAdminService.getConfig();
    return sendSuccess(res, config, 'Sponsorship platform settings retrieved');
  }),

  updateSponsorshipConfig: asyncHandler(async (req: Request, res: Response) => {
    const config = await sponsorshipAdminService.updateConfig(getActor(req), req.body);
    return sendSuccess(res, config, 'Sponsorship platform settings updated');
  }),

  // --- Phase 6A: Super Admin Subscription Management ---
  getSubscriptionAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await subscriptionAdminService.getAnalytics();
    return sendSuccess(res, summary, 'Subscription analytics retrieved');
  }),

  listAdminSubscriptions: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      status?: SubscriptionStatus;
    };
    const result = await subscriptionAdminService.listSubscriptions(query);
    return sendSuccess(res, result, 'Subscriptions retrieved');
  }),

  getAdminSubscriptionDetail: asyncHandler(async (req: Request, res: Response) => {
    const detail = await subscriptionAdminService.getSubscriptionDetail(
      String(req.params.subscriptionId),
    );
    return sendSuccess(res, detail, 'Subscription details retrieved');
  }),

  updateAdminSubscriptionStatus: asyncHandler(async (req: Request, res: Response) => {
    const updated = await subscriptionAdminService.updateSubscriptionStatus(
      getActor(req),
      String(req.params.subscriptionId),
      req.body.status,
      req.body.reason,
    );
    return sendSuccess(res, updated, 'Subscription status updated');
  }),

  listAdminSubscriptionPayments: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await subscriptionAdminService.listPayments(page, limit);
    return sendSuccess(res, result, 'Subscription payments retrieved');
  }),

  listAdminSubscriptionMandates: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await subscriptionAdminService.listMandates(page, limit);
    return sendSuccess(res, result, 'Subscription mandates retrieved');
  }),

  listAdminSubscriptionRefunds: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await subscriptionAdminService.listRefunds(page, limit);
    return sendSuccess(res, result, 'Subscription refunds retrieved');
  }),

  processAdminSubscriptionRefund: asyncHandler(async (req: Request, res: Response) => {
    const refund = await subscriptionAdminService.processRefund(
      getActor(req),
      String(req.params.refundId),
      req.body.action,
      req.body.adminNotes,
    );
    return sendSuccess(res, refund, 'Refund processed');
  }),

  getSubscriptionConfig: asyncHandler(async (_req: Request, res: Response) => {
    const cfg = await subscriptionAdminService.getConfig();
    return sendSuccess(res, cfg, 'Subscription billing config retrieved');
  }),

  updateSubscriptionConfig: asyncHandler(async (req: Request, res: Response) => {
    const cfg = await subscriptionAdminService.updateConfig(getActor(req), req.body);
    return sendSuccess(res, cfg, 'Subscription billing config updated');
  }),

  listAdminSubscriptionPlans: asyncHandler(async (_req: Request, res: Response) => {
    const plans = await subscriptionService.listPlans(true);
    return sendSuccess(res, plans, 'All subscription plans retrieved');
  }),

  updateAdminSubscriptionPlan: asyncHandler(async (req: Request, res: Response) => {
    const plan = await subscriptionAdminService.updatePlan(
      getActor(req),
      String(req.params.planId),
      req.body,
    );
    return sendSuccess(res, plan, 'Subscription plan updated');
  }),

  listAdminEntitlements: asyncHandler(async (_req: Request, res: Response) => {
    const rules = await entitlementService.listEntitlementRules();
    return sendSuccess(res, rules, 'Entitlement matrix retrieved');
  }),

  updateAdminEntitlement: asyncHandler(async (req: Request, res: Response) => {
    const rule = await subscriptionAdminService.updateEntitlementRule(
      getActor(req),
      String(req.params.featureKey),
      req.body,
    );
    return sendSuccess(res, rule, 'Entitlement rule updated');
  }),

  exportSubscriptionReport: asyncHandler(async (_req: Request, res: Response) => {
    const csv = await subscriptionAdminService.exportCsvReport();
    return sendSuccess(res, { csv }, 'Subscription CSV report generated');
  }),

  // --- Phase 6B: Super Admin Video Translation Governance ---
  getTranslationAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await translationAdminService.getAnalytics();
    return sendSuccess(res, summary, 'Translation analytics retrieved');
  }),

  listTranslationJobs: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      status?: TranslationJobStatus;
      videoId?: string;
      userId?: string;
    };
    const result = await translationAdminService.listJobs(query);
    return sendSuccess(res, result, 'Translation jobs retrieved');
  }),

  getTranslationJobDetail: asyncHandler(async (req: Request, res: Response) => {
    const job = await translationAdminService.getJobDetail(String(req.params.jobId));
    return sendSuccess(res, job, 'Translation job retrieved');
  }),

  retryTranslationJob: asyncHandler(async (req: Request, res: Response) => {
    const job = await translationAdminService.retryJob(String(req.params.jobId), getActor(req));
    return sendSuccess(res, job, 'Translation job retried');
  }),

  cancelTranslationJob: asyncHandler(async (req: Request, res: Response) => {
    const job = await translationAdminService.cancelJob(String(req.params.jobId), getActor(req));
    return sendSuccess(res, job, 'Translation job cancelled');
  }),

  getTranslationProviders: asyncHandler(async (_req: Request, res: Response) => {
    const cfg = await translationAdminService.getProviderConfig();
    return sendSuccess(res, cfg, 'Translation provider config retrieved');
  }),

  updateTranslationProviders: asyncHandler(async (req: Request, res: Response) => {
    const cfg = await translationAdminService.updateProviderConfig(req.body, getActor(req));
    return sendSuccess(res, cfg, 'Translation provider config updated');
  }),

  getTranslationLanguages: asyncHandler(async (_req: Request, res: Response) => {
    const langs = await translationAdminService.getLanguages();
    return sendSuccess(res, langs, 'Translation language configuration retrieved');
  }),

  updateTranslationLanguages: asyncHandler(async (req: Request, res: Response) => {
    const langs = await translationAdminService.updateLanguages(
      req.body.languages,
      getActor(req),
    );
    return sendSuccess(res, langs, 'Translation language configuration updated');
  }),

  listTranslationUsage: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await translationAdminService.listUsageHistory(page, limit);
    return sendSuccess(res, result, 'Translation usage history retrieved');
  }),

  listTranslationReports: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? String(req.query.status) : undefined;
    const result = await translationAdminService.listReports(status, page, limit);
    return sendSuccess(res, result, 'Translation reports retrieved');
  }),

  resolveTranslationReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await translationAdminService.resolveReport(
      String(req.params.reportId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, report, 'Translation report resolved');
  }),

  toggleTranslationTrack: asyncHandler(async (req: Request, res: Response) => {
    const track = await translationAdminService.toggleTrackDisabled(
      String(req.params.translationId),
      req.body.disabled,
      req.body.reason,
      getActor(req),
    );
    return sendSuccess(res, track, 'Translation track updated');
  }),

  setUserTranslationPrivilege: asyncHandler(async (req: Request, res: Response) => {
    const user = await translationAdminService.setUserTranslationPrivilege(
      String(req.params.userId),
      req.body.suspended,
      req.body.reason,
      getActor(req),
    );
    return sendSuccess(res, user, 'User translation privilege updated');
  }),

  // --- Phase 6C: Super Admin Rewards & Loyalty Ecosystem ---
  getRewardsAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await rewardAdminService.getAnalytics();
    return sendSuccess(res, summary, 'Rewards analytics retrieved');
  }),

  listRewardLevels: asyncHandler(async (_req: Request, res: Response) => {
    const levels = await rewardWalletService.listLevels();
    return sendSuccess(res, levels, 'Reward levels retrieved');
  }),

  updateRewardLevel: asyncHandler(async (req: Request, res: Response) => {
    const level = await rewardAdminService.updateLevel(
      String(req.params.levelId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, level, 'Reward level updated');
  }),

  listRewardRules: asyncHandler(async (_req: Request, res: Response) => {
    const rules = await rewardAdminService.listRules();
    return sendSuccess(res, rules, 'Reward point rules retrieved');
  }),

  createRewardRule: asyncHandler(async (req: Request, res: Response) => {
    const rule = await rewardAdminService.upsertRule(req.body, getActor(req));
    return sendSuccess(res, rule, 'Reward point rule created', 201);
  }),

  updateRewardRule: asyncHandler(async (req: Request, res: Response) => {
    const rule = await rewardAdminService.updateRule(
      String(req.params.ruleId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, rule, 'Reward point rule updated');
  }),

  listRewardUsers: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const level = req.query.level ? (String(req.query.level) as RewardLevelKey) : undefined;
    const result = await rewardAdminService.listUsers(page, limit, level);
    return sendSuccess(res, result, 'Reward wallets retrieved');
  }),

  getRewardUserDetail: asyncHandler(async (req: Request, res: Response) => {
    const detail = await rewardAdminService.getUserDetail(String(req.params.userId));
    return sendSuccess(res, detail, 'User reward detail retrieved');
  }),

  adjustUserRewardPoints: asyncHandler(async (req: Request, res: Response) => {
    const result = await rewardAdminService.adjustUserPoints(
      String(req.params.userId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, result, 'User reward points adjusted');
  }),

  listAdminRewardTransactions: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30) || 30));
    const result = await rewardAdminService.listAllTransactions(page, limit);
    return sendSuccess(res, result, 'Reward transactions retrieved');
  }),

  listAdminRewardCatalog: asyncHandler(async (_req: Request, res: Response) => {
    const items = await rewardAdminService.listCatalog();
    return sendSuccess(res, items, 'Admin reward catalog retrieved');
  }),

  createRewardCatalogItem: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.createCatalogItem(req.body, getActor(req));
    return sendSuccess(res, item, 'Catalog reward created', 201);
  }),

  updateRewardCatalogItem: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.updateCatalogItem(
      String(req.params.rewardId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Catalog reward updated');
  }),

  listAdminRewardRedemptions: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? (String(req.query.status) as RedemptionStatus) : undefined;
    const result = await rewardAdminService.listRedemptions(status, page, limit);
    return sendSuccess(res, result, 'Reward redemptions retrieved');
  }),

  approveRedemption: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.approveRedemption(
      String(req.params.redemptionId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Reward redemption approved & fulfilled');
  }),

  rejectRedemption: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.rejectRedemption(
      String(req.params.redemptionId),
      req.body.notes,
      getActor(req),
    );
    return sendSuccess(res, item, 'Reward redemption rejected & refunded');
  }),

  listAdminCoupons: asyncHandler(async (_req: Request, res: Response) => {
    const items = await rewardAdminService.listCoupons();
    return sendSuccess(res, items, 'Reward coupons retrieved');
  }),

  createAdminCoupon: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.createCoupon(req.body, getActor(req));
    return sendSuccess(res, item, 'Reward coupon created', 201);
  }),

  listAdminReferrals: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await rewardAdminService.listReferrals(page, limit);
    return sendSuccess(res, result, 'Referrals retrieved');
  }),

  listAdminReferralCampaigns: asyncHandler(async (_req: Request, res: Response) => {
    const items = await rewardAdminService.listReferralCampaigns();
    return sendSuccess(res, items, 'Referral campaigns retrieved');
  }),

  createAdminReferralCampaign: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.createReferralCampaign(req.body, getActor(req));
    return sendSuccess(res, item, 'Referral campaign created', 201);
  }),

  listAdminExperienceApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? (String(req.query.status) as ExperienceAppStatus) : undefined;
    const result = await rewardAdminService.listExperienceApplications(status, page, limit);
    return sendSuccess(res, result, 'Experience applications retrieved');
  }),

  reviewExperienceApplication: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.reviewExperienceApplication(
      String(req.params.appId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Experience application reviewed');
  }),

  listRewardFraudCases: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? (String(req.query.status) as FraudCaseStatus) : undefined;
    const result = await rewardAdminService.listFraudCases(status, page, limit);
    return sendSuccess(res, result, 'Reward fraud cases retrieved');
  }),

  resolveRewardFraudCase: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardAdminService.resolveFraudCase(
      String(req.params.caseId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Reward fraud case resolved');
  }),

  setUserRewardPrivilege: asyncHandler(async (req: Request, res: Response) => {
    const wallet = await rewardAdminService.setUserSuspended(
      String(req.params.userId),
      Boolean(req.body.suspended),
      req.body.reason,
      getActor(req),
    );
    return sendSuccess(res, wallet, 'User reward privilege updated');
  }),

  getRewardPlatformConfig: asyncHandler(async (_req: Request, res: Response) => {
    const cfg = await rewardAdminService.getConfig();
    return sendSuccess(res, cfg, 'Reward platform config retrieved');
  }),

  updateRewardPlatformConfig: asyncHandler(async (req: Request, res: Response) => {
    const cfg = await rewardAdminService.updateConfig(req.body, getActor(req));
    return sendSuccess(res, cfg, 'Reward platform config updated');
  }),

  exportRewardReport: asyncHandler(async (_req: Request, res: Response) => {
    const csv = await rewardAdminService.exportCsvReport();
    return sendSuccess(res, { csv }, 'Rewards CSV report generated');
  }),

  setupMfa: asyncHandler(async (req: Request, res: Response) => {
    const data = await authService.setupAdminMfa(req.auth!.userId);
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_MFA_SETUP_INITIATED',
      targetType: 'USER',
      targetId: req.auth!.userId,
    });
    return sendSuccess(res, data, 'Super Admin MFA setup secret generated');
  }),

  enableMfa: asyncHandler(async (req: Request, res: Response) => {
    const data = await authService.enableAdminMfa(req.auth!.userId, String(req.body?.code ?? ''));
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_MFA_ENABLED',
      targetType: 'USER',
      targetId: req.auth!.userId,
    });
    return sendSuccess(res, data, 'Super Admin MFA enabled');
  }),

  disableMfa: asyncHandler(async (req: Request, res: Response) => {
    const data = await authService.disableAdminMfa(req.auth!.userId, String(req.body?.code ?? ''));
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_MFA_DISABLED',
      targetType: 'USER',
      targetId: req.auth!.userId,
    });
    return sendSuccess(res, data, 'Super Admin MFA disabled');
  }),

  reconcileRewardsLedger: asyncHandler(async (req: Request, res: Response) => {
    const report = await rewardReconciliationService.reconcileAllWallets(1000);
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_REWARDS_LEDGER_RECONCILED',
      targetType: 'REWARD_LEDGER',
      metadata: {
        walletsChecked: report.walletsChecked,
        discrepanciesFound: report.discrepanciesFound,
      },
    });
    return sendSuccess(res, report, 'Rewards wallet vs ledger reconciliation completed');
  }),

  getOperationsHealth: asyncHandler(async (_req: Request, res: Response) => {
    const env = getEnv();
    const [workers, queuedTranslationJobs, failedTranslationJobs] = await Promise.all([
      WorkerHeartbeatModel.find().sort({ workerKey: 1 }).lean(),
      VideoTranslationJobModel.countDocuments({ status: 'QUEUED' }),
      VideoTranslationJobModel.countDocuments({ status: 'FAILED' }),
    ]);

    return sendSuccess(
      res,
      {
        environment: env.NODE_ENV,
        instanceId: env.INSTANCE_ID,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: {
          rss: Math.round(process.memoryUsage().rss / 1024 / 1024),
          heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        },
        database: getDatabaseHealth(),
        storage: {
          driver: env.STORAGE_PROVIDER,
          status: 'ok' as const,
        },
        monitoring: monitoringService.getSnapshot(),
        workers: workers.map((w) => ({
          workerKey: w.workerKey,
          instanceId: w.instanceId,
          status: w.status,
          lastHeartbeatAt: w.lastHeartbeatAt.toISOString(),
          processedCount: w.processedCount,
          failedCount: w.failedCount,
          lastErrorMessage: w.lastErrorMessage,
        })),
        queues: {
          translationQueued: queuedTranslationJobs,
          translationFailed: failedTranslationJobs,
        },
      },
      'Operational health snapshot retrieved',
    );
  }),

  runOperationsMaintenance: asyncHandler(async (req: Request, res: Response) => {
    const summary = await runScheduledHousekeeping();
    await adminService.recordAuditLog({
      actor: getActor(req),
      action: 'ADMIN_OPERATIONS_MAINTENANCE_RUN',
      targetType: 'SYSTEM_WORKERS',
      metadata: summary as unknown as Record<string, unknown>,
    });
    return sendSuccess(res, summary, 'Lease-guarded maintenance sweeps executed cleanly');
  }),

  // --- Phase 1 Business Platform: Categories, India Locations, Policies & Verification ---
  listAdminBusinessCategories: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query.q ? String(req.query.q) : undefined;
    const list = await platformService.listBusinessCategories({ q, includeInactive: true });
    return sendSuccess(res, list, 'Admin business categories retrieved');
  }),

  createBusinessCategory: asyncHandler(async (req: Request, res: Response) => {
    const created = await platformService.createBusinessCategory(getActor(req), req.body);
    return sendSuccess(res, created, 'Business category created', 201);
  }),

  updateBusinessCategory: asyncHandler(async (req: Request, res: Response) => {
    const updated = await platformService.updateBusinessCategory(
      getActor(req),
      String(req.params.categoryId),
      req.body,
    );
    return sendSuccess(res, updated, 'Business category updated');
  }),

  reorderBusinessCategories: asyncHandler(async (req: Request, res: Response) => {
    const list = await platformService.reorderBusinessCategories(
      getActor(req),
      req.body.orderedIds,
    );
    return sendSuccess(res, list, 'Business categories reordered');
  }),

  listAdminIndiaLocations: asyncHandler(async (req: Request, res: Response) => {
    const state = req.query.state ? String(req.query.state) : undefined;
    const list = await platformService.listIndiaLocations({ state, includeInactive: true });
    return sendSuccess(res, list, 'Admin India locations retrieved');
  }),

  updateIndiaLocation: asyncHandler(async (req: Request, res: Response) => {
    const updated = await platformService.updateIndiaLocation(
      getActor(req),
      String(req.params.locationId),
      req.body,
    );
    return sendSuccess(res, updated, 'India location updated');
  }),

  getAdminPlatformPolicies: asyncHandler(async (_req: Request, res: Response) => {
    const policies = await platformService.getPlatformPolicies();
    return sendSuccess(res, policies, 'Platform policies retrieved');
  }),

  updateAdminPlatformPolicies: asyncHandler(async (req: Request, res: Response) => {
    const updated = await platformService.updatePlatformPolicies(getActor(req), req.body);
    return sendSuccess(res, updated, 'Platform policies updated');
  }),

  verifyBusinessProfile: asyncHandler(async (req: Request, res: Response) => {
    const result = await platformService.verifyBusinessProfile(
      getActor(req),
      String(req.params.userId),
      req.body,
    );
    return sendSuccess(res, result, 'Business verification updated');
  }),

  // --- Phase 2 Project Commission, Payments & Refund Governance ---
  getProjectCommissionConfig: asyncHandler(async (_req: Request, res: Response) => {
    const cfg = await projectCommissionService.getAdminCommissionConfig();
    return sendSuccess(res, cfg, 'Project commission configuration retrieved');
  }),

  updateProjectCommissionConfig: asyncHandler(async (req: Request, res: Response) => {
    const cfg = await projectCommissionService.updateCommissionConfig(getActor(req), req.body);
    return sendSuccess(res, cfg, 'Project commission configuration updated');
  }),

  listAdminProjectCommissionLedger: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const projectId = req.query.projectId ? String(req.query.projectId) : undefined;
    const result = await projectPaymentService.listAdminLedger({ page, limit, projectId });
    return sendSuccess(res, result, 'Project commission ledger retrieved');
  }),

  listAdminProjectPayments: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const projectId = req.query.projectId ? String(req.query.projectId) : undefined;
    const status = req.query.status ? (String(req.query.status) as ProjectPaymentStatus) : undefined;
    const result = await projectPaymentService.listAdminPayments({ page, limit, projectId, status });
    return sendSuccess(res, result, 'Project payment transactions retrieved');
  }),

  listAdminProjectAgreements: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const projectId = req.query.projectId ? String(req.query.projectId) : undefined;
    const result = await projectCommissionService.listAdminAgreements({ page, limit, projectId });
    return sendSuccess(res, result, 'Project commission agreements retrieved');
  }),

  listAdminProjectRefunds: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const status = req.query.status ? (String(req.query.status) as ProjectRefundStatus) : undefined;
    const result = await projectPaymentService.listAdminRefunds({ page, limit, status });
    return sendSuccess(res, result, 'Project refund requests retrieved');
  }),

  reviewProjectRefund: asyncHandler(async (req: Request, res: Response) => {
    const refund = await projectPaymentService.adminReviewRefund(
      String(req.params.refundId),
      getActor(req),
      req.body,
    );
    return sendSuccess(res, refund, 'Project refund review recorded');
  }),

  // Phase 3: Lead Management & Client Acquisition CRM Admin Endpoints
  getLeadAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const summary = await leadAdminService.getPlatformLeadAnalytics();
    return sendSuccess(res, summary, 'Lead analytics summary retrieved');
  }),

  listAdminLeads: asyncHandler(async (req: Request, res: Response) => {
    const result = await leadAdminService.listAdminLeads({
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
      status: req.query.status ? (String(req.query.status) as LeadStatus) : undefined,
      source: req.query.source ? (String(req.query.source) as LeadSource) : undefined,
      state: req.query.state ? String(req.query.state) : undefined,
      q: req.query.q ? String(req.query.q) : undefined,
    });
    return sendSuccess(res, result, 'Admin lead summaries retrieved');
  }),

  getAdminLeadById: asyncHandler(async (req: Request, res: Response) => {
    const summary = await leadAdminService.getAdminLeadSummaryById(String(req.params.leadId));
    return sendSuccess(res, summary, 'Admin lead summary retrieved');
  }),

  revealAdminLeadContact: asyncHandler(async (req: Request, res: Response) => {
    const contact = await leadAdminService.revealCustomerContactWithAudit(
      String(req.params.leadId),
      getActor(req),
      String(req.body?.reason ?? ''),
    );
    return sendSuccess(res, contact, 'Customer contact revealed (audit-logged)');
  }),

  listLeadReports: asyncHandler(async (req: Request, res: Response) => {
    const result = await leadAdminService.listLeadReports({
      status: req.query.status ? String(req.query.status) : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 25,
    });
    return sendSuccess(res, result, 'Lead reports retrieved');
  }),

  resolveLeadReport: asyncHandler(async (req: Request, res: Response) => {
    const resolved = await leadAdminService.resolveLeadReport(
      String(req.params.reportId),
      getActor(req),
      req.body,
    );
    return sendSuccess(res, resolved, 'Lead report resolved');
  }),

  // Stage 16: Scratch Card Campaigns & Grants + Story Moderation
  listScratchCampaigns: asyncHandler(async (_req: Request, res: Response) => {
    const items = await rewardScratchCardService.adminListCampaigns();
    return sendSuccess(res, items, 'Scratch card campaigns retrieved');
  }),

  createScratchCampaign: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardScratchCardService.adminCreateCampaign(req.body, getActor(req));
    return sendSuccess(res, item, 'Scratch card campaign created', 201);
  }),

  updateScratchCampaign: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardScratchCardService.adminUpdateCampaign(
      String(req.params.campaignId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Scratch card campaign updated');
  }),

  grantScratchCard: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardScratchCardService.adminGrantCard(req.body, getActor(req));
    return sendSuccess(res, item, 'Scratch card granted', 201);
  }),

  listAdminStories: asyncHandler(async (req: Request, res: Response) => {
    const status = req.query.status ? (String(req.query.status) as StoryStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await storyService.adminListStories(status, page, limit, q);
    return sendSuccess(res, result, 'Stories retrieved');
  }),

  moderateAdminStory: asyncHandler(async (req: Request, res: Response) => {
    const item = await storyService.adminModerateStory(
      String(req.params.storyId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Story moderated');
  }),

  listAdminJobs: asyncHandler(async (req: Request, res: Response) => {
    const status = req.query.status ? (String(req.query.status) as JobStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await jobService.adminListJobs(status, page, limit, q);
    return sendSuccess(res, result, 'Job postings retrieved');
  }),

  moderateAdminJob: asyncHandler(async (req: Request, res: Response) => {
    const item = await jobService.adminModerateJob(
      String(req.params.jobId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Job posting moderated');
  }),

  listAdminPosts: asyncHandler(async (req: Request, res: Response) => {
    const status = req.query.status ? (String(req.query.status) as FeedPostStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await feedPostService.adminListPosts(status, page, limit, q);
    return sendSuccess(res, result, 'Feed posts retrieved');
  }),

  moderateAdminPost: asyncHandler(async (req: Request, res: Response) => {
    const item = await feedPostService.adminModeratePost(
      String(req.params.postId),
      req.body,
      getActor(req),
    );
    return sendSuccess(res, item, 'Feed post moderated');
  }),
};
