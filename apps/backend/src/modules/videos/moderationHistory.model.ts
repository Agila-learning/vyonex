import mongoose, { Document, Schema } from 'mongoose';
import { VIDEO_STATUSES, VideoStatus } from '@vyonex/shared-types';

export interface ModerationHistoryDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  actorId: mongoose.Types.ObjectId;
  actorEmail: string;
  fromStatus: VideoStatus;
  toStatus: VideoStatus;
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REMOVE' | 'APPEAL' | 'PROCESS_COMPLETE';
  reason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const moderationHistorySchema = new Schema<ModerationHistoryDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actorEmail: { type: String, required: true, trim: true },
    fromStatus: { type: String, enum: VIDEO_STATUSES, required: true },
    toStatus: { type: String, enum: VIDEO_STATUSES, required: true },
    action: {
      type: String,
      enum: ['SUBMIT', 'APPROVE', 'REJECT', 'REMOVE', 'APPEAL', 'PROCESS_COMPLETE'],
      required: true,
    },
    reason: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  {
    collection: 'moderationHistory',
    timestamps: true,
  },
);

moderationHistorySchema.index({ videoId: 1, createdAt: -1 });

export const ModerationHistoryModel = mongoose.model<ModerationHistoryDocument>(
  'ModerationHistory',
  moderationHistorySchema,
);
