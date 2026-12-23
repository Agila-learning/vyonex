import mongoose, { Document, Schema } from 'mongoose';

export interface LikeDocument extends Document {
  userId: mongoose.Types.ObjectId;
  targetType: 'VIDEO' | 'COMMENT';
  targetId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const likeSchema = new Schema<LikeDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: ['VIDEO', 'COMMENT'], required: true },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
  },
  {
    collection: 'likes',
    timestamps: true,
  },
);

likeSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });

export const LikeModel = mongoose.model<LikeDocument>('Like', likeSchema);
