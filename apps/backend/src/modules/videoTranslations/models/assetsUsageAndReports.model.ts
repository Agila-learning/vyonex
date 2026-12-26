import mongoose, { Document, Schema } from 'mongoose';
import {
  TRANSLATION_LANGUAGE_CODES,
  TranslationLanguageCode,
  TTS_VOICE_PROFILES,
  TtsVoiceProfile,
} from '@vyonex/shared-types';

export interface VideoSubtitleAssetDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  translationId: mongoose.Types.ObjectId;
  languageCode: TranslationLanguageCode;
  format: 'VTT' | 'SRT';
  storageKey: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  url?: string;
  sizeBytes: number;
  cueCount: number;
  rtl: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const subtitleAssetSchema = new Schema<VideoSubtitleAssetDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    translationId: {
      type: Schema.Types.ObjectId,
      ref: 'VideoTranslation',
      required: true,
      index: true,
    },
    languageCode: {
      type: String,
      enum: TRANSLATION_LANGUAGE_CODES,
      required: true,
      index: true,
    },
    format: { type: String, enum: ['VTT', 'SRT'], required: true },
    storageKey: { type: String, required: true },
    storageProvider: { type: String, enum: ['local', 's3', 'cloudinary'], required: true },
    url: { type: String },
    sizeBytes: { type: Number, required: true, min: 0 },
    cueCount: { type: Number, required: true, min: 0 },
    rtl: { type: Boolean, default: false },
  },
  {
    collection: 'videoSubtitleAssets',
    timestamps: true,
  },
);

subtitleAssetSchema.index({ translationId: 1, format: 1 }, { unique: true });
subtitleAssetSchema.index({ videoId: 1, languageCode: 1, format: 1 });

export const VideoSubtitleAssetModel = mongoose.model<VideoSubtitleAssetDocument>(
  'VideoSubtitleAsset',
  subtitleAssetSchema,
);

export interface VideoDubbedAudioAssetDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  translationId: mongoose.Types.ObjectId;
  languageCode: TranslationLanguageCode;
  storageKey: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  url?: string;
  durationSeconds: number;
  sizeBytes: number;
  voiceProfile: TtsVoiceProfile;
  voiceLabel: string;
  aiGeneratedLabel: string;
  createdAt: Date;
  updatedAt: Date;
}

const dubbedAudioAssetSchema = new Schema<VideoDubbedAudioAssetDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    translationId: {
      type: Schema.Types.ObjectId,
      ref: 'VideoTranslation',
      required: true,
      unique: true,
    },
    languageCode: {
      type: String,
      enum: TRANSLATION_LANGUAGE_CODES,
      required: true,
      index: true,
    },
    storageKey: { type: String, required: true },
    storageProvider: { type: String, enum: ['local', 's3', 'cloudinary'], required: true },
    url: { type: String },
    durationSeconds: { type: Number, required: true, min: 0 },
    sizeBytes: { type: Number, required: true, min: 0 },
    voiceProfile: { type: String, enum: TTS_VOICE_PROFILES, default: 'NEUTRAL' },
    voiceLabel: { type: String, default: 'alloy (Neural)' },
    aiGeneratedLabel: { type: String, default: 'AI-generated synthetic voice' },
  },
  {
    collection: 'videoDubbedAudioAssets',
    timestamps: true,
  },
);

dubbedAudioAssetSchema.index({ videoId: 1, languageCode: 1 });

export const VideoDubbedAudioAssetModel = mongoose.model<VideoDubbedAudioAssetDocument>(
  'VideoDubbedAudioAsset',
  dubbedAudioAssetSchema,
);

export interface VideoTranslationUsageDocument extends Document {
  userId: mongoose.Types.ObjectId;
  videoId: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  periodMonth: string; // YYYY-MM UTC
  actionType: 'TRANSCRIPTION' | 'TRANSLATION' | 'TTS_DUBBING';
  audioSecondsProcessed: number;
  transcriptSegmentsCount: number;
  translationCharacters: number;
  ttsCharacters: number;
  targetLanguagesCount: number;
  provider: string;
  providerCostUsdCents?: number;
  createdAt: Date;
  updatedAt: Date;
}

const usageSchema = new Schema<VideoTranslationUsageDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    jobId: { type: Schema.Types.ObjectId, ref: 'VideoTranslationJob', required: true, index: true },
    periodMonth: { type: String, required: true, index: true },
    actionType: {
      type: String,
      enum: ['TRANSCRIPTION', 'TRANSLATION', 'TTS_DUBBING'],
      required: true,
    },
    audioSecondsProcessed: { type: Number, default: 0, min: 0 },
    transcriptSegmentsCount: { type: Number, default: 0, min: 0 },
    translationCharacters: { type: Number, default: 0, min: 0 },
    ttsCharacters: { type: Number, default: 0, min: 0 },
    targetLanguagesCount: { type: Number, default: 0, min: 0 },
    provider: { type: String, required: true },
    providerCostUsdCents: { type: Number, min: 0 },
  },
  {
    collection: 'videoTranslationUsage',
    timestamps: true,
  },
);

usageSchema.index({ userId: 1, periodMonth: 1, createdAt: -1 });
usageSchema.index({ createdAt: -1 });

export const VideoTranslationUsageModel = mongoose.model<VideoTranslationUsageDocument>(
  'VideoTranslationUsage',
  usageSchema,
);

export interface VideoTranslationReportDocument extends Document {
  reporterId: mongoose.Types.ObjectId;
  videoId: mongoose.Types.ObjectId;
  translationId?: mongoose.Types.ObjectId;
  languageCode?: TranslationLanguageCode;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  reviewedByAdminId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<VideoTranslationReportDocument>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    translationId: { type: Schema.Types.ObjectId, ref: 'VideoTranslation' },
    languageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES },
    reason: { type: String, required: true, trim: true, maxlength: 200 },
    details: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['OPEN', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN'],
      default: 'OPEN',
      index: true,
    },
    resolutionNotes: { type: String, trim: true, maxlength: 500 },
    reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    collection: 'videoTranslationReports',
    timestamps: true,
  },
);

reportSchema.index({ status: 1, createdAt: -1 });

export const VideoTranslationReportModel = mongoose.model<VideoTranslationReportDocument>(
  'VideoTranslationReport',
  reportSchema,
);
