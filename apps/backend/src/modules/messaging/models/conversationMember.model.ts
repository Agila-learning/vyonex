import mongoose, { Document, Schema } from 'mongoose';

export interface ConversationMemberDocument extends Document {
  conversationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  roleInChat: 'MEMBER' | 'OWNER' | 'ADMIN';
  unreadCount: number;
  lastReadAt?: Date;
  lastDeliveredAt?: Date;
  isArchived: boolean;
  isMuted: boolean;
  deletedForUserAt?: Date;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const conversationMemberSchema = new Schema<ConversationMemberDocument>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    roleInChat: { type: String, enum: ['MEMBER', 'OWNER', 'ADMIN'], default: 'MEMBER' },
    unreadCount: { type: Number, default: 0, min: 0 },
    lastReadAt: { type: Date },
    lastDeliveredAt: { type: Date },
    isArchived: { type: Boolean, default: false, index: true },
    isMuted: { type: Boolean, default: false },
    deletedForUserAt: { type: Date },
    joinedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'conversationMembers',
    timestamps: true,
  },
);

conversationMemberSchema.index({ conversationId: 1, userId: 1 }, { unique: true });
conversationMemberSchema.index({ userId: 1, isArchived: 1, unreadCount: 1 });

export const ConversationMemberModel = mongoose.model<ConversationMemberDocument>(
  'ConversationMember',
  conversationMemberSchema,
);
