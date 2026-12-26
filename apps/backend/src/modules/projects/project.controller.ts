import { Request, Response } from 'express';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { BadRequestError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { projectService } from './services/project.service';
import { projectCommissionService } from './services/projectCommission.service';
import { projectPaymentService } from './services/projectPayment.service';
import { projectProposalService } from './services/projectProposal.service';
import { projectWorkspaceService } from './services/projectWorkspace.service';

export const projectController = {
  getConfig: asyncHandler(async (_req: Request, res: Response) => {
    const config = await projectService.getPublicConfig();
    return sendSuccess(res, config, 'Project marketplace configuration retrieved');
  }),

  discover: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as Parameters<typeof projectService.discoverProjects>[0];
    const result = await projectService.discoverProjects(q, req.auth?.userId);
    return sendSuccess(res, result, 'Projects retrieved');
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.createProject(req.auth!.userId, req.body);
    return sendSuccess(res, project, 'Project created successfully', 201);
  }),

  uploadAttachment: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Attachment file is required', 'NO_FILE_UPLOADED');
    }
    const attachment = await projectService.uploadAttachment(
      String(req.params.id),
      req.auth!.userId,
      req.file,
    );
    return sendSuccess(res, attachment, 'Attachment uploaded', 201);
  }),

  getMine: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await projectService.getMyProjects(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'My projects retrieved');
  }),

  getSaved: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await projectService.getSavedProjects(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Saved projects retrieved');
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = Boolean(
      req.auth?.scope === 'ADMIN' && req.auth?.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN),
    );
    const detail = await projectService.getProjectDetail(
      String(req.params.id),
      req.auth ? { userId: req.auth.userId, isAdmin } : undefined,
    );
    return sendSuccess(res, detail, 'Project details retrieved');
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const updated = await projectService.updateProject(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, updated, 'Project updated');
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const result = await projectService.deleteOrArchiveProject(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, result, result.deleted ? 'Project deleted' : 'Project archived');
  }),

  save: asyncHandler(async (req: Request, res: Response) => {
    const result = await projectService.saveProject(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Project saved');
  }),

  unsave: asyncHandler(async (req: Request, res: Response) => {
    const result = await projectService.unsaveProject(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Project removed from saved');
  }),

  report: asyncHandler(async (req: Request, res: Response) => {
    const report = await projectService.reportProject({
      projectId: String(req.params.id),
      reporterId: req.auth!.userId,
      reason: req.body.reason,
      details: req.body.details,
    });
    return sendSuccess(res, report, 'Project report submitted', 201);
  }),

  // --- Applications & Invitations ---
  submitApplication: asyncHandler(async (req: Request, res: Response) => {
    const app = await projectProposalService.submitApplication({
      projectId: String(req.params.id),
      applicantId: req.auth!.userId,
      ...req.body,
    });
    return sendSuccess(res, app, 'Proposal submitted successfully', 201);
  }),

  listProjectApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const isAdmin = Boolean(
      req.auth?.scope === 'ADMIN' && req.auth?.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN),
    );
    const result = await projectProposalService.listProjectApplications(
      String(req.params.id),
      req.auth!.userId,
      isAdmin,
      page,
      limit,
    );
    return sendSuccess(res, result, 'Project applications retrieved');
  }),

  listMyApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await projectProposalService.listMyApplications(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'My applications retrieved');
  }),

  updateMyApplication: asyncHandler(async (req: Request, res: Response) => {
    const updated = await projectProposalService.updateMyApplication(
      String(req.params.applicationId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, updated, 'Application updated');
  }),

  withdrawApplication: asyncHandler(async (req: Request, res: Response) => {
    const updated = await projectProposalService.withdrawApplication(
      String(req.params.applicationId),
      req.auth!.userId,
    );
    return sendSuccess(res, updated, 'Application withdrawn');
  }),

  updateApplicationStatus: asyncHandler(async (req: Request, res: Response) => {
    const updated = await projectProposalService.updateApplicationStatus({
      applicationId: String(req.params.applicationId),
      ownerId: req.auth!.userId,
      status: req.body.status,
      ownerNotes: req.body.ownerNotes,
      requestedInfoMessage: req.body.requestedInfoMessage,
      acceptCommissionAgreement: req.body.acceptCommissionAgreement,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return sendSuccess(res, updated, 'Application status updated');
  }),

  sendInvitation: asyncHandler(async (req: Request, res: Response) => {
    const invitation = await projectProposalService.sendInvitation({
      projectId: String(req.params.id),
      inviterId: req.auth!.userId,
      inviteeId: req.body.inviteeId,
      role: req.body.role,
      message: req.body.message,
    });
    return sendSuccess(res, invitation, 'Collaboration invitation sent', 201);
  }),

  listMyInvitations: asyncHandler(async (req: Request, res: Response) => {
    const list = await projectProposalService.listMyInvitations(req.auth!.userId);
    return sendSuccess(res, list, 'Invitations retrieved');
  }),

  respondInvitation: asyncHandler(async (req: Request, res: Response) => {
    const updated = await projectProposalService.respondInvitation(
      String(req.params.invitationId),
      req.auth!.userId,
      req.body.accept,
    );
    return sendSuccess(res, updated, 'Invitation response recorded');
  }),

  // --- Collaboration Workspace ---
  getWorkspace: asyncHandler(async (req: Request, res: Response) => {
    const workspace = await projectWorkspaceService.getWorkspace(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, workspace, 'Project workspace retrieved');
  }),

  listMembers: asyncHandler(async (req: Request, res: Response) => {
    const members = await projectWorkspaceService.listMembers(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, members, 'Project members retrieved');
  }),

  updateMemberPermissions: asyncHandler(async (req: Request, res: Response) => {
    const member = await projectWorkspaceService.updateMemberPermissions(
      String(req.params.id),
      req.auth!.userId,
      String(req.params.memberUserId),
      req.body,
    );
    return sendSuccess(res, member, 'Member permissions updated');
  }),

  createTask: asyncHandler(async (req: Request, res: Response) => {
    const task = await projectWorkspaceService.createTask(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, task, 'Task created', 201);
  }),

  updateTask: asyncHandler(async (req: Request, res: Response) => {
    const task = await projectWorkspaceService.updateTask(
      String(req.params.id),
      String(req.params.taskId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, task, 'Task updated');
  }),

  createMilestone: asyncHandler(async (req: Request, res: Response) => {
    const milestone = await projectWorkspaceService.createMilestone(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, milestone, 'Milestone created', 201);
  }),

  updateMilestone: asyncHandler(async (req: Request, res: Response) => {
    const milestone = await projectWorkspaceService.updateMilestone(
      String(req.params.id),
      String(req.params.milestoneId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, milestone, 'Milestone updated');
  }),

  postUpdate: asyncHandler(async (req: Request, res: Response) => {
    const update = await projectWorkspaceService.postUpdate(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, update, 'Project update posted', 201);
  }),

  // --- Phase 2 Commission Agreements & Verified Milestone Payments ---
  getCommissionDisclosure: asyncHandler(async (req: Request, res: Response) => {
    const disclosure = await projectCommissionService.getProjectCommissionDisclosure(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, disclosure, 'Project commission disclosure retrieved');
  }),

  acceptCommissionAgreement: asyncHandler(async (req: Request, res: Response) => {
    const agreement = await projectCommissionService.acceptCommissionAgreement({
      projectId: String(req.params.id),
      acceptingUserId: req.auth!.userId,
      applicationId: req.body.applicationId,
      participatingUserIds: req.body.participatingUserIds,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return sendSuccess(res, agreement, 'Project commission agreement accepted', 201);
  }),

  listCommissionAgreements: asyncHandler(async (req: Request, res: Response) => {
    const agreements = await projectCommissionService.listProjectAgreements(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, agreements, 'Project commission agreements retrieved');
  }),

  getFinancials: asyncHandler(async (req: Request, res: Response) => {
    const summary = await projectPaymentService.getProjectFinancialSummary(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, summary, 'Project financial summary retrieved');
  }),

  initiateMilestonePayment: asyncHandler(async (req: Request, res: Response) => {
    const result = await projectPaymentService.initiateMilestonePayment({
      projectId: String(req.params.id),
      milestoneId: String(req.params.milestoneId),
      payerUserId: req.auth!.userId,
      idempotencyKey: req.body.idempotencyKey,
    });
    return sendSuccess(res, result, 'Milestone payment initiated', 201);
  }),

  verifyMilestonePayment: asyncHandler(async (req: Request, res: Response) => {
    const result = await projectPaymentService.verifyMilestonePaymentCheckout({
      projectId: String(req.params.id),
      milestoneId: String(req.params.milestoneId),
      payerUserId: req.auth!.userId,
      paymentTransactionId: req.body.paymentTransactionId,
      razorpayOrderId: req.body.razorpayOrderId,
      razorpayPaymentId: req.body.razorpayPaymentId,
      razorpaySignature: req.body.razorpaySignature,
    });
    return sendSuccess(res, result, 'Milestone payment verified and commission ledger recorded');
  }),

  requestMilestoneRefund: asyncHandler(async (req: Request, res: Response) => {
    const refund = await projectPaymentService.requestRefund({
      projectId: String(req.params.id),
      milestoneId: String(req.params.milestoneId),
      requesterUserId: req.auth!.userId,
      paymentTransactionId: req.body.paymentTransactionId,
      refundAmountPaise: req.body.refundAmountPaise,
      reason: req.body.reason,
      idempotencyKey: req.body.idempotencyKey,
    });
    return sendSuccess(res, refund, 'Milestone refund request submitted', 201);
  }),
};
