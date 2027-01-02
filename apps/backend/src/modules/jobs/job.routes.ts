import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  applyJobSchema,
  createJobSchema,
  listJobsQuerySchema,
  updateJobApplicationStatusSchema,
  updateJobSchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
} from '../../common/utils/fileValidation';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { jobController } from './job.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid job ID') });
const appIdParam = z.object({
  applicationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid application ID'),
});

const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(new BadRequestError('Resumes must be PDF, DOC, DOCX, or TXT files', 'INVALID_RESUME_TYPE'));
      return;
    }
    if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
      cb(new BadRequestError('Unsupported resume file extension', 'UNSUPPORTED_EXTENSION'));
      return;
    }
    cb(null, true);
  },
});

export const jobRouter = Router();

jobRouter.get(
  '/',
  optionalAuthenticate,
  validateRequest({ query: listJobsQuerySchema }),
  jobController.listJobs,
);
jobRouter.get('/me/posted', authenticate, jobController.listMinePosted);
jobRouter.get('/me/applied', authenticate, jobController.listMineApplied);
jobRouter.post(
  '/resume/upload',
  authenticate,
  resumeUpload.single('file'),
  jobController.uploadResume,
);
jobRouter.patch(
  '/applications/:applicationId/status',
  authenticate,
  validateRequest({ params: appIdParam, body: updateJobApplicationStatusSchema }),
  jobController.updateApplicationStatus,
);

jobRouter.post(
  '/',
  authenticate,
  validateRequest({ body: createJobSchema }),
  jobController.createJob,
);
jobRouter.get(
  '/:id',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  jobController.getJobById,
);
jobRouter.patch(
  '/:id',
  authenticate,
  validateRequest({ params: idParam, body: updateJobSchema }),
  jobController.updateJob,
);
jobRouter.post(
  '/:id/apply',
  authenticate,
  validateRequest({ params: idParam, body: applyJobSchema }),
  jobController.applyForJob,
);
jobRouter.get(
  '/:id/applications',
  authenticate,
  validateRequest({ params: idParam }),
  jobController.listApplications,
);
