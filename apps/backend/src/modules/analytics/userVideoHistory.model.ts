import mongoose, { Document, Schema } from 'mongoose';

export type VideoHistoryInteractionType =
  | 'IMPRESSION'
  | 'START'
  | 'QUALIFIED_VIEW'
  | 'COMPLETE';

export interface UserVideoHistoryDocument extends Document {
  userId: mongoose.Types.ObjectId;
  videoId: mongoose.Types.ObjectId;
  firstShownAt: Date;
  lastShownAt: Date;
  lastShownDayKey: string;
  impressionCount: number;
  lastViewedAt?: Date;
  viewCount: number;
  completedViewCount: number;
  lastInteractionType: VideoHistoryInteractionType;
  cooldownUntil: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userVideoHistorySchema = new Schema<UserVideoHistoryDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true },
    firstShownAt: { type: Date, default: Date.now },
    lastShownAt: { type: Date, default: Date.now },
    lastShownDayKey: { type: String, required: true, trim: true, maxlength: 16 },
    impressionCount: { type: Number, default: 0, min: 0 },
    lastViewedAt: { type: Date },
    viewCount: { type: Number, default: 0, min: 0 },
    completedViewCount: { type: Number, default: 0, min: 0 },
    lastInteractionType: {
      type: String,
      enum: ['IMPRESSION', 'START', 'QUALIFIED_VIEW', 'COMPLETE'],
      default: 'IMPRESSION',
    },
    cooldownUntil: { type: Date, required: true },
  },
  {
    collection: 'userVideoHistories',
    timestamps: true,
  },
);

userVideoHistorySchema.index({ userId: 1, videoId: 1 }, { unique: true });
userVideoHistorySchema.index({ userId: 1, cooldownUntil: 1, lastShownAt: -1 });
userVideoHistorySchema.index({ userId: 1, lastShownAt: 1 });
userVideoHistorySchema.index({ lastShownAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const UserVideoHistoryModel = mongoose.model<UserVideoHistoryDocument>(
  'UserVideoHistory',
  userVideoHistorySchema,
);
