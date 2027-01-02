import fs from 'fs';
import path from 'path';
import { Request, Response, Router } from 'express';
import { PERMISSIONS } from '@vyonex/shared-types';
import { verifyLocalMediaToken } from '../../common/storage/mediaAccessToken';
import { getLocalStorageAdapter } from '../../common/storage/storage.factory';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { logger } from '../../config/logger';
import { optionalAuthenticate } from '../auth/auth.middleware';
import { RefreshTokenModel } from '../auth/refreshToken.model';
import { ProjectCollaboratorModel } from '../projects/models/projectCollaborator.model';
import { ProjectModel } from '../projects/models/project.model';
import {
  CampaignCollaborationModel,
  CampaignSubmissionModel,
} from '../sponsorships/models/collaboration.model';
import { SponsorshipCampaignModel } from '../sponsorships/models/campaign.model';
import { messagingService } from '../messaging/messaging.service';
import { MessageModel } from '../messaging/models/message.model';
import { RoleVerificationModel } from '../roleVerifications/roleVerification.model';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { JobApplicationModel, JobPostingModel } from '../jobs/job.model';
import { FeedPostModel } from '../posts/feedPost.model';
import { StoryModel } from '../stories/story.model';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
} from '../videoTranslations/models/assetsUsageAndReports.model';

const MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'application/x-subrip; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.csv': 'text/csv',
};

const VALID_FOLDERS = new Set([
  'videos',
  'thumbnails',
  'avatars',
  'covers',
  'projects',
  'campaigns',
  'messages',
  'role-verifications',
  'job-resumes',
  'posts',
  'stories',
  'subtitles',
  'dubbed-audio',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAdminAuthorized(req: Request): boolean {
  return Boolean(
    req.auth &&
      req.auth.scope === 'ADMIN' &&
      (req.auth.permissions.includes(PERMISSIONS.VIDEO_MODERATE) ||
        req.auth.permissions.includes(PERMISSIONS.ADMIN_USER_READ) ||
        req.auth.permissions.includes(PERMISSIONS.ADMIN_USER_VERIFY)),
  );
}

function denyPrivateMedia(
  folder: string,
  reason: string,
): { allowed: false; statusCode: number; code: string; message: string } {
  logger.warn('Private media access denied', { folder, reason });
  return {
    allowed: false,
    statusCode: 404,
    code: 'MEDIA_NOT_FOUND',
    message: 'Media asset unavailable',
  };
}

async function authorizeMediaAccess(
  req: Request,
  folder: string,
  key: string,
): Promise<{ allowed: boolean; statusCode: number; code: string; message: string }> {
  const tokenParam = typeof req.query.token === 'string' ? req.query.token : undefined;
  let verifiedTokenUid: string | undefined;
  let verifiedTokenScope: 'USER' | 'ADMIN' | undefined;
  let verifiedTokenIat: number | undefined;
  let verifiedTokenSid: string | undefined;

  if (tokenParam) {
    const check = verifyLocalMediaToken(tokenParam, key);
    if (!check.valid) {
      logger.warn('Private media token rejected', { folder, reason: check.reason ?? 'invalid_token' });
      return {
        allowed: false,
        statusCode: 401,
        code: check.reason ?? 'INVALID_MEDIA_TOKEN',
        message: 'Invalid or expired media access token',
      };
    }
    verifiedTokenUid = check.payload?.uid;
    verifiedTokenScope = check.payload?.scope;
    verifiedTokenIat = check.payload?.iat;
    verifiedTokenSid = check.payload?.sid;
  }

  // Avatars & covers are public profile media
  if (folder === 'avatars' || folder === 'covers') {
    return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
  }

  const callerUserId = req.auth?.userId ?? verifiedTokenUid;
  const callerIsAdmin =
    isAdminAuthorized(req) || verifiedTokenScope === 'ADMIN';

  if (callerUserId) {
    const actor = await UserModel.findById(callerUserId)
      .select('status deletionRequestedAt privacyAnonymizedAt tokenValidAfter')
      .lean();
    if (
      !actor ||
      actor.status === 'BLOCKED' ||
      actor.status === 'SUSPENDED' ||
      Boolean(actor.deletionRequestedAt) ||
      Boolean(actor.privacyAnonymizedAt)
    ) {
      logger.warn('Private media access revoked for unavailable account', {
        folder,
        reason: 'account_unavailable',
      });
      return {
        allowed: false,
        statusCode: 401,
        code: 'MEDIA_TOKEN_REVOKED',
        message: 'Media access revoked or account unavailable',
      };
    }
    if (
      tokenParam &&
      verifiedTokenIat !== undefined &&
      actor.tokenValidAfter &&
      verifiedTokenIat < Math.floor(actor.tokenValidAfter.getTime() / 1000)
    ) {
      logger.warn('Private media token revoked by logout-all timestamp', {
        folder,
        reason: 'token_valid_after',
      });
      return {
        allowed: false,
        statusCode: 401,
        code: 'MEDIA_TOKEN_REVOKED',
        message: 'Signed media link expired due to session revocation',
      };
    }

    const sessionFamily = verifiedTokenSid ?? req.auth?.sessionFamily;
    if (sessionFamily) {
      const activeSession = await RefreshTokenModel.exists({
        userId: callerUserId,
        tokenFamily: sessionFamily,
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      });
      if (!activeSession) {
        logger.warn('Private media access revoked for logged-out device session', {
          folder,
          reason: 'session_revoked',
        });
        return {
          allowed: false,
          statusCode: 401,
          code: 'MEDIA_TOKEN_REVOKED',
          message: 'Signed media link expired due to session logout',
        };
      }
    }
  }

  // Videos & thumbnails: check parent video moderation state + ownership
  if (folder === 'videos' || folder === 'thumbnails') {
    const video = await VideoModel.findOne({
      $or: [{ storageKey: key }, { thumbnailStorageKey: key }],
    })
      .select('creatorId status')
      .lean();

    if (!video || video.status === 'REMOVED' || video.status === 'FAILED') {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    if (video.status === 'PUBLISHED') {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    if (callerIsAdmin || (callerUserId && video.creatorId.toString() === callerUserId)) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    return denyPrivateMedia(folder, callerUserId || tokenParam ? 'unauthorized' : 'unauthenticated');
  }

  // Subtitles & dubbed audio: inherit authorization from parent VideoModel
  if (folder === 'subtitles' || folder === 'dubbed-audio') {
    const asset =
      folder === 'subtitles'
        ? await VideoSubtitleAssetModel.findOne({ storageKey: key }).select('videoId').lean()
        : await VideoDubbedAudioAssetModel.findOne({ storageKey: key }).select('videoId').lean();

    if (!asset) {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    const video = await VideoModel.findById(asset.videoId).select('creatorId status').lean();
    if (!video || video.status === 'REMOVED' || video.status === 'FAILED') {
      return denyPrivateMedia(folder, 'parent_unavailable');
    }

    if (video.status === 'PUBLISHED') {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    if (callerIsAdmin || (callerUserId && video.creatorId.toString() === callerUserId)) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    return denyPrivateMedia(folder, callerUserId || tokenParam ? 'unauthorized' : 'unauthenticated');
  }

  // Projects attachments: allow public published projects; guard private/invite-only/draft attachments
  if (folder === 'projects') {
    const project = await ProjectModel.findOne({ 'attachments.storageKey': key })
      .select('ownerId status visibility')
      .lean();

    if (!project || project.status === 'ARCHIVED') {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    if (
      project.visibility === 'PUBLIC' &&
      ['PUBLISHED', 'IN_PROGRESS', 'COMPLETED'].includes(project.status)
    ) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    if (callerIsAdmin) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    if (callerUserId) {
      if (project.ownerId.toString() === callerUserId) {
        return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
      }
      const isCollaborator = await ProjectCollaboratorModel.exists({
        projectId: project._id,
        userId: callerUserId,
        isActive: true,
      });
      if (isCollaborator) {
        return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
      }
    }

    return denyPrivateMedia(folder, callerUserId || tokenParam ? 'unauthorized' : 'unauthenticated');
  }

  // Sponsorship campaign & collaboration submission files
  if (folder === 'campaigns') {
    const keyRegex = new RegExp(`${escapeRegex(key)}(\\?.*)?$`);

    const submission = await CampaignSubmissionModel.findOne({ mediaUrl: keyRegex })
      .select('collaborationId creatorUserId')
      .lean();

    if (submission) {
      if (callerIsAdmin) {
        return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
      }
      if (callerUserId) {
        if (submission.creatorUserId.toString() === callerUserId) {
          return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
        }
        const collab = await CampaignCollaborationModel.findById(submission.collaborationId)
          .select('brandUserId creatorUserId')
          .lean();
        if (
          collab &&
          (collab.brandUserId.toString() === callerUserId ||
            collab.creatorUserId.toString() === callerUserId)
        ) {
          return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
        }
      }

      return denyPrivateMedia(folder, callerUserId || tokenParam ? 'unauthorized' : 'unauthenticated');
    }

    const campaign = await SponsorshipCampaignModel.findOne({ 'attachments.url': keyRegex })
      .select('brandUserId status')
      .lean();

    if (!campaign || campaign.status === 'CANCELLED') {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    if (['APPROVED', 'ACTIVE', 'COMPLETED'].includes(campaign.status)) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    if (callerIsAdmin || (callerUserId && campaign.brandUserId.toString() === callerUserId)) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    return denyPrivateMedia(folder, callerUserId || tokenParam ? 'unauthorized' : 'unauthenticated');
  }

  // Stage 4: Business & collaboration chat attachments (strict participant + DEF-019 verification)
  if (folder === 'messages') {
    if (!callerUserId) {
      return denyPrivateMedia(folder, 'unauthenticated');
    }

    const msg = await MessageModel.findOne({
      'attachments.storageKey': key,
      isDeleted: false,
      deletedForUserIds: { $ne: callerUserId },
    })
      .select('conversationId')
      .lean();

    if (!msg) {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    try {
      await messagingService.assertConversationAccess(msg.conversationId.toString(), callerUserId);
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    } catch {
      return denyPrivateMedia(folder, 'unauthorized');
    }
  }

  // Stage 13 Phase D: Role verification evidence (strict applicant-owner or authorized admin only)
  if (folder === 'role-verifications') {
    if (!callerUserId) {
      return denyPrivateMedia(folder, 'unauthenticated');
    }

    const doc = await RoleVerificationModel.findOne({
      'evidenceReferences.storageKey': key,
    })
      .select('userId')
      .lean();

    if (!doc) {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    if (callerIsAdmin || doc.userId.toString() === callerUserId) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }

    return denyPrivateMedia(folder, 'unauthorized');
  }

  if (folder === 'stories') {
    const story = await StoryModel.findOne({ storageKey: key })
      .select('creatorId status privacy expiresAt isHighlightArchived')
      .lean();
    if (!story || story.status === 'DELETED' || story.status === 'HIDDEN_BY_ADMIN') {
      return denyPrivateMedia(folder, 'record_unavailable');
    }

    const isOwner = Boolean(callerUserId && story.creatorId.toString() === callerUserId);
    if (callerUserId && !isOwner && !callerIsAdmin) {
      const blocked = await blockService.isBlockedEitherWay(
        callerUserId,
        story.creatorId.toString(),
      );
      if (blocked) {
        return denyPrivateMedia(folder, 'blocked');
      }
    }

    const isStillActiveOrHighlight =
      (story.status === 'ACTIVE' && story.expiresAt > new Date()) || story.isHighlightArchived;
    if (!isStillActiveOrHighlight && !callerIsAdmin && !isOwner) {
      return denyPrivateMedia(folder, 'expired');
    }
    if (story.privacy === 'PUBLIC' || callerIsAdmin || isOwner) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }
    if (story.privacy === 'FOLLOWERS' && callerUserId) {
      const isFollower = await FollowModel.exists({
        followerId: callerUserId,
        followingId: story.creatorId,
      });
      if (isFollower) {
        return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
      }
    }
    return denyPrivateMedia(folder, callerUserId ? 'unauthorized' : 'unauthenticated');
  }

  if (folder === 'job-resumes') {
    if (!callerUserId) {
      return denyPrivateMedia(folder, 'unauthenticated');
    }
    const appDoc = await JobApplicationModel.findOne({ resumeStorageKey: key })
      .select('jobId applicantId status')
      .lean();
    if (!appDoc) {
      return denyPrivateMedia(folder, 'record_unavailable');
    }
    if (callerIsAdmin || appDoc.applicantId.toString() === callerUserId) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }
    if (appDoc.status === 'WITHDRAWN') {
      return denyPrivateMedia(folder, 'withdrawn');
    }
    const blocked = await blockService.isBlockedEitherWay(
      callerUserId,
      appDoc.applicantId.toString(),
    );
    if (blocked) {
      return denyPrivateMedia(folder, 'blocked');
    }
    const job = await JobPostingModel.findById(appDoc.jobId).select('posterId').lean();
    if (job && job.posterId.toString() === callerUserId) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }
    return denyPrivateMedia(folder, 'unauthorized');
  }

  if (folder === 'posts') {
    const post = await FeedPostModel.findOne({ 'attachments.storageKey': key })
      .select('authorId status')
      .lean();
    if (!post) {
      return denyPrivateMedia(folder, 'record_unavailable');
    }
    const isOwner = Boolean(callerUserId && post.authorId.toString() === callerUserId);
    if (callerUserId && !isOwner && !callerIsAdmin) {
      const blocked = await blockService.isBlockedEitherWay(
        callerUserId,
        post.authorId.toString(),
      );
      if (blocked) {
        return denyPrivateMedia(folder, 'blocked');
      }
    }
    if (post.status === 'PUBLISHED' || isOwner || callerIsAdmin) {
      return { allowed: true, statusCode: 200, code: 'OK', message: 'OK' };
    }
    return denyPrivateMedia(folder, 'unauthorized');
  }

  return denyPrivateMedia(folder, 'unsupported_folder');
}

export const mediaRouter = Router();

mediaRouter.get(
  '/:folder/:filename',
  optionalAuthenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const folder = String(req.params.folder);
    const filename = String(req.params.filename);

    if (!VALID_FOLDERS.has(folder)) {
      res.status(404).json({ success: false, code: 'MEDIA_NOT_FOUND', message: 'Media folder not found' });
      return;
    }

    const safeFile = path.basename(filename);
    if (safeFile !== filename || filename.includes('..')) {
      res.status(400).json({ success: false, code: 'INVALID_MEDIA_KEY', message: 'Invalid media key' });
      return;
    }

    const key = `${folder}/${safeFile}`;
    const authDecision = await authorizeMediaAccess(req, folder, key);
    if (!authDecision.allowed) {
      res.status(authDecision.statusCode).json({
        success: false,
        code: authDecision.code,
        message: authDecision.message,
      });
      return;
    }

    const adapter = getLocalStorageAdapter();
    const filePath = adapter.getAbsoluteFilePath(key);

    if (!fs.existsSync(filePath)) {
      logger.warn('Media asset missing on storage disk', { folder, reason: 'file_missing' });
      res.status(404).json({ success: false, code: 'MEDIA_NOT_FOUND', message: 'Media asset unavailable' });
      return;
    }

    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_MAP[ext] ?? 'application/octet-stream';
    const range = req.headers.range;

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      folder === 'job-resumes' || folder === 'messages' || folder === 'role-verifications'
        ? 'no-store, private'
        : 'private, max-age=300',
    );
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : stat.size - 1;

      if (Number.isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
  }),
);
