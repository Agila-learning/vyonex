import mongoose, { Document, Schema } from 'mongoose';
import {
  TranscriptSegment,
  TRANSLATION_LANGUAGE_CODES,
  TRANSLATION_PROVENANCES,
  TRANSLATION_STYLES,
  TRANSLATION_TRACK_STATUSES,
  TranslationLanguageCode,
  TranslationProvenance,
  TranslationStyle,
  TranslationTrackStatus,
} from '@vyonex/shared-types';

const transcriptSegmentSchema = new Schema<TranscriptSegment>(
  {
    segmentId: { type: String, required: true },
    index: { type: Number, required: true, min: 0 },
    startMs: { type: Number, required: true, min: 0 },
    endMs: { type: Number, required: true, min: 1 },
    text: { type: String, required: true },
    speakerId: { type: String },
    confidence: { type: Number, min: 0, max: 1 },
  },
  { _id: false },
);

export interface VideoTranscriptDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  creatorId: mongoose.Types.ObjectId;
  originalLanguageCode: TranslationLanguageCode;
  detectedLanguageCode?: TranslationLanguageCode;
  detectionConfidence?: number;
  requiresLanguageConfirmation: boolean;
  activeVersion: number;
  segments: TranscriptSegment[];
  fullText: string;
  isOutdated: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const transcriptSchema = new Schema<VideoTranscriptDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, unique: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    originalLanguageCode: {
      type: String,
      enum: TRANSLATION_LANGUAGE_CODES,
      required: true,
      default: 'EN',
    },
    detectedLanguageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES },
    detectionConfidence: { type: Number, min: 0, max: 1 },
    requiresLanguageConfirmation: { type: Boolean, default: false },
    activeVersion: { type: Number, default: 1, min: 1 },
    segments: { type: [transcriptSegmentSchema], default: [] },
    fullText: { type: String, default: '' },
    isOutdated: { type: Boolean, default: false },
  },
  {
    collection: 'videoTranscripts',
    timestamps: true,
  },
);

export const VideoTranscriptModel =
  (mongoose.models.VideoTranscript as mongoose.Model<VideoTranscriptDocument> | undefined) ??
  mongoose.model<VideoTranscriptDocument>('VideoTranscript', transcriptSchema);

export interface VideoTranscriptVersionDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  transcriptId: mongoose.Types.ObjectId;
  versionNumber: number;
  source: TranslationProvenance;
  editedByUserId?: mongoose.Types.ObjectId;
  changeNote?: string;
  segments: TranscriptSegment[];
  createdAt: Date;
  updatedAt: Date;
}

const transcriptVersionSchema = new Schema<VideoTranscriptVersionDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    transcriptId: {
      type: Schema.Types.ObjectId,
      ref: 'VideoTranscript',
      required: true,
      index: true,
    },
    versionNumber: { type: Number, required: true, min: 1 },
    source: { type: String, enum: TRANSLATION_PROVENANCES, required: true, default: 'AI_GENERATED' },
    editedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    changeNote: { type: String, trim: true, maxlength: 250 },
    segments: { type: [transcriptSegmentSchema], default: [] },
  },
  {
    collection: 'videoTranscriptVersions',
    timestamps: true,
  },
);

transcriptVersionSchema.index({ videoId: 1, versionNumber: 1 }, { unique: true });

export const VideoTranscriptVersionModel =
  (mongoose.models
    .VideoTranscriptVersion as mongoose.Model<VideoTranscriptVersionDocument> | undefined) ??
  mongoose.model<VideoTranscriptVersionDocument>(
    'VideoTranscriptVersion',
    transcriptVersionSchema,
  );

export interface VideoTranslationDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  creatorId: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId;
  sourceLanguageCode: TranslationLanguageCode;
  targetLanguageCode: TranslationLanguageCode;
  status: TranslationTrackStatus;
  style: TranslationStyle;
  provenance: TranslationProvenance;
  aiGeneratedLabel: string;
  version: number;
  transcriptVersion: number;
  isOutdated: boolean;
  isDisabledByAdmin: boolean;
  disabledReason?: string;
  hasSubtitles: boolean;
  hasDubbedAudio: boolean;
  characterCount: number;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const translationSchema = new Schema<VideoTranslationDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jobId: { type: Schema.Types.ObjectId, ref: 'VideoTranslationJob', index: true },
    sourceLanguageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES, required: true },
    targetLanguageCode: {
      type: String,
      enum: TRANSLATION_LANGUAGE_CODES,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: TRANSLATION_TRACK_STATUSES,
      default: 'PENDING',
      required: true,
      index: true,
    },
    style: { type: String, enum: TRANSLATION_STYLES, default: 'PROFESSIONAL_BUSINESS' },
    provenance: {
      type: String,
      enum: TRANSLATION_PROVENANCES,
      default: 'AI_GENERATED',
      required: true,
    },
    aiGeneratedLabel: {
      type: String,
      default: 'AI-generated translation (not professionally certified)',
    },
    version: { type: Number, default: 1, min: 1 },
    transcriptVersion: { type: Number, default: 1, min: 1 },
    isOutdated: { type: Boolean, default: false },
    isDisabledByAdmin: { type: Boolean, default: false },
    disabledReason: { type: String, trim: true, maxlength: 300 },
    hasSubtitles: { type: Boolean, default: false },
    hasDubbedAudio: { type: Boolean, default: false },
    characterCount: { type: Number, default: 0, min: 0 },
    errorMessage: { type: String, trim: true, maxlength: 1000 },
  },
  {
    collection: 'videoTranslations',
    timestamps: true,
  },
);

translationSchema.index({ videoId: 1, targetLanguageCode: 1 }, { unique: true });
translationSchema.index({ videoId: 1, status: 1 });
translationSchema.index({ updatedAt: -1 });

export const VideoTranslationModel =
  (mongoose.models.VideoTranslation as mongoose.Model<VideoTranslationDocument> | undefined) ??
  mongoose.model<VideoTranslationDocument>('VideoTranslation', translationSchema);

export interface VideoTranslationSegmentDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  translationId: mongoose.Types.ObjectId;
  targetLanguageCode: TranslationLanguageCode;
  segmentId: string;
  index: number;
  startMs: number;
  endMs: number;
  sourceText: string;
  translatedText: string;
  version: number;
  provenance: TranslationProvenance;
  createdAt: Date;
  updatedAt: Date;
}

const translationSegmentSchema = new Schema<VideoTranslationSegmentDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    translationId: {
      type: Schema.Types.ObjectId,
      ref: 'VideoTranslation',
      required: true,
      index: true,
    },
    targetLanguageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES, required: true },
    segmentId: { type: String, required: true },
    index: { type: Number, required: true, min: 0 },
    startMs: { type: Number, required: true, min: 0 },
    endMs: { type: Number, required: true, min: 1 },
    sourceText: { type: String, required: true },
    translatedText: { type: String, required: true },
    version: { type: Number, default: 1, min: 1 },
    provenance: { type: String, enum: TRANSLATION_PROVENANCES, default: 'AI_GENERATED' },
  },
  {
    collection: 'videoTranslationSegments',
    timestamps: true,
  },
);

translationSegmentSchema.index({ translationId: 1, segmentId: 1 }, { unique: true });
translationSegmentSchema.index({ translationId: 1, index: 1 });

export const VideoTranslationSegmentModel =
  (mongoose.models
    .VideoTranslationSegment as mongoose.Model<VideoTranslationSegmentDocument> | undefined) ??
  mongoose.model<VideoTranslationSegmentDocument>(
    'VideoTranslationSegment',
    translationSegmentSchema,
  );
