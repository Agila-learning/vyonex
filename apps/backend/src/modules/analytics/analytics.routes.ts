import { Router } from 'express';
import { z } from 'zod';
import { recordVideoAnalyticsSchema } from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { requireEntitlement } from '../subscriptions/entitlement.middleware';
import { analyticsController } from './analytics.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID') });

export const videoAnalyticsRouter = Router();

videoAnalyticsRouter.post(
  '/:id/analytics',
  optionalAuthenticate,
  validateRequest({ params: idParam, body: recordVideoAnalyticsSchema }),
  analyticsController.recordEvent,
);

videoAnalyticsRouter.get(
  '/:id/analytics',
  authenticate,
  requireEntitlement('ADVANCED_VIDEO_ANALYTICS'),
  validateRequest({ params: idParam }),
  analyticsController.getVideoAnalytics,
);

export const myAnalyticsRouter = Router();

myAnalyticsRouter.get('/me/overview', authenticate, analyticsController.getMyOverview);
