import mongoose, { Document, Schema } from 'mongoose';

export interface SavedVideoDocument extends Document {
  userId: mongoose.Types.ObjectId;
  videoId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const savedVideoSchema = new Schema<SavedVideoDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
  },
  {
    collection: 'savedVideos',
    timestamps: true,
  },
);

savedVideoSchema.index({ userId: 1, videoId: 1 }, { unique: true });
savedVideoSchema.index({ userId: 1, createdAt: -1 });

export const SavedVideoModel = mongoose.model<SavedVideoDocument>('SavedVideo', savedVideoSchema);
