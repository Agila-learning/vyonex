import { Request, Response } from 'express';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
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
};
