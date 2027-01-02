import { Router } from 'express';
import { z } from 'zod';
import {
  respondConnectionRequestSchema,
  sendConnectionRequestSchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { networkController } from './network.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid request ID') });
const peerParam = z.object({
  peerUserId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid user ID'),
});
const userIdParam = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid user ID'),
});

export const networkRouter = Router();

networkRouter.use(authenticate);

networkRouter.post(
  '/connections/requests',
  validateRequest({ body: sendConnectionRequestSchema }),
  networkController.sendConnectionRequest,
);
networkRouter.post(
  '/connections/requests/:id/respond',
  validateRequest({ params: idParam, body: respondConnectionRequestSchema }),
  networkController.respondConnectionRequest,
);
networkRouter.get('/connections/requests', networkController.listConnectionRequests);
networkRouter.get('/connections', networkController.listConnections);
networkRouter.delete(
  '/connections/:peerUserId',
  validateRequest({ params: peerParam }),
  networkController.removeConnection,
);

networkRouter.get('/followers', networkController.listFollowers);
networkRouter.get('/following', networkController.listFollowing);
networkRouter.get(
  '/status/:peerUserId',
  validateRequest({ params: peerParam }),
  networkController.getStatus,
);

networkRouter.post(
  '/profiles/:userId/view',
  validateRequest({ params: userIdParam }),
  networkController.recordProfileView,
);
networkRouter.get('/profiles/me/views', networkController.listMyProfileViews);
