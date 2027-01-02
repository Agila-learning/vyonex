import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { feedPostService } from './feedPost.service';

export const feedPostController = {
  uploadMedia: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.uploadPostMedia(req.file);
    return sendSuccess(res, data, 'Post media uploaded', 201);
  }),

  createPost: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.createPost(req.auth!.userId, req.body);
    return sendSuccess(res, data, 'Post published', 201);
  }),

  getFeed: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.getPostFeed(req.query as never, req.auth?.userId);
    return sendSuccess(res, data, 'Feed posts retrieved');
  }),

  getPostById: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.getPostById(String(req.params.id), req.auth?.userId);
    return sendSuccess(res, data, 'Post retrieved');
  }),

  deletePost: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.deletePost(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, data, 'Post deleted');
  }),

  likePost: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.toggleLike(String(req.params.id), req.auth!.userId, true);
    return sendSuccess(res, data, 'Post liked');
  }),

  unlikePost: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.toggleLike(String(req.params.id), req.auth!.userId, false);
    return sendSuccess(res, data, 'Post unliked');
  }),

  listComments: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await feedPostService.listComments(
      String(req.params.id),
      page,
      limit,
      req.auth?.userId,
    );
    return sendSuccess(res, data, 'Post comments retrieved');
  }),

  addComment: asyncHandler(async (req: Request, res: Response) => {
    const data = await feedPostService.addComment(
      String(req.params.id),
      req.auth!.userId,
      req.body.content,
    );
    return sendSuccess(res, data, 'Comment added', 201);
  }),
};
