import mongoose, { Document, Schema } from 'mongoose';

export interface VideoAnalyticsDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  impressions: number;
  starts: number;
  qualifiedViews: number;
  completions: number;
  totalWatchDurationSeconds: number;
  createdAt: Date;
  updatedAt: Date;
}

const videoAnalyticsSchema = new Schema<VideoAnalyticsDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, unique: true },
    impressions: { type: Number, default: 0, min: 0 },
    starts: { type: Number, default: 0, min: 0 },
    qualifiedViews: { type: Number, default: 0, min: 0 },
    completions: { type: Number, default: 0, min: 0 },
    totalWatchDurationSeconds: { type: Number, default: 0, min: 0 },
  },
  {
    collection: 'videoAnalytics',
    timestamps: true,
  },
);

export const VideoAnalyticsModel = mongoose.model<VideoAnalyticsDocument>(
  'VideoAnalytics',
  videoAnalyticsSchema,
);
