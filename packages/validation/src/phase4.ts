import { z } from 'zod';
import {
  MESSAGE_ATTACHMENT_KINDS,
  MESSAGE_DELETE_MODES,
  MESSAGE_TYPES,
  PREDEFINED_REACTIONS,
} from '@vyonex/shared-types';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const createDirectConversationSchema = z.object({
  participantId: z.string().regex(objectIdRegex, 'Valid participant user ID is required'),
  leadId: z.string().regex(objectIdRegex, 'Invalid lead ID').optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  isArchived: z.boolean().optional(),
  isMuted: z.boolean().optional(),
});

export const messageAttachmentSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: z.enum(MESSAGE_ATTACHMENT_KINDS),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(3).max(120),
  sizeBytes: z.coerce.number().int().min(1).max(15 * 1024 * 1024),
  storageKey: z.string().trim().min(5).max(300),
  url: z.string().trim().min(1).max(1200),
  durationSeconds: z.coerce.number().min(0).max(600).optional(),
});

export const sendMessageSchema = z
  .object({
    content: z.string().trim().max(4000, 'Message cannot exceed 4000 characters').default(''),
    type: z.enum(MESSAGE_TYPES).default('TEXT'),
    replyToMessageId: z
      .string()
      .regex(objectIdRegex, 'Invalid reply message ID')
      .optional(),
    clientMessageId: z.string().trim().min(4).max(80).optional(),
    attachments: z.array(messageAttachmentSchema).max(5).optional().default([]),
  })
  .refine(
    (data) => data.content.trim().length > 0 || (data.attachments?.length ?? 0) > 0,
    { message: 'Message cannot be empty', path: ['content'] },
  );

export const inspectMessageReportQuerySchema = z.object({
  reason: z.string().trim().max(400).optional(),
});

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message cannot exceed 4000 characters'),
});

export const deleteMessageSchema = z.object({
  mode: z.enum(MESSAGE_DELETE_MODES).default('FOR_EVERYONE'),
});

export const reactionSchema = z.object({
  emoji: z.enum(PREDEFINED_REACTIONS),
});

export const reportMessageSchema = z.object({
  reason: z.string().trim().min(3, 'Reason is required').max(150),
  details: z.string().trim().max(1000).optional(),
});

export const resolveMessageReportSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ACTION_TAKEN']),
  resolutionNotes: z.string().trim().max(500).optional(),
});

export const suspendMessagingSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().max(400).optional(),
});

export const updatePresencePrivacySchema = z.object({
  availability: z.enum(['AVAILABLE', 'BUSY', 'DO_NOT_DISTURB', 'AWAY', 'ON_LEAVE']).optional(),
  dndUntil: z.string().datetime().optional().nullable(),
  showOnlineStatus: z.boolean().optional(),
  showLastSeen: z.boolean().optional(),
});

export const conversationListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  archived: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const messageListQuerySchema = z.object({
  before: z.string().datetime().optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(30),
});
