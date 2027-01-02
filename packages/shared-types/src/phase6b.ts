export const TRANSLATION_LANGUAGE_CODES = [
  'EN',
  'TA',
  'HI',
  'TE',
  'KN',
  'ML',
  'MR',
  'UR',
  'BN',
  'GU',
  'PA',
] as const;

export type TranslationLanguageCode = (typeof TRANSLATION_LANGUAGE_CODES)[number];

export const TRANSLATION_JOB_STATUSES = [
  'QUEUED',
  'AUDIO_EXTRACTING',
  'LANGUAGE_DETECTING',
  'TRANSCRIBING',
  'TRANSLATING',
  'GENERATING_SUBTITLES',
  'GENERATING_AUDIO',
  'VALIDATING',
  'COMPLETED',
  'PARTIALLY_COMPLETED',
  'FAILED',
  'CANCELLED',
] as const;

export type TranslationJobStatus = (typeof TRANSLATION_JOB_STATUSES)[number];

export const TRANSLATION_TRACK_STATUSES = [
  'PENDING',
  'PROCESSING',
  'READY',
  'OUTDATED',
  'FAILED',
  'DISABLED',
  'REMOVED',
] as const;

export type TranslationTrackStatus = (typeof TRANSLATION_TRACK_STATUSES)[number];

export const TRANSLATION_STYLES = [
  'NATURAL_CONVERSATIONAL',
  'PROFESSIONAL_BUSINESS',
  'EDUCATIONAL',
  'TECHNICAL',
  'GENERAL',
] as const;

export type TranslationStyle = (typeof TRANSLATION_STYLES)[number];

export const TRANSLATION_PROVENANCES = [
  'AI_GENERATED',
  'USER_EDITED',
  'ADMIN_CORRECTED',
] as const;

export type TranslationProvenance = (typeof TRANSLATION_PROVENANCES)[number];

export const TRANSLATION_PROVIDER_TYPES = [
  'OPENAI',
  'GOOGLE',
  'AWS',
  'DISABLED',
  'MOCK',
] as const;

export type TranslationProviderType = (typeof TRANSLATION_PROVIDER_TYPES)[number];

export const TTS_VOICE_PROFILES = [
  'NEUTRAL',
  'CONVERSATIONAL',
  'PROFESSIONAL',
] as const;

export type TtsVoiceProfile = (typeof TTS_VOICE_PROFILES)[number];

export interface TranslationLanguage {
  code: TranslationLanguageCode;
  name: string;
  nativeName: string;
  rtl: boolean;
  sttSupported: boolean;
  translationSupported: boolean;
  ttsSupported: boolean;
  isEnabled: boolean;
  isDefaultTarget: boolean;
  voiceLabel?: string;
}

export interface TranscriptSegment {
  segmentId: string;
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  speakerId?: string;
  confidence?: number;
}

export interface VideoTranscriptItem {
  id: string;
  videoId: string;
  creatorId: string;
  originalLanguageCode: TranslationLanguageCode;
  detectedLanguageCode?: TranslationLanguageCode;
  detectionConfidence?: number;
  requiresLanguageConfirmation: boolean;
  activeVersion: number;
  segments: TranscriptSegment[];
  fullText: string;
  isOutdated: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface TranscriptVersionItem {
  id: string;
  videoId: string;
  transcriptId: string;
  versionNumber: number;
  source: TranslationProvenance;
  editedByUserId?: string;
  changeNote?: string;
  segments: TranscriptSegment[];
  createdAt: string;
}

export interface TranslatedSegmentItem {
  segmentId: string;
  index: number;
  startMs: number;
  endMs: number;
  sourceText: string;
  translatedText: string;
}

export interface SubtitleCue {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  rtl: boolean;
}

export interface SubtitleAssetItem {
  id: string;
  videoId: string;
  translationId: string;
  languageCode: TranslationLanguageCode;
  format: 'VTT' | 'SRT';
  storageKey: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  url?: string;
  sizeBytes: number;
  cueCount: number;
  rtl: boolean;
  createdAt: string;
}

export interface DubbedAudioAssetItem {
  id: string;
  videoId: string;
  translationId: string;
  languageCode: TranslationLanguageCode;
  storageKey: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  url?: string;
  durationSeconds: number;
  sizeBytes: number;
  voiceProfile: TtsVoiceProfile;
  voiceLabel: string;
  aiGeneratedLabel: string;
  createdAt: string;
}

export interface VideoTranslationItem {
  id: string;
  videoId: string;
  creatorId: string;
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
  subtitleVttUrl?: string;
  subtitleSrtUrl?: string;
  dubbedAudioUrl?: string;
  segments: TranslatedSegmentItem[];
  characterCount: number;
  errorMessage?: string;
  updatedAt: string;
  createdAt: string;
}

export interface TranslationJobItem {
  id: string;
  videoId: string;
  userId: string;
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
  attempts: number;
  maxAttempts: number;
  audioDurationSeconds: number;
  errorCode?: string;
  errorMessage?: string;
  cancelledByUserId?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranslationUsageSummary {
  userId: string;
  periodMonth: string;
  tier: string;
  audioMinutesUsed: number;
  audioMinutesLimit: number;
  subtitleLanguagesUsed: number;
  subtitleLanguagesLimit: number;
  translationCharactersUsed: number;
  ttsCharactersUsed: number;
  dubbingEnabledForTier: boolean;
  failedAttemptsCount: number;
  recordedProviderCostUsdCents?: number;
  quotaEnforced: boolean;
}

export interface TranslationUsageHistoryItem {
  id: string;
  userId: string;
  videoId: string;
  jobId: string;
  actionType: 'TRANSCRIPTION' | 'TRANSLATION' | 'TTS_DUBBING';
  audioSecondsProcessed: number;
  transcriptSegmentsCount: number;
  translationCharacters: number;
  ttsCharacters: number;
  targetLanguagesCount: number;
  provider: string;
  providerCostUsdCents?: number;
  createdAt: string;
}

export interface LanguagePreferenceItem {
  preferredSubtitleLanguage: TranslationLanguageCode | 'OFF' | 'ORIGINAL';
  preferredAudioLanguage: TranslationLanguageCode | 'ORIGINAL';
  fallbackLanguage: TranslationLanguageCode;
  autoEnableSubtitles: boolean;
  useTranslatedAudioByDefault: boolean;
  autoTranslateUploads: boolean;
  defaultTargetLanguages: TranslationLanguageCode[];
}

export interface TranslationProviderConfigItem {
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
  providerCredentialsConfigured: {
    openai: boolean;
    google: boolean;
    aws: boolean;
    ffmpeg: boolean;
  };
  dataProcessingDisclosure: string;
  updatedAt?: string;
}

export interface TranslationReportItem {
  id: string;
  reporterId: string;
  videoId: string;
  translationId?: string;
  languageCode?: TranslationLanguageCode;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  reviewedByAdminId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTranslationAnalyticsSummary {
  totalVideosWithTranslation: number;
  totalJobs: number;
  completedJobs: number;
  partiallyCompletedJobs: number;
  failedJobs: number;
  pendingJobs: number;
  processingJobs: number;
  cancelledJobs: number;
  totalAudioMinutesProcessed: number;
  totalTranslatedTracksReady: number;
  totalDubbedAudioTracksReady: number;
  successRatePercent: number;
  recordedProviderCostUsdCents: number;
  openReportsCount: number;
  languageBreakdown: Array<{ languageCode: TranslationLanguageCode; readyCount: number; audioCount: number }>;
}

export const LANGUAGE_NAME_TO_TRANSLATION_CODE: Record<string, TranslationLanguageCode> = {
  english: 'EN',
  en: 'EN',
  tamil: 'TA',
  ta: 'TA',
  hindi: 'HI',
  hi: 'HI',
  telugu: 'TE',
  te: 'TE',
  kannada: 'KN',
  kn: 'KN',
  malayalam: 'ML',
  ml: 'ML',
  marathi: 'MR',
  mr: 'MR',
  urdu: 'UR',
  ur: 'UR',
  bengali: 'BN',
  bn: 'BN',
  gujarati: 'GU',
  gu: 'GU',
  punjabi: 'PA',
  pa: 'PA',
};

export function toTranslationLanguageCode(
  input?: string,
  fallback: TranslationLanguageCode = 'EN',
): TranslationLanguageCode {
  if (!input) return fallback;
  const trimmed = input.trim().toLowerCase();
  if (LANGUAGE_NAME_TO_TRANSLATION_CODE[trimmed]) {
    return LANGUAGE_NAME_TO_TRANSLATION_CODE[trimmed];
  }
  const upper = input.trim().toUpperCase();
  if ((TRANSLATION_LANGUAGE_CODES as readonly string[]).includes(upper)) {
    return upper as TranslationLanguageCode;
  }
  return fallback;
}

export interface VideoTranslationOverviewResponse {
  videoId: string;
  originalLanguage?: string;
  originalLanguageCode?: TranslationLanguageCode;
  translationEnabled: boolean;
  providerConfigured?: boolean;
  providerStatusReason?: string;
  transcript: VideoTranscriptItem | null;
  translations: VideoTranslationItem[];
  jobs: TranslationJobItem[];
  supportedLanguages: TranslationLanguage[];
}
