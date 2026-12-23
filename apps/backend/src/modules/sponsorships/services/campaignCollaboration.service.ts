import mongoose from 'mongoose';
import {
  CampaignAgreementItem,
  CampaignCollaborationItem,
  CampaignDeliverableItem,
  CampaignPaymentItem,
  CampaignReportItem,
  CampaignSubmissionItem,
  DeliverableStatus,
  SocialPlatform,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { getStorageAdapter } from '../../../common/storage/storage.factory';
import { notificationService } from '../../notifications/notification.service';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import { UserModel } from '../../users/user.model';
import { CampaignAgreementModel } from '../models/applicationNegotiation.model';
import { CampaignReportModel, SponsorshipCampaignModel } from '../models/campaign.model';
import {
  CampaignCollaborationDocument,
  CampaignCollaborationModel,
  CampaignDeliverableDocument,
  CampaignDeliverableModel,
  CampaignSubmissionDocument,
  CampaignSubmissionModel,
} from '../models/collaboration.model';
import { CampaignPaymentModel } from '../models/payment.model';
import { BrandProfileModel, CreatorProfileModel } from '../models/profiles.model';
import { toPaymentDTO } from './campaignPaymentAffiliate.service';

async function assertParticipant(collaborationId: string, userId: string) {
  const collab = await CampaignCollaborationModel.findById(collaborationId);
  if (!collab) throw new NotFoundError('Campaign collaboration not found', 'COLLABORATION_NOT_FOUND');

  const isBrand = collab.brandUserId.toString() === userId;
  const isCreator = collab.creatorUserId.toString() === userId;
  if (!isBrand && !isCreator) {
    throw new ForbiddenError(
      'You are not authorized to access this private campaign collaboration',
      'COLLABORATION_FORBIDDEN',
    );
  }
  return { collab, isBrand, isCreator };
}

async function hydrateCollaboration(
  doc: CampaignCollaborationDocument,
): Promise<CampaignCollaborationItem> {
  const [campaign, brandUser, brandProfile, creatorUser, creatorProfile] = await Promise.all([
    SponsorshipCampaignModel.findById(doc.campaignId).select('title').lean(),
    UserModel.findById(doc.brandUserId).select('fullName businessName').lean(),
    BrandProfileModel.findOne({ userId: doc.brandUserId }).select('companyName').lean(),
    UserModel.findById(doc.creatorUserId).select('fullName').lean(),
    CreatorProfileModel.findOne({ userId: doc.creatorUserId }).select('displayName').lean(),
  ]);

  return {
    id: doc._id.toString(),
    campaignId: doc.campaignId.toString(),
    campaignTitle: campaign?.title ?? 'Campaign',
    applicationId: doc.applicationId.toString(),
    agreementId: doc.agreementId.toString(),
    brandUserId: doc.brandUserId.toString(),
    brandName:
      brandProfile?.companyName ?? brandUser?.businessName ?? brandUser?.fullName ?? 'Brand',
    creatorUserId: doc.creatorUserId.toString(),
    creatorName: creatorProfile?.displayName ?? creatorUser?.fullName ?? 'Creator',
    agreedCompensation: doc.agreedCompensation,
    currency: doc.currency,
    status: doc.status,
    tasks: (doc.tasks ?? []).map((t) => ({
      id: t._id.toString(),
      title: t.title,
      assignedToUserId: t.assignedToUserId.toString(),
      dueDate: t.dueDate?.toISOString(),
      completed: Boolean(t.completed),
    })),
    updates: (doc.updates ?? []).map((u) => ({
      id: u._id.toString(),
      authorUserId: u.authorUserId.toString(),
      authorName: u.authorName,
      content: u.content,
      createdAt: u.createdAt.toISOString(),
    })),
    completedAt: doc.completedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toDeliverableDTO(doc: CampaignDeliverableDocument): CampaignDeliverableItem {
  return {
    id: doc._id.toString(),
    collaborationId: doc.collaborationId.toString(),
    campaignId: doc.campaignId.toString(),
    title: doc.title,
    description: doc.description,
    format: doc.format,
    platform: doc.platform,
    assignedToUserId: doc.assignedToUserId.toString(),
    dueDate: doc.dueDate?.toISOString(),
    status: doc.status,
    latestSubmissionId: doc.latestSubmissionId?.toString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toSubmissionDTO(doc: CampaignSubmissionDocument): CampaignSubmissionItem {
  return {
    id: doc._id.toString(),
    collaborationId: doc.collaborationId.toString(),
    campaignId: doc.campaignId.toString(),
    deliverableId: doc.deliverableId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    version: doc.version,
    submissionType: doc.submissionType,
    mediaUrl: doc.mediaUrl,
    caption: doc.caption,
    notes: doc.notes,
    reviewStatus: doc.reviewStatus,
    reviewFeedback: doc.reviewFeedback,
    reviewedByUserId: doc.reviewedByUserId?.toString(),
    reviewedAt: doc.reviewedAt?.toISOString(),
    adminFlagged: Boolean(doc.adminFlagged),
    createdAt: doc.createdAt.toISOString(),
  };
}

export const campaignCollaborationService = {
  async listMyCollaborations(userId: string): Promise<CampaignCollaborationItem[]> {
    const docs = await CampaignCollaborationModel.find({
      $or: [{ brandUserId: userId }, { creatorUserId: userId }],
    }).sort({ updatedAt: -1 });
    return Promise.all(docs.map(hydrateCollaboration));
  },

  async getWorkspace(
    collaborationId: string,
    userId: string,
  ): Promise<{
    collaboration: CampaignCollaborationItem;
    agreement: CampaignAgreementItem | null;
    deliverables: CampaignDeliverableItem[];
    submissions: CampaignSubmissionItem[];
    payment: CampaignPaymentItem | null;
    myRole: 'BRAND' | 'CREATOR';
  }> {
    const { collab, isBrand } = await assertParticipant(collaborationId, userId);

    const [agreementDoc, deliverableDocs, submissionDocs, paymentDoc, hydratedCollab] =
      await Promise.all([
        CampaignAgreementModel.findById(collab.agreementId),
        CampaignDeliverableModel.find({ collaborationId: collab._id }).sort({ createdAt: 1 }),
        CampaignSubmissionModel.find({ collaborationId: collab._id }).sort({ createdAt: -1 }),
        CampaignPaymentModel.findOne({ collaborationId: collab._id }),
        hydrateCollaboration(collab),
      ]);

    const agreement: CampaignAgreementItem | null = agreementDoc
      ? {
          id: agreementDoc._id.toString(),
          campaignId: agreementDoc.campaignId.toString(),
          negotiationId: agreementDoc.negotiationId.toString(),
          brandUserId: agreementDoc.brandUserId.toString(),
          brandCompanyName: agreementDoc.brandCompanyName,
          creatorUserId: agreementDoc.creatorUserId.toString(),
          creatorDisplayName: agreementDoc.creatorDisplayName,
          finalCompensation: agreementDoc.finalCompensation,
          currency: agreementDoc.currency,
          compensationType: agreementDoc.compensationType,
          deliverables: agreementDoc.deliverables ?? [],
          startDate: agreementDoc.startDate?.toISOString(),
          endDate: agreementDoc.endDate?.toISOString(),
          contentRequirements: agreementDoc.contentRequirements,
          approvalRequirements: agreementDoc.approvalRequirements,
          cancellationTerms: agreementDoc.cancellationTerms,
          disclaimerNote: agreementDoc.disclaimerNote,
          brandAcceptedAt: agreementDoc.brandAcceptedAt.toISOString(),
          creatorAcceptedAt: agreementDoc.creatorAcceptedAt.toISOString(),
          createdAt: agreementDoc.createdAt.toISOString(),
        }
      : null;

    return {
      collaboration: hydratedCollab,
      agreement,
      deliverables: deliverableDocs.map(toDeliverableDTO),
      submissions: submissionDocs.map(toSubmissionDTO),
      payment: paymentDoc ? toPaymentDTO(paymentDoc) : null,
      myRole: isBrand ? 'BRAND' : 'CREATOR',
    };
  },

  async createDeliverable(
    collaborationId: string,
    userId: string,
    input: {
      title: string;
      description?: string;
      format: string;
      platform: SocialPlatform;
      dueDate?: string;
    },
  ): Promise<CampaignDeliverableItem> {
    const { collab, isBrand } = await assertParticipant(collaborationId, userId);
    if (!isBrand) {
      throw new ForbiddenError('Only the brand sponsor can add formal deliverables', 'FORBIDDEN');
    }

    const deliverable = await CampaignDeliverableModel.create({
      collaborationId: collab._id,
      campaignId: collab.campaignId,
      title: input.title,
      description: input.description,
      format: input.format,
      platform: input.platform,
      assignedToUserId: collab.creatorUserId,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
      status: 'PENDING',
    });

    await notificationService.notify({
      recipientId: collab.creatorUserId.toString(),
      actorId: userId,
      type: 'CAMPAIGN_DELIVERABLE_ASSIGNED',
      title: 'New Campaign Deliverable',
      message: `Deliverable "${deliverable.title}" was assigned in your collaboration workspace.`,
      entityType: 'CAMPAIGN',
      entityId: collab.campaignId.toString(),
    });

    return toDeliverableDTO(deliverable);
  },

  async updateDeliverable(
    deliverableId: string,
    userId: string,
    input: { title?: string; description?: string; status?: DeliverableStatus; dueDate?: string | null },
  ): Promise<CampaignDeliverableItem> {
    const deliverable = await CampaignDeliverableModel.findById(deliverableId);
    if (!deliverable) throw new NotFoundError('Deliverable not found', 'DELIVERABLE_NOT_FOUND');

    const { isBrand } = await assertParticipant(deliverable.collaborationId.toString(), userId);

    // Creators can mark PENDING / IN_PROGRESS / SUBMITTED; only brands can mark APPROVED / COMPLETED / REVISION_REQUESTED
    if (
      !isBrand &&
      input.status &&
      ['APPROVED', 'COMPLETED', 'REVISION_REQUESTED'].includes(input.status)
    ) {
      throw new ForbiddenError('Only the brand sponsor can approve or request revisions', 'FORBIDDEN');
    }

    if (input.title !== undefined && isBrand) deliverable.title = input.title;
    if (input.description !== undefined && isBrand) deliverable.description = input.description;
    if (input.dueDate !== undefined && isBrand) {
      deliverable.dueDate = input.dueDate ? new Date(input.dueDate) : undefined;
    }
    if (input.status !== undefined) deliverable.status = input.status;

    await deliverable.save();
    return toDeliverableDTO(deliverable);
  },

  async uploadCollaborationMedia(
    collaborationId: string,
    userId: string,
    file: { buffer: Buffer; originalname: string; mimetype: string },
  ): Promise<{ url: string; key: string }> {
    await assertParticipant(collaborationId, userId);
    const storage = getStorageAdapter();
    const res = await storage.saveFile({
      folder: 'campaigns',
      originalName: file.originalname || 'submission.bin',
      mimeType: file.mimetype,
      buffer: file.buffer,
    });
    return { url: res.url, key: res.key };
  },

  async submitContent(
    collaborationId: string,
    userId: string,
    input: {
      deliverableId: string;
      submissionType: 'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK';
      mediaUrl: string;
      caption?: string;
      notes?: string;
    },
  ): Promise<CampaignSubmissionItem> {
    const { collab, isCreator } = await assertParticipant(collaborationId, userId);
    if (!isCreator) {
      throw new ForbiddenError('Only the assigned creator can submit campaign content', 'FORBIDDEN');
    }

    const deliverable = await CampaignDeliverableModel.findById(input.deliverableId);
    if (!deliverable || deliverable.collaborationId.toString() !== collaborationId) {
      throw new NotFoundError('Deliverable not found in this collaboration', 'DELIVERABLE_NOT_FOUND');
    }

    const latestVersion = await CampaignSubmissionModel.countDocuments({
      deliverableId: deliverable._id,
    });

    const submission = await CampaignSubmissionModel.create({
      collaborationId: collab._id,
      campaignId: collab.campaignId,
      deliverableId: deliverable._id,
      creatorUserId: collab.creatorUserId,
      version: latestVersion + 1,
      submissionType: input.submissionType,
      mediaUrl: input.mediaUrl,
      caption: input.caption,
      notes: input.notes,
      reviewStatus: 'SUBMITTED',
    });

    deliverable.status = 'SUBMITTED';
    deliverable.latestSubmissionId = submission._id;
    await deliverable.save();

    await notificationService.notify({
      recipientId: collab.brandUserId.toString(),
      actorId: userId,
      type: 'CAMPAIGN_SUBMISSION_RECEIVED',
      title: 'Content Submission Ready for Review',
      message: `Submission v${submission.version} for "${deliverable.title}" was uploaded.`,
      entityType: 'CAMPAIGN_SUBMISSION',
      entityId: submission._id.toString(),
    });

    return toSubmissionDTO(submission);
  },

  async reviewSubmission(
    submissionId: string,
    userId: string,
    input: {
      reviewStatus: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
      reviewFeedback?: string;
    },
  ): Promise<CampaignSubmissionItem> {
    const submission = await CampaignSubmissionModel.findById(submissionId);
    if (!submission) throw new NotFoundError('Submission not found', 'SUBMISSION_NOT_FOUND');

    const { collab, isBrand } = await assertParticipant(submission.collaborationId.toString(), userId);
    if (!isBrand) {
      throw new ForbiddenError('Only the brand sponsor can review submitted content', 'FORBIDDEN');
    }

    submission.reviewStatus = input.reviewStatus;
    submission.reviewFeedback = input.reviewFeedback;
    submission.reviewedByUserId = new mongoose.Types.ObjectId(userId);
    submission.reviewedAt = new Date();
    await submission.save();

    const nextDelivStatus: DeliverableStatus =
      input.reviewStatus === 'APPROVED'
        ? 'APPROVED'
        : input.reviewStatus === 'REVISION_REQUESTED'
          ? 'REVISION_REQUESTED'
          : 'UNDER_REVIEW';

    await CampaignDeliverableModel.updateOne(
      { _id: submission.deliverableId },
      { $set: { status: nextDelivStatus } },
    );

    await notificationService.notify({
      recipientId: collab.creatorUserId.toString(),
      actorId: userId,
      type: 'CAMPAIGN_SUBMISSION_REVIEWED',
      title: `Content ${input.reviewStatus}`,
      message:
        input.reviewFeedback ||
        `Your submission v${submission.version} was marked ${input.reviewStatus}.`,
      entityType: 'CAMPAIGN_SUBMISSION',
      entityId: submission._id.toString(),
    });

    return toSubmissionDTO(submission);
  },

  async addTaskOrToggle(
    collaborationId: string,
    userId: string,
    input: { taskId?: string; title?: string; completed?: boolean; dueDate?: string },
  ): Promise<CampaignCollaborationItem> {
    const { collab } = await assertParticipant(collaborationId, userId);

    if (input.taskId) {
      const task = collab.tasks.find((t) => t._id.toString() === input.taskId);
      if (!task) throw new NotFoundError('Task not found', 'TASK_NOT_FOUND');
      if (input.title !== undefined) task.title = input.title;
      if (input.completed !== undefined) task.completed = input.completed;
      if (input.dueDate !== undefined) task.dueDate = new Date(input.dueDate);
    } else if (input.title) {
      collab.tasks.push({
        _id: new mongoose.Types.ObjectId(),
        title: input.title,
        assignedToUserId: collab.creatorUserId,
        dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
        completed: false,
      });
    } else {
      throw new BadRequestError('Provide task title or taskId', 'INVALID_TASK_INPUT');
    }

    await collab.save();
    return hydrateCollaboration(collab);
  },

  async postUpdate(
    collaborationId: string,
    userId: string,
    content: string,
  ): Promise<CampaignCollaborationItem> {
    const { collab } = await assertParticipant(collaborationId, userId);
    const user = await UserModel.findById(userId).select('fullName').lean();
    collab.updates.push({
      _id: new mongoose.Types.ObjectId(),
      authorUserId: new mongoose.Types.ObjectId(userId),
      authorName: user?.fullName ?? 'Participant',
      content,
      createdAt: new Date(),
    });
    await collab.save();
    return hydrateCollaboration(collab);
  },

  async completeCollaboration(
    collaborationId: string,
    userId: string,
  ): Promise<CampaignCollaborationItem> {
    const { collab, isBrand } = await assertParticipant(collaborationId, userId);
    if (!isBrand) {
      throw new ForbiddenError('Only the brand sponsor can mark collaboration complete', 'FORBIDDEN');
    }

    collab.status = 'COMPLETED';
    collab.completedAt = new Date();
    await collab.save();

    await CampaignDeliverableModel.updateMany(
      { collaborationId: collab._id, status: 'APPROVED' },
      { $set: { status: 'COMPLETED' } },
    );

    await notificationService.notify({
      recipientId: collab.creatorUserId.toString(),
      actorId: userId,
      type: 'CAMPAIGN_COMPLETED',
      title: 'Campaign Collaboration Completed',
      message: 'Your campaign collaboration has been marked complete by the brand.',
      entityType: 'CAMPAIGN',
      entityId: collab.campaignId.toString(),
    });

    await rewardPointsService
      .awardActivityPoints({
        userId: collab.creatorUserId.toString(),
        activitySource: 'SPONSORSHIP_CAMPAIGN_COMPLETED',
        entityType: 'CAMPAIGN',
        entityId: collab.campaignId.toString(),
        claimKey: `camp-done:${collab._id.toString()}`,
        description: 'Completed verified brand sponsorship collaboration',
        achievementCondition: 'CAMPAIGNS_COMPLETED',
        achievementIncrement: 1,
      })
      .catch(() => {});

    return hydrateCollaboration(collab);
  },

  async createReport(
    reporterId: string,
    input: {
      targetType: 'CAMPAIGN' | 'CREATOR_PROFILE' | 'BRAND_PROFILE' | 'SUBMISSION';
      targetId: string;
      reason: string;
      details?: string;
    },
  ): Promise<CampaignReportItem> {
    const existing = await CampaignReportModel.findOne({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
    });
    if (existing) {
      throw new ConflictError('You have already reported this item', 'DUPLICATE_REPORT');
    }

    const doc = await CampaignReportModel.create({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details,
      status: 'OPEN',
    });

    return {
      id: doc._id.toString(),
      reporterId: doc.reporterId.toString(),
      targetType: doc.targetType,
      targetId: doc.targetId.toString(),
      reason: doc.reason,
      details: doc.details,
      status: doc.status,
      createdAt: doc.createdAt.toISOString(),
    };
  },
};
