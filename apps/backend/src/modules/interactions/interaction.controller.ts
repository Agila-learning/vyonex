import { Request, Response } from 'express';
import { ACCOUNT_ROLES, PERMISSIONS } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { blockService } from './block.service';
import { interactionService } from './interaction.service';

function isAuthorizedAdminViewer(req: Request): boolean {
  return Boolean(
    req.auth?.scope === 'ADMIN' &&
      req.auth.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN) &&
      (req.auth.permissions.includes(PERMISSIONS.ADMIN_USER_READ) ||
        req.auth.permissions.includes(PERMISSIONS.ADMIN_DASHBOARD_VIEW)),
  );
}

export const interactionController = {
  likeVideo: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.likeVideo(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Video liked');
  }),

  unlikeVideo: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.unlikeVideo(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Video unliked');
  }),

  saveVideo: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.saveVideo(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Video saved');
  }),

  unsaveVideo: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.unsaveVideo(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, result, 'Video removed from saved');
  }),

  trackShare: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.trackShare(String(req.params.id));
    return sendSuccess(res, result, 'Video share tracked');
  }),

  listComments: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const parentCommentId = req.query.parentCommentId
      ? String(req.query.parentCommentId)
      : undefined;
    const result = await interactionService.listComments(
      String(req.params.id),
      page,
      limit,
      parentCommentId,
      req.auth?.userId,
    );
    return sendSuccess(res, result, 'Comments retrieved');
  }),

  createComment: asyncHandler(async (req: Request, res: Response) => {
    const comment = await interactionService.createComment(
      String(req.params.id),
      req.auth!.userId,
      req.body.content,
      req.body.parentCommentId,
    );
    return sendSuccess(res, comment, 'Comment posted', 201);
  }),

  updateComment: asyncHandler(async (req: Request, res: Response) => {
    const comment = await interactionService.updateComment(
      String(req.params.commentId),
      req.auth!.userId,
      req.body.content,
    );
    return sendSuccess(res, comment, 'Comment updated');
  }),

  deleteComment: asyncHandler(async (req: Request, res: Response) => {
    await interactionService.deleteComment(String(req.params.commentId), req.auth!.userId);
    return sendSuccess(res, { deleted: true }, 'Comment deleted');
  }),

  likeComment: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.likeComment(
      String(req.params.commentId),
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'Comment liked');
  }),

  unlikeComment: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.unlikeComment(
      String(req.params.commentId),
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'Comment unliked');
  }),

  followUser: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.followUser(req.auth!.userId, String(req.params.id));
    return sendSuccess(res, result, 'User followed');
  }),

  unfollowUser: asyncHandler(async (req: Request, res: Response) => {
    const result = await interactionService.unfollowUser(
      req.auth!.userId,
      String(req.params.id),
    );
    return sendSuccess(res, result, 'User unfollowed');
  }),

  listFollowers: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await interactionService.listFollowers(
      String(req.params.id),
      page,
      limit,
      req.auth?.userId,
      isAuthorizedAdminViewer(req),
    );
    return sendSuccess(res, result, 'Followers retrieved');
  }),

  listFollowing: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await interactionService.listFollowing(
      String(req.params.id),
      page,
      limit,
      req.auth?.userId,
      isAuthorizedAdminViewer(req),
    );
    return sendSuccess(res, result, 'Following list retrieved');
  }),

  blockUser: asyncHandler(async (req: Request, res: Response) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const result = await blockService.blockUser(
      req.auth!.userId,
      String(req.params.id),
      reason,
    );
    return sendSuccess(res, result, 'User blocked');
  }),

  unblockUser: asyncHandler(async (req: Request, res: Response) => {
    const result = await blockService.unblockUser(
      req.auth!.userId,
      String(req.params.id),
    );
    return sendSuccess(res, result, 'User unblocked');
  }),

  listBlockedUsers: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await blockService.listBlockedUsers(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Blocked users retrieved');
  }),
};
