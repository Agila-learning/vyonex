import { Request, Response } from 'express';
import { StoryStatus } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { AuditActor } from '../admin/admin.service';
import { storyService } from './story.service';

export const storyController = {
  uploadMedia: asyncHandler(async (req: Request, res: Response) => {
    const uploaded = await storyService.uploadStoryMedia(
      req.auth!.userId,
      req.file as Express.Multer.File,
    );
    return sendSuccess(res, uploaded, 'Story media uploaded', 201);
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const story = await storyService.createStory(req.auth!.userId, req.body);
    return sendSuccess(res, story, 'Story published (24h active)', 201);
  }),

  getFeed: asyncHandler(async (req: Request, res: Response) => {
    const groups = await storyService.getStoryFeed(req.auth?.userId);
    return sendSuccess(res, groups, 'Stories feed retrieved');
  }),

  recordView: asyncHandler(async (req: Request, res: Response) => {
    const result = await storyService.recordView(String(req.params.storyId), req.auth?.userId);
    return sendSuccess(res, result, 'Story view recorded');
  }),

  toggleLike: asyncHandler(async (req: Request, res: Response) => {
    const result = await storyService.toggleLike(String(req.params.storyId), req.auth!.userId);
    return sendSuccess(res, result, result.liked ? 'Story liked' : 'Story unliked');
  }),

  getViewers: asyncHandler(async (req: Request, res: Response) => {
    const viewers = await storyService.getViewers(String(req.params.storyId), req.auth!.userId);
    return sendSuccess(res, viewers, 'Story viewers retrieved');
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const result = await storyService.deleteStory(String(req.params.storyId), req.auth!.userId);
    return sendSuccess(res, result, 'Story deleted');
  }),

  listUserHighlights: asyncHandler(async (req: Request, res: Response) => {
    const highlights = await storyService.listUserHighlights(
      String(req.params.userId),
      req.auth?.userId,
    );
    return sendSuccess(res, highlights, 'User highlights retrieved');
  }),

  createHighlight: asyncHandler(async (req: Request, res: Response) => {
    const created = await storyService.createHighlight(req.auth!.userId, req.body);
    return sendSuccess(res, created, 'Story highlight created', 201);
  }),

  updateHighlight: asyncHandler(async (req: Request, res: Response) => {
    const updated = await storyService.updateHighlight(
      String(req.params.highlightId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, updated, 'Story highlight updated');
  }),

  deleteHighlight: asyncHandler(async (req: Request, res: Response) => {
    const resDel = await storyService.deleteHighlight(
      String(req.params.highlightId),
      req.auth!.userId,
    );
    return sendSuccess(res, resDel, 'Story highlight deleted');
  }),

  adminList: asyncHandler(async (req: Request, res: Response) => {
    const status = req.query.status ? (String(req.query.status) as StoryStatus) : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const result = await storyService.adminListStories(status, page, limit);
    return sendSuccess(res, result, 'Admin stories retrieved');
  }),

  adminModerate: asyncHandler(async (req: Request, res: Response) => {
    const actor: AuditActor = {
      userId: req.auth!.userId,
      email: req.auth!.email,
      ipAddress: req.ip,
    };
    const updated = await storyService.adminModerateStory(
      String(req.params.storyId),
      req.body,
      actor,
    );
    return sendSuccess(res, updated, 'Story moderation updated');
  }),
};
