import mongoose, { Document, Schema } from 'mongoose';
import { PREDEFINED_REACTIONS, PredefinedReaction } from '@vyonex/shared-types';

export interface MessageReactionDocument extends Document {
  messageId: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  emoji: PredefinedReaction;
  createdAt: Date;
  updatedAt: Date;
}

const messageReactionSchema = new Schema<MessageReactionDocument>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: 'Message', required: true, index: true },
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    emoji: { type: String, enum: PREDEFINED_REACTIONS, required: true },
  },
  {
    collection: 'messageReactions',
    timestamps: true,
  },
);

messageReactionSchema.index({ messageId: 1, userId: 1, emoji: 1 }, { unique: true });

export const MessageReactionModel = mongoose.model<MessageReactionDocument>(
  'MessageReaction',
  messageReactionSchema,
);
