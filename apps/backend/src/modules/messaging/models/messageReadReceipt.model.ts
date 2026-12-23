import mongoose, { Document, Schema } from 'mongoose';

export interface MessageReadReceiptDocument extends Document {
  messageId: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  readAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const messageReadReceiptSchema = new Schema<MessageReadReceiptDocument>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: 'Message', required: true, index: true },
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    readAt: { type: Date, default: Date.now },
  },
  {
    collection: 'messageReadReceipts',
    timestamps: true,
  },
);

messageReadReceiptSchema.index({ messageId: 1, userId: 1 }, { unique: true });

export const MessageReadReceiptModel = mongoose.model<MessageReadReceiptDocument>(
  'MessageReadReceipt',
  messageReadReceiptSchema,
);
