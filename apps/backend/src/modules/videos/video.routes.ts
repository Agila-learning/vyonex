import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  appealVideoSchema,
  createVideoSchema,
  updateVideoSchema,
  videoFeedQuerySchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { videoController } from './video.controller';

const ALLOWED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'application/octet-stream', // some mobile pickers send generic stream for .mov/.mp4
]);
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const objectIdParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID'),
});

function createVideoUploadMiddleware() {
  const maxBytes = (Number(process.env.MAX_VIDEO_SIZE_MB ?? 200) || 200) * 1024 * 1024;
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (file.fieldname === 'video') {
        if (!ALLOWED_VIDEO_MIME.has(file.mimetype)) {
          cb(
            new BadRequestError(
              'Unsupported video format. Upload MP4, MOV, or WEBM.',
              'INVALID_VIDEO_FORMAT',
            ),
          );
          return;
        }
      } else if (file.fieldname === 'thumbnail') {
        if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
          cb(
            new BadRequestError(
              'Unsupported thumbnail format. Upload JPEG, PNG, or WEBP.',
              'INVALID_THUMBNAIL_FORMAT',
            ),
          );
          return;
        }
      }
      cb(null, true);
    },
  });
}

export const videoRouter = Router();
const upload = createVideoUploadMiddleware();

videoRouter.get(
  '/feed',
  optionalAuthenticate,
  validateRequest({ query: videoFeedQuerySchema }),
  videoController.getFeed,
);
videoRouter.get('/trending', optionalAuthenticate, videoController.getTrending);
videoRouter.get('/mine', authenticate, videoController.getMine);
videoRouter.get('/saved', authenticate, videoController.getSaved);
videoRouter.get('/creator/:userId', optionalAuthenticate, videoController.getByCreator);

videoRouter.post(
  '/',
  authenticate,
  validateRequest({ body: createVideoSchema }),
  videoController.createDraft,
);

videoRouter.post(
  '/:id/upload',
  authenticate,
  validateRequest({ params: objectIdParam }),
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  videoController.uploadMedia,
);

videoRouter.post(
  '/:id/submit',
  authenticate,
  validateRequest({ params: objectIdParam }),
  videoController.submitForReview,
);

videoRouter.post(
  '/:id/appeal',
  authenticate,
  validateRequest({ params: objectIdParam, body: appealVideoSchema }),
  videoController.appeal,
);

const chunkUploadMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

videoRouter.post(
  '/:id/upload-chunks/init',
  authenticate,
  validateRequest({ params: objectIdParam }),
  videoController.initChunkUpload,
);

videoRouter.put(
  '/upload-chunks/:sessionId/part',
  authenticate,
  chunkUploadMulter.single('chunk'),
  videoController.uploadChunkPart,
);

videoRouter.post(
  '/upload-chunks/:sessionId/part',
  authenticate,
  chunkUploadMulter.single('chunk'),
  videoController.uploadChunkPart,
);

videoRouter.post(
  '/upload-chunks/:sessionId/complete',
  authenticate,
  videoController.completeChunkUpload,
);

videoRouter.delete(
  '/upload-chunks/:sessionId',
  authenticate,
  videoController.abortChunkUpload,
);

videoRouter.post(
  '/:id/retry-processing',
  authenticate,
  validateRequest({ params: objectIdParam }),
  videoController.retryProcessing,
);

videoRouter.get(
  '/:id',
  optionalAuthenticate,
  validateRequest({ params: objectIdParam }),
  videoController.getById,
);

videoRouter.patch(
  '/:id',
  authenticate,
  validateRequest({ params: objectIdParam, body: updateVideoSchema }),
  videoController.update,
);

videoRouter.delete(
  '/:id',
  authenticate,
  validateRequest({ params: objectIdParam }),
  videoController.remove,
);
