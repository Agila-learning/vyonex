import mongoose, { Document, Schema } from 'mongoose';

// Prepared schema for Milestone 3 (Multilingual Video Translation)
export interface VideoTranslationDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  language: string;
  status: 'PENDING' | 'READY' | 'FAILED';
  transcriptUrl?: string;
  subtitleUrl?: string;
  translatedAudioUrl?: string;
  providerName?: string;
  createdAt: Date;
  updatedAt: Date;
}

const videoTranslationSchema = new Schema<VideoTranslationDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    language: { type: String, required: true, trim: true },
    status: { type: String, enum: ['PENDING', 'READY', 'FAILED'], default: 'PENDING' },
    transcriptUrl: { type: String, trim: true },
    subtitleUrl: { type: String, trim: true },
    translatedAudioUrl: { type: String, trim: true },
    providerName: { type: String, trim: true },
  },
  {
    collection: 'videoTranslations',
    timestamps: true,
  },
);

videoTranslationSchema.index({ videoId: 1, language: 1 }, { unique: true });

export const VideoTranslationModel = mongoose.model<VideoTranslationDocument>(
  'VideoTranslation',
  videoTranslationSchema,
);
