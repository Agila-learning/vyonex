import mongoose, { Document, Schema } from 'mongoose';
import { CONVERSATION_TYPES, ConversationType } from '@vyonex/shared-types';

export interface ConversationDocument extends Document {
  type: ConversationType;
  directKey?: string;
  projectId?: mongoose.Types.ObjectId;
  leadId?: mongoose.Types.ObjectId;
  campaignCollaborationId?: mongoose.Types.ObjectId;
  title?: string;
  participantIds: mongoose.Types.ObjectId[];
  lastMessageId?: mongoose.Types.ObjectId;
  lastMessagePreview?: string;
  lastMessageAt?: Date;
  lastMessageSenderId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<ConversationDocument>(
  {
    type: { type: String, enum: CONVERSATION_TYPES, required: true, index: true },
    directKey: { type: String, trim: true, default: undefined },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', default: undefined },
    leadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead', default: undefined },
    campaignCollaborationId: {
      type: Schema.Types.ObjectId,
      ref: 'CampaignCollaboration',
      default: undefined,
      index: true,
    },
    title: { type: String, trim: true, maxlength: 120 },
    participantIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [], index: true },
    lastMessageId: { type: Schema.Types.ObjectId, ref: 'Message' },
    lastMessagePreview: { type: String, trim: true, maxlength: 200 },
    lastMessageAt: { type: Date, index: true },
    lastMessageSenderId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    collection: 'conversations',
    timestamps: true,
  },
);

conversationSchema.index(
  { directKey: 1 },
  { unique: true, partialFilterExpression: { directKey: { $type: 'string' } } },
);
conversationSchema.index(
  { projectId: 1 },
  { unique: true, partialFilterExpression: { projectId: { $exists: true } } },
);
conversationSchema.index({ lastMessageAt: -1 });

export const ConversationModel = mongoose.model<ConversationDocument>(
  'Conversation',
  conversationSchema,
);
