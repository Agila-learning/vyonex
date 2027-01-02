import mongoose, { Document, Schema } from 'mongoose';
import {
  STORY_MEDIA_TYPES,
  STORY_PRIVACIES,
  STORY_STATUSES,
  StoryMediaType,
  StoryPrivacy,
  StoryStatus,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';

export interface StoryDocument extends Document {
  creatorId: mongoose.Types.ObjectId;
  mediaType: StoryMediaType;
  storageKey?: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption?: string;
  category?: VideoCategory;
  originalLanguage?: string;
  linkUrl?: string;
  privacy: StoryPrivacy;
  status: StoryStatus;
  viewsCount: number;
  likesCount: number;
  isHighlightArchived: boolean;
  moderationReason?: string;
  moderatedBy?: mongoose.Types.ObjectId;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const storySchema = new Schema<StoryDocument>(
  {
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mediaType: { type: String, enum: STORY_MEDIA_TYPES, default: 'IMAGE', required: true },
    storageKey: { type: String, trim: true },
    storageProvider: { type: String, enum: ['local', 's3', 'cloudinary'], default: 'local' },
    mediaUrl: { type: String, required: true, trim: true },
    thumbnailUrl: { type: String, trim: true },
    caption: { type: String, trim: true, maxlength: 280 },
    category: { type: String, enum: VIDEO_CATEGORIES },
    originalLanguage: { type: String, trim: true, maxlength: 40 },
    linkUrl: { type: String, trim: true, maxlength: 500 },
    privacy: { type: String, enum: STORY_PRIVACIES, default: 'PUBLIC', index: true },
    status: { type: String, enum: STORY_STATUSES, default: 'ACTIVE', index: true },
    viewsCount: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
    isHighlightArchived: { type: Boolean, default: false, index: true },
    moderationReason: { type: String, trim: true, maxlength: 500 },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    expiresAt: { type: Date, required: true, index: true },
  },
  {
    collection: 'stories',
    timestamps: true,
  },
);

storySchema.index({ status: 1, expiresAt: 1, creatorId: 1 });
storySchema.index({ creatorId: 1, createdAt: -1 });

export const StoryModel =
  (mongoose.models.Story as mongoose.Model<StoryDocument> | undefined) ??
  mongoose.model<StoryDocument>('Story', storySchema);

export interface StoryViewDocument extends Document {
  storyId: mongoose.Types.ObjectId;
  viewerId: mongoose.Types.ObjectId;
  viewedAt: Date;
}

const storyViewSchema = new Schema<StoryViewDocument>(
  {
    storyId: { type: Schema.Types.ObjectId, ref: 'Story', required: true, index: true },
    viewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    viewedAt: { type: Date, default: Date.now },
  },
  { collection: 'storyViews', timestamps: false },
);

storyViewSchema.index({ storyId: 1, viewerId: 1 }, { unique: true });
storyViewSchema.index({ storyId: 1, viewedAt: -1 });

export const StoryViewModel =
  (mongoose.models.StoryView as mongoose.Model<StoryViewDocument> | undefined) ??
  mongoose.model<StoryViewDocument>('StoryView', storyViewSchema);

export interface StoryLikeDocument extends Document {
  storyId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  createdAt: Date;
}

const storyLikeSchema = new Schema<StoryLikeDocument>(
  {
    storyId: { type: Schema.Types.ObjectId, ref: 'Story', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { collection: 'storyLikes', timestamps: { createdAt: true, updatedAt: false } },
);

storyLikeSchema.index({ storyId: 1, userId: 1 }, { unique: true });

export const StoryLikeModel =
  (mongoose.models.StoryLike as mongoose.Model<StoryLikeDocument> | undefined) ??
  mongoose.model<StoryLikeDocument>('StoryLike', storyLikeSchema);

export interface StoryHighlightDocument extends Document {
  ownerId: mongoose.Types.ObjectId;
  title: string;
  coverUrl?: string;
  storyIds: mongoose.Types.ObjectId[];
  sortOrder: number;
  isVisible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const storyHighlightSchema = new Schema<StoryHighlightDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 40 },
    coverUrl: { type: String, trim: true },
    storyIds: [{ type: Schema.Types.ObjectId, ref: 'Story' }],
    sortOrder: { type: Number, default: 0 },
    isVisible: { type: Boolean, default: true },
  },
  {
    collection: 'storyHighlights',
    timestamps: true,
  },
);

storyHighlightSchema.index({ ownerId: 1, sortOrder: 1 });

export const StoryHighlightModel =
  (mongoose.models.StoryHighlight as mongoose.Model<StoryHighlightDocument> | undefined) ??
  mongoose.model<StoryHighlightDocument>('StoryHighlight', storyHighlightSchema);
