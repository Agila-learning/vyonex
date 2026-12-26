import { Request, Response } from 'express';
import {
  CampaignDiscoverySection,
  CampaignPaymentStatus,
} from '@vyonex/shared-types';
import { BadRequestError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { campaignService, getOrCreateSponsorshipConfig } from './services/campaign.service';
import { campaignApplicationService } from './services/campaignApplication.service';
import { campaignCollaborationService } from './services/campaignCollaboration.service';
import { campaignPaymentAffiliateService } from './services/campaignPaymentAffiliate.service';
import { sponsorshipProfileService } from './services/sponsorshipProfile.service';

export const sponsorshipController = {
  getConfig: asyncHandler(async (_req: Request, res: Response) => {
    const config = await getOrCreateSponsorshipConfig();
    return sendSuccess(res, config, 'Sponsorship marketplace configuration retrieved');
  }),

  // --- Creator & Brand Profiles ---
  upsertMyCreatorProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.upsertMyCreatorProfile(
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, profile, 'Creator profile saved');
  }),

  getMyCreatorProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.getCreatorProfileByUserId(req.auth!.userId);
    return sendSuccess(res, profile, 'Creator profile retrieved');
  }),

  getCreatorProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.getCreatorProfileByUserId(
      String(req.params.userIdOrUsername),
    );
    return sendSuccess(res, profile, 'Creator profile retrieved');
  }),

  discoverCreators: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      q?: string;
      category?: string;
      language?: string;
      location?: string;
      platform?: string;
      minFollowers?: number;
      verifiedOnly?: boolean;
      availability?: string;
      page: number;
      limit: number;
    };
    const result = await sponsorshipProfileService.discoverCreators(query);
    return sendSuccess(res, result, 'Creators discovered');
  }),

  upsertMyBrandProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.upsertMyBrandProfile(
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, profile, 'Brand profile saved');
  }),

  getMyBrandProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.getBrandProfileByUserId(req.auth!.userId);
    return sendSuccess(res, profile, 'Brand profile retrieved');
  }),

  getBrandProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await sponsorshipProfileService.getBrandProfileByUserId(
      String(req.params.userId),
    );
    return sendSuccess(res, profile, 'Brand profile retrieved');
  }),

  // --- Campaigns ---
  createCampaign: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.createCampaign(req.auth!.userId, req.body);
    return sendSuccess(res, campaign, 'Sponsorship campaign created', 201);
  }),

  uploadCampaignAttachment: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new BadRequestError('Attachment file is required', 'MISSING_FILE');
    const attachment = await campaignService.uploadCampaignAttachment(
      String(req.params.id),
      req.auth!.userId,
      req.file,
    );
    return sendSuccess(res, attachment, 'Campaign attachment uploaded', 201);
  }),

  updateCampaign: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.updateCampaign(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, campaign, 'Campaign updated');
  }),

  listMyCampaigns: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await campaignService.listMyCampaigns(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Brand campaigns retrieved');
  }),

  discoverCampaigns: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      section: CampaignDiscoverySection;
      q?: string;
      category?: string;
      industry?: string;
      location?: string;
      workMode?: string;
      platform?: string;
      creatorCategory?: string;
      language?: string;
      compensationType?: string;
      minBudget?: number;
      maxBudget?: number;
      status?: 'APPROVED' | 'ACTIVE' | 'COMPLETED';
      sort: 'recent' | 'budget_high' | 'deadline' | 'applicants';
      page: number;
      limit: number;
    };
    const result = await campaignService.discoverCampaigns(query, req.auth?.userId);
    return sendSuccess(res, result, 'Campaigns discovered');
  }),

  getCampaignById: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.getCampaignById(
      String(req.params.id),
      req.auth?.userId,
    );
    return sendSuccess(res, campaign, 'Campaign details retrieved');
  }),

  pauseCampaign: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.pauseCampaign(
      String(req.params.id),
      req.auth!.userId,
      req.body?.note,
    );
    return sendSuccess(res, campaign, 'Campaign paused');
  }),

  resumeCampaign: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.resumeCampaign(
      String(req.params.id),
      req.auth!.userId,
      req.body?.note,
    );
    return sendSuccess(res, campaign, 'Campaign resumed');
  }),

  closeCampaign: asyncHandler(async (req: Request, res: Response) => {
    const campaign = await campaignService.closeCampaign(
      String(req.params.id),
      req.auth!.userId,
      req.body?.note,
    );
    return sendSuccess(res, campaign, 'Campaign closed');
  }),

  getCampaignAnalytics: asyncHandler(async (req: Request, res: Response) => {
    const analytics = await campaignPaymentAffiliateService.getCampaignAnalytics(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, analytics, 'Campaign analytics retrieved');
  }),

  // --- Applications & Invitations ---
  submitApplication: asyncHandler(async (req: Request, res: Response) => {
    const app = await campaignApplicationService.submitApplication(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, app, 'Campaign application submitted', 201);
  }),

  listCampaignApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await campaignApplicationService.listCampaignApplications(
      String(req.params.id),
      req.auth!.userId,
      page,
      limit,
    );
    return sendSuccess(res, result, 'Campaign applicants retrieved');
  }),

  listMyApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await campaignApplicationService.listMyApplications(
      req.auth!.userId,
      page,
      limit,
    );
    return sendSuccess(res, result, 'My campaign applications retrieved');
  }),

  withdrawApplication: asyncHandler(async (req: Request, res: Response) => {
    const app = await campaignApplicationService.withdrawMyApplication(
      String(req.params.applicationId),
      req.auth!.userId,
    );
    return sendSuccess(res, app, 'Application withdrawn');
  }),

  updateApplicationStatus: asyncHandler(async (req: Request, res: Response) => {
    const app = await campaignApplicationService.updateApplicationStatus(
      String(req.params.applicationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, app, 'Application status updated');
  }),

  respondToDirectOffer: asyncHandler(async (req: Request, res: Response) => {
    const result = await campaignApplicationService.respondToDirectOffer(
      String(req.params.applicationId),
      req.auth!.userId,
      Boolean(req.body.accept),
      req.body.note,
    );
    return sendSuccess(res, result, 'Sponsorship offer decision recorded');
  }),

  sendInvitation: asyncHandler(async (req: Request, res: Response) => {
    const inv = await campaignApplicationService.sendInvitation(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, inv, 'Creator invitation sent', 201);
  }),

  listMyInvitations: asyncHandler(async (req: Request, res: Response) => {
    const list = await campaignApplicationService.listMyInvitations(req.auth!.userId);
    return sendSuccess(res, list, 'My campaign invitations retrieved');
  }),

  respondInvitation: asyncHandler(async (req: Request, res: Response) => {
    const result = await campaignApplicationService.respondInvitation(
      String(req.params.invitationId),
      req.auth!.userId,
      Boolean(req.body.accept),
    );
    return sendSuccess(res, result, 'Invitation response recorded');
  }),

  // --- Negotiations & Agreements ---
  getOrStartNegotiation: asyncHandler(async (req: Request, res: Response) => {
    const result = await campaignApplicationService.getOrStartNegotiation(
      String(req.params.applicationId),
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'Negotiation state retrieved');
  }),

  postNegotiationRevision: asyncHandler(async (req: Request, res: Response) => {
    const neg = await campaignApplicationService.postNegotiationRevision(
      String(req.params.negotiationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, neg, 'Negotiation revision recorded', 201);
  }),

  acceptNegotiationTerms: asyncHandler(async (req: Request, res: Response) => {
    const result = await campaignApplicationService.acceptOrDeclineNegotiationTerms(
      String(req.params.negotiationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, result, 'Negotiation decision recorded');
  }),

  // --- Collaborations, Deliverables & Content Submissions ---
  listMyCollaborations: asyncHandler(async (req: Request, res: Response) => {
    const items = await campaignCollaborationService.listMyCollaborations(req.auth!.userId);
    return sendSuccess(res, items, 'Campaign collaborations retrieved');
  }),

  getWorkspace: asyncHandler(async (req: Request, res: Response) => {
    const ws = await campaignCollaborationService.getWorkspace(
      String(req.params.collaborationId),
      req.auth!.userId,
    );
    return sendSuccess(res, ws, 'Campaign collaboration workspace retrieved');
  }),

  createDeliverable: asyncHandler(async (req: Request, res: Response) => {
    const d = await campaignCollaborationService.createDeliverable(
      String(req.params.collaborationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, d, 'Campaign deliverable created', 201);
  }),

  updateDeliverable: asyncHandler(async (req: Request, res: Response) => {
    const d = await campaignCollaborationService.updateDeliverable(
      String(req.params.deliverableId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, d, 'Campaign deliverable updated');
  }),

  uploadCollaborationMedia: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new BadRequestError('Media file is required', 'MISSING_FILE');
    const stored = await campaignCollaborationService.uploadCollaborationMedia(
      String(req.params.collaborationId),
      req.auth!.userId,
      req.file,
    );
    return sendSuccess(res, stored, 'Submission media uploaded', 201);
  }),

  submitContent: asyncHandler(async (req: Request, res: Response) => {
    const sub = await campaignCollaborationService.submitContent(
      String(req.params.collaborationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, sub, 'Campaign content submitted', 201);
  }),

  reviewSubmission: asyncHandler(async (req: Request, res: Response) => {
    const sub = await campaignCollaborationService.reviewSubmission(
      String(req.params.submissionId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, sub, 'Submission review recorded');
  }),

  publishSubmissionToPlatform: asyncHandler(async (req: Request, res: Response) => {
    const sub = await campaignCollaborationService.publishSubmissionToPlatform(
      String(req.params.submissionId),
      req.auth!.userId,
    );
    return sendSuccess(res, sub, 'Sponsored submission verified and marked published');
  }),

  openCollaborationChat: asyncHandler(async (req: Request, res: Response) => {
    const conv = await campaignCollaborationService.openCollaborationChat(
      String(req.params.collaborationId),
      req.auth!.userId,
    );
    return sendSuccess(res, conv, 'Campaign collaboration chat ready');
  }),

  addOrToggleTask: asyncHandler(async (req: Request, res: Response) => {
    const collab = await campaignCollaborationService.addTaskOrToggle(
      String(req.params.collaborationId),
      req.auth!.userId,
      {
        taskId: req.params.taskId ? String(req.params.taskId) : undefined,
        ...req.body,
      },
    );
    return sendSuccess(res, collab, 'Collaboration task updated');
  }),

  postCollaborationUpdate: asyncHandler(async (req: Request, res: Response) => {
    const collab = await campaignCollaborationService.postUpdate(
      String(req.params.collaborationId),
      req.auth!.userId,
      req.body.content,
    );
    return sendSuccess(res, collab, 'Collaboration update posted', 201);
  }),

  completeCollaboration: asyncHandler(async (req: Request, res: Response) => {
    const collab = await campaignCollaborationService.completeCollaboration(
      String(req.params.collaborationId),
      req.auth!.userId,
    );
    return sendSuccess(res, collab, 'Campaign collaboration marked completed');
  }),

  // --- Payments, Affiliate & Analytics ---
  listMyPayments: asyncHandler(async (req: Request, res: Response) => {
    const payments = await campaignPaymentAffiliateService.listMyPayments(req.auth!.userId);
    return sendSuccess(res, payments, 'Campaign payments retrieved');
  }),

  requestPaymentRefund: asyncHandler(async (req: Request, res: Response) => {
    const payment = await campaignPaymentAffiliateService.requestPaymentRefund(
      String(req.params.paymentId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, payment, 'Campaign refund request recorded');
  }),

  updatePaymentRecord: asyncHandler(async (req: Request, res: Response) => {
    const payment = await campaignPaymentAffiliateService.updatePaymentRecord(
      String(req.params.paymentId),
      req.auth!.userId,
      req.body as {
        status: CampaignPaymentStatus;
        paymentProvider?: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
        verificationSource?:
          | 'UNVERIFIED'
          | 'MANUAL_EXTERNAL_RECORD'
          | 'RAZORPAY_WEBHOOK'
          | 'ADMIN_RECONCILED';
        externalReference?: string;
        note: string;
        disputeReason?: string;
        refundReason?: string;
      },
      false,
    );
    return sendSuccess(res, payment, 'Campaign payment record updated');
  }),

  upsertAffiliateProgram: asyncHandler(async (req: Request, res: Response) => {
    const program = await campaignPaymentAffiliateService.upsertAffiliateProgram(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, program, 'Affiliate program saved');
  }),

  getAffiliateProgram: asyncHandler(async (req: Request, res: Response) => {
    const program = await campaignPaymentAffiliateService.getAffiliateProgramByCampaign(
      String(req.params.id),
    );
    return sendSuccess(res, program, 'Affiliate program retrieved');
  }),

  createAffiliateLink: asyncHandler(async (req: Request, res: Response) => {
    const link = await campaignPaymentAffiliateService.createOrGetCreatorAffiliateLink(
      String(req.params.id),
      req.auth!.userId,
      req.body.destinationUrl,
    );
    return sendSuccess(res, link, 'Affiliate referral link ready', 201);
  }),

  trackAffiliateRedirect: asyncHandler(async (req: Request, res: Response) => {
    const result = await campaignPaymentAffiliateService.trackReferralClick(
      String(req.params.code),
      req.ip || 'unknown',
      typeof req.headers.referer === 'string' ? req.headers.referer : undefined,
    );
    return sendSuccess(res, result, 'Referral click tracked');
  }),

  recordAffiliateConversion: asyncHandler(async (req: Request, res: Response) => {
    const commission = await campaignPaymentAffiliateService.recordAffiliateConversion(
      req.auth!.userId,
      req.body,
      false,
    );
    return sendSuccess(res, commission, 'Affiliate conversion and commission recorded', 201);
  }),

  disputeCommission: asyncHandler(async (req: Request, res: Response) => {
    const commission = await campaignPaymentAffiliateService.disputeCommission(
      String(req.params.commissionId),
      req.auth!.userId,
      req.body.reason,
    );
    return sendSuccess(res, commission, 'Commission dispute logged');
  }),

  getMyAffiliateDashboard: asyncHandler(async (req: Request, res: Response) => {
    const dashboard = await campaignPaymentAffiliateService.listMyAffiliateDashboard(
      req.auth!.userId,
    );
    return sendSuccess(res, dashboard, 'Affiliate dashboard retrieved');
  }),

  getCreatorAnalytics: asyncHandler(async (req: Request, res: Response) => {
    const summary = await campaignPaymentAffiliateService.getCreatorAnalytics(req.auth!.userId);
    return sendSuccess(res, summary, 'Creator analytics retrieved');
  }),

  getBrandAnalytics: asyncHandler(async (req: Request, res: Response) => {
    const summary = await campaignPaymentAffiliateService.getBrandAnalytics(req.auth!.userId);
    return sendSuccess(res, summary, 'Brand analytics retrieved');
  }),

  createReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await campaignCollaborationService.createReport(req.auth!.userId, req.body);
    return sendSuccess(res, report, 'Sponsorship report submitted', 201);
  }),
};
