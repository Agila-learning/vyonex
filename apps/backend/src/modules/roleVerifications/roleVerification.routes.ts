import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { submitRoleVerificationSchema } from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { roleVerificationController } from './roleVerification.controller';

export const roleVerificationRouter = Router();

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const verificationIdParam = z.object({
  verificationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid verification ID'),
});

roleVerificationRouter.get('/policies', roleVerificationController.getPolicies);

roleVerificationRouter.use(authenticate);

roleVerificationRouter.get('/me', roleVerificationController.listMine);
roleVerificationRouter.post(
  '/',
  validateRequest({ body: submitRoleVerificationSchema }),
  roleVerificationController.submitOrSave,
);
roleVerificationRouter.post(
  '/evidence/upload',
  evidenceUpload.single('file'),
  roleVerificationController.uploadEvidence,
);
roleVerificationRouter.post(
  '/:verificationId/evidence-links',
  validateRequest({ params: verificationIdParam }),
  roleVerificationController.getMyEvidenceLinks,
);
