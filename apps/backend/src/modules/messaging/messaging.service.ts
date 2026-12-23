import mongoose from 'mongoose';
import {
  ConversationItem,
  ConversationMemberInfo,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MessageItem,
  MessageReactionSummary,
  MessageReplySnippet,
  MessageReportItem,
  MessageType,
  PREDEFINED_REACTIONS,
  PaginatedResponse,
  PredefinedReaction,
  SOCKET_EVENTS,
  UserPresenceInfo,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { ProjectModel } from '../projects/models/project.model';
import { ProjectCollaboratorModel } from '../projects/models/projectCollaborator.model';
import { UserModel } from '../users/user.model';
import { ConversationDocument, ConversationModel } from './models/conversation.model';
import {
  ConversationMemberDocument,
  ConversationMemberModel,
} from './models/conversationMember.model';
import { MessageDocument, MessageModel } from './models/message.model';
import { MessageReactionModel } from './models/messageReaction.model';
import { MessageReadReceiptModel } from './models/messageReadReceipt.model';
import { MessageReportDocument, MessageReportModel } from './models/messageReport.model';
import { UserPresenceDocument, UserPresenceModel } from './models/userPresence.model';
import { emitToConversation, emitToUser } from './socketBus';

export function sanitizeMessageContent(raw: string): string {
  // Strip unsafe control chars & angle brackets to mitigate stored XSS while keeping readable text
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?script[^>]*>/gi, '')
    .trim();
}

export function toPresenceDTO(doc: UserPresenceDocument | null, userId: string): UserPresenceInfo {
  if (!doc) {
    return {
      userId,
      isOnline: false,
      availability: 'OFFLINE',
      showOnlineStatus: true,
      showLastSeen: true,
    };
  }
  return {
    userId,
    isOnline: doc.showOnlineStatus ? doc.isOnline : false,
    availability: doc.showOnlineStatus ? doc.availability : 'OFFLINE',
    lastSeenAt: doc.showLastSeen ? doc.lastSeenAt?.toISOString() : undefined,
    showOnlineStatus: doc.showOnlineStatus,
    showLastSeen: doc.showLastSeen,
  };
}

export function toMessageReportDTO(
  doc: MessageReportDocument,
  extras: { reporterEmail?: string; messageSnippet?: string } = {},
): MessageReportItem {
  return {
    id: doc._id.toString(),
    messageId: doc.messageId.toString(),
    conversationId: doc.conversationId.toString(),
    reporterId: doc.reporterId.toString(),
    reporterEmail: extras.reporterEmail,
    reportedUserId: doc.reportedUserId?.toString(),
    messageSnippet: extras.messageSnippet,
    reason: doc.reason,
    details: doc.details,
    status: doc.status,
    resolutionNotes: doc.resolutionNotes,
    createdAt: doc.createdAt.toISOString(),
  };
}

async function hydrateMessages(
  docs: MessageDocument[],
  viewerUserId?: string,
): Promise<MessageItem[]> {
  if (docs.length === 0) return [];

  const senderIds = Array.from(
    new Set(docs.map((d) => d.senderId?.toString()).filter((id): id is string => Boolean(id))),
  );
  const replyIds = Array.from(
    new Set(
      docs.map((d) => d.replyToMessageId?.toString()).filter((id): id is string => Boolean(id)),
    ),
  );
  const messageIds = docs.map((d) => d._id);

  const [users, profiles, replyDocs, reactionDocs] = await Promise.all([
    senderIds.length ? UserModel.find({ _id: { $in: senderIds } }).lean() : Promise.resolve([]),
    senderIds.length ? ProfileModel.find({ userId: { $in: senderIds } }).lean() : Promise.resolve([]),
    replyIds.length ? MessageModel.find({ _id: { $in: replyIds } }).lean() : Promise.resolve([]),
    MessageReactionModel.find({ messageId: { $in: messageIds } }).lean(),
  ]);

  // Also load sender names for replied-to messages
  const replySenderIds = Array.from(
    new Set(replyDocs.map((r) => r.senderId?.toString()).filter((id): id is string => Boolean(id))),
  ).filter((id) => !senderIds.includes(id));

  const extraUsers = replySenderIds.length
    ? await UserModel.find({ _id: { $in: replySenderIds } }).select('fullName').lean()
    : [];

  const userMap = new Map([...users, ...extraUsers].map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const replyMap = new Map(replyDocs.map((r) => [r._id.toString(), r]));

  const reactionsByMessage = new Map<string, typeof reactionDocs>();
  for (const rx of reactionDocs) {
    const mid = rx.messageId.toString();
    const arr = reactionsByMessage.get(mid) ?? [];
    arr.push(rx);
    reactionsByMessage.set(mid, arr);
  }

  return docs.map((doc) => {
    const mid = doc._id.toString();
    const sid = doc.senderId?.toString();
    const sender = sid ? userMap.get(sid) : undefined;
    const profile = sid ? profileMap.get(sid) : undefined;

    let replyTo: MessageReplySnippet | null = null;
    if (doc.replyToMessageId) {
      const rDoc = replyMap.get(doc.replyToMessageId.toString());
      if (rDoc) {
        const rSender = rDoc.senderId ? userMap.get(rDoc.senderId.toString()) : undefined;
        replyTo = {
          id: rDoc._id.toString(),
          senderId: rDoc.senderId?.toString() ?? '',
          senderName: rSender?.fullName ?? 'System',
          content: rDoc.isDeleted ? '[Message deleted]' : rDoc.content,
          isDeleted: rDoc.isDeleted,
        };
      }
    }

    const msgReactions = reactionsByMessage.get(mid) ?? [];
    const reactions: MessageReactionSummary[] = [];
    for (const emoji of PREDEFINED_REACTIONS) {
      const matches = msgReactions.filter((r) => r.emoji === emoji);
      if (matches.length > 0) {
        reactions.push({
          emoji,
          count: matches.length,
          reactedByMe: Boolean(
            viewerUserId && matches.some((r) => r.userId.toString() === viewerUserId),
          ),
        });
      }
    }

    const readByIds = (doc.readByUserIds ?? []).map((id) => id.toString());

    return {
      id: mid,
      conversationId: doc.conversationId.toString(),
      senderId: sid,
      senderName: doc.type === 'SYSTEM' ? 'VYONEX System' : sender?.fullName ?? 'VYONEX Member',
      senderUsername: profile?.username,
      senderAvatarUrl: sender?.avatarUrl,
      type: doc.type,
      // Do not expose deleted message content
      content: doc.isDeleted ? '[Message deleted]' : doc.content,
      clientMessageId: doc.clientMessageId,
      replyTo,
      reactions,
      deliveredToCount: doc.deliveredToUserIds?.length ?? 0,
      readByCount: readByIds.length,
      isReadByMe: Boolean(viewerUserId && readByIds.includes(viewerUserId)),
      isEdited: doc.isEdited,
      editedAt: doc.editedAt?.toISOString(),
      isDeleted: doc.isDeleted,
      deletedAt: doc.deletedAt?.toISOString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

async function hydrateConversations(
  convDocs: ConversationDocument[],
  viewerUserId: string,
): Promise<ConversationItem[]> {
  if (convDocs.length === 0) return [];

  const convIds = convDocs.map((c) => c._id);
  const allParticipantIds = Array.from(
    new Set(convDocs.flatMap((c) => c.participantIds.map((p) => p.toString()))),
  );
  const projectIds = Array.from(
    new Set(
      convDocs.map((c) => c.projectId?.toString()).filter((id): id is string => Boolean(id)),
    ),
  );

  const [memberships, users, profiles, presences, projects] = await Promise.all([
    ConversationMemberModel.find({ conversationId: { $in: convIds } }).lean(),
    allParticipantIds.length
      ? UserModel.find({ _id: { $in: allParticipantIds } }).lean()
      : Promise.resolve([]),
    allParticipantIds.length
      ? ProfileModel.find({ userId: { $in: allParticipantIds } }).lean()
      : Promise.resolve([]),
    allParticipantIds.length
      ? UserPresenceModel.find({ userId: { $in: allParticipantIds } }).lean()
      : Promise.resolve([]),
    projectIds.length
      ? ProjectModel.find({ _id: { $in: projectIds } }).select('title').lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const presenceMap = new Map(presences.map((pr) => [pr.userId.toString(), pr]));
  const projectMap = new Map(projects.map((p) => [p._id.toString(), p.title]));

  const membersByConv = new Map<string, typeof memberships>();
  for (const m of memberships) {
    const cid = m.conversationId.toString();
    const arr = membersByConv.get(cid) ?? [];
    arr.push(m);
    membersByConv.set(cid, arr);
  }

  return convDocs.map((conv) => {
    const cid = conv._id.toString();
    const convMembers = membersByConv.get(cid) ?? [];
    const viewerMember = convMembers.find((m) => m.userId.toString() === viewerUserId);

    const participants: ConversationMemberInfo[] = convMembers.map((m) => {
      const uid = m.userId.toString();
      const user = userMap.get(uid);
      const profile = profileMap.get(uid);
      const pres = presenceMap.get(uid);
      return {
        userId: uid,
        fullName: user?.fullName ?? 'VYONEX Member',
        username: profile?.username ?? uid.slice(-8),
        avatarUrl: user?.avatarUrl,
        activeRole: user?.activeRole ?? 'FREELANCER',
        isVerified: Boolean(user?.isVerified),
        isOnline: pres?.showOnlineStatus !== false ? Boolean(pres?.isOnline) : false,
        lastSeenAt: pres?.showLastSeen !== false ? pres?.lastSeenAt?.toISOString() : undefined,
        roleInChat: m.roleInChat,
        joinedAt: m.joinedAt.toISOString(),
      };
    });

    const otherDirect =
      conv.type === 'DIRECT'
        ? participants.find((p) => p.userId !== viewerUserId) ?? participants[0]
        : undefined;

    const projectTitle = conv.projectId ? projectMap.get(conv.projectId.toString()) : undefined;
    const displayTitle =
      conv.type === 'DIRECT'
        ? otherDirect?.fullName ?? 'Direct Message'
        : conv.title || projectTitle || 'Project Chat';

    return {
      id: cid,
      type: conv.type,
      title: displayTitle,
      projectId: conv.projectId?.toString(),
      projectTitle,
      participants,
      lastMessagePreview: conv.lastMessagePreview,
      lastMessageAt: conv.lastMessageAt?.toISOString(),
      lastMessageSenderId: conv.lastMessageSenderId?.toString(),
      unreadCount: viewerMember?.unreadCount ?? 0,
      isArchived: Boolean(viewerMember?.isArchived),
      isMuted: Boolean(viewerMember?.isMuted),
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    };
  });
}

export const messagingService = {
  async assertConversationAccess(
    conversationId: string,
    userId: string,
  ): Promise<{
    conversation: ConversationDocument;
    membership: ConversationMemberDocument;
  }> {
    if (!mongoose.isValidObjectId(conversationId)) {
      throw new NotFoundError('Conversation not found', 'CONVERSATION_NOT_FOUND');
    }

    const conversation = await ConversationModel.findById(conversationId);
    if (!conversation) {
      throw new NotFoundError('Conversation not found', 'CONVERSATION_NOT_FOUND');
    }

    // For project group rooms, enforce live Phase 3 project membership!
    if (conversation.type === 'PROJECT_GROUP' && conversation.projectId) {
      const project = await ProjectModel.findById(conversation.projectId);
      if (!project || project.status === 'REMOVED') {
        throw new ForbiddenError('Associated project is unavailable', 'PROJECT_UNAVAILABLE');
      }
      const isProjectOwner = project.ownerId.toString() === userId;
      const isCollaborator = Boolean(
        await ProjectCollaboratorModel.exists({ projectId: project._id, userId }),
      );
      if (!isProjectOwner && !isCollaborator) {
        await ConversationMemberModel.deleteOne({ conversationId: conversation._id, userId });
        await ConversationModel.updateOne(
          { _id: conversation._id },
          { $pull: { participantIds: userId } },
        );
        throw new ForbiddenError(
          'Access revoked: you are not an active collaborator on this project',
          'PROJECT_CHAT_ACCESS_DENIED',
        );
      }
    }

    const membership = await ConversationMemberModel.findOne({
      conversationId: conversation._id,
      userId,
    });
    if (!membership) {
      throw new ForbiddenError(
        'You are not a participant in this conversation',
        'CONVERSATION_ACCESS_DENIED',
      );
    }

    return { conversation, membership };
  },

  async createOrGetDirectConversation(
    userId: string,
    participantId: string,
  ): Promise<ConversationItem> {
    if (userId === participantId) {
      throw new BadRequestError('Cannot start a direct conversation with yourself', 'INVALID_PARTICIPANT');
    }

    const [sender, target] = await Promise.all([
      UserModel.findById(userId),
      UserModel.findById(participantId),
    ]);
    if (!sender || !target) {
      throw new NotFoundError('Participant user not found', 'USER_NOT_FOUND');
    }
    if (target.status === 'BLOCKED' || target.status === 'SUSPENDED') {
      throw new ForbiddenError('Cannot message a suspended or blocked account', 'USER_UNAVAILABLE');
    }

    const directKey = [userId, participantId].sort().join(':');
    let conversation = await ConversationModel.findOne({ directKey });

    if (!conversation) {
      try {
        conversation = await ConversationModel.create({
          type: 'DIRECT',
          directKey,
          participantIds: [userId, participantId],
        });
      } catch (err) {
        // Handle concurrent creation race safely
        conversation = await ConversationModel.findOne({ directKey });
        if (!conversation) throw err;
      }
    }

    await Promise.all([
      ConversationMemberModel.updateOne(
        { conversationId: conversation._id, userId },
        {
          $setOnInsert: { conversationId: conversation._id, userId, roleInChat: 'MEMBER' },
          $unset: { deletedForUserAt: '' },
        },
        { upsert: true },
      ),
      ConversationMemberModel.updateOne(
        { conversationId: conversation._id, userId: participantId },
        {
          $setOnInsert: {
            conversationId: conversation._id,
            userId: participantId,
            roleInChat: 'MEMBER',
          },
        },
        { upsert: true },
      ),
    ]);

    const [hydrated] = await hydrateConversations([conversation], userId);
    return hydrated;
  },

  async initializeOrGetProjectChat(
    projectId: string,
    requesterId: string,
  ): Promise<ConversationItem> {
    const project = await ProjectModel.findById(projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const isOwner = project.ownerId.toString() === requesterId;
    const isCollaborator = Boolean(
      await ProjectCollaboratorModel.exists({ projectId: project._id, userId: requesterId }),
    );
    if (!isOwner && !isCollaborator) {
      throw new ForbiddenError(
        'Only accepted project collaborators can access the project chat room',
        'PROJECT_CHAT_ACCESS_DENIED',
      );
    }

    const collaborators = await ProjectCollaboratorModel.find({ projectId: project._id }).lean();
    const validUserIds = Array.from(
      new Set([project.ownerId.toString(), ...collaborators.map((c) => c.userId.toString())]),
    );

    let conversation = await ConversationModel.findOne({ projectId: project._id });
    let newlyCreated = false;

    if (!conversation) {
      conversation = await ConversationModel.create({
        type: 'PROJECT_GROUP',
        projectId: project._id,
        title: `${project.title} – Team Chat`,
        participantIds: validUserIds,
      });
      newlyCreated = true;
    } else {
      conversation.participantIds = validUserIds as unknown as typeof conversation.participantIds;
      conversation.title = `${project.title} – Team Chat`;
      await conversation.save();
    }

    // Sync ConversationMembers with live ProjectCollaborators
    await ConversationMemberModel.deleteMany({
      conversationId: conversation._id,
      userId: { $nin: validUserIds },
    });

    await Promise.all(
      validUserIds.map((uid) =>
        ConversationMemberModel.updateOne(
          { conversationId: conversation!._id, userId: uid },
          {
            $set: {
              roleInChat: uid === project.ownerId.toString() ? 'OWNER' : 'MEMBER',
            },
            $setOnInsert: {
              conversationId: conversation!._id,
              userId: uid,
            },
          },
          { upsert: true },
        ),
      ),
    );

    if (newlyCreated) {
      await this.postSystemMessage(
        conversation._id.toString(),
        `Project collaboration chat initialized for "${project.title}".`,
      );
    }

    const [hydrated] = await hydrateConversations([conversation], requesterId);
    return hydrated;
  },

  async syncProjectCollaboratorChange(params: {
    projectId: string;
    userId: string;
    action: 'ADD' | 'REMOVE';
    systemText?: string;
  }): Promise<void> {
    const conversation = await ConversationModel.findOne({ projectId: params.projectId });
    if (!conversation) {
      if (params.action === 'ADD') {
        await this.initializeOrGetProjectChat(params.projectId, params.userId);
      }
      return;
    }

    if (params.action === 'ADD') {
      await ConversationModel.updateOne(
        { _id: conversation._id },
        { $addToSet: { participantIds: params.userId } },
      );
      await ConversationMemberModel.updateOne(
        { conversationId: conversation._id, userId: params.userId },
        {
          $setOnInsert: {
            conversationId: conversation._id,
            userId: params.userId,
            roleInChat: 'MEMBER',
          },
        },
        { upsert: true },
      );
    } else {
      await ConversationModel.updateOne(
        { _id: conversation._id },
        { $pull: { participantIds: params.userId } },
      );
      await ConversationMemberModel.deleteOne({
        conversationId: conversation._id,
        userId: params.userId,
      });
    }

    if (params.systemText) {
      await this.postSystemMessage(conversation._id.toString(), params.systemText);
    }
  },

  async postSystemMessage(
    conversationId: string,
    content: string,
    type: MessageType = 'SYSTEM',
  ): Promise<MessageItem> {
    const msg = await MessageModel.create({
      conversationId,
      type,
      content: sanitizeMessageContent(content),
      deliveredToUserIds: [],
      readByUserIds: [],
    });

    await ConversationModel.updateOne(
      { _id: conversationId },
      {
        $set: {
          lastMessageId: msg._id,
          lastMessagePreview: msg.content.slice(0, 140),
          lastMessageAt: msg.createdAt,
        },
      },
    );

    const [hydrated] = await hydrateMessages([msg]);
    emitToConversation(conversationId, SOCKET_EVENTS.NEW_MESSAGE, hydrated);
    return hydrated;
  },

  async listConversations(
    userId: string,
    query: { search?: string; archived?: string; page: number; limit: number },
  ): Promise<PaginatedResponse<ConversationItem>> {
    const memberFilter: Record<string, unknown> = {
      userId,
      deletedForUserAt: { $exists: false },
    };
    if (query.archived === 'true') memberFilter.isArchived = true;
    else if (query.archived === 'false') memberFilter.isArchived = false;

    const myMemberships = await ConversationMemberModel.find(memberFilter)
      .select('conversationId')
      .lean();
    const convIds = myMemberships.map((m) => m.conversationId);

    if (convIds.length === 0) {
      return {
        items: [],
        pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
      };
    }

    const convDocs = await ConversationModel.find({ _id: { $in: convIds } })
      .sort({ lastMessageAt: -1, updatedAt: -1 });

    let hydrated = await hydrateConversations(convDocs, userId);

    // Filter out any project group rooms where user is no longer a collaborator
    const projectConvIds = hydrated
      .filter((c) => c.type === 'PROJECT_GROUP' && c.projectId)
      .map((c) => c.projectId!);
    if (projectConvIds.length > 0) {
      const activeCollabs = await ProjectCollaboratorModel.find({
        projectId: { $in: projectConvIds },
        userId,
      })
        .select('projectId')
        .lean();
      const activeSet = new Set(activeCollabs.map((a) => a.projectId.toString()));
      hydrated = hydrated.filter(
        (c) => c.type !== 'PROJECT_GROUP' || !c.projectId || activeSet.has(c.projectId),
      );
    }

    if (query.search) {
      const q = query.search.trim().toLowerCase();
      hydrated = hydrated.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.lastMessagePreview ?? '').toLowerCase().includes(q) ||
          c.participants.some((p) => p.fullName.toLowerCase().includes(q)),
      );
    }

    const total = hydrated.length;
    const start = (query.page - 1) * query.limit;
    const items = hydrated.slice(start, start + query.limit);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getConversation(conversationId: string, userId: string): Promise<ConversationItem> {
    const { conversation } = await this.assertConversationAccess(conversationId, userId);
    const [hydrated] = await hydrateConversations([conversation], userId);
    return hydrated;
  },

  async updateConversationPreferences(
    conversationId: string,
    userId: string,
    input: { title?: string; isArchived?: boolean; isMuted?: boolean },
  ): Promise<ConversationItem> {
    const { conversation, membership } = await this.assertConversationAccess(conversationId, userId);

    if (input.title !== undefined && conversation.type === 'PROJECT_GROUP') {
      if (membership.roleInChat !== 'OWNER' && membership.roleInChat !== 'ADMIN') {
        throw new ForbiddenError('Only project owners can rename project chat rooms', 'FORBIDDEN');
      }
      conversation.title = input.title;
      await conversation.save();
    }

    if (input.isArchived !== undefined) membership.isArchived = input.isArchived;
    if (input.isMuted !== undefined) membership.isMuted = input.isMuted;
    await membership.save();

    const [hydrated] = await hydrateConversations([conversation], userId);
    return hydrated;
  },

  async deleteConversationForMe(conversationId: string, userId: string): Promise<void> {
    const { membership } = await this.assertConversationAccess(conversationId, userId);
    membership.deletedForUserAt = new Date();
    membership.unreadCount = 0;
    await membership.save();
  },

  async listMessages(
    conversationId: string,
    userId: string,
    query: { before?: string; q?: string; limit: number },
  ): Promise<{ items: MessageItem[]; hasMore: boolean; nextBefore: string | null }> {
    const { membership } = await this.assertConversationAccess(conversationId, userId);

    const filter: Record<string, unknown> = { conversationId };
    const createdAtFilter: Record<string, Date> = {};

    if (membership.deletedForUserAt) {
      createdAtFilter.$gt = membership.deletedForUserAt;
    }
    if (query.before) {
      const beforeDate = new Date(query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        createdAtFilter.$lt = beforeDate;
      }
    }
    if (Object.keys(createdAtFilter).length > 0) {
      filter.createdAt = createdAtFilter;
    }
    if (query.q) {
      const rx = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.content = rx;
      filter.isDeleted = false;
    }

    const docs = await MessageModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(query.limit + 1);

    const hasMore = docs.length > query.limit;
    const sliced = hasMore ? docs.slice(0, query.limit) : docs;
    const hydrated = await hydrateMessages(sliced, userId);

    const oldest = sliced[sliced.length - 1];
    return {
      items: hydrated.reverse(), // chronological order for chat UI
      hasMore,
      nextBefore: hasMore && oldest ? oldest.createdAt.toISOString() : null,
    };
  },

  async sendMessage(params: {
    conversationId: string;
    senderId: string;
    content: string;
    type?: MessageType;
    replyToMessageId?: string;
    clientMessageId?: string;
  }): Promise<MessageItem> {
    const sender = await UserModel.findById(params.senderId);
    if (!sender) throw new NotFoundError('Sender not found', 'USER_NOT_FOUND');
    if (sender.messagingSuspended) {
      throw new ForbiddenError(
        'Your messaging privileges are currently suspended by an administrator',
        'MESSAGING_SUSPENDED',
      );
    }

    const { conversation } = await this.assertConversationAccess(
      params.conversationId,
      params.senderId,
    );

    // Duplicate event / retry prevention via clientMessageId
    if (params.clientMessageId) {
      const existing = await MessageModel.findOne({
        conversationId: conversation._id,
        senderId: sender._id,
        clientMessageId: params.clientMessageId,
      });
      if (existing) {
        const [hydrated] = await hydrateMessages([existing], params.senderId);
        return hydrated;
      }
    }

    if (params.replyToMessageId) {
      const replyTarget = await MessageModel.findOne({
        _id: params.replyToMessageId,
        conversationId: conversation._id,
      });
      if (!replyTarget) {
        throw new BadRequestError('Reply target message not found in this conversation', 'INVALID_REPLY_TARGET');
      }
    }

    const sanitized = sanitizeMessageContent(params.content);
    if (!sanitized) {
      throw new BadRequestError('Message content cannot be empty', 'EMPTY_MESSAGE');
    }

    // Track online recipients as delivered immediately
    const otherMemberIds = conversation.participantIds
      .map((id) => id.toString())
      .filter((id) => id !== params.senderId);

    const onlinePresences = await UserPresenceModel.find({
      userId: { $in: otherMemberIds },
      isOnline: true,
    }).lean();
    const onlineRecipientIds = onlinePresences.map((p) => p.userId.toString());
    const activeViewerIds = new Set(
      onlinePresences
        .filter((p) => p.activeConversationId?.toString() === conversation._id.toString())
        .map((p) => p.userId.toString()),
    );

    const msg = await MessageModel.create({
      conversationId: conversation._id,
      senderId: sender._id,
      type: params.type ?? 'TEXT',
      content: sanitized,
      clientMessageId: params.clientMessageId,
      replyToMessageId: params.replyToMessageId,
      deliveredToUserIds: onlineRecipientIds,
      readByUserIds: [sender._id],
    });

    conversation.lastMessageId = msg._id;
    conversation.lastMessagePreview = sanitized.slice(0, 140);
    conversation.lastMessageAt = msg.createdAt;
    conversation.lastMessageSenderId = sender._id;
    await conversation.save();

    // Update unread counts for non-sender participants & clear personal deletion
    await ConversationMemberModel.updateMany(
      { conversationId: conversation._id, userId: { $ne: sender._id } },
      { $inc: { unreadCount: 1 }, $unset: { deletedForUserAt: '' } },
    );

    const [hydrated] = await hydrateMessages([msg], params.senderId);

    // Emit real-time message to conversation room and personal inbox rooms
    emitToConversation(conversation._id.toString(), SOCKET_EVENTS.NEW_MESSAGE, hydrated);
    for (const pid of otherMemberIds) {
      emitToUser(pid, SOCKET_EVENTS.NEW_MESSAGE, hydrated);
    }

    // Smart notifications: skip muted members & members actively viewing this conversation
    const otherMemberships = await ConversationMemberModel.find({
      conversationId: conversation._id,
      userId: { $in: otherMemberIds },
    }).lean();

    await Promise.all(
      otherMemberships.map(async (m) => {
        const uid = m.userId.toString();
        if (m.isMuted || activeViewerIds.has(uid)) return;

        const notif = await notificationService.notify({
          recipientId: uid,
          actorId: params.senderId,
          actorName: sender.fullName,
          actorAvatarUrl: sender.avatarUrl,
          type:
            conversation.type === 'PROJECT_GROUP' ? 'NEW_PROJECT_MESSAGE' : 'NEW_DIRECT_MESSAGE',
          title:
            conversation.type === 'PROJECT_GROUP'
              ? `New message in ${conversation.title ?? 'Project Chat'}`
              : `Message from ${sender.fullName}`,
          message: sanitized.slice(0, 140),
          entityType: 'CONVERSATION',
          entityId: conversation._id.toString(),
        });
        if (notif) {
          emitToUser(uid, SOCKET_EVENTS.NOTIFICATION_NEW, notif);
        }
      }),
    );

    return hydrated;
  },

  async editMessage(messageId: string, userId: string, content: string): Promise<MessageItem> {
    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

    await this.assertConversationAccess(msg.conversationId.toString(), userId);

    if (msg.senderId?.toString() !== userId) {
      throw new ForbiddenError('You can only edit your own messages', 'FORBIDDEN');
    }
    if (msg.isDeleted || msg.type !== 'TEXT') {
      throw new BadRequestError('This message cannot be edited', 'MESSAGE_NOT_EDITABLE');
    }

    const ageMinutes = (Date.now() - msg.createdAt.getTime()) / (60 * 1000);
    if (ageMinutes > MESSAGE_EDIT_WINDOW_MINUTES) {
      throw new BadRequestError(
        `Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes of sending`,
        'EDIT_WINDOW_EXPIRED',
      );
    }

    msg.content = sanitizeMessageContent(content);
    msg.isEdited = true;
    msg.editedAt = new Date();
    await msg.save();

    const [hydrated] = await hydrateMessages([msg], userId);
    emitToConversation(msg.conversationId.toString(), SOCKET_EVENTS.MESSAGE_UPDATED, hydrated);
    return hydrated;
  },

  async deleteMessage(messageId: string, userId: string): Promise<MessageItem> {
    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

    const { membership } = await this.assertConversationAccess(
      msg.conversationId.toString(),
      userId,
    );

    const isSender = msg.senderId?.toString() === userId;
    const isGroupOwner = membership.roleInChat === 'OWNER';
    if (!isSender && !isGroupOwner) {
      throw new ForbiddenError('You can only delete your own messages', 'FORBIDDEN');
    }

    msg.isDeleted = true;
    msg.deletedAt = new Date();
    msg.deletedBy = userId as unknown as typeof msg.deletedBy;
    msg.content = '[Message deleted]';
    await msg.save();

    const [hydrated] = await hydrateMessages([msg], userId);
    emitToConversation(msg.conversationId.toString(), SOCKET_EVENTS.MESSAGE_DELETED, hydrated);
    return hydrated;
  },

  async addReaction(
    messageId: string,
    userId: string,
    emoji: PredefinedReaction,
  ): Promise<MessageItem> {
    const msg = await MessageModel.findById(messageId);
    if (!msg || msg.isDeleted) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');
    await this.assertConversationAccess(msg.conversationId.toString(), userId);

    await MessageReactionModel.updateOne(
      { messageId: msg._id, userId, emoji },
      { $setOnInsert: { messageId: msg._id, conversationId: msg.conversationId, userId, emoji } },
      { upsert: true },
    );

    const [hydrated] = await hydrateMessages([msg], userId);
    emitToConversation(msg.conversationId.toString(), SOCKET_EVENTS.REACTION_UPDATED, hydrated);
    return hydrated;
  },

  async removeReaction(
    messageId: string,
    userId: string,
    emoji?: PredefinedReaction,
  ): Promise<MessageItem> {
    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');
    await this.assertConversationAccess(msg.conversationId.toString(), userId);

    await MessageReactionModel.deleteMany({
      messageId: msg._id,
      userId,
      ...(emoji ? { emoji } : {}),
    });

    const [hydrated] = await hydrateMessages([msg], userId);
    emitToConversation(msg.conversationId.toString(), SOCKET_EVENTS.REACTION_UPDATED, hydrated);
    return hydrated;
  },

  async markConversationRead(
    conversationId: string,
    userId: string,
  ): Promise<{ readCount: number }> {
    const { membership } = await this.assertConversationAccess(conversationId, userId);

    const unreadMessages = await MessageModel.find({
      conversationId,
      readByUserIds: { $ne: userId },
    })
      .select('_id')
      .lean();

    if (unreadMessages.length > 0) {
      const ids = unreadMessages.map((m) => m._id);
      await MessageModel.updateMany(
        { _id: { $in: ids } },
        { $addToSet: { readByUserIds: userId, deliveredToUserIds: userId } },
      );
      await Promise.all(
        ids.map((id) =>
          MessageReadReceiptModel.updateOne(
            { messageId: id, userId },
            { $setOnInsert: { messageId: id, conversationId, userId, readAt: new Date() } },
            { upsert: true },
          ),
        ),
      );
    }

    membership.unreadCount = 0;
    membership.lastReadAt = new Date();
    await membership.save();

    emitToConversation(conversationId, SOCKET_EVENTS.READ_RECEIPT, {
      conversationId,
      userId,
      readAt: membership.lastReadAt.toISOString(),
    });

    return { readCount: unreadMessages.length };
  },

  async reportMessage(params: {
    messageId: string;
    reporterId: string;
    reason: string;
    details?: string;
  }): Promise<MessageReportItem> {
    const msg = await MessageModel.findById(params.messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

    await this.assertConversationAccess(msg.conversationId.toString(), params.reporterId);

    const existing = await MessageReportModel.findOne({
      messageId: msg._id,
      reporterId: params.reporterId,
    });
    if (existing) {
      throw new ConflictError('You have already reported this message', 'ALREADY_REPORTED');
    }

    const report = await MessageReportModel.create({
      messageId: msg._id,
      conversationId: msg.conversationId,
      reporterId: params.reporterId,
      reportedUserId: msg.senderId,
      reason: params.reason,
      details: params.details,
      status: 'OPEN',
    });

    return toMessageReportDTO(report, {
      messageSnippet: msg.isDeleted ? '[Message deleted]' : msg.content.slice(0, 120),
    });
  },

  async getPresenceForUsers(userIds: string[]): Promise<UserPresenceInfo[]> {
    const validIds = userIds.filter((id) => mongoose.isValidObjectId(id)).slice(0, 50);
    if (validIds.length === 0) return [];
    const docs = await UserPresenceModel.find({ userId: { $in: validIds } });
    const map = new Map(docs.map((d) => [d.userId.toString(), d]));
    return validIds.map((id) => toPresenceDTO(map.get(id) ?? null, id));
  },

  async updatePresencePrivacy(
    userId: string,
    input: {
      availability?: 'AVAILABLE' | 'BUSY' | 'AWAY';
      showOnlineStatus?: boolean;
      showLastSeen?: boolean;
    },
  ): Promise<UserPresenceInfo> {
    const update: Record<string, unknown> = {};
    if (input.availability !== undefined) update.availability = input.availability;
    if (input.showOnlineStatus !== undefined) update.showOnlineStatus = input.showOnlineStatus;
    if (input.showLastSeen !== undefined) update.showLastSeen = input.showLastSeen;

    const doc = await UserPresenceModel.findOneAndUpdate(
      { userId },
      { $set: update, $setOnInsert: { userId, lastSeenAt: new Date() } },
      { upsert: true, new: true },
    );

    return toPresenceDTO(doc, userId);
  },
};
