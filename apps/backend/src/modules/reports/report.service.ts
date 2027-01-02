import {
  ContentReportItem,
  ContentReportStatus,
  ContentReportTargetType,
  PaginatedResponse,
} from '@vyonex/shared-types';
import { ConflictError, NotFoundError } from '../../common/errors/AppError';
import { CommentModel } from '../interactions/comment.model';
import { JobPostingModel } from '../jobs/job.model';
import { notificationService } from '../notifications/notification.service';
import { FeedPostModel } from '../posts/feedPost.model';
import { StoryModel } from '../stories/story.model';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import { ReportDocument, ReportModel } from './report.model';

function toReportDTO(doc: ReportDocument, reporterEmail?: string): ContentReportItem {
  return {
    id: doc._id.toString(),
    reporterId: doc.reporterId.toString(),
    reporterEmail,
    targetType: doc.targetType,
    targetId: doc.targetId.toString(),
    reason: doc.reason,
    details: doc.details,
    status: doc.status,
    resolutionNotes: doc.resolutionNotes,
    createdAt: doc.createdAt.toISOString(),
  };
}

export const reportService = {
  async createReport(params: {
    reporterId: string;
    targetType: ContentReportTargetType;
    targetId: string;
    reason: string;
    details?: string;
  }): Promise<ContentReportItem> {
    let videoCreatorId: string | null = null;
    if (params.targetType === 'VIDEO') {
      const video = await VideoModel.findById(params.targetId);
      if (!video) throw new NotFoundError('Reported video not found', 'VIDEO_NOT_FOUND');
      videoCreatorId = video.creatorId.toString();
    } else if (params.targetType === 'COMMENT') {
      const comment = await CommentModel.findById(params.targetId);
      if (!comment) throw new NotFoundError('Reported comment not found', 'COMMENT_NOT_FOUND');
    } else if (params.targetType === 'PROFILE') {
      const user = await UserModel.findById(params.targetId);
      if (!user) throw new NotFoundError('Reported profile not found', 'USER_NOT_FOUND');
    } else if (params.targetType === 'STORY') {
      const story = await StoryModel.findById(params.targetId);
      if (!story) throw new NotFoundError('Reported story not found', 'STORY_NOT_FOUND');
    } else if (params.targetType === 'POST') {
      const post = await FeedPostModel.findById(params.targetId);
      if (!post) throw new NotFoundError('Reported post not found', 'POST_NOT_FOUND');
    } else if (params.targetType === 'JOB') {
      const job = await JobPostingModel.findById(params.targetId);
      if (!job) throw new NotFoundError('Reported job posting not found', 'JOB_NOT_FOUND');
    }

    const existing = await ReportModel.findOne({
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId,
    });
    if (existing) {
      throw new ConflictError('You have already reported this item', 'ALREADY_REPORTED');
    }

    const report = await ReportModel.create({
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason,
      details: params.details,
      status: 'OPEN',
    });

    if (videoCreatorId && videoCreatorId !== params.reporterId) {
      await notificationService.notify({
        recipientId: videoCreatorId,
        type: 'VIDEO_REPORTED',
        title: 'Content Report Received',
        message: 'One of your videos was flagged for moderation review.',
        entityType: 'VIDEO',
        entityId: params.targetId,
      });
    }

    return toReportDTO(report);
  },

  async listReports(
    status?: ContentReportStatus,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ContentReportItem>> {
    const filter = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      ReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      ReportModel.countDocuments(filter),
    ]);

    const reporterIds = Array.from(new Set(docs.map((d) => d.reporterId.toString())));
    const users = await UserModel.find({ _id: { $in: reporterIds } }).select('email').lean();
    const emailMap = new Map(users.map((u) => [u._id.toString(), u.email]));

    return {
      items: docs.map((d) => toReportDTO(d, emailMap.get(d.reporterId.toString()))),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async resolveReport(params: {
    reportId: string;
    adminId: string;
    status: ContentReportStatus;
    resolutionNotes?: string;
  }): Promise<ContentReportItem> {
    const report = await ReportModel.findOneAndUpdate(
      { _id: params.reportId, status: 'OPEN' },
      {
        $set: {
          status: params.status,
          reviewedBy: params.adminId,
          resolutionNotes: params.resolutionNotes,
        },
      },
      { new: true },
    );
    if (!report) {
      const exists = await ReportModel.exists({ _id: params.reportId });
      if (exists) {
        throw new ConflictError('Report has already been resolved', 'REPORT_ALREADY_RESOLVED');
      }
      throw new NotFoundError('Report not found', 'REPORT_NOT_FOUND');
    }
    return toReportDTO(report);
  },
};
