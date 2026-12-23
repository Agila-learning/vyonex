import mongoose, { Document, Schema } from 'mongoose';
import {
  TRANSLATION_JOB_STATUSES,
  TRANSLATION_LANGUAGE_CODES,
  TRANSLATION_PROVIDER_TYPES,
  TRANSLATION_STYLES,
  TranslationJobStatus,
  TranslationLanguage,
  TranslationLanguageCode,
  TranslationProviderType,
  TranslationStyle,
  TTS_VOICE_PROFILES,
  TtsVoiceProfile,
} from '@vyonex/shared-types';

export const DEFAULT_SUPPORTED_LANGUAGES: TranslationLanguage[] = [
  {
    code: 'EN',
    name: 'English',
    nativeName: 'English',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: true,
    voiceLabel: 'alloy (Neural)',
  },
  {
    code: 'TA',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'nova (Multilingual Neural)',
  },
  {
    code: 'HI',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: true,
    voiceLabel: 'shimmer (Multilingual Neural)',
  },
  {
    code: 'TE',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'nova (Multilingual Neural)',
  },
  {
    code: 'KN',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'alloy (Multilingual Neural)',
  },
  {
    code: 'ML',
    name: 'Malayalam',
    nativeName: 'മലയാളം',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'alloy (Multilingual Neural)',
  },
  {
    code: 'MR',
    name: 'Marathi',
    nativeName: 'मराठी',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'shimmer (Multilingual Neural)',
  },
  {
    code: 'UR',
    name: 'Urdu',
    nativeName: 'اردو',
    rtl: true,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'onyx (Multilingual Neural)',
  },
  {
    code: 'BN',
    name: 'Bengali',
    nativeName: 'বাংলা',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: true,
    isEnabled: true,
    isDefaultTarget: false,
    voiceLabel: 'nova (Multilingual Neural)',
  },
  {
    code: 'GU',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: false,
    isEnabled: true,
    isDefaultTarget: false,
  },
  {
    code: 'PA',
    name: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    rtl: false,
    sttSupported: true,
    translationSupported: true,
    ttsSupported: false,
    isEnabled: true,
    isDefaultTarget: false,
  },
];

export interface VideoTranslationProviderConfigDocument extends Document {
  singletonKey: string;
  translationEnabled: boolean;
  workerConcurrency: number;
  maxVideoDurationSeconds: number;
  maxTargetLanguagesPerVideo: number;
  sttProvider: TranslationProviderType;
  fallbackSttProvider: TranslationProviderType;
  languageDetectionProvider: TranslationProviderType;
  translationProvider: TranslationProviderType;
  fallbackTranslationProvider: TranslationProviderType;
  ttsProvider: TranslationProviderType;
  fallbackTtsProvider: TranslationProviderType;
  enforceSubscriptionQuotas: boolean;
  freeMonthlyAudioMinutes: number;
  premiumMonthlyAudioMinutes: number;
  businessMonthlyAudioMinutes: number;
  enterpriseMonthlyAudioMinutes: number;
  freeMaxTargetLanguages: number;
  premiumMaxTargetLanguages: number;
  allowFreeDubbing: boolean;
  lowConfidenceThreshold: number;
  dataProcessingDisclosure: string;
  languages: TranslationLanguage[];
  createdAt: Date;
  updatedAt: Date;
}

const languageSubSchema = new Schema<TranslationLanguage>(
  {
    code: { type: String, required: true, enum: TRANSLATION_LANGUAGE_CODES },
    name: { type: String, required: true },
    nativeName: { type: String, required: true },
    rtl: { type: Boolean, default: false },
    sttSupported: { type: Boolean, default: true },
    translationSupported: { type: Boolean, default: true },
    ttsSupported: { type: Boolean, default: false },
    isEnabled: { type: Boolean, default: true },
    isDefaultTarget: { type: Boolean, default: false },
    voiceLabel: { type: String },
  },
  { _id: false },
);

const providerConfigSchema = new Schema<VideoTranslationProviderConfigDocument>(
  {
    singletonKey: { type: String, required: true, unique: true, default: 'GLOBAL' },
    translationEnabled: { type: Boolean, default: true },
    workerConcurrency: { type: Number, default: 2, min: 1, max: 10 },
    maxVideoDurationSeconds: { type: Number, default: 1800, min: 30 },
    maxTargetLanguagesPerVideo: { type: Number, default: 11, min: 1, max: 11 },
    sttProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'OPENAI' },
    fallbackSttProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'DISABLED' },
    languageDetectionProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'OPENAI' },
    translationProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'OPENAI' },
    fallbackTranslationProvider: {
      type: String,
      enum: TRANSLATION_PROVIDER_TYPES,
      default: 'DISABLED',
    },
    ttsProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'OPENAI' },
    fallbackTtsProvider: { type: String, enum: TRANSLATION_PROVIDER_TYPES, default: 'DISABLED' },
    enforceSubscriptionQuotas: { type: Boolean, default: true },
    freeMonthlyAudioMinutes: { type: Number, default: 10, min: 0 },
    premiumMonthlyAudioMinutes: { type: Number, default: 120, min: 0 },
    businessMonthlyAudioMinutes: { type: Number, default: 600, min: 0 },
    enterpriseMonthlyAudioMinutes: { type: Number, default: 5000, min: 0 },
    freeMaxTargetLanguages: { type: Number, default: 2, min: 0, max: 11 },
    premiumMaxTargetLanguages: { type: Number, default: 11, min: 1, max: 11 },
    allowFreeDubbing: { type: Boolean, default: false },
    lowConfidenceThreshold: { type: Number, default: 0.65, min: 0.1, max: 0.99 },
    dataProcessingDisclosure: {
      type: String,
      default:
        'Audio and transcript text are transmitted to configured external AI translation providers solely to generate subtitles and optional synthetic voice dubbing.',
    },
    languages: { type: [languageSubSchema], default: () => DEFAULT_SUPPORTED_LANGUAGES },
  },
  {
    collection: 'videoTranslationProviderConfigs',
    timestamps: true,
  },
);

export const VideoTranslationProviderConfigModel =
  mongoose.model<VideoTranslationProviderConfigDocument>(
    'VideoTranslationProviderConfig',
    providerConfigSchema,
  );

export interface VideoTranslationJobDocument extends Document {
  videoId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  status: TranslationJobStatus;
  progressPercent: number;
  currentStepLabel: string;
  autoDetectLanguage: boolean;
  requestedSourceLanguageCode?: TranslationLanguageCode;
  detectedLanguageCode?: TranslationLanguageCode;
  detectionConfidence?: number;
  requiresLanguageConfirmation: boolean;
  targetSubtitleLanguages: TranslationLanguageCode[];
  targetAudioLanguages: TranslationLanguageCode[];
  generateDubbedAudio: boolean;
  style: TranslationStyle;
  voiceProfile: TtsVoiceProfile;
  providerUsed?: string;
  providerJobId?: string;
  dedupSignature: string;
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: Date;
  lockUntil?: Date;
  deadLettered: boolean;
  audioDurationSeconds: number;
  errorCode?: string;
  errorMessage?: string;
  cancelledByUserId?: mongoose.Types.ObjectId;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const jobSchema = new Schema<VideoTranslationJobDocument>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: TRANSLATION_JOB_STATUSES,
      default: 'QUEUED',
      required: true,
      index: true,
    },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    currentStepLabel: { type: String, default: 'Queued for background processing' },
    autoDetectLanguage: { type: Boolean, default: true },
    requestedSourceLanguageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES },
    detectedLanguageCode: { type: String, enum: TRANSLATION_LANGUAGE_CODES },
    detectionConfidence: { type: Number, min: 0, max: 1 },
    requiresLanguageConfirmation: { type: Boolean, default: false },
    targetSubtitleLanguages: {
      type: [{ type: String, enum: TRANSLATION_LANGUAGE_CODES }],
      required: true,
    },
    targetAudioLanguages: {
      type: [{ type: String, enum: TRANSLATION_LANGUAGE_CODES }],
      default: [],
    },
    generateDubbedAudio: { type: Boolean, default: false },
    style: { type: String, enum: TRANSLATION_STYLES, default: 'PROFESSIONAL_BUSINESS' },
    voiceProfile: { type: String, enum: TTS_VOICE_PROFILES, default: 'NEUTRAL' },
    providerUsed: { type: String, trim: true },
    providerJobId: { type: String, trim: true, index: true },
    dedupSignature: { type: String, required: true, trim: true },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    nextRetryAt: { type: Date, index: true },
    lockUntil: { type: Date },
    deadLettered: { type: Boolean, default: false },
    audioDurationSeconds: { type: Number, default: 0, min: 0 },
    errorCode: { type: String, trim: true },
    errorMessage: { type: String, trim: true, maxlength: 1000 },
    cancelledByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  {
    collection: 'videoTranslationJobs',
    timestamps: true,
  },
);

jobSchema.index({ status: 1, nextRetryAt: 1, createdAt: 1 });
jobSchema.index({ videoId: 1, createdAt: -1 });
jobSchema.index({ userId: 1, createdAt: -1 });
jobSchema.index({ createdAt: -1 });
jobSchema.index({ updatedAt: -1 });
jobSchema.index(
  { videoId: 1, dedupSignature: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: {
        $in: [
          'QUEUED',
          'AUDIO_EXTRACTING',
          'LANGUAGE_DETECTING',
          'TRANSCRIBING',
          'TRANSLATING',
          'GENERATING_SUBTITLES',
          'GENERATING_AUDIO',
          'VALIDATING',
        ],
      },
    },
  },
);

export const VideoTranslationJobModel = mongoose.model<VideoTranslationJobDocument>(
  'VideoTranslationJob',
  jobSchema,
);
