import { Router } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { notificationController } from './notification.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid notification ID') });

export const notificationRouter = Router();

notificationRouter.use(authenticate);
notificationRouter.get('/', notificationController.list);
notificationRouter.get('/unread-count', notificationController.unreadCount);
notificationRouter.patch('/read-all', notificationController.markAllRead);
notificationRouter.patch(
  '/:id/read',
  validateRequest({ params: idParam }),
  notificationController.markRead,
);
