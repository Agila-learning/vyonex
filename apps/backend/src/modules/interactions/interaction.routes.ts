import { Router } from 'express';
import { z } from 'zod';
import { createCommentSchema, updateCommentSchema } from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { interactionController } from './interaction.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID') });
const commentIdParam = z.object({
  commentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid comment ID'),
});

export const videoInteractionRouter = Router();

videoInteractionRouter.post(
  '/:id/like',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.likeVideo,
);
videoInteractionRouter.delete(
  '/:id/like',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.unlikeVideo,
);

videoInteractionRouter.post(
  '/:id/save',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.saveVideo,
);
videoInteractionRouter.delete(
  '/:id/save',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.unsaveVideo,
);

videoInteractionRouter.post(
  '/:id/share',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  interactionController.trackShare,
);

videoInteractionRouter.get(
  '/:id/comments',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  interactionController.listComments,
);
videoInteractionRouter.post(
  '/:id/comments',
  authenticate,
  validateRequest({ params: idParam, body: createCommentSchema }),
  interactionController.createComment,
);

export const commentRouter = Router();

commentRouter.patch(
  '/:commentId',
  authenticate,
  validateRequest({ params: commentIdParam, body: updateCommentSchema }),
  interactionController.updateComment,
);
commentRouter.delete(
  '/:commentId',
  authenticate,
  validateRequest({ params: commentIdParam }),
  interactionController.deleteComment,
);
commentRouter.post(
  '/:commentId/like',
  authenticate,
  validateRequest({ params: commentIdParam }),
  interactionController.likeComment,
);
commentRouter.delete(
  '/:commentId/like',
  authenticate,
  validateRequest({ params: commentIdParam }),
  interactionController.unlikeComment,
);

export const socialUserRouter = Router();

socialUserRouter.get(
  '/me/blocked',
  authenticate,
  interactionController.listBlockedUsers,
);
socialUserRouter.post(
  '/:id/block',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.blockUser,
);
socialUserRouter.delete(
  '/:id/block',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.unblockUser,
);
socialUserRouter.post(
  '/:id/follow',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.followUser,
);
socialUserRouter.delete(
  '/:id/follow',
  authenticate,
  validateRequest({ params: idParam }),
  interactionController.unfollowUser,
);
socialUserRouter.get(
  '/:id/followers',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  interactionController.listFollowers,
);
socialUserRouter.get(
  '/:id/following',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  interactionController.listFollowing,
);
