import { Request, Response } from 'express';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { BadRequestError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { chunkUploadService } from './chunkUpload.service';
import { videoProcessingService } from './videoProcessing.service';
import { videoService } from './video.service';

export const videoController = {
  createDraft: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.createDraft(req.auth!.userId, req.body);
    return sendSuccess(res, video, 'Video draft created', 201);
  }),

  uploadMedia: asyncHandler(async (req: Request, res: Response) => {
    const files = (req.files ?? {}) as {
      video?: Express.Multer.File[];
      thumbnail?: Express.Multer.File[];
    };
    const submitFlag = req.body?.submitForReview !== 'false' && req.body?.submitForReview !== false;
    const video = await videoService.uploadMediaAndSubmit({
      videoId: String(req.params.id),
      creatorId: req.auth!.userId,
      creatorEmail: req.auth!.email,
      videoFile: files.video?.[0],
      thumbnailFile: files.thumbnail?.[0],
      submitForReview: submitFlag,
    });
    return sendSuccess(res, video, 'Video media uploaded');
  }),

  submitForReview: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.submitForReview(
      String(req.params.id),
      req.auth!.userId,
      req.auth!.email,
    );
    return sendSuccess(res, video, 'Video submitted for moderation review');
  }),

  appeal: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoService.appealRejectedVideo(
      String(req.params.id),
      req.auth!.userId,
      req.auth!.email,
      req.body.appealMessage,
    );
    return sendSuccess(res, video, 'Moderation appeal submitted');
  }),

  getFeed: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      tab: 'for_you' | 'following' | 'trending' | 'business_ideas' | 'technology' | 'projects' | 'learning';
      cursor?: string;
      limit: number;
      category?: Parameters<typeof videoService.getFeed>[0]['category'];
      language?: string;
    };
    const result = await videoService.getFeed(q, req.auth?.userId);
    return sendSuccess(res, result, 'Video feed retrieved');
  }),

  getTrending: asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(30, Math.max(1, Number(req.query.limit ?? 10) || 10));
    const items = await videoService.getTrending(limit, req.auth?.userId);
    return sendSuccess(res, items, 'Trending videos retrieved');
  }),

  getMine: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await videoService.getCreatorVideos(
      req.auth!.userId,
      page,
      limit,
      false,
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'My videos retrieved');
  }),

  getByCreator: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const targetUserId = String(req.params.userId);
    const isOwner = req.auth?.userId === targetUserId;
    const result = await videoService.getCreatorVideos(
      targetUserId,
      page,
      limit,
      !isOwner,
      req.auth?.userId,
    );
    return sendSuccess(res, result, 'Creator videos retrieved');
  }),

  getSaved: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await videoService.getSavedVideos(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Saved videos retrieved');
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = Boolean(
      req.auth?.scope === 'ADMIN' && req.auth?.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN),
    );
    const video = await videoService.getVideoById(
      String(req.params.id),
      req.auth ? { userId: req.auth.userId, isAdmin } : undefined,
    );
    return sendSuccess(res, video, 'Video retrieved');
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const updated = await videoService.updateVideo(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, updated, 'Video updated');
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await videoService.deleteVideo(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, { deleted: true }, 'Video deleted');
  }),

  initChunkUpload: asyncHandler(async (req: Request, res: Response) => {
    const session = await chunkUploadService.initSession({
      videoId: String(req.params.id),
      creatorId: req.auth!.userId,
      originalName: String(req.body?.originalName ?? ''),
      mimeType: String(req.body?.mimeType ?? ''),
      totalSizeBytes: Number(req.body?.totalSizeBytes),
      chunkSizeBytes: req.body?.chunkSizeBytes !== undefined ? Number(req.body.chunkSizeBytes) : undefined,
    });
    return sendSuccess(res, session, 'Chunked upload session initialized', 201);
  }),

  uploadChunkPart: asyncHandler(async (req: Request, res: Response) => {
    const rawIdx = req.query.chunkIndex ?? req.body?.chunkIndex;
    const chunkIndex = Number(rawIdx);
    const buffer = req.file?.buffer ?? (Buffer.isBuffer(req.body) ? req.body : undefined);
    if (!buffer) {
      throw new BadRequestError('Chunk binary payload is required', 'MISSING_CHUNK_PAYLOAD');
    }
    const sha256 =
      typeof (req.query.sha256 ?? req.body?.sha256) === 'string'
        ? String(req.query.sha256 ?? req.body?.sha256)
        : undefined;
    const result = await chunkUploadService.uploadChunkPart({
      sessionId: String(req.params.sessionId),
      creatorId: req.auth!.userId,
      chunkIndex,
      buffer,
      sha256,
    });
    return sendSuccess(res, result, 'Video chunk uploaded');
  }),

  completeChunkUpload: asyncHandler(async (req: Request, res: Response) => {
    const submitFlag = req.body?.submitForReview !== 'false' && req.body?.submitForReview !== false;
    const trimStartSeconds =
      req.body?.trimStartSeconds !== undefined ? Number(req.body.trimStartSeconds) : undefined;
    const trimEndSeconds =
      req.body?.trimEndSeconds !== undefined ? Number(req.body.trimEndSeconds) : undefined;
    const applyServerTrim =
      req.body?.applyServerTrim !== undefined
        ? req.body.applyServerTrim === true || req.body.applyServerTrim === 'true'
        : undefined;
    const video = await chunkUploadService.completeSession({
      sessionId: String(req.params.sessionId),
      creatorId: req.auth!.userId,
      creatorEmail: req.auth!.email,
      submitForReview: submitFlag,
      trimStartSeconds,
      trimEndSeconds,
      applyServerTrim,
    });
    return sendSuccess(res, video, 'Chunked video upload completed and validated');
  }),

  retryProcessing: asyncHandler(async (req: Request, res: Response) => {
    const video = await videoProcessingService.retryProcessing({
      videoId: String(req.params.id),
      creatorId: req.auth!.userId,
      creatorEmail: req.auth!.email,
      trimStartSeconds:
        req.body?.trimStartSeconds !== undefined ? Number(req.body.trimStartSeconds) : undefined,
      trimEndSeconds:
        req.body?.trimEndSeconds !== undefined ? Number(req.body.trimEndSeconds) : undefined,
      submitForReview: req.body?.submitForReview !== false,
    });
    return sendSuccess(res, video, 'Video processing completed');
  }),

  abortChunkUpload: asyncHandler(async (req: Request, res: Response) => {
    const result = await chunkUploadService.abortSession(
      String(req.params.sessionId),
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'Chunked upload session aborted');
  }),
};
