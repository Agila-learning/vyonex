import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  createStoryHighlightSchema,
  createStorySchema,
  updateStoryHighlightSchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { storyController } from './story.controller';

const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const storyIdParam = z.object({ storyId: oid });
const userIdParam = z.object({ userId: oid });
const highlightIdParam = z.object({ highlightId: oid });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024 },
});

export const storyRouter = Router();

storyRouter.get('/feed', optionalAuthenticate, storyController.getFeed);
storyRouter.post(
  '/upload',
  authenticate,
  upload.single('media'),
  storyController.uploadMedia,
);
storyRouter.post(
  '/',
  authenticate,
  validateRequest({ body: createStorySchema }),
  storyController.create,
);
storyRouter.post(
  '/:storyId/view',
  optionalAuthenticate,
  validateRequest({ params: storyIdParam }),
  storyController.recordView,
);
storyRouter.post(
  '/:storyId/like',
  authenticate,
  validateRequest({ params: storyIdParam }),
  storyController.toggleLike,
);
storyRouter.get(
  '/:storyId/viewers',
  authenticate,
  validateRequest({ params: storyIdParam }),
  storyController.getViewers,
);
storyRouter.delete(
  '/:storyId',
  authenticate,
  validateRequest({ params: storyIdParam }),
  storyController.remove,
);

storyRouter.get(
  '/highlights/user/:userId',
  optionalAuthenticate,
  validateRequest({ params: userIdParam }),
  storyController.listUserHighlights,
);
storyRouter.post(
  '/highlights',
  authenticate,
  validateRequest({ body: createStoryHighlightSchema }),
  storyController.createHighlight,
);
storyRouter.patch(
  '/highlights/:highlightId',
  authenticate,
  validateRequest({ params: highlightIdParam, body: updateStoryHighlightSchema }),
  storyController.updateHighlight,
);
storyRouter.delete(
  '/highlights/:highlightId',
  authenticate,
  validateRequest({ params: highlightIdParam }),
  storyController.deleteHighlight,
);
