import path from 'path';
import mongoose from 'mongoose';
import {
  CampaignAgreementItem,
  CampaignCollaborationItem,
  CampaignDeliverableItem,
  CampaignPaymentItem,
  CampaignReportItem,
  CampaignSubmissionItem,
  ConversationItem,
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
import { verifySafeMediaMagicBytes } from '../../../common/utils/fileValidation';
import { messagingService } from '../../messaging/messaging.service';
import { ConversationMemberModel } from '../../messaging/models/conversationMember.model';
import { ConversationModel } from '../../messaging/models/conversation.model';
import { notificationService } from '../../notifications/notification.service';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import { UserModel } from '../../users/user.model';
import { VideoModel } from '../../videos/video.model';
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

function toSubmissionDTO(
  doc: CampaignSubmissionDocument,
  linkedVideoStatus?: string,
): CampaignSubmissionItem {
  return {
    id: doc._id.toString(),
    collaborationId: doc.collaborationId.toString(),
    campaignId: doc.campaignId.toString(),
    deliverableId: doc.deliverableId.toString(),
    creatorUserId: doc.creatorUserId.toString(),
    version: doc.version,
    submissionType: doc.submissionType,
    mediaUrl: doc.mediaUrl,
    linkedVideoId: doc.linkedVideoId?.toString(),
    linkedVideoStatus,
    publishedToPlatformAt: doc.publishedToPlatformAt?.toISOString(),
    caption: doc.caption,
    notes: doc.notes,
    reviewStatus: doc.reviewStatus,
    reviewFeedback: doc.reviewFeedback,
    reviewedByUserId: doc.reviewedByUserId?.toString(),
    reviewedAt: doc.reviewedAt?.toISOString(),
    adminFlagged: Boolean(doc.adminFlagged),
    adminModerationStatus: doc.adminModerationStatus ?? 'PENDING',
    adminNotes: doc.adminNotes,
    moderatedByAdminId: doc.moderatedByAdminId?.toString(),
    moderatedAt: doc.moderatedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function hydrateSubmissions(
  docs: CampaignSubmissionDocument[],
): Promise<CampaignSubmissionItem[]> {
  if (docs.length === 0) return [];
  const videoIds = Array.from(
    new Set(docs.map((d) => d.linkedVideoId?.toString()).filter((id): id is string => Boolean(id))),
  );
  const videos = videoIds.length
    ? await VideoModel.find({ _id: { $in: videoIds } }).select('status').lean()
    : [];
  const statusMap = new Map(videos.map((v) => [v._id.toString(), v.status]));
  return docs.map((d) => toSubmissionDTO(d, d.linkedVideoId ? statusMap.get(d.linkedVideoId.toString()) : undefined));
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
          agreementVersion: agreementDoc.agreementVersion ?? 1,
          finalCompensation: agreementDoc.finalCompensation,
          currency: agreementDoc.currency,
          compensationType: agreementDoc.compensationType,
          deliverables: agreementDoc.deliverables ?? [],
          startDate: agreementDoc.startDate?.toISOString(),
          endDate: agreementDoc.endDate?.toISOString(),
          contentRequirements: agreementDoc.contentRequirements,
          ownershipAndUsageRights: agreementDoc.ownershipAndUsageRights,
          approvalRequirements: agreementDoc.approvalRequirements,
          cancellationTerms: agreementDoc.cancellationTerms,
          disclaimerNote: agreementDoc.disclaimerNote,
          brandAcceptedAt: agreementDoc.brandAcceptedAt.toISOString(),
          creatorAcceptedAt: agreementDoc.creatorAcceptedAt?.toISOString(),
          isFullyAccepted: Boolean(agreementDoc.brandAcceptedAt && agreementDoc.creatorAcceptedAt),
          createdAt: agreementDoc.createdAt.toISOString(),
        }
      : null;

    return {
      collaboration: hydratedCollab,
      agreement,
      deliverables: deliverableDocs.map(toDeliverableDTO),
      submissions: await hydrateSubmissions(submissionDocs),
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

    // DEF-S5-02: Enforce extension allowlist + magic-byte signature inspection
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = new Set(['.pdf', '.txt', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.webm', '.m4v']);
    if (!allowedExt.has(ext)) {
      throw new BadRequestError(`Unsupported file extension "${ext || 'none'}"`, 'UNSUPPORTED_EXTENSION');
    }
    const kind = file.mimetype.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)
      ? 'image'
      : file.mimetype.startsWith('video/') || ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)
        ? 'video'
        : 'document';
    verifySafeMediaMagicBytes(file.buffer, kind);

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
      linkedVideoId?: string;
      caption?: string;
      notes?: string;
    },
  ): Promise<CampaignSubmissionItem> {
    const { collab, isCreator } = await assertParticipant(collaborationId, userId);
    if (!isCreator) {
      throw new ForbiddenError('Only the assigned creator can submit campaign content', 'FORBIDDEN');
    }

    // DEF-S5-03: Block submissions unless both brand & creator explicitly accepted final agreement
    const agreement = await CampaignAgreementModel.findById(collab.agreementId).lean();
    if (!agreement?.brandAcceptedAt || !agreement?.creatorAcceptedAt) {
      throw new ForbiddenError(
        'Deliverables cannot be submitted until both parties explicitly accept the agreement',
        'AGREEMENT_ACCEPTANCE_REQUIRED',
      );
    }

    let linkedVideoIdObj: mongoose.Types.ObjectId | undefined;
    if (input.linkedVideoId) {
      const video = await VideoModel.findById(input.linkedVideoId).select('creatorId status').lean();
      if (!video) throw new NotFoundError('Linked video not found', 'VIDEO_NOT_FOUND');
      if (video.creatorId.toString() !== userId) {
        throw new ForbiddenError('Linked video must belong to the creator submitting content', 'FORBIDDEN');
      }
      linkedVideoIdObj = new mongoose.Types.ObjectId(input.linkedVideoId);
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
      linkedVideoId: linkedVideoIdObj,
      caption: input.caption,
      notes: input.notes,
      reviewStatus: 'SUBMITTED',
      adminModerationStatus: 'PENDING',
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

    const [hydrated] = await hydrateSubmissions([submission]);
    return hydrated;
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

    if (
      (input.reviewStatus === 'REJECTED' || input.reviewStatus === 'REVISION_REQUESTED') &&
      (!input.reviewFeedback || input.reviewFeedback.trim().length < 5)
    ) {
      throw new BadRequestError(
        'Rejection or revision requests require a clear reason (min 5 characters)',
        'REVIEW_FEEDBACK_REQUIRED',
      );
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

    const [hydrated] = await hydrateSubmissions([submission]);
    return hydrated;
  },

  async publishSubmissionToPlatform(
    submissionId: string,
    userId: string,
  ): Promise<CampaignSubmissionItem> {
    const submission = await CampaignSubmissionModel.findById(submissionId);
    if (!submission) throw new NotFoundError('Submission not found', 'SUBMISSION_NOT_FOUND');

    await assertParticipant(submission.collaborationId.toString(), userId);

    if (submission.reviewStatus !== 'APPROVED') {
      throw new ForbiddenError(
        'Deliverable must be approved by the sponsor before authorized publication',
        'SPONSOR_APPROVAL_REQUIRED',
      );
    }
    if (['FLAGGED', 'REMOVED'].includes(submission.adminModerationStatus)) {
      throw new ForbiddenError(
        'This submission is flagged or removed by Super Admin moderation',
        'ADMIN_MODERATION_BLOCKED',
      );
    }

    // Critical Stage 5 Rule: Sponsor approval must NEVER bypass Super Admin video moderation!
    if (submission.submissionType === 'VIDEO' || submission.linkedVideoId) {
      if (!submission.linkedVideoId) {
        throw new BadRequestError(
          'Publishing a sponsored video to VYONEX requires linking an uploaded VYONEX video record',
          'LINKED_VIDEO_REQUIRED',
        );
      }
      const video = await VideoModel.findById(submission.linkedVideoId).select('status').lean();
      if (!video) throw new NotFoundError('Linked video not found', 'VIDEO_NOT_FOUND');
      if (video.status !== 'APPROVED') {
        throw new ForbiddenError(
          'Sponsored video cannot be published until Super Admin video moderation approves it',
          'VIDEO_MODERATION_REQUIRED',
        );
      }
    }

    submission.publishedToPlatformAt = new Date();
    await submission.save();
    const [hydrated] = await hydrateSubmissions([submission]);
    return hydrated;
  },

  async openCollaborationChat(
    collaborationId: string,
    userId: string,
  ): Promise<ConversationItem> {
    const { collab } = await assertParticipant(collaborationId, userId);

    let conv = await ConversationModel.findOne({ campaignCollaborationId: collab._id });
    if (!conv) {
      const pairIds = [collab.brandUserId, collab.creatorUserId];
      conv = await ConversationModel.create({
        type: 'DIRECT',
        campaignCollaborationId: collab._id,
        participantIds: pairIds,
      });
      await ConversationMemberModel.insertMany(
        pairIds.map((uid) => ({
          conversationId: conv!._id,
          userId: uid,
          roleInChat: uid.toString() === collab.brandUserId.toString() ? 'OWNER' : 'MEMBER',
        })),
      );
    }
    return messagingService.getConversation(conv._id.toString(), userId);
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
