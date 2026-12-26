import { Request, Response } from 'express';
import { LeadPriority, LeadSource, LeadStatus } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { leadService } from './services/lead.service';
import { leadAnalyticsService } from './services/leadAnalytics.service';

export const leadController = {
  // Public / customer endpoints (NEVER blocked by business CRM entitlement)
  submitEnquiry: asyncHandler(async (req: Request, res: Response) => {
    const enquiry = await leadService.submitEnquiry({
      payload: req.body,
      customerUserId: req.auth?.userId,
      submitterIp: req.ip,
    });
    return sendSuccess(res, enquiry, 'Enquiry submitted successfully', 201);
  }),

  getMyEnquiries: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const result = await leadService.listMySubmittedEnquiries(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Submitted enquiries retrieved');
  }),

  getEnquiryByReference: asyncHandler(async (req: Request, res: Response) => {
    const enquiry = await leadService.getEnquiryByReference({
      referenceNumber: String(req.params.ref),
      viewerUserId: req.auth?.userId,
      lookupToken:
        typeof req.query.token === 'string'
          ? req.query.token
          : req.header('x-enquiry-token') || undefined,
    });
    return sendSuccess(res, enquiry, 'Enquiry retrieved');
  }),

  // Business CRM endpoints (entitlement-gated by requireEntitlement('BUSINESS_LEAD_CRM'))
  listLeads: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, string | undefined>;
    const result = await leadService.listBusinessLeads(req.auth!.userId, {
      businessUserId: q.businessUserId,
      status: q.status as LeadStatus | undefined,
      source: q.source as LeadSource | undefined,
      priority: q.priority as LeadPriority | undefined,
      assignedTo: q.assignedTo,
      state: q.state,
      productOrService: q.productOrService,
      followUpOverdue: q.followUpOverdue === 'true',
      q: q.q,
      sort: (q.sort as 'recent' | 'priority' | 'follow_up' | 'value') ?? 'recent',
      page: q.page ? Number(q.page) : 1,
      limit: q.limit ? Number(q.limit) : 20,
    });
    return sendSuccess(res, result, 'Business leads retrieved');
  }),

  getLeadById: asyncHandler(async (req: Request, res: Response) => {
    const detail = await leadService.getLeadDetail(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, detail, 'Lead details retrieved');
  }),

  updateLead: asyncHandler(async (req: Request, res: Response) => {
    const lead = await leadService.updateLead(String(req.params.id), req.auth!.userId, req.body);
    return sendSuccess(res, lead, 'Lead updated');
  }),

  updateLeadStatus: asyncHandler(async (req: Request, res: Response) => {
    const lead = await leadService.updateLeadStatus(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, lead, 'Lead status updated');
  }),

  updateLeadPriority: asyncHandler(async (req: Request, res: Response) => {
    const lead = await leadService.updateLeadPriority(
      String(req.params.id),
      req.auth!.userId,
      req.body.priority,
    );
    return sendSuccess(res, lead, 'Lead priority updated');
  }),

  assignLead: asyncHandler(async (req: Request, res: Response) => {
    const lead = await leadService.assignLead(
      String(req.params.id),
      req.auth!.userId,
      req.body.assignedToUserId ?? null,
      req.body.note,
    );
    return sendSuccess(res, lead, 'Lead assignment updated');
  }),

  addActivity: asyncHandler(async (req: Request, res: Response) => {
    const activity = await leadService.addLeadActivity(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, activity, 'Follow-up activity logged', 201);
  }),

  updateFollowUp: asyncHandler(async (req: Request, res: Response) => {
    const activity = await leadService.updateFollowUp(
      String(req.params.id),
      String(req.params.activityId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, activity, 'Follow-up updated');
  }),

  convertLead: asyncHandler(async (req: Request, res: Response) => {
    const lead = await leadService.convertLead(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, lead, 'Lead marked as converted');
  }),

  openLeadChat: asyncHandler(async (req: Request, res: Response) => {
    const conversation = await leadService.openLeadChat(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, conversation, 'Lead conversation ready', 201);
  }),

  getAnalyticsOverview: asyncHandler(async (req: Request, res: Response) => {
    const period = (req.query.period as '7d' | '30d' | '90d' | 'all') || '30d';
    const businessUserId =
      typeof req.query.businessUserId === 'string' ? req.query.businessUserId : undefined;
    const overview = await leadAnalyticsService.getBusinessAnalytics(req.auth!.userId, {
      businessUserId,
      period,
    });
    return sendSuccess(res, overview, 'Lead analytics overview retrieved');
  }),

  getAnalyticsBySource: asyncHandler(async (req: Request, res: Response) => {
    const period = (req.query.period as '7d' | '30d' | '90d' | 'all') || '30d';
    const businessUserId =
      typeof req.query.businessUserId === 'string' ? req.query.businessUserId : undefined;
    const overview = await leadAnalyticsService.getBusinessAnalytics(req.auth!.userId, {
      businessUserId,
      period,
    });
    return sendSuccess(res, overview.bySource, 'Lead source analytics retrieved');
  }),

  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const settings = await leadService.getSettings(req.auth!.userId);
    return sendSuccess(res, settings, 'Enquiry settings retrieved');
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const settings = await leadService.updateSettings(req.auth!.userId, req.body);
    return sendSuccess(res, settings, 'Enquiry settings updated');
  }),

  listTeamMembers: asyncHandler(async (req: Request, res: Response) => {
    const members = await leadService.listTeamMembers(req.auth!.userId);
    return sendSuccess(res, members, 'Business CRM team retrieved');
  }),

  addTeamMember: asyncHandler(async (req: Request, res: Response) => {
    const member = await leadService.addTeamMember(req.auth!.userId, req.body);
    return sendSuccess(res, member, 'Team member added', 201);
  }),

  revokeTeamMember: asyncHandler(async (req: Request, res: Response) => {
    await leadService.revokeTeamMember(req.auth!.userId, String(req.params.memberUserId));
    return sendSuccess(res, { revoked: true }, 'Team member access revoked');
  }),

  reportLead: asyncHandler(async (req: Request, res: Response) => {
    const report = await leadService.reportLead(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, report, 'Lead reported for moderation review', 201);
  }),
};
