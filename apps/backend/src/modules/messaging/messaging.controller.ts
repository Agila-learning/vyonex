import { Request, Response } from 'express';
import { deleteMessageSchema } from '@vyonex/validation';
import { BadRequestError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { messagingService } from './messaging.service';

export const messagingController = {
  listConversations: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      search?: string;
      archived?: string;
      page: number;
      limit: number;
    };
    const result = await messagingService.listConversations(req.auth!.userId, q);
    return sendSuccess(res, result, 'Conversations retrieved');
  }),

  createOrGetDirectConversation: asyncHandler(async (req: Request, res: Response) => {
    const conv = await messagingService.createOrGetDirectConversation(
      req.auth!.userId,
      req.body.participantId,
      req.body.leadId,
    );
    return sendSuccess(res, conv, 'Direct conversation ready', 201);
  }),

  getConversation: asyncHandler(async (req: Request, res: Response) => {
    const conv = await messagingService.getConversation(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, conv, 'Conversation retrieved');
  }),

  updateConversation: asyncHandler(async (req: Request, res: Response) => {
    const conv = await messagingService.updateConversationPreferences(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, conv, 'Conversation updated');
  }),

  markRead: asyncHandler(async (req: Request, res: Response) => {
    const result = await messagingService.markConversationRead(
      String(req.params.id),
      req.auth!.userId,
    );
    return sendSuccess(res, result, 'Conversation marked as read');
  }),

  markAllRead: asyncHandler(async (req: Request, res: Response) => {
    const result = await messagingService.markAllConversationsRead(req.auth!.userId);
    return sendSuccess(res, result, 'All accessible conversations marked as read');
  }),

  uploadAttachment: asyncHandler(async (req: Request, res: Response) => {
    const rawDur = req.body?.durationSeconds;
    const durationSeconds =
      rawDur !== undefined && Number.isFinite(Number(rawDur))
        ? Math.min(600, Math.max(0, Number(rawDur)))
        : undefined;
    const attachment = await messagingService.uploadConversationAttachment({
      conversationId: String(req.params.id),
      senderId: req.auth!.userId,
      file: req.file,
      durationSeconds,
      senderSessionFamily: req.auth?.sessionFamily,
    });
    return sendSuccess(res, attachment, 'Attachment uploaded securely', 201);
  }),

  listAttachments: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 30) || 30;
    const result = await messagingService.listConversationAttachments(
      String(req.params.id),
      req.auth!.userId,
      page,
      limit,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, result, 'Shared media & documents retrieved');
  }),

  archive: asyncHandler(async (req: Request, res: Response) => {
    const archived = req.body?.archived !== false;
    const conv = await messagingService.updateConversationPreferences(
      String(req.params.id),
      req.auth!.userId,
      { isArchived: archived },
    );
    return sendSuccess(res, conv, archived ? 'Conversation archived' : 'Conversation unarchived');
  }),

  mute: asyncHandler(async (req: Request, res: Response) => {
    const muted = req.body?.muted !== false;
    const conv = await messagingService.updateConversationPreferences(
      String(req.params.id),
      req.auth!.userId,
      { isMuted: muted },
    );
    return sendSuccess(res, conv, muted ? 'Conversation muted' : 'Conversation unmuted');
  }),

  deletePersonalView: asyncHandler(async (req: Request, res: Response) => {
    await messagingService.deleteConversationForMe(String(req.params.id), req.auth!.userId);
    return sendSuccess(res, { deleted: true }, 'Conversation removed from personal inbox');
  }),

  listMessages: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as { before?: string; q?: string; limit: number };
    const result = await messagingService.listMessages(
      String(req.params.id),
      req.auth!.userId,
      q,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, result, 'Messages retrieved');
  }),

  sendMessage: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.sendMessage({
      conversationId: String(req.params.id),
      senderId: req.auth!.userId,
      content: req.body.content ?? '',
      type: req.body.type,
      replyToMessageId: req.body.replyToMessageId,
      clientMessageId: req.body.clientMessageId,
      attachments: req.body.attachments,
      senderSessionFamily: req.auth?.sessionFamily,
    });
    return sendSuccess(res, msg, 'Message sent', 201);
  }),

  pinMessage: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.pinMessage(
      String(req.params.messageId),
      req.auth!.userId,
      true,
    );
    return sendSuccess(res, msg, 'Message pinned');
  }),

  unpinMessage: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.pinMessage(
      String(req.params.messageId),
      req.auth!.userId,
      false,
    );
    return sendSuccess(res, msg, 'Message unpinned');
  }),

  editMessage: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.editMessage(
      String(req.params.messageId),
      req.auth!.userId,
      req.body.content,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, msg, 'Message edited');
  }),

  deleteMessage: asyncHandler(async (req: Request, res: Response) => {
    const rawMode =
      typeof req.query?.mode === 'string'
        ? req.query.mode
        : typeof req.body?.mode === 'string'
          ? req.body.mode
          : undefined;
    const parsed = deleteMessageSchema.safeParse(rawMode !== undefined ? { mode: rawMode } : {});
    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? 'Invalid message deletion mode',
        'INVALID_DELETE_MODE',
      );
    }
    const msg = await messagingService.deleteMessage(
      String(req.params.messageId),
      req.auth!.userId,
      parsed.data.mode,
      req.auth?.sessionFamily,
    );
    return sendSuccess(
      res,
      msg,
      parsed.data.mode === 'FOR_ME' ? 'Message hidden for you' : 'Message deleted for everyone',
    );
  }),

  addReaction: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.addReaction(
      String(req.params.messageId),
      req.auth!.userId,
      req.body.emoji,
    );
    return sendSuccess(res, msg, 'Reaction added');
  }),

  removeReaction: asyncHandler(async (req: Request, res: Response) => {
    const msg = await messagingService.removeReaction(
      String(req.params.messageId),
      req.auth!.userId,
      req.body?.emoji,
    );
    return sendSuccess(res, msg, 'Reaction removed');
  }),

  reportMessage: asyncHandler(async (req: Request, res: Response) => {
    const report = await messagingService.reportMessage({
      messageId: String(req.params.messageId),
      reporterId: req.auth!.userId,
      reason: req.body.reason,
      details: req.body.details,
    });
    return sendSuccess(res, report, 'Message reported for moderation review', 201);
  }),

  getProjectChat: asyncHandler(async (req: Request, res: Response) => {
    const conv = await messagingService.initializeOrGetProjectChat(
      String(req.params.projectId),
      req.auth!.userId,
    );
    return sendSuccess(res, conv, 'Project chat retrieved');
  }),

  initializeProjectChat: asyncHandler(async (req: Request, res: Response) => {
    const conv = await messagingService.initializeOrGetProjectChat(
      String(req.params.projectId),
      req.auth!.userId,
    );
    return sendSuccess(res, conv, 'Project chat initialized', 201);
  }),

  getPresence: asyncHandler(async (req: Request, res: Response) => {
    const raw = String(req.query.userIds ?? '');
    const userIds = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const list = await messagingService.getPresenceForUsers(userIds, req.auth!.userId);
    return sendSuccess(res, list, 'Presence retrieved');
  }),

  updatePresencePrivacy: asyncHandler(async (req: Request, res: Response) => {
    const updated = await messagingService.updatePresencePrivacy(req.auth!.userId, req.body);
    return sendSuccess(res, updated, 'Presence preferences updated');
  }),
};
