import {
  AdminMessagingAnalyticsSummary,
  ContentReportStatus,
  MessageItem,
  MessageReportItem,
  PaginatedResponse,
  UserProfile,
} from '@vyonex/shared-types';
import { NotFoundError } from '../../common/errors/AppError';
import {
  adminService,
  assertNotSelfTargetedPrivilegeChange,
  AuditActor,
} from '../admin/admin.service';
import { notificationService } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import { toUserProfileDTO } from '../users/user.types';
import { ConversationModel } from './models/conversation.model';
import { MessageModel } from './models/message.model';
import { MessageReportModel } from './models/messageReport.model';
import { UserPresenceModel } from './models/userPresence.model';
import { toMessageReportDTO } from './messaging.service';

export const messagingAdminService = {
  async getAnalytics(): Promise<AdminMessagingAnalyticsSummary> {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      totalConversations,
      directConversations,
      projectGroupConversations,
      leadConversations,
      totalMessages,
      messagesLast24h,
      openMessageReports,
      suspendedMessagingUsers,
      onlineUsersNow,
    ] = await Promise.all([
      ConversationModel.countDocuments(),
      ConversationModel.countDocuments({ type: 'DIRECT' }),
      ConversationModel.countDocuments({ type: 'PROJECT_GROUP' }),
      ConversationModel.countDocuments({ leadId: { $exists: true, $ne: null } }),
      MessageModel.countDocuments(),
      MessageModel.countDocuments({ createdAt: { $gte: since24h } }),
      MessageReportModel.countDocuments({ status: 'OPEN' }),
      UserModel.countDocuments({ messagingSuspended: true }),
      UserPresenceModel.countDocuments({ isOnline: true }),
    ]);

    return {
      totalConversations,
      directConversations,
      projectGroupConversations,
      leadConversations,
      totalMessages,
      messagesLast24h,
      openMessageReports,
      suspendedMessagingUsers,
      onlineUsersNow,
    };
  },

  async listReports(
    status?: ContentReportStatus,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<MessageReportItem>> {
    const filter = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      MessageReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      MessageReportModel.countDocuments(filter),
    ]);

    const reporterIds = Array.from(new Set(docs.map((d) => d.reporterId)));
    const messageIds = Array.from(new Set(docs.map((d) => d.messageId)));

    const [users, messages] = await Promise.all([
      UserModel.find({ _id: { $in: reporterIds } }).select('email').lean(),
      MessageModel.find({ _id: { $in: messageIds } }).select('content isDeleted').lean(),
    ]);

    const emailMap = new Map(users.map((u) => [u._id.toString(), u.email]));
    const msgMap = new Map(
      messages.map((m) => [
        m._id.toString(),
        m.isDeleted ? '[Message deleted]' : m.content.slice(0, 120),
      ]),
    );

    return {
      items: docs.map((d) =>
        toMessageReportDTO(d, {
          reporterEmail: emailMap.get(d.reporterId.toString()),
          messageSnippet: msgMap.get(d.messageId.toString()),
        }),
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  // Privileged moderation inspection: strictly scoped to reported message context + mandatory audit log!
  async inspectReportedContext(
    actor: AuditActor,
    reportId: string,
    reason?: string,
  ): Promise<{ report: MessageReportItem; contextMessages: MessageItem[] }> {
    const report = await MessageReportModel.findById(reportId);
    if (!report) throw new NotFoundError('Message report not found', 'REPORT_NOT_FOUND');

    const reportedMsg = await MessageModel.findById(report.messageId);
    if (!reportedMsg) throw new NotFoundError('Reported message not found', 'MESSAGE_NOT_FOUND');

    const contextDocs = await MessageModel.find({
      conversationId: report.conversationId,
      createdAt: {
        $gte: new Date(reportedMsg.createdAt.getTime() - 30 * 60 * 1000),
        $lte: new Date(reportedMsg.createdAt.getTime() + 30 * 60 * 1000),
      },
    })
      .sort({ createdAt: 1 })
      .limit(15);

    const senderIds = Array.from(
      new Set(contextDocs.map((m) => m.senderId?.toString()).filter((id): id is string => Boolean(id))),
    );
    const senders = senderIds.length
      ? await UserModel.find({ _id: { $in: senderIds } }).select('fullName').lean()
      : [];
    const senderMap = new Map(senders.map((s) => [s._id.toString(), s.fullName]));

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_PRIVILEGED_MESSAGE_ACCESS',
      targetType: 'MESSAGE_REPORT',
      targetId: report._id.toString(),
      metadata: {
        conversationId: report.conversationId.toString(),
        reportedMessageId: report.messageId.toString(),
        contextCount: contextDocs.length,
        ...(reason?.trim() ? { moderationReason: reason.trim() } : {}),
      },
    });

    const contextMessages: MessageItem[] = contextDocs.map((m) => ({
      id: m._id.toString(),
      conversationId: m.conversationId.toString(),
      senderId: m.senderId?.toString(),
      senderName: m.senderId ? senderMap.get(m.senderId.toString()) ?? 'User' : 'VYONEX System',
      type: m.type,
      content: m.isDeleted ? '[Message deleted]' : m.content,
      attachments: [],
      reactions: [],
      deliveredToCount: m.deliveredToUserIds.length,
      readByCount: m.readByUserIds.length,
      isReadByMe: false,
      isPinned: Boolean(m.isPinned),
      pinnedBy: m.pinnedBy?.toString(),
      pinnedAt: m.pinnedAt?.toISOString(),
      isEdited: m.isEdited,
      editedAt: m.editedAt?.toISOString(),
      isDeleted: m.isDeleted,
      deletedAt: m.deletedAt?.toISOString(),
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    }));

    return {
      report: toMessageReportDTO(report, {
        messageSnippet: reportedMsg.isDeleted ? '[Message deleted]' : reportedMsg.content,
      }),
      contextMessages,
    };
  },

  async resolveReport(
    actor: AuditActor,
    reportId: string,
    status: ContentReportStatus,
    resolutionNotes?: string,
  ): Promise<MessageReportItem> {
    const report = await MessageReportModel.findByIdAndUpdate(
      reportId,
      {
        $set: {
          status,
          reviewedBy: actor.userId,
          resolutionNotes,
        },
      },
      { new: true },
    );
    if (!report) throw new NotFoundError('Message report not found', 'REPORT_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_MESSAGE_REPORT_RESOLVED',
      targetType: 'MESSAGE_REPORT',
      targetId: report._id.toString(),
      metadata: { status, resolutionNotes },
    });

    return toMessageReportDTO(report);
  },

  async setMessagingPrivilege(
    actor: AuditActor,
    userId: string,
    suspended: boolean,
    reason?: string,
  ): Promise<UserProfile> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    assertNotSelfTargetedPrivilegeChange(
      actor,
      user._id.toString(),
      suspended,
      'messaging privileges',
    );

    user.messagingSuspended = suspended;
    await user.save();

    await adminService.recordAuditLog({
      actor,
      action: suspended
        ? 'ADMIN_MESSAGING_PRIVILEGE_SUSPENDED'
        : 'ADMIN_MESSAGING_PRIVILEGE_RESTORED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: { suspended, reason },
    });

    await notificationService.notify({
      recipientId: user._id.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Governance',
      type: 'MESSAGING_ADMIN_ACTION',
      title: suspended ? 'Messaging Privileges Suspended' : 'Messaging Privileges Restored',
      message: suspended
        ? `Your messaging privileges were suspended${reason ? `: ${reason}` : '.'}`
        : 'Your messaging privileges have been restored.',
      entityType: 'PROFILE',
      entityId: user._id.toString(),
    });

    return toUserProfileDTO(user);
  },
};
