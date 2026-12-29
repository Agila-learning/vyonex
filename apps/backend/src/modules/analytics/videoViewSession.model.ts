import mongoose, { Document, Schema } from 'mongoose';

export interface VideoViewSessionDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  viewerKey: string;
  sessionKey: string;
  impressionCounted: boolean;
  qualifiedCounted: boolean;
  completedCounted: boolean;
  maxWatchSeconds: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const videoViewSessionSchema = new Schema<VideoViewSessionDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    viewerKey: { type: String, required: true },
    sessionKey: { type: String, required: true },
    impressionCounted: { type: Boolean, default: false },
    qualifiedCounted: { type: Boolean, default: false },
    completedCounted: { type: Boolean, default: false },
    maxWatchSeconds: { type: Number, default: 0, min: 0 },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  {
    collection: 'videoViewSessions',
    timestamps: true,
  },
);

videoViewSessionSchema.index({ videoId: 1, viewerKey: 1, sessionKey: 1 }, { unique: true });
videoViewSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const VideoViewSessionModel = mongoose.model<VideoViewSessionDocument>(
  'VideoViewSession',
  videoViewSessionSchema,
);
