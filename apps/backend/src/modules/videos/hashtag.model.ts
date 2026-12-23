import mongoose, { Document, Schema } from 'mongoose';

export interface HashtagDocument extends Document {
  tag: string;
  usageCount: number;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const hashtagSchema = new Schema<HashtagDocument>(
  {
    tag: { type: String, required: true, unique: true, lowercase: true, trim: true },
    usageCount: { type: Number, default: 1, min: 0 },
    lastUsedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'hashtags',
    timestamps: true,
  },
);

hashtagSchema.index({ usageCount: -1, lastUsedAt: -1 });

export const HashtagModel = mongoose.model<HashtagDocument>('Hashtag', hashtagSchema);
