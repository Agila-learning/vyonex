import mongoose, { Document, Schema } from 'mongoose';
import { MESSAGE_TYPES, MessageType } from '@vyonex/shared-types';

export interface MessageDocument extends Document {
  conversationId: mongoose.Types.ObjectId;
  senderId?: mongoose.Types.ObjectId;
  type: MessageType;
  content: string;
  clientMessageId?: string;
  replyToMessageId?: mongoose.Types.ObjectId;
  deliveredToUserIds: mongoose.Types.ObjectId[];
  readByUserIds: mongoose.Types.ObjectId[];
  isEdited: boolean;
  editedAt?: Date;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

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
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    clientMessageId: { type: String, trim: true, default: undefined },
    replyToMessageId: { type: Schema.Types.ObjectId, ref: 'Message' },
    deliveredToUserIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    readByUserIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    isEdited: { type: Boolean, default: false },
    editedAt: { type: Date },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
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
