import mongoose, { Document, Schema } from 'mongoose';

export interface CommentDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  parentCommentId?: mongoose.Types.ObjectId | null;
  content: string;
  likesCount: number;
  repliesCount: number;
  isEdited: boolean;
  isDeleted: boolean;
  moderatedBy?: mongoose.Types.ObjectId;
  moderatedAt?: Date;
  moderationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<CommentDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    parentCommentId: {
      type: Schema.Types.ObjectId,
      ref: 'Comment',
      default: null,
      index: true,
    },
    content: { type: String, required: true, trim: true, maxlength: 1000 },
    likesCount: { type: Number, default: 0, min: 0 },
    repliesCount: { type: Number, default: 0, min: 0 },
    isEdited: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
    moderationReason: { type: String, trim: true, maxlength: 500 },
  },
  {
    collection: 'comments',
    timestamps: true,
  },
);

commentSchema.index({ videoId: 1, parentCommentId: 1, createdAt: -1 });

export const CommentModel = mongoose.model<CommentDocument>('Comment', commentSchema);
