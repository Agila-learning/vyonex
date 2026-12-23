import mongoose, { Document, Schema } from 'mongoose';
import { VIDEO_CATEGORIES, VIDEO_STATUSES, VideoCategory, VideoStatus } from '@vyonex/shared-types';

export interface VideoDocument extends Document {
  creatorId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  category: VideoCategory;
  hashtags: string[];
  originalLanguage: string;
  status: VideoStatus;
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSeconds: number;
  fileSizeBytes: number;
  mimeType?: string;
  storageKey?: string;
  thumbnailStorageKey?: string;
  storageProvider: 'local' | 's3';
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  viewsCount: number;
  impressionsCount: number;
  rejectionReason?: string;
  moderationNotes?: string;
  appealMessage?: string;
  translationEnabled?: boolean;
  detectedLanguageCode?: string;
  availableSubtitleLanguages?: string[];
  availableAudioLanguages?: string[];
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const videoSchema = new Schema<VideoDocument>(
  {
    creatorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: {
      type: String,
      required: true,
      enum: VIDEO_CATEGORIES,
      index: true,
    },
    hashtags: {
      type: [String],
      default: [],
      index: true,
    },
    originalLanguage: { type: String, required: true, default: 'English', index: true },
    status: {
      type: String,
      required: true,
      enum: VIDEO_STATUSES,
      default: 'DRAFT',
      index: true,
    },
    videoUrl: { type: String, trim: true },
    thumbnailUrl: { type: String, trim: true },
    durationSeconds: { type: Number, default: 0, min: 0 },
    fileSizeBytes: { type: Number, default: 0, min: 0 },
    mimeType: { type: String, trim: true },
    storageKey: { type: String, trim: true },
    thumbnailStorageKey: { type: String, trim: true },
    storageProvider: { type: String, enum: ['local', 's3'], default: 'local' },
    likesCount: { type: Number, default: 0, min: 0 },
    commentsCount: { type: Number, default: 0, min: 0 },
    sharesCount: { type: Number, default: 0, min: 0 },
    savesCount: { type: Number, default: 0, min: 0 },
    viewsCount: { type: Number, default: 0, min: 0 },
    impressionsCount: { type: Number, default: 0, min: 0 },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    moderationNotes: { type: String, trim: true, maxlength: 500 },
    appealMessage: { type: String, trim: true, maxlength: 1000 },
    translationEnabled: { type: Boolean, default: false },
    detectedLanguageCode: { type: String, trim: true },
    availableSubtitleLanguages: { type: [String], default: [] },
    availableAudioLanguages: { type: [String], default: [] },
    publishedAt: { type: Date, index: true },
  },
  {
    collection: 'videos',
    timestamps: true,
  },
);

videoSchema.index({ status: 1, publishedAt: -1, _id: -1 });
videoSchema.index({ creatorId: 1, status: 1, createdAt: -1 });
videoSchema.index({ status: 1, category: 1, publishedAt: -1 });
videoSchema.index({ status: 1, viewsCount: -1, likesCount: -1 });
videoSchema.index({ title: 'text', description: 'text', hashtags: 'text' });

export const VideoModel = mongoose.model<VideoDocument>('Video', videoSchema);
