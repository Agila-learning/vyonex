import { AccountRole } from './index';

export const CONVERSATION_TYPES = ['DIRECT', 'PROJECT_GROUP'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const MESSAGE_TYPES = ['TEXT', 'SYSTEM', 'PROJECT_UPDATE'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_ATTACHMENT_KINDS = ['IMAGE', 'PDF', 'DOCUMENT', 'VOICE'] as const;
export type MessageAttachmentKind = (typeof MESSAGE_ATTACHMENT_KINDS)[number];

export interface MessageAttachment {
  id: string;
  kind: MessageAttachmentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  url: string;
  durationSeconds?: number;
}

export interface ConversationLeadContext {
  leadId: string;
  referenceNumber: string;
  businessUserId: string;
  businessName: string;
  sourceLabel?: string;
  productOrService?: string;
  status: string;
}

export interface ConversationProjectContext {
  projectId: string;
  title: string;
  status: string;
  progressPercent: number;
  openTasksCount: number;
}

export const PREDEFINED_REACTIONS = ['👍', '❤️', '🚀', '👏', '💡', '✅'] as const;
export type PredefinedReaction = (typeof PREDEFINED_REACTIONS)[number];

export const MESSAGE_EDIT_WINDOW_MINUTES = 15;
export const MESSAGE_DELETE_WINDOW_HOURS = 24;

export const MESSAGE_DELETE_MODES = ['FOR_ME', 'FOR_EVERYONE'] as const;
export type MessageDeleteMode = (typeof MESSAGE_DELETE_MODES)[number];

export interface ConversationMemberInfo {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  activeRole: AccountRole;
  isVerified: boolean;
  isOnline?: boolean;
  lastSeenAt?: string;
  roleInChat: 'MEMBER' | 'OWNER' | 'ADMIN';
  joinedAt: string;
}

export interface MessageReplySnippet {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  isDeleted: boolean;
}

export interface MessageReactionSummary {
  emoji: PredefinedReaction;
  count: number;
  reactedByMe: boolean;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId?: string;
  senderName: string;
  senderUsername?: string;
  senderAvatarUrl?: string;
  type: MessageType;
  content: string;
  clientMessageId?: string;
  replyTo?: MessageReplySnippet | null;
  attachments: MessageAttachment[];
  reactions: MessageReactionSummary[];
  deliveredToCount: number;
  readByCount: number;
  isReadByMe: boolean;
  isPinned: boolean;
  pinnedBy?: string;
  pinnedByName?: string;
  pinnedAt?: string;
  isEdited: boolean;
  editedAt?: string;
  isDeleted: boolean;
  deletedAt?: string;
  deletedForMe?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationItem {
  id: string;
  type: ConversationType;
  title: string;
  projectId?: string;
  projectTitle?: string;
  leadId?: string;
  leadContext?: ConversationLeadContext;
  campaignCollaborationId?: string;
  campaignContext?: {
    collaborationId: string;
    campaignId: string;
    campaignTitle: string;
    status: string;
  };
  projectContext?: ConversationProjectContext;
  pinnedMessage?: MessageItem | null;
  participants: ConversationMemberInfo[];
  lastMessagePreview?: string;
  lastMessageAt?: string;
  lastMessageSenderId?: string;
  unreadCount: number;
  isArchived: boolean;
  isMuted: boolean;
  activeConversationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserPresenceInfo {
  userId: string;
  isOnline: boolean;
  availability: 'AVAILABLE' | 'BUSY' | 'DO_NOT_DISTURB' | 'AWAY' | 'ON_LEAVE' | 'OFFLINE';
  dndUntil?: string;
  statusMessage?: string;
  statusEmoji?: string;
  lastSeenAt?: string;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
}

export interface MessageReportItem {
  id: string;
  messageId: string;
  conversationId: string;
  reporterId: string;
  reporterEmail?: string;
  reportedUserId?: string;
  messageSnippet?: string;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  createdAt: string;
}

export interface AdminMessagingAnalyticsSummary {
  totalConversations: number;
  directConversations: number;
  projectGroupConversations: number;
  leadConversations: number;
  totalMessages: number;
  messagesLast24h: number;
  openMessageReports: number;
  suspendedMessagingUsers: number;
  onlineUsersNow: number;
}

export const SOCKET_EVENTS = {
  JOIN_CONVERSATION: 'conversation:join',
  LEAVE_CONVERSATION: 'conversation:leave',
  ACTIVE_CONVERSATION: 'conversation:active',
  SEND_MESSAGE: 'message:send',
  NEW_MESSAGE: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  MESSAGE_DELETED: 'message:deleted',
  MESSAGE_PINNED: 'message:pinned',
  REACTION_UPDATED: 'message:reaction',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  TYPING_STATUS: 'typing:status',
  MARK_READ: 'message:read',
  READ_RECEIPT: 'message:read_receipt',
  MESSAGE_DELIVERED: 'message:delivered',
  PRESENCE_UPDATE: 'presence:update',
  PRESENCE_SYNC: 'presence:sync',
  NOTIFICATION_NEW: 'notification:new',
} as const;
