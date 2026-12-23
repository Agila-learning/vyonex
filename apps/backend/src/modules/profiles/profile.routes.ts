import { Router } from 'express';
import multer from 'multer';
import { upsertProfessionalProfileSchema } from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import { getEnv } from '../../config/env';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { profileController } from './profile.controller';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function createImageUploadMiddleware() {
  const maxBytes = (Number(process.env.MAX_IMAGE_SIZE_MB ?? 10) || 10) * 1024 * 1024;
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
        cb(new BadRequestError('Only JPEG, PNG, and WEBP images are allowed', 'INVALID_IMAGE_TYPE'));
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

// Ensure getEnv() is referenced cleanly if needed in runtime config
void getEnv;
