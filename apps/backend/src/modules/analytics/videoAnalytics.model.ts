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

export interface VideoDailyStatDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  dayKey: string;
  impressions: number;
  starts: number;
  qualifiedViews: number;
  completions: number;
  authenticatedQualifiedViews: number;
  anonymousQualifiedViews: number;
  createdAt: Date;
  updatedAt: Date;
}

const videoDailyStatSchema = new Schema<VideoDailyStatDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true },
    dayKey: { type: String, required: true, trim: true, maxlength: 16 },
    impressions: { type: Number, default: 0, min: 0 },
    starts: { type: Number, default: 0, min: 0 },
    qualifiedViews: { type: Number, default: 0, min: 0 },
    completions: { type: Number, default: 0, min: 0 },
    authenticatedQualifiedViews: { type: Number, default: 0, min: 0 },
    anonymousQualifiedViews: { type: Number, default: 0, min: 0 },
  },
  {
    collection: 'videoDailyStats',
    timestamps: true,
  },
);

videoDailyStatSchema.index({ videoId: 1, dayKey: 1 }, { unique: true });
videoDailyStatSchema.index({ dayKey: 1, videoId: 1 });

export const VideoDailyStatModel =
  (mongoose.models.VideoDailyStat as mongoose.Model<VideoDailyStatDocument> | undefined) ??
  mongoose.model<VideoDailyStatDocument>('VideoDailyStat', videoDailyStatSchema);
