import { AccountRole } from './index';

export const CONVERSATION_TYPES = ['DIRECT', 'PROJECT_GROUP'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const MESSAGE_TYPES = ['TEXT', 'SYSTEM', 'PROJECT_UPDATE'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const PREDEFINED_REACTIONS = ['👍', '❤️', '🚀', '👏', '💡', '✅'] as const;
export type PredefinedReaction = (typeof PREDEFINED_REACTIONS)[number];

export const MESSAGE_EDIT_WINDOW_MINUTES = 15;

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
  reactions: MessageReactionSummary[];
  deliveredToCount: number;
  readByCount: number;
  isReadByMe: boolean;
  isEdited: boolean;
  editedAt?: string;
  isDeleted: boolean;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationItem {
  id: string;
  type: ConversationType;
  title: string;
  projectId?: string;
  projectTitle?: string;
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
  availability: 'AVAILABLE' | 'BUSY' | 'AWAY' | 'OFFLINE';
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
