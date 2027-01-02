import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  ConversationItem,
  ConversationLeadContext,
  ConversationMemberInfo,
  ConversationProjectContext,
  MESSAGE_DELETE_WINDOW_HOURS,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MessageAttachment,
  MessageAttachmentKind,
  MessageDeleteMode,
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
  UserSelectableAvailability,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { appendLocalMediaTokenIfNeeded } from '../../common/storage/mediaAccessToken';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_AUDIO_MIME_TYPES,
  verifySafeMediaMagicBytes,
} from '../../common/utils/fileValidation';
import path from 'path';
import { notificationService } from '../notifications/notification.service';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { buildConnectionPairKey, ConnectionModel } from '../network/connection.model';
import { ProfileModel } from '../profiles/profile.model';
import { BusinessLeadModel } from '../leads/models/businessLead.model';
import { BusinessTeamMemberModel } from '../leads/models/businessTeamMember.model';
import { ProjectModel } from '../projects/models/project.model';
import { ProjectCollaboratorModel } from '../projects/models/projectCollaborator.model';
import { ProjectTaskModel } from '../projects/models/projectTask.model';
import { SponsorshipCampaignModel } from '../sponsorships/models/campaign.model';
import { CampaignCollaborationModel } from '../sponsorships/models/collaboration.model';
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

export function toPresenceDTO(
  doc: UserPresenceDocument | null,
  userId: string,
  profileStatus?: { statusMessage?: string; statusEmoji?: string; statusExpiresAt?: Date },
): UserPresenceInfo {
  const noteValid = Boolean(
    profileStatus?.statusMessage &&
      (!profileStatus.statusExpiresAt || profileStatus.statusExpiresAt.getTime() > Date.now()),
  );
  const noteExtras = noteValid
    ? {
        statusMessage: profileStatus!.statusMessage,
        ...(profileStatus!.statusEmoji ? { statusEmoji: profileStatus!.statusEmoji } : {}),
      }
    : {};

  if (!doc) {
    return {
      userId,
      isOnline: false,
      availability: 'OFFLINE',
      ...noteExtras,
      showOnlineStatus: true,
      showLastSeen: true,
    };
  }
  const dndExpired = Boolean(
    doc.availability === 'DO_NOT_DISTURB' && doc.dndUntil && doc.dndUntil.getTime() <= Date.now(),
  );
  const effectiveAvailability = dndExpired ? (doc.isOnline ? 'AVAILABLE' : 'OFFLINE') : doc.availability;

  return {
    userId,
    isOnline: doc.showOnlineStatus ? doc.isOnline : false,
    availability: doc.showOnlineStatus ? effectiveAvailability : 'OFFLINE',
    ...(doc.showOnlineStatus && doc.dndUntil && !dndExpired
      ? { dndUntil: doc.dndUntil.toISOString() }
      : {}),
    ...noteExtras,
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
  viewerSessionFamily?: string,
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

  // Also load sender names for replied-to and pinned-by users
  const replySenderIds = Array.from(
    new Set(replyDocs.map((r) => r.senderId?.toString()).filter((id): id is string => Boolean(id))),
  ).filter((id) => !senderIds.includes(id));

  const pinnedByIds = Array.from(
    new Set(docs.map((d) => d.pinnedBy?.toString()).filter((id): id is string => Boolean(id))),
  ).filter((id) => !senderIds.includes(id) && !replySenderIds.includes(id));

  const extraIds = [...replySenderIds, ...pinnedByIds];
  const extraUsers = extraIds.length
    ? await UserModel.find({ _id: { $in: extraIds } }).select('fullName').lean()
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
    const pinnedByStr = doc.pinnedBy?.toString();
    const pinnedByUser = pinnedByStr ? userMap.get(pinnedByStr) : undefined;
    const rawAttachments = doc.isDeleted ? [] : doc.attachments ?? [];
    const attachments: MessageAttachment[] = rawAttachments.map((att) => ({
      id: att.id,
      kind: att.kind,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      storageKey: att.storageKey,
      ...(att.durationSeconds !== undefined ? { durationSeconds: att.durationSeconds } : {}),
      url: viewerUserId
        ? appendLocalMediaTokenIfNeeded(
            att.url,
            att.storageKey,
            {
              userId: viewerUserId,
              scope: 'USER',
              ...(viewerSessionFamily ? { sid: viewerSessionFamily } : {}),
            },
            900,
          ) ?? att.url
        : att.url,
    }));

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
      attachments,
      reactions,
      deliveredToCount: doc.deliveredToUserIds?.length ?? 0,
      readByCount: readByIds.length,
      isReadByMe: Boolean(viewerUserId && readByIds.includes(viewerUserId)),
      isPinned: Boolean(doc.isPinned && !doc.isDeleted),
      pinnedBy: doc.isDeleted ? undefined : pinnedByStr,
      pinnedByName: doc.isDeleted ? undefined : pinnedByUser?.fullName,
      pinnedAt: doc.isDeleted ? undefined : doc.pinnedAt?.toISOString(),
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
  const leadIds = Array.from(
    new Set(
      convDocs.map((c) => c.leadId?.toString()).filter((id): id is string => Boolean(id)),
    ),
  );
  const collabIds = Array.from(
    new Set(
      convDocs
        .map((c) => c.campaignCollaborationId?.toString())
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [memberships, users, profiles, presences, projects, openTaskCounts, leads, collabs, pinnedDocs] =
    await Promise.all([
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
        ? ProjectModel.find({ _id: { $in: projectIds } })
            .select('title status progressPercent')
            .lean()
        : Promise.resolve([]),
      projectIds.length
        ? ProjectTaskModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
            {
              $match: {
                projectId: { $in: projectIds.map((id) => new mongoose.Types.ObjectId(id)) },
                status: { $ne: 'COMPLETED' },
              },
            },
            { $group: { _id: '$projectId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      leadIds.length
        ? BusinessLeadModel.find({ _id: { $in: leadIds } })
            .select('referenceNumber businessUserId sourceLabel productOrService status')
            .lean()
        : Promise.resolve([]),
      collabIds.length
        ? CampaignCollaborationModel.find({ _id: { $in: collabIds } })
            .select('campaignId status')
            .lean()
        : Promise.resolve([]),
      MessageModel.find({
        conversationId: { $in: convIds },
        isPinned: true,
        isDeleted: false,
        deletedForUserIds: { $ne: viewerUserId },
      }).sort({ pinnedAt: -1 }),
    ]);

  const lastMsgIds = convDocs
    .map((c) => c.lastMessageId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));
  const hiddenLastMsgs = lastMsgIds.length
    ? await MessageModel.find({ _id: { $in: lastMsgIds }, deletedForUserIds: viewerUserId })
        .select('_id conversationId')
        .lean()
    : [];
  const hiddenLastByConv = new Map<string, MessageDocument | null>();
  if (hiddenLastMsgs.length > 0) {
    const affectedConvIds = Array.from(new Set(hiddenLastMsgs.map((m) => m.conversationId.toString())));
    await Promise.all(
      affectedConvIds.map(async (cid) => {
        const latestVisible = await MessageModel.findOne({
          conversationId: cid,
          deletedForUserIds: { $ne: viewerUserId },
        }).sort({ createdAt: -1 });
        hiddenLastByConv.set(cid, latestVisible);
      }),
    );
  }

  const collabCampaignIds = Array.from(new Set(collabs.map((c) => c.campaignId.toString())));
  const collabCampaigns = collabCampaignIds.length
    ? await SponsorshipCampaignModel.find({ _id: { $in: collabCampaignIds } }).select('title').lean()
    : [];
  const collabCampaignMap = new Map(collabCampaigns.map((c) => [c._id.toString(), c.title]));
  const collabMap = new Map(collabs.map((c) => [c._id.toString(), c]));

  // Resolve business names for safe CRM leadContext (strictly non-confidential fields only)
  const leadBizIds = Array.from(
    new Set(leads.map((l) => l.businessUserId.toString())),
  ).filter((id) => !allParticipantIds.includes(id));
  const extraBizUsers = leadBizIds.length
    ? await UserModel.find({ _id: { $in: leadBizIds } }).select('fullName businessName').lean()
    : [];

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const bizNameMap = new Map<string, string>();
  for (const u of [...users, ...extraBizUsers]) {
    bizNameMap.set(u._id.toString(), u.businessName || u.fullName || 'VYONEX Business');
  }
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const presenceMap = new Map(presences.map((pr) => [pr.userId.toString(), pr]));
  const projectMap = new Map(projects.map((p) => [p._id.toString(), p]));
  const openTasksMap = new Map(openTaskCounts.map((t) => [t._id.toString(), t.count]));
  const leadMap = new Map(leads.map((l) => [l._id.toString(), l]));
  const hydratedPinned = await hydrateMessages(pinnedDocs, viewerUserId);
  const pinnedByConv = new Map<string, MessageItem>();
  for (const pm of hydratedPinned) {
    if (!pinnedByConv.has(pm.conversationId)) {
      pinnedByConv.set(pm.conversationId, pm);
    }
  }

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

    const projectDoc = conv.projectId ? projectMap.get(conv.projectId.toString()) : undefined;
    const projectTitle = projectDoc?.title;
    const projectContext: ConversationProjectContext | undefined = projectDoc
      ? {
          projectId: conv.projectId!.toString(),
          title: projectDoc.title,
          status: projectDoc.status,
          progressPercent: projectDoc.progressPercent ?? 0,
          openTasksCount: openTasksMap.get(conv.projectId!.toString()) ?? 0,
        }
      : undefined;

    const leadDoc = conv.leadId ? leadMap.get(conv.leadId.toString()) : undefined;
    // Strictly sanitized customer-safe CRM context (never exposes internalNotes, deal values, or team fields)
    const leadContext: ConversationLeadContext | undefined = leadDoc
      ? {
          leadId: conv.leadId!.toString(),
          referenceNumber: leadDoc.referenceNumber,
          businessUserId: leadDoc.businessUserId.toString(),
          businessName: bizNameMap.get(leadDoc.businessUserId.toString()) ?? 'VYONEX Business',
          sourceLabel: leadDoc.sourceLabel,
          productOrService: leadDoc.productOrService,
          status: leadDoc.status,
        }
      : undefined;

    const displayTitle =
      conv.type === 'DIRECT'
        ? otherDirect?.fullName ?? 'Direct Message'
        : conv.title || projectTitle || 'Project Chat';

    const collabDoc = conv.campaignCollaborationId
      ? collabMap.get(conv.campaignCollaborationId.toString())
      : undefined;
    const campaignContext = collabDoc
      ? {
          collaborationId: conv.campaignCollaborationId!.toString(),
          campaignId: collabDoc.campaignId.toString(),
          campaignTitle: collabCampaignMap.get(collabDoc.campaignId.toString()) ?? 'Sponsorship Campaign',
          status: collabDoc.status,
        }
      : undefined;

    const fallbackLast = hiddenLastByConv.has(cid) ? hiddenLastByConv.get(cid) : undefined;
    const effectiveLastPreview = hiddenLastByConv.has(cid)
      ? fallbackLast
        ? fallbackLast.isDeleted
          ? '[Message deleted]'
          : fallbackLast.content ||
            (fallbackLast.attachments?.[0]?.kind === 'VOICE'
              ? '[Voice Note]'
              : fallbackLast.attachments?.[0]?.fileName
                ? `[Attachment] ${fallbackLast.attachments[0].fileName}`
                : '')
        : undefined
      : conv.lastMessagePreview;
    const effectiveLastAt = hiddenLastByConv.has(cid)
      ? fallbackLast?.createdAt?.toISOString()
      : conv.lastMessageAt?.toISOString();
    const effectiveLastSenderId = hiddenLastByConv.has(cid)
      ? fallbackLast?.senderId?.toString()
      : conv.lastMessageSenderId?.toString();

    return {
      id: cid,
      type: conv.type,
      title: displayTitle,
      projectId: conv.projectId?.toString(),
      projectTitle,
      leadId: conv.leadId?.toString(),
      leadContext,
      campaignCollaborationId: conv.campaignCollaborationId?.toString(),
      campaignContext,
      projectContext,
      pinnedMessage: pinnedByConv.get(cid) ?? null,
      participants,
      lastMessagePreview: effectiveLastPreview,
      lastMessageAt: effectiveLastAt,
      lastMessageSenderId: effectiveLastSenderId,
      unreadCount: viewerMember?.unreadCount ?? 0,
      isArchived: Boolean(viewerMember?.isArchived),
      isMuted: Boolean(viewerMember?.isMuted),
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    };
  });
}

async function enforceDirectMessagePrivacy(
  senderId: string,
  recipientId: string,
): Promise<void> {
  const recipientProfile = await ProfileModel.findOne({ userId: recipientId })
    .select('privacy.allowMessagesFrom')
    .lean();
  const mode = recipientProfile?.privacy?.allowMessagesFrom ?? 'EVERYONE';
  if (mode === 'EVERYONE') return;

  if (mode === 'NONE') {
    throw new ForbiddenError(
      'This member is not accepting direct messages right now',
      'MESSAGING_PRIVACY_RESTRICTED',
    );
  }

  const pairKey = buildConnectionPairKey(senderId, recipientId);
  const connected = Boolean(await ConnectionModel.exists({ pairKey }));
  if (connected) return;

  if (mode === 'CONNECTIONS_ONLY') {
    throw new ForbiddenError(
      'Only mutual connections can direct message this member',
      'CONNECTIONS_ONLY_MESSAGING',
    );
  }

  if (mode === 'FOLLOWERS') {
    const followsRecipient = Boolean(
      await FollowModel.exists({ followerId: senderId, followingId: recipientId }),
    );
    if (!followsRecipient) {
      throw new ForbiddenError(
        'Only followers or mutual connections can direct message this member',
        'FOLLOWERS_ONLY_MESSAGING',
      );
    }
  }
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

    // For CRM lead-linked conversations, enforce live business ownership / active team membership
    if (conversation.leadId) {
      const lead = await BusinessLeadModel.findById(conversation.leadId)
        .select('businessUserId customerUserId assignedToUserId')
        .lean();
      if (lead) {
        const isCustomer = lead.customerUserId?.toString() === userId;
        const isOwner = lead.businessUserId.toString() === userId;
        if (!isCustomer && !isOwner) {
          const activeMember = await BusinessTeamMemberModel.findOne({
            businessUserId: lead.businessUserId,
            memberUserId: userId,
            isActive: true,
            revokedAt: { $exists: false },
          }).lean();
          const hasLeadScope = Boolean(
            activeMember &&
              (activeMember.canViewAllLeads || lead.assignedToUserId?.toString() === userId),
          );
          if (!hasLeadScope) {
            await ConversationMemberModel.deleteOne({ conversationId: conversation._id, userId });
            await ConversationModel.updateOne(
              { _id: conversation._id },
              { $pull: { participantIds: userId } },
            );
            throw new ForbiddenError(
              'Access revoked: you are no longer an active CRM team member for this lead',
              'LEAD_CHAT_ACCESS_DENIED',
            );
          }
        }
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
    leadId?: string,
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
    await blockService.assertNotBlocked(
      userId,
      participantId,
      'Direct messaging is unavailable because one user has blocked the other',
    );

    const validLeadObjectId =
      leadId && mongoose.isValidObjectId(leadId) ? new mongoose.Types.ObjectId(leadId) : undefined;

    if (!validLeadObjectId) {
      await enforceDirectMessagePrivacy(userId, participantId);
    }

    const directKey = [userId, participantId].sort().join(':');
    let conversation = await ConversationModel.findOne({ directKey });

    if (!conversation) {
      try {
        conversation = await ConversationModel.create({
          type: 'DIRECT',
          directKey,
          ...(validLeadObjectId ? { leadId: validLeadObjectId } : {}),
          participantIds: [userId, participantId],
        });
      } catch (err) {
        // Handle concurrent creation race safely
        conversation = await ConversationModel.findOne({ directKey });
        if (!conversation) throw err;
      }
    } else if (validLeadObjectId && conversation.leadId?.toString() !== validLeadObjectId.toString()) {
      conversation.leadId = validLeadObjectId;
      await conversation.save();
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

    // Filter out any lead-linked conversations where user lost CRM team access
    const leadConvIds = hydrated.filter((c) => Boolean(c.leadId)).map((c) => c.leadId!);
    if (leadConvIds.length > 0) {
      const leadDocs = await BusinessLeadModel.find({ _id: { $in: leadConvIds } })
        .select('businessUserId customerUserId assignedToUserId')
        .lean();
      const leadMap = new Map(leadDocs.map((l) => [l._id.toString(), l]));
      const bizIds = Array.from(new Set(leadDocs.map((l) => l.businessUserId.toString())));
      const memberships = bizIds.length
        ? await BusinessTeamMemberModel.find({
            businessUserId: { $in: bizIds },
            memberUserId: userId,
            isActive: true,
            revokedAt: { $exists: false },
          }).lean()
        : [];
      const memberByBiz = new Map(memberships.map((m) => [m.businessUserId.toString(), m]));

      hydrated = hydrated.filter((c) => {
        if (!c.leadId) return true;
        const l = leadMap.get(c.leadId);
        if (!l) return true;
        if (l.customerUserId?.toString() === userId || l.businessUserId.toString() === userId) {
          return true;
        }
        const m = memberByBiz.get(l.businessUserId.toString());
        return Boolean(m && (m.canViewAllLeads || l.assignedToUserId?.toString() === userId));
      });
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
    viewerSessionFamily?: string,
  ): Promise<{ items: MessageItem[]; hasMore: boolean; nextBefore: string | null }> {
    const { membership } = await this.assertConversationAccess(conversationId, userId);

    const filter: Record<string, unknown> = {
      conversationId,
      deletedForUserIds: { $ne: userId },
    };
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
    const hydrated = await hydrateMessages(sliced, userId, viewerSessionFamily);

    const oldest = sliced[sliced.length - 1];
    return {
      items: hydrated.reverse(), // chronological order for chat UI
      hasMore,
      nextBefore: hasMore && oldest ? oldest.createdAt.toISOString() : null,
    };
  },

  async uploadConversationAttachment(params: {
    conversationId: string;
    senderId: string;
    file?: Express.Multer.File;
    durationSeconds?: number;
    senderSessionFamily?: string;
  }): Promise<MessageAttachment> {
    const sender = await UserModel.findById(params.senderId);
    if (!sender) throw new NotFoundError('Sender not found', 'USER_NOT_FOUND');
    if (sender.messagingSuspended) {
      throw new ForbiddenError(
        'Your messaging privileges are currently suspended by an administrator',
        'MESSAGING_SUSPENDED',
      );
    }

    await this.assertConversationAccess(params.conversationId, params.senderId);

    const file = params.file;
    if (!file) {
      throw new BadRequestError('Attachment file is required', 'NO_FILE_UPLOADED');
    }
    if (file.size <= 0 || file.size > 15 * 1024 * 1024) {
      throw new BadRequestError('Attachment must be between 1 byte and 15 MB', 'INVALID_FILE_SIZE');
    }

    const mime = file.mimetype.toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    let kind: MessageAttachmentKind | null = null;
    if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) {
      kind = 'IMAGE';
    } else if (mime === 'application/pdf') {
      kind = 'PDF';
    } else if (
      [
        'text/plain',
        'text/csv',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ].includes(mime)
    ) {
      kind = 'DOCUMENT';
    } else if (ALLOWED_AUDIO_MIME_TYPES.has(mime) && (!ext || ALLOWED_AUDIO_EXTENSIONS.has(ext))) {
      if (file.size > 10 * 1024 * 1024) {
        throw new BadRequestError('Voice note must not exceed 10 MB', 'INVALID_FILE_SIZE');
      }
      kind = 'VOICE';
    }

    if (!kind) {
      throw new BadRequestError(
        'Unsupported attachment format. Allowed: JPEG/PNG/WEBP, PDF, TXT, CSV, DOC/DOCX, or voice audio (M4A/MP3/AAC/OGG/WAV/WEBM).',
        'UNSUPPORTED_ATTACHMENT_TYPE',
      );
    }

    verifySafeMediaMagicBytes(
      file.buffer,
      kind === 'IMAGE' ? 'image' : kind === 'VOICE' ? 'audio' : 'document',
    );

    const storage = getStorageAdapter();
    const stored = await storage.saveFile({
      folder: 'messages',
      originalName: file.originalname || `attachment-${Date.now()}`,
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    return {
      id: crypto.randomUUID(),
      kind,
      fileName: file.originalname.slice(0, 180) || (kind === 'VOICE' ? 'voice-note.m4a' : 'attachment'),
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      storageKey: stored.key,
      ...(kind === 'VOICE' && params.durationSeconds !== undefined
        ? { durationSeconds: params.durationSeconds }
        : {}),
      url:
        appendLocalMediaTokenIfNeeded(
          stored.url,
          stored.key,
          {
            userId: params.senderId,
            scope: 'USER',
            ...(params.senderSessionFamily ? { sid: params.senderSessionFamily } : {}),
          },
          900,
        ) ?? stored.url,
    };
  },

  async listConversationAttachments(
    conversationId: string,
    userId: string,
    page = 1,
    limit = 30,
    viewerSessionFamily?: string,
  ): Promise<
    PaginatedResponse<{
      messageId: string;
      senderId?: string;
      senderName: string;
      createdAt: string;
      attachment: MessageAttachment;
    }>
  > {
    const { membership } = await this.assertConversationAccess(conversationId, userId);

    const filter: Record<string, unknown> = {
      conversationId,
      isDeleted: false,
      deletedForUserIds: { $ne: userId },
      'attachments.0': { $exists: true },
    };
    if (membership.deletedForUserAt) {
      filter.createdAt = { $gt: membership.deletedForUserAt };
    }

    const docs = await MessageModel.find(filter).sort({ createdAt: -1 }).limit(150);
    const hydrated = await hydrateMessages(docs, userId, viewerSessionFamily);

    const flat: Array<{
      messageId: string;
      senderId?: string;
      senderName: string;
      createdAt: string;
      attachment: MessageAttachment;
    }> = [];
    for (const m of hydrated) {
      for (const att of m.attachments) {
        flat.push({
          messageId: m.id,
          senderId: m.senderId,
          senderName: m.senderName,
          createdAt: m.createdAt,
          attachment: att,
        });
      }
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const start = (safePage - 1) * safeLimit;
    const total = flat.length;

    return {
      items: flat.slice(start, start + safeLimit),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async sendMessage(params: {
    conversationId: string;
    senderId: string;
    content: string;
    type?: MessageType;
    replyToMessageId?: string;
    clientMessageId?: string;
    attachments?: MessageAttachment[];
    senderSessionFamily?: string;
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
    if (conversation.type === 'DIRECT') {
      const otherIds = conversation.participantIds
        .map((id) => id.toString())
        .filter((id) => id !== params.senderId);
      for (const recipientId of otherIds) {
        await blockService.assertNotBlocked(
          params.senderId,
          recipientId,
          'Direct messaging is unavailable because one user has blocked the other',
        );
        if (!conversation.leadId && !conversation.campaignCollaborationId) {
          await enforceDirectMessagePrivacy(params.senderId, recipientId);
        }
      }
    }

    // Duplicate event / retry prevention via clientMessageId
    if (params.clientMessageId) {
      const existing = await MessageModel.findOne({
        conversationId: conversation._id,
        senderId: sender._id,
        clientMessageId: params.clientMessageId,
      });
      if (existing) {
        const [hydrated] = await hydrateMessages(
          [existing],
          params.senderId,
          params.senderSessionFamily,
        );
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

    const sanitized = sanitizeMessageContent(params.content ?? '');
    const safeAttachments = (params.attachments ?? []).slice(0, 5);
    for (const att of safeAttachments) {
      if (!att.storageKey.startsWith('messages/') || att.storageKey.includes('..')) {
        throw new BadRequestError('Invalid attachment storage reference', 'INVALID_ATTACHMENT_KEY');
      }
    }
    if (!sanitized && safeAttachments.length === 0) {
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
      attachments: safeAttachments,
      deliveredToUserIds: onlineRecipientIds,
      readByUserIds: [sender._id],
    });

    const previewText =
      sanitized ||
      (safeAttachments.length > 0
        ? safeAttachments[0].kind === 'VOICE'
          ? '[Voice Note]'
          : `[Attachment] ${safeAttachments[0].fileName}`
        : '');
    conversation.lastMessageId = msg._id;
    conversation.lastMessagePreview = previewText.slice(0, 140);
    conversation.lastMessageAt = msg.createdAt;
    conversation.lastMessageSenderId = sender._id;
    await conversation.save();

    // Update unread counts for non-sender participants & clear personal deletion
    await ConversationMemberModel.updateMany(
      { conversationId: conversation._id, userId: { $ne: sender._id } },
      { $inc: { unreadCount: 1 }, $unset: { deletedForUserAt: '' } },
    );

    const [hydrated] = await hydrateMessages([msg], params.senderId, params.senderSessionFamily);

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
          message: (sanitized || previewText).slice(0, 140),
          entityType: 'CONVERSATION',
          entityId: conversation._id.toString(),
          idempotencyKey: `msg_notif_${msg._id.toString()}_${uid}`,
        });
        if (notif) {
          emitToUser(uid, SOCKET_EVENTS.NOTIFICATION_NEW, notif);
        }
      }),
    );

    return hydrated;
  },

  async editMessage(
    messageId: string,
    userId: string,
    content: string,
    viewerSessionFamily?: string,
  ): Promise<MessageItem> {
    if (!mongoose.isValidObjectId(messageId)) {
      throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');
    }

    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

    const { conversation } = await this.assertConversationAccess(
      msg.conversationId.toString(),
      userId,
    );

    if (msg.senderId?.toString() !== userId) {
      throw new ForbiddenError('You can only edit your own messages', 'FORBIDDEN');
    }
    if (msg.isDeleted || msg.type !== 'TEXT') {
      throw new BadRequestError('This message cannot be edited', 'MESSAGE_NOT_EDITABLE');
    }

    const sanitized = sanitizeMessageContent(content);
    if (!sanitized) {
      throw new BadRequestError('Message content cannot be empty', 'EMPTY_MESSAGE');
    }

    const windowCutoff = new Date(Date.now() - MESSAGE_EDIT_WINDOW_MINUTES * 60 * 1000);
    if (msg.createdAt < windowCutoff) {
      throw new BadRequestError(
        `Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes of sending`,
        'EDIT_WINDOW_EXPIRED',
      );
    }

    const updated = await MessageModel.findOneAndUpdate(
      {
        _id: messageId,
        senderId: userId,
        isDeleted: false,
        type: 'TEXT',
        createdAt: { $gte: windowCutoff },
      },
      {
        $set: {
          content: sanitized,
          isEdited: true,
          editedAt: new Date(),
        },
      },
      { new: true },
    );

    if (!updated) {
      const latest = await MessageModel.findById(messageId).select('isDeleted').lean();
      if (latest?.isDeleted) {
        throw new BadRequestError('Deleted messages cannot be edited', 'MESSAGE_NOT_EDITABLE');
      }
      throw new BadRequestError(
        `Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes of sending`,
        'EDIT_WINDOW_EXPIRED',
      );
    }

    if (conversation.lastMessageId?.toString() === updated._id.toString()) {
      conversation.lastMessagePreview = sanitized.slice(0, 140);
      await conversation.save();
    }

    const [hydrated] = await hydrateMessages([updated], userId, viewerSessionFamily);
    const cid = updated.conversationId.toString();
    emitToConversation(cid, SOCKET_EVENTS.MESSAGE_UPDATED, hydrated);
    for (const pid of conversation.participantIds) {
      emitToUser(pid.toString(), SOCKET_EVENTS.MESSAGE_UPDATED, hydrated);
    }
    return hydrated;
  },

  async deleteMessage(
    messageId: string,
    userId: string,
    mode: MessageDeleteMode = 'FOR_EVERYONE',
    viewerSessionFamily?: string,
  ): Promise<MessageItem> {
    if (!mongoose.isValidObjectId(messageId)) {
      throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');
    }

    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

    const { conversation, membership } = await this.assertConversationAccess(
      msg.conversationId.toString(),
      userId,
    );

    if (mode === 'FOR_ME') {
      const alreadyRead = msg.readByUserIds.some((id) => id.toString() === userId);
      const updated = await MessageModel.findOneAndUpdate(
        { _id: messageId, conversationId: conversation._id },
        { $addToSet: { deletedForUserIds: userId } },
        { new: true },
      );
      if (!updated) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');

      if (!alreadyRead && membership.unreadCount > 0) {
        membership.unreadCount = Math.max(0, membership.unreadCount - 1);
        await membership.save();
      }

      const [hydrated] = await hydrateMessages([updated], userId, viewerSessionFamily);
      const payload: MessageItem = { ...hydrated, deletedForMe: true };
      emitToUser(userId, SOCKET_EVENTS.MESSAGE_DELETED, payload);
      return payload;
    }

    if (msg.senderId?.toString() !== userId) {
      throw new ForbiddenError(
        'Only the message sender can delete a message for everyone',
        'FORBIDDEN',
      );
    }
    if (msg.type === 'SYSTEM') {
      throw new BadRequestError('System messages cannot be deleted for everyone', 'MESSAGE_NOT_DELETABLE');
    }
    if (msg.isDeleted) {
      throw new ConflictError('Message has already been deleted', 'MESSAGE_ALREADY_DELETED');
    }

    const deleteCutoff = new Date(Date.now() - MESSAGE_DELETE_WINDOW_HOURS * 60 * 60 * 1000);
    if (msg.createdAt < deleteCutoff) {
      throw new BadRequestError(
        `Messages can only be deleted for everyone within ${MESSAGE_DELETE_WINDOW_HOURS} hours of sending`,
        'DELETE_WINDOW_EXPIRED',
      );
    }

    const staleStorageKeys = (msg.attachments ?? [])
      .map((a) => a.storageKey)
      .filter((k): k is string => Boolean(k));

    const updated = await MessageModel.findOneAndUpdate(
      { _id: messageId, senderId: userId, isDeleted: false },
      {
        $set: {
          isDeleted: true,
          isPinned: false,
          deletedAt: new Date(),
          deletedBy: userId,
          attachments: [],
          content: '[Message deleted]',
        },
        $unset: { pinnedBy: 1, pinnedAt: 1 },
      },
      { new: true },
    );

    if (!updated) {
      throw new ConflictError('Message was already deleted concurrently', 'MESSAGE_ALREADY_DELETED');
    }

    if (staleStorageKeys.length > 0) {
      const storage = getStorageAdapter();
      await Promise.all(
        staleStorageKeys.map((key) => storage.deleteObject(key).catch(() => {})),
      );
    }

    if (conversation.lastMessageId?.toString() === updated._id.toString()) {
      conversation.lastMessagePreview = '[Message deleted]';
      await conversation.save();
    }

    const [hydrated] = await hydrateMessages([updated], userId, viewerSessionFamily);
    const cid = updated.conversationId.toString();
    emitToConversation(cid, SOCKET_EVENTS.MESSAGE_DELETED, hydrated);
    for (const pid of conversation.participantIds) {
      emitToUser(pid.toString(), SOCKET_EVENTS.MESSAGE_DELETED, hydrated);
    }
    return hydrated;
  },

  async pinMessage(
    messageId: string,
    userId: string,
    shouldPin: boolean,
  ): Promise<MessageItem> {
    const msg = await MessageModel.findById(messageId);
    if (!msg) throw new NotFoundError('Message not found', 'MESSAGE_NOT_FOUND');
    if (msg.isDeleted) {
      throw new BadRequestError('Deleted messages cannot be pinned', 'MESSAGE_DELETED');
    }

    const { conversation, membership } = await this.assertConversationAccess(
      msg.conversationId.toString(),
      userId,
    );

    if (conversation.type === 'PROJECT_GROUP') {
      const canModeratePin =
        membership.roleInChat === 'OWNER' ||
        membership.roleInChat === 'ADMIN' ||
        msg.senderId?.toString() === userId;
      if (!canModeratePin) {
        throw new ForbiddenError(
          'Only project owners, admins, or the message author can pin messages',
          'PIN_PERMISSION_DENIED',
        );
      }
    }

    msg.isPinned = shouldPin;
    msg.pinnedBy = shouldPin ? (userId as unknown as typeof msg.pinnedBy) : undefined;
    msg.pinnedAt = shouldPin ? new Date() : undefined;
    await msg.save();

    const [hydrated] = await hydrateMessages([msg], userId);
    emitToConversation(msg.conversationId.toString(), SOCKET_EVENTS.MESSAGE_PINNED, hydrated);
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
      deletedForUserIds: { $ne: userId },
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

  async markAllConversationsRead(
    userId: string,
  ): Promise<{ conversationsCleared: number; messagesMarkedRead: number }> {
    const unreadMemberships = await ConversationMemberModel.find({
      userId,
      unreadCount: { $gt: 0 },
      deletedForUserAt: { $exists: false },
    })
      .select('conversationId')
      .lean();

    let conversationsCleared = 0;
    let messagesMarkedRead = 0;
    for (const m of unreadMemberships) {
      try {
        const res = await this.markConversationRead(m.conversationId.toString(), userId);
        conversationsCleared += 1;
        messagesMarkedRead += res.readCount;
      } catch {
        // Skip conversations where access was revoked (assertConversationAccess cleans membership)
      }
    }

    return { conversationsCleared, messagesMarkedRead };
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

  async getPresenceForUsers(userIds: string[], viewerUserId?: string): Promise<UserPresenceInfo[]> {
    const validIds = userIds.filter((id) => mongoose.isValidObjectId(id)).slice(0, 50);
    if (validIds.length === 0) return [];
    const blockedSet = new Set<string>();
    if (viewerUserId) {
      const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
      for (const b of blockedIds) blockedSet.add(b.toString());
    }
    const [docs, profiles, follows, conns] = await Promise.all([
      UserPresenceModel.find({ userId: { $in: validIds } }),
      ProfileModel.find({ userId: { $in: validIds } })
        .select('userId statusMessage statusEmoji statusExpiresAt privacy')
        .lean(),
      viewerUserId
        ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: validIds } })
            .select('followingId')
            .lean()
        : Promise.resolve([]),
      viewerUserId
        ? ConnectionModel.find({
            pairKey: { $in: validIds.map((id) => buildConnectionPairKey(viewerUserId, id)) },
          })
            .select('pairKey')
            .lean()
        : Promise.resolve([]),
    ]);
    const map = new Map(docs.map((d) => [d.userId.toString(), d]));
    const profMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
    const followSet = new Set(follows.map((f) => f.followingId.toString()));
    const connPairSet = new Set(conns.map((c) => c.pairKey));

    return validIds.map((id) => {
      if (blockedSet.has(id)) {
        return {
          userId: id,
          isOnline: false,
          availability: 'OFFLINE',
          showOnlineStatus: false,
          showLastSeen: false,
        };
      }
      const prof = profMap.get(id);
      const isSelf = viewerUserId === id;
      const vis = prof?.privacy?.profileVisibility ?? 'PUBLIC';
      const allowedByProfile =
        isSelf ||
        vis === 'PUBLIC' ||
        (vis === 'FOLLOWERS_ONLY' && followSet.has(id)) ||
        (vis === 'CONNECTIONS_ONLY' &&
          Boolean(viewerUserId && connPairSet.has(buildConnectionPairKey(viewerUserId, id))));
      const showAvailability = prof?.privacy?.showAvailability !== false;
      if (!allowedByProfile || !showAvailability) {
        return {
          userId: id,
          isOnline: false,
          availability: 'OFFLINE',
          showOnlineStatus: false,
          showLastSeen: false,
        };
      }
      return toPresenceDTO(map.get(id) ?? null, id, prof);
    });
  },

  async updatePresencePrivacy(
    userId: string,
    input: {
      availability?: UserSelectableAvailability;
      dndUntil?: string | null;
      showOnlineStatus?: boolean;
      showLastSeen?: boolean;
    },
  ): Promise<UserPresenceInfo> {
    const update: Record<string, unknown> = {};
    if (input.availability !== undefined) {
      update.availability = input.availability;
      if (input.availability !== 'DO_NOT_DISTURB') {
        update.dndUntil = null;
      }
    }
    if (input.dndUntil !== undefined) {
      update.dndUntil = input.dndUntil ? new Date(input.dndUntil) : null;
    }
    if (input.showOnlineStatus !== undefined) update.showOnlineStatus = input.showOnlineStatus;
    if (input.showLastSeen !== undefined) update.showLastSeen = input.showLastSeen;

    const [doc, profile] = await Promise.all([
      UserPresenceModel.findOneAndUpdate(
        { userId },
        { $set: update, $setOnInsert: { userId, lastSeenAt: new Date() } },
        { upsert: true, new: true },
      ),
      ProfileModel.findOne({ userId })
        .select('statusMessage statusEmoji statusExpiresAt')
        .lean(),
    ]);

    return toPresenceDTO(doc, userId, profile ?? undefined);
  },
};
