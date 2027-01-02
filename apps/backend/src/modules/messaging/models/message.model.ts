import mongoose, { Document, Schema } from 'mongoose';
import {
  MESSAGE_ATTACHMENT_KINDS,
  MESSAGE_TYPES,
  MessageAttachment,
  MessageType,
} from '@vyonex/shared-types';

export interface MessageDocument extends Document {
  conversationId: mongoose.Types.ObjectId;
  senderId?: mongoose.Types.ObjectId;
  type: MessageType;
  content: string;
  clientMessageId?: string;
  replyToMessageId?: mongoose.Types.ObjectId;
  attachments: MessageAttachment[];
  deliveredToUserIds: mongoose.Types.ObjectId[];
  readByUserIds: mongoose.Types.ObjectId[];
  isPinned: boolean;
  pinnedBy?: mongoose.Types.ObjectId;
  pinnedAt?: Date;
  isEdited: boolean;
  editedAt?: Date;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: mongoose.Types.ObjectId;
  deletedForUserIds: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const messageAttachmentSubSchema = new Schema<MessageAttachment>(
  {
    id: { type: String, required: true, trim: true },
    kind: { type: String, enum: MESSAGE_ATTACHMENT_KINDS, required: true },
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    sizeBytes: { type: Number, required: true, min: 1 },
    storageKey: { type: String, required: true, trim: true, maxlength: 300 },
    url: { type: String, required: true, trim: true, maxlength: 1200 },
    durationSeconds: { type: Number, min: 0, max: 600 },
  },
  { _id: false },
);

const messageSchema = new Schema<MessageDocument>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    type: { type: String, enum: MESSAGE_TYPES, default: 'TEXT' },
    content: { type: String, default: '', trim: true, maxlength: 4000 },
    clientMessageId: { type: String, trim: true, default: undefined },
    replyToMessageId: { type: Schema.Types.ObjectId, ref: 'Message' },
    attachments: { type: [messageAttachmentSubSchema], default: [] },
    deliveredToUserIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    readByUserIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    isPinned: { type: Boolean, default: false, index: true },
    pinnedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    pinnedAt: { type: Date },
    isEdited: { type: Boolean, default: false },
    editedAt: { type: Date },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    deletedForUserIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [], index: true },
  },
  {
    collection: 'messages',
    timestamps: true,
  },
);

messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index(
  { conversationId: 1, senderId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
  },
);
messageSchema.index({ content: 'text' });

export const MessageModel = mongoose.model<MessageDocument>('Message', messageSchema);
