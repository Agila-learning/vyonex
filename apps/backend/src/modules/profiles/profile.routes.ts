import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import {
  updateProfileViewPrivacySchema,
  updateStatusNoteSchema,
  upsertProfessionalProfileSchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import { getEnv } from '../../config/env';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
} from '../../common/utils/fileValidation';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { profileController } from './profile.controller';

function createImageUploadMiddleware() {
  const maxBytes = (Number(process.env.MAX_IMAGE_SIZE_MB ?? 10) || 10) * 1024 * 1024;
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype.toLowerCase())) {
        cb(new BadRequestError('Only JPEG, PNG, and WEBP images are allowed', 'INVALID_IMAGE_TYPE'));
        return;
      }
      if (!ext || !ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
        cb(new BadRequestError('Only .jpg, .jpeg, .png, and .webp image extensions are allowed', 'UNSUPPORTED_EXTENSION'));
        return;
      }
      cb(null, true);
    },
  });
}

export const profileRouter = Router();
const upload = createImageUploadMiddleware();

profileRouter.get('/me', authenticate, profileController.getMine);
profileRouter.patch(
  '/me',
  authenticate,
  validateRequest({ body: upsertProfessionalProfileSchema }),
  profileController.updateMine,
);
profileRouter.post(
  '/me/media',
  authenticate,
  upload.fields([
    { name: 'avatar', maxCount: 1 },
    { name: 'cover', maxCount: 1 },
  ]),
  profileController.uploadMedia,
);
profileRouter.get('/check-username', optionalAuthenticate, profileController.checkUsername);
profileRouter.post(
  '/me/request-verification',
  authenticate,
  profileController.requestBusinessVerification,
);
profileRouter.patch(
  '/me/status-note',
  authenticate,
  validateRequest({ body: updateStatusNoteSchema }),
  profileController.updateStatusNote,
);
profileRouter.patch(
  '/me/view-privacy',
  authenticate,
  validateRequest({ body: updateProfileViewPrivacySchema }),
  profileController.updateViewPrivacy,
);

// Ensure getEnv() is referenced cleanly if needed in runtime config
void getEnv;
