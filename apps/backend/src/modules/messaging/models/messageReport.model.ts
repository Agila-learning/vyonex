import mongoose, { Document, Schema } from 'mongoose';

export interface MessageReportDocument extends Document {
  messageId: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  reportedUserId?: mongoose.Types.ObjectId;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  reviewedBy?: mongoose.Types.ObjectId;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const messageReportSchema = new Schema<MessageReportDocument>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: 'Message', required: true, index: true },
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    reason: { type: String, required: true, trim: true, maxlength: 150 },
    details: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['OPEN', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN'],
      default: 'OPEN',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNotes: { type: String, trim: true, maxlength: 500 },
  },
  {
    collection: 'messageReports',
    timestamps: true,
  },
);

messageReportSchema.index({ reporterId: 1, messageId: 1 }, { unique: true });
messageReportSchema.index({ status: 1, createdAt: -1 });

export const MessageReportModel = mongoose.model<MessageReportDocument>(
  'MessageReport',
  messageReportSchema,
);
