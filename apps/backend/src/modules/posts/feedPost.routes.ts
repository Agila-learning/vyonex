import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  createFeedPostSchema,
  createPostCommentSchema,
  listPostsQuerySchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_EXTENSIONS,
  ALLOWED_VIDEO_MIME_TYPES,
} from '../../common/utils/fileValidation';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { feedPostController } from './feedPost.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid post ID') });

const postMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = file.mimetype.toLowerCase();
    const validImage = ALLOWED_IMAGE_MIME_TYPES.has(mime) && ALLOWED_IMAGE_EXTENSIONS.has(ext);
    const validVideo = ALLOWED_VIDEO_MIME_TYPES.has(mime) && ALLOWED_VIDEO_EXTENSIONS.has(ext);
    if (!validImage && !validVideo) {
      cb(
        new BadRequestError(
          'Post media must be JPEG/PNG/WEBP image or MP4/MOV/WEBM video',
          'INVALID_POST_MEDIA_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const feedPostRouter = Router();

feedPostRouter.get(
  '/feed',
  optionalAuthenticate,
  validateRequest({ query: listPostsQuerySchema }),
  feedPostController.getFeed,
);
feedPostRouter.post(
  '/media',
  authenticate,
  postMediaUpload.single('file'),
  feedPostController.uploadMedia,
);
feedPostRouter.post(
  '/',
  authenticate,
  validateRequest({ body: createFeedPostSchema }),
  feedPostController.createPost,
);
feedPostRouter.get(
  '/:id',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  feedPostController.getPostById,
);
feedPostRouter.delete(
  '/:id',
  authenticate,
  validateRequest({ params: idParam }),
  feedPostController.deletePost,
);
feedPostRouter.post(
  '/:id/like',
  authenticate,
  validateRequest({ params: idParam }),
  feedPostController.likePost,
);
feedPostRouter.delete(
  '/:id/like',
  authenticate,
  validateRequest({ params: idParam }),
  feedPostController.unlikePost,
);
feedPostRouter.get(
  '/:id/comments',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  feedPostController.listComments,
);
feedPostRouter.post(
  '/:id/comments',
  authenticate,
  validateRequest({ params: idParam, body: createPostCommentSchema }),
  feedPostController.addComment,
);
