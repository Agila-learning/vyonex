import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { PERMISSIONS } from '@vyonex/shared-types';
import {
  createInvitationSchema,
  createMilestoneSchema,
  createProjectReportSchema,
  createProjectSchema,
  createProjectUpdateSchema,
  createTaskSchema,
  projectDiscoveryQuerySchema,
  respondInvitationSchema,
  submitApplicationSchema,
  updateApplicationSchema,
  updateApplicationStatusSchema,
  updateMemberPermissionsSchema,
  updateMilestoneSchema,
  updateProjectSchema,
  updateTaskSchema,
} from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { requirePermissions } from '../roles/role.middleware';
import { projectController } from './project.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID') });
const appIdParam = z.object({
  applicationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid application ID'),
});
const invIdParam = z.object({
  invitationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid invitation ID'),
});
const memberParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID'),
  memberUserId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid member ID'),
});
const taskParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID'),
  taskId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid task ID'),
});
const milestoneParam = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID'),
  milestoneId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid milestone ID'),
});

const ALLOWED_ATTACHMENT_MIME = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const uploadAttachment = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_ATTACHMENT_MIME.has(file.mimetype)) {
      cb(
        new BadRequestError(
          'Unsupported attachment type. Upload PDF, DOC, DOCX, TXT, JPEG, PNG, or WEBP.',
          'INVALID_ATTACHMENT_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const projectRouter = Router();

// Static & user-scoped collection routes first
projectRouter.get('/config', projectController.getConfig);
projectRouter.get(
  '/',
  optionalAuthenticate,
  validateRequest({ query: projectDiscoveryQuerySchema }),
  projectController.discover,
);
projectRouter.post(
  '/',
  authenticate,
  requirePermissions(PERMISSIONS.PROJECT_CREATE),
  validateRequest({ body: createProjectSchema }),
  projectController.create,
);
projectRouter.get('/mine', authenticate, projectController.getMine);
projectRouter.get('/saved', authenticate, projectController.getSaved);
projectRouter.get('/my-applications', authenticate, projectController.listMyApplications);
projectRouter.get('/my-invitations', authenticate, projectController.listMyInvitations);

projectRouter.patch(
  '/applications/:applicationId',
  authenticate,
  validateRequest({ params: appIdParam, body: updateApplicationSchema }),
  projectController.updateMyApplication,
);
projectRouter.post(
  '/applications/:applicationId/withdraw',
  authenticate,
  validateRequest({ params: appIdParam }),
  projectController.withdrawApplication,
);
projectRouter.patch(
  '/applications/:applicationId/status',
  authenticate,
  validateRequest({ params: appIdParam, body: updateApplicationStatusSchema }),
  projectController.updateApplicationStatus,
);
projectRouter.post(
  '/invitations/:invitationId/respond',
  authenticate,
  validateRequest({ params: invIdParam, body: respondInvitationSchema }),
  projectController.respondInvitation,
);

// Project-specific routes
projectRouter.get(
  '/:id',
  optionalAuthenticate,
  validateRequest({ params: idParam }),
  projectController.getById,
);
projectRouter.patch(
  '/:id',
  authenticate,
  validateRequest({ params: idParam, body: updateProjectSchema }),
  projectController.update,
);
projectRouter.delete(
  '/:id',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.remove,
);
projectRouter.post(
  '/:id/attachments',
  authenticate,
  validateRequest({ params: idParam }),
  uploadAttachment.single('file'),
  projectController.uploadAttachment,
);
projectRouter.post(
  '/:id/save',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.save,
);
projectRouter.delete(
  '/:id/save',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.unsave,
);
projectRouter.post(
  '/:id/reports',
  authenticate,
  validateRequest({ params: idParam, body: createProjectReportSchema }),
  projectController.report,
);

// Applications & invitations on a project
projectRouter.post(
  '/:id/applications',
  authenticate,
  requirePermissions(PERMISSIONS.PROJECT_APPLY),
  validateRequest({ params: idParam, body: submitApplicationSchema }),
  projectController.submitApplication,
);
projectRouter.get(
  '/:id/applications',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.listProjectApplications,
);
projectRouter.post(
  '/:id/invitations',
  authenticate,
  validateRequest({ params: idParam, body: createInvitationSchema }),
  projectController.sendInvitation,
);

// Collaboration Workspace
projectRouter.get(
  '/:id/workspace',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.getWorkspace,
);
projectRouter.get(
  '/:id/members',
  authenticate,
  validateRequest({ params: idParam }),
  projectController.listMembers,
);
projectRouter.patch(
  '/:id/members/:memberUserId',
  authenticate,
  validateRequest({ params: memberParam, body: updateMemberPermissionsSchema }),
  projectController.updateMemberPermissions,
);
projectRouter.post(
  '/:id/tasks',
  authenticate,
  validateRequest({ params: idParam, body: createTaskSchema }),
  projectController.createTask,
);
projectRouter.patch(
  '/:id/tasks/:taskId',
  authenticate,
  validateRequest({ params: taskParam, body: updateTaskSchema }),
  projectController.updateTask,
);
projectRouter.post(
  '/:id/milestones',
  authenticate,
  validateRequest({ params: idParam, body: createMilestoneSchema }),
  projectController.createMilestone,
);
projectRouter.patch(
  '/:id/milestones/:milestoneId',
  authenticate,
  validateRequest({ params: milestoneParam, body: updateMilestoneSchema }),
  projectController.updateMilestone,
);
projectRouter.post(
  '/:id/updates',
  authenticate,
  validateRequest({ params: idParam, body: createProjectUpdateSchema }),
  projectController.postUpdate,
);
