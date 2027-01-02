import { Router } from 'express';
import { z } from 'zod';
import {
  registerPushDeviceSchema,
  unregisterPushDeviceSchema,
  updateNotificationPreferencesSchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { notificationController } from './notification.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid notification ID') });

export const notificationRouter = Router();

notificationRouter.use(authenticate);
notificationRouter.get('/', notificationController.list);
notificationRouter.get('/unread-count', notificationController.unreadCount);
notificationRouter.get('/preferences', notificationController.getPreferences);
notificationRouter.patch(
  '/preferences',
  validateRequest({ body: updateNotificationPreferencesSchema }),
  notificationController.updatePreferences,
);
notificationRouter.get('/devices', notificationController.listDevices);
notificationRouter.get('/push-status', notificationController.getPushStatus);
notificationRouter.post(
  '/devices',
  validateRequest({ body: registerPushDeviceSchema }),
  notificationController.registerDevice,
);
notificationRouter.post(
  '/devices/unregister',
  validateRequest({ body: unregisterPushDeviceSchema }),
  notificationController.unregisterDevice,
);
notificationRouter.delete('/devices/:token', notificationController.unregisterDevice);
notificationRouter.patch('/read-all', notificationController.markAllRead);
notificationRouter.patch(
  '/:id/read',
  validateRequest({ params: idParam }),
  notificationController.markRead,
);
