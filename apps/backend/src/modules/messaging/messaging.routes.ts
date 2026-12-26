import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import {
  conversationListQuerySchema,
  createDirectConversationSchema,
  editMessageSchema,
  messageListQuerySchema,
  reactionSchema,
  reportMessageSchema,
  sendMessageSchema,
  updateConversationSchema,
  updatePresencePrivacySchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { messagingController } from './messaging.controller';

const idParam = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid conversation ID') });
const msgIdParam = z.object({
  messageId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid message ID'),
});
const projectIdParam = z.object({
  projectId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid project ID'),
});

// Rate limiter for REST message creation (supports test override via RATE_LIMIT_MESSAGE_MAX)
export function createMessageSendRateLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: () => Number(process.env.RATE_LIMIT_MESSAGE_MAX ?? 60),
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test' && !process.env.ENABLE_TEST_MESSAGE_RATE_LIMIT,
    message: {
      success: false,
      code: 'MESSAGE_RATE_LIMIT_EXCEEDED',
      message: 'Too many messages sent. Please wait a moment.',
    },
  });
}

export const messagingRouter = Router();
const messageLimiter = createMessageSendRateLimiter();
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

messagingRouter.use(authenticate);

// Bulk read
messagingRouter.post('/read-all', messagingController.markAllRead);

// Presence
messagingRouter.get('/presence', messagingController.getPresence);
messagingRouter.patch(
  '/presence',
  validateRequest({ body: updatePresencePrivacySchema }),
  messagingController.updatePresencePrivacy,
);

// Conversations
messagingRouter.get(
  '/conversations',
  validateRequest({ query: conversationListQuerySchema }),
  messagingController.listConversations,
);
messagingRouter.post(
  '/conversations',
  validateRequest({ body: createDirectConversationSchema }),
  messagingController.createOrGetDirectConversation,
);
messagingRouter.get(
  '/conversations/:id',
  validateRequest({ params: idParam }),
  messagingController.getConversation,
);
messagingRouter.patch(
  '/conversations/:id',
  validateRequest({ params: idParam, body: updateConversationSchema }),
  messagingController.updateConversation,
);
messagingRouter.delete(
  '/conversations/:id',
  validateRequest({ params: idParam }),
  messagingController.deletePersonalView,
);
messagingRouter.post(
  '/conversations/:id/read',
  validateRequest({ params: idParam }),
  messagingController.markRead,
);
messagingRouter.post(
  '/conversations/:id/archive',
  validateRequest({ params: idParam }),
  messagingController.archive,
);
messagingRouter.post(
  '/conversations/:id/mute',
  validateRequest({ params: idParam }),
  messagingController.mute,
);

// Conversation Messages
messagingRouter.get(
  '/conversations/:id/messages',
  validateRequest({ params: idParam, query: messageListQuerySchema }),
  messagingController.listMessages,
);
messagingRouter.post(
  '/conversations/:id/attachments',
  messageLimiter,
  validateRequest({ params: idParam }),
  attachmentUpload.single('file'),
  messagingController.uploadAttachment,
);
messagingRouter.get(
  '/conversations/:id/attachments',
  validateRequest({ params: idParam }),
  messagingController.listAttachments,
);
messagingRouter.post(
  '/conversations/:id/messages',
  messageLimiter,
  validateRequest({ params: idParam, body: sendMessageSchema }),
  messagingController.sendMessage,
);

// Project Chat
messagingRouter.get(
  '/projects/:projectId',
  validateRequest({ params: projectIdParam }),
  messagingController.getProjectChat,
);
messagingRouter.post(
  '/projects/:projectId/initialize',
  validateRequest({ params: projectIdParam }),
  messagingController.initializeProjectChat,
);

// Individual Message Actions
messagingRouter.patch(
  '/:messageId',
  validateRequest({ params: msgIdParam, body: editMessageSchema }),
  messagingController.editMessage,
);
messagingRouter.delete(
  '/:messageId',
  validateRequest({ params: msgIdParam }),
  messagingController.deleteMessage,
);
messagingRouter.post(
  '/:messageId/pin',
  validateRequest({ params: msgIdParam }),
  messagingController.pinMessage,
);
messagingRouter.delete(
  '/:messageId/pin',
  validateRequest({ params: msgIdParam }),
  messagingController.unpinMessage,
);
messagingRouter.post(
  '/:messageId/reactions',
  validateRequest({ params: msgIdParam, body: reactionSchema }),
  messagingController.addReaction,
);
messagingRouter.delete(
  '/:messageId/reactions',
  validateRequest({ params: msgIdParam }),
  messagingController.removeReaction,
);
messagingRouter.post(
  '/:messageId/reports',
  validateRequest({ params: msgIdParam, body: reportMessageSchema }),
  messagingController.reportMessage,
);
