import mongoose, { Document, Schema } from 'mongoose';

export interface FollowDocument extends Document {
  followerId: mongoose.Types.ObjectId;
  followingId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const followSchema = new Schema<FollowDocument>(
  {
    followerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    followingId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  {
    collection: 'follows',
    timestamps: true,
  },
);

followSchema.index({ followerId: 1, followingId: 1 }, { unique: true });

export const FollowModel = mongoose.model<FollowDocument>('Follow', followSchema);
