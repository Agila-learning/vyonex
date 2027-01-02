import mongoose, { Document, Schema } from 'mongoose';
import { FeedPostAttachment, FeedPostFormat, FeedPostStatus } from '@vyonex/shared-types';

export interface FeedPostDocument extends Document {
  authorId: mongoose.Types.ObjectId;
  format: FeedPostFormat;
  title?: string;
  content: string;
  category?: string;
  hashtags: string[];
  externalUrl?: string;
  attachments: FeedPostAttachment[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  status: FeedPostStatus;
  moderationReason?: string;
  moderatedBy?: mongoose.Types.ObjectId;
  moderatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const feedPostAttachmentSchema = new Schema<FeedPostAttachment>(
  {
    id: { type: String, required: true, trim: true },
    mediaType: { type: String, enum: ['IMAGE', 'VIDEO'], required: true },
    storageKey: { type: String, required: true, trim: true },
    storageProvider: { type: String, enum: ['local', 's3', 'cloudinary'], required: true },
    url: { type: String, required: true, trim: true },
    mimeType: { type: String, trim: true },
    sizeBytes: { type: Number, min: 1 },
  },
  { _id: false },
);

const feedPostSchema = new Schema<FeedPostDocument>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    format: { type: String, enum: ['TEXT', 'MEDIA'], default: 'TEXT', index: true },
    title: { type: String, trim: true, maxlength: 140 },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    category: { type: String, trim: true, maxlength: 80, index: true },
    hashtags: { type: [String], default: [] },
    externalUrl: { type: String, trim: true, maxlength: 500 },
    attachments: { type: [feedPostAttachmentSchema], default: [] },
    likesCount: { type: Number, default: 0, min: 0 },
    commentsCount: { type: Number, default: 0, min: 0 },
    sharesCount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['PUBLISHED', 'REMOVED_BY_ADMIN'],
      default: 'PUBLISHED',
      index: true,
    },
    moderationReason: { type: String, trim: true, maxlength: 500 },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
  },
  {
    collection: 'feedPosts',
    timestamps: true,
  },
);

feedPostSchema.index({ status: 1, createdAt: -1 });
feedPostSchema.index({ authorId: 1, status: 1, createdAt: -1 });
feedPostSchema.index({ hashtags: 1, status: 1 });
feedPostSchema.index({ content: 'text', title: 'text' });

export const FeedPostModel = mongoose.model<FeedPostDocument>('FeedPost', feedPostSchema);

export interface FeedPostLikeDocument extends Document {
  postId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  createdAt: Date;
}

const feedPostLikeSchema = new Schema<FeedPostLikeDocument>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'FeedPost', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { collection: 'feedPostLikes', timestamps: { createdAt: true, updatedAt: false } },
);

feedPostLikeSchema.index({ postId: 1, userId: 1 }, { unique: true });

export const FeedPostLikeModel = mongoose.model<FeedPostLikeDocument>(
  'FeedPostLike',
  feedPostLikeSchema,
);

export interface FeedPostCommentDocument extends Document {
  postId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  content: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const feedPostCommentSchema = new Schema<FeedPostCommentDocument>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'FeedPost', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    content: { type: String, required: true, trim: true, maxlength: 1000 },
    isDeleted: { type: Boolean, default: false },
  },
  { collection: 'feedPostComments', timestamps: true },
);

feedPostCommentSchema.index({ postId: 1, createdAt: -1 });

export const FeedPostCommentModel = mongoose.model<FeedPostCommentDocument>(
  'FeedPostComment',
  feedPostCommentSchema,
);
