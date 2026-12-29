import {
  LanguagePreferenceItem,
  TranscriptVersionItem,
  TranslationJobItem,
  TranslationLanguageCode,
  TranslationProviderConfigItem,
  TranslationReportItem,
  TranslationUsageHistoryItem,
  TranslationUsageSummary,
  VideoTranscriptItem,
  VideoTranslationItem,
} from '@vyonex/shared-types';
import { AppError, ForbiddenError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { entitlementService } from '../subscriptions/entitlement.service';
import {
  VideoTranslationUsageDocument,
  VideoTranslationUsageModel,
  VideoTranslationReportDocument,
} from './models/assetsUsageAndReports.model';
import {
  VideoTranscriptDocument,
  VideoTranscriptVersionDocument,
  VideoTranslationDocument,
  VideoTranslationSegmentDocument,
} from './models/transcriptsAndTranslations.model';
import {
  DEFAULT_SUPPORTED_LANGUAGES,
  VideoTranslationJobDocument,
  VideoTranslationProviderConfigDocument,
  VideoTranslationProviderConfigModel,
} from './models/translationConfigAndJobs.model';

export function getUtcMonthKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function ensureDefaultTranslationConfig(): Promise<VideoTranslationProviderConfigDocument> {
  const env = getEnv();
  const doc = await VideoTranslationProviderConfigModel.findOneAndUpdate(
    { singletonKey: 'GLOBAL' },
    {
      $setOnInsert: {
        singletonKey: 'GLOBAL',
        translationEnabled: env.TRANSLATION_ENABLED,
        workerConcurrency: env.TRANSLATION_WORKER_CONCURRENCY,
        sttProvider: env.TRANSCRIPTION_PROVIDER,
        languageDetectionProvider: env.TRANSCRIPTION_PROVIDER,
        translationProvider: env.TRANSLATION_PROVIDER,
        ttsProvider: env.TTS_PROVIDER,
        languages: DEFAULT_SUPPORTED_LANGUAGES,
      },
    },
    { upsert: true, new: true },
  );
  return doc;
}

export function toProviderConfigDTO(
  doc: VideoTranslationProviderConfigDocument,
): TranslationProviderConfigItem {
  const env = getEnv();
  return {
    translationEnabled: doc.translationEnabled,
    workerConcurrency: doc.workerConcurrency,
    maxVideoDurationSeconds: doc.maxVideoDurationSeconds,
    maxTargetLanguagesPerVideo: doc.maxTargetLanguagesPerVideo,
    sttProvider: doc.sttProvider,
    fallbackSttProvider: doc.fallbackSttProvider,
    languageDetectionProvider: doc.languageDetectionProvider,
    translationProvider: doc.translationProvider,
    fallbackTranslationProvider: doc.fallbackTranslationProvider,
    ttsProvider: doc.ttsProvider,
    fallbackTtsProvider: doc.fallbackTtsProvider,
    enforceSubscriptionQuotas: doc.enforceSubscriptionQuotas,
    freeMonthlyAudioMinutes: doc.freeMonthlyAudioMinutes,
    premiumMonthlyAudioMinutes: doc.premiumMonthlyAudioMinutes,
    businessMonthlyAudioMinutes: doc.businessMonthlyAudioMinutes,
    enterpriseMonthlyAudioMinutes: doc.enterpriseMonthlyAudioMinutes,
    freeMaxTargetLanguages: doc.freeMaxTargetLanguages,
    premiumMaxTargetLanguages: doc.premiumMaxTargetLanguages,
    allowFreeDubbing: doc.allowFreeDubbing,
    lowConfidenceThreshold: doc.lowConfidenceThreshold,
    providerCredentialsConfigured: {
      openai: Boolean(env.OPENAI_API_KEY),
      google: Boolean(env.GOOGLE_CLOUD_PROJECT_ID || env.GOOGLE_APPLICATION_CREDENTIALS),
      aws: Boolean(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY),
      ffmpeg: true,
    },
    dataProcessingDisclosure: doc.dataProcessingDisclosure,
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export function toJobDTO(doc: VideoTranslationJobDocument): TranslationJobItem {
  return {
    id: doc._id.toString(),
    videoId: doc.videoId.toString(),
    userId: doc.userId.toString(),
    status: doc.status,
    progressPercent: doc.progressPercent,
    currentStepLabel: doc.currentStepLabel,
    autoDetectLanguage: doc.autoDetectLanguage,
    requestedSourceLanguageCode: doc.requestedSourceLanguageCode,
    detectedLanguageCode: doc.detectedLanguageCode,
    detectionConfidence: doc.detectionConfidence,
    requiresLanguageConfirmation: doc.requiresLanguageConfirmation,
    targetSubtitleLanguages: doc.targetSubtitleLanguages,
    targetAudioLanguages: doc.targetAudioLanguages,
    generateDubbedAudio: doc.generateDubbedAudio,
    style: doc.style,
    voiceProfile: doc.voiceProfile,
    providerUsed: doc.providerUsed,
    providerJobId: doc.providerJobId,
    attempts: doc.attempts,
    maxAttempts: doc.maxAttempts,
    audioDurationSeconds: doc.audioDurationSeconds,
    errorCode: doc.errorCode,
    errorMessage: doc.errorMessage,
    cancelledByUserId: doc.cancelledByUserId?.toString(),
    startedAt: doc.startedAt?.toISOString(),
    completedAt: doc.completedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toTranscriptDTO(doc: VideoTranscriptDocument): VideoTranscriptItem {
  return {
    id: doc._id.toString(),
    videoId: doc.videoId.toString(),
    creatorId: doc.creatorId.toString(),
    originalLanguageCode: doc.originalLanguageCode,
    detectedLanguageCode: doc.detectedLanguageCode,
    detectionConfidence: doc.detectionConfidence,
    requiresLanguageConfirmation: doc.requiresLanguageConfirmation,
    activeVersion: doc.activeVersion,
    segments: doc.segments.map((s) => ({
      segmentId: s.segmentId,
      index: s.index,
      startMs: s.startMs,
      endMs: s.endMs,
      text: s.text,
      speakerId: s.speakerId,
      confidence: s.confidence,
    })),
    fullText: doc.fullText,
    isOutdated: doc.isOutdated,
    updatedAt: doc.updatedAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toTranscriptVersionDTO(doc: VideoTranscriptVersionDocument): TranscriptVersionItem {
  return {
    id: doc._id.toString(),
    videoId: doc.videoId.toString(),
    transcriptId: doc.transcriptId.toString(),
    versionNumber: doc.versionNumber,
    source: doc.source,
    editedByUserId: doc.editedByUserId?.toString(),
    changeNote: doc.changeNote,
    segments: doc.segments,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toTranslationDTO(
  doc: VideoTranslationDocument,
  segments: VideoTranslationSegmentDocument[] = [],
  urls: { subtitleVttUrl?: string; subtitleSrtUrl?: string; dubbedAudioUrl?: string } = {},
): VideoTranslationItem {
  return {
    id: doc._id.toString(),
    videoId: doc.videoId.toString(),
    creatorId: doc.creatorId.toString(),
    sourceLanguageCode: doc.sourceLanguageCode,
    targetLanguageCode: doc.targetLanguageCode,
    status: doc.status,
    style: doc.style,
    provenance: doc.provenance,
    aiGeneratedLabel: doc.aiGeneratedLabel,
    version: doc.version,
    transcriptVersion: doc.transcriptVersion,
    isOutdated: doc.isOutdated,
    isDisabledByAdmin: doc.isDisabledByAdmin,
    disabledReason: doc.disabledReason,
    hasSubtitles: doc.hasSubtitles,
    hasDubbedAudio: doc.hasDubbedAudio,
    subtitleVttUrl: urls.subtitleVttUrl,
    subtitleSrtUrl: urls.subtitleSrtUrl,
    dubbedAudioUrl: urls.dubbedAudioUrl,
    segments: segments.map((s) => ({
      segmentId: s.segmentId,
      index: s.index,
      startMs: s.startMs,
      endMs: s.endMs,
      sourceText: s.sourceText,
      translatedText: s.translatedText,
    })),
    characterCount: doc.characterCount,
    errorMessage: doc.errorMessage,
    updatedAt: doc.updatedAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toUsageHistoryDTO(doc: VideoTranslationUsageDocument): TranslationUsageHistoryItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    videoId: doc.videoId.toString(),
    jobId: doc.jobId.toString(),
    actionType: doc.actionType,
    audioSecondsProcessed: doc.audioSecondsProcessed,
    transcriptSegmentsCount: doc.transcriptSegmentsCount,
    translationCharacters: doc.translationCharacters,
    ttsCharacters: doc.ttsCharacters,
    targetLanguagesCount: doc.targetLanguagesCount,
    provider: doc.provider,
    providerCostUsdCents: doc.providerCostUsdCents,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toReportDTO(doc: VideoTranslationReportDocument): TranslationReportItem {
  return {
    id: doc._id.toString(),
    reporterId: doc.reporterId.toString(),
    videoId: doc.videoId.toString(),
    translationId: doc.translationId?.toString(),
    languageCode: doc.languageCode,
    reason: doc.reason,
    details: doc.details,
    status: doc.status,
    resolutionNotes: doc.resolutionNotes,
    reviewedByAdminId: doc.reviewedByAdminId?.toString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function sanitizeLanguagePreferences(
  raw?: Partial<LanguagePreferenceItem> | null,
): LanguagePreferenceItem {
  return {
    preferredSubtitleLanguage: (raw?.preferredSubtitleLanguage ?? 'ORIGINAL') as LanguagePreferenceItem['preferredSubtitleLanguage'],
    preferredAudioLanguage: (raw?.preferredAudioLanguage ?? 'ORIGINAL') as LanguagePreferenceItem['preferredAudioLanguage'],
    fallbackLanguage: (raw?.fallbackLanguage ?? 'EN') as TranslationLanguageCode,
    autoEnableSubtitles: raw?.autoEnableSubtitles ?? true,
    useTranslatedAudioByDefault: raw?.useTranslatedAudioByDefault ?? false,
    autoTranslateUploads: raw?.autoTranslateUploads ?? false,
    defaultTargetLanguages: (raw?.defaultTargetLanguages ?? ['EN', 'HI']) as TranslationLanguageCode[],
  };
}

export async function getUserUsageAndQuota(userId: string): Promise<TranslationUsageSummary> {
  const cfg = await ensureDefaultTranslationConfig();
  const snapshot = await entitlementService.getUserEntitlementSnapshot(userId);
  const periodMonth = getUtcMonthKey();

  const rows = await VideoTranslationUsageModel.find({ userId, periodMonth }).lean();
  let audioSeconds = 0;
  let translationChars = 0;
  let ttsChars = 0;
  let targetLangs = 0;
  let recordedCost = 0;
  let hasAnyCost = false;

  for (const r of rows) {
    audioSeconds += r.audioSecondsProcessed || 0;
    translationChars += r.translationCharacters || 0;
    ttsChars += r.ttsCharacters || 0;
    targetLangs += r.targetLanguagesCount || 0;
    if (typeof r.providerCostUsdCents === 'number') {
      recordedCost += r.providerCostUsdCents;
      hasAnyCost = true;
    }
  }

  let audioMinutesLimit = cfg.freeMonthlyAudioMinutes;
  let subtitleLanguagesLimit = cfg.freeMaxTargetLanguages;
  let dubbingEnabledForTier = cfg.allowFreeDubbing;

  if (snapshot.effectiveTier === 'PREMIUM') {
    audioMinutesLimit = cfg.premiumMonthlyAudioMinutes;
    subtitleLanguagesLimit = cfg.premiumMaxTargetLanguages;
    dubbingEnabledForTier = true;
  } else if (snapshot.effectiveTier === 'BUSINESS') {
    audioMinutesLimit = cfg.businessMonthlyAudioMinutes;
    subtitleLanguagesLimit = 11;
    dubbingEnabledForTier = true;
  } else if (snapshot.effectiveTier === 'ENTERPRISE' || snapshot.effectiveTier === 'ADMIN_ONLY') {
    audioMinutesLimit = cfg.enterpriseMonthlyAudioMinutes;
    subtitleLanguagesLimit = 11;
    dubbingEnabledForTier = true;
  }

  return {
    userId,
    periodMonth,
    tier: snapshot.effectiveTier,
    audioMinutesUsed: Math.ceil(audioSeconds / 60),
    audioMinutesLimit,
    subtitleLanguagesUsed: targetLangs,
    subtitleLanguagesLimit,
    translationCharactersUsed: translationChars,
    ttsCharactersUsed: ttsChars,
    dubbingEnabledForTier,
    failedAttemptsCount: 0,
    ...(hasAnyCost ? { recordedProviderCostUsdCents: recordedCost } : {}),
    quotaEnforced: cfg.enforceSubscriptionQuotas,
  };
}

export async function assertQuotaForTranslationRequest(params: {
  userId: string;
  estimatedAudioMinutes: number;
  targetLanguagesCount: number;
  requestDubbedAudio: boolean;
}): Promise<TranslationUsageSummary> {
  const usage = await getUserUsageAndQuota(params.userId);
  if (!usage.quotaEnforced) return usage;

  if (params.targetLanguagesCount > usage.subtitleLanguagesLimit) {
    throw new AppError({
      message: `Your ${usage.tier} tier allows up to ${usage.subtitleLanguagesLimit} target languages per video.`,
      statusCode: 402,
      code: 'TRANSLATION_ENTITLEMENT_LIMIT',
    });
  }

  if (params.requestDubbedAudio && !usage.dubbingEnabledForTier) {
    throw new ForbiddenError(
      'AI audio dubbing requires FIC VYONEX Premium or an active trial.',
      'SUBSCRIPTION_ENTITLEMENT_REQUIRED',
    );
  }

  if (usage.audioMinutesUsed + params.estimatedAudioMinutes > usage.audioMinutesLimit) {
    throw new AppError({
      message: `Monthly translation audio quota reached (${usage.audioMinutesUsed}/${usage.audioMinutesLimit} mins).`,
      statusCode: 402,
      code: 'TRANSLATION_QUOTA_EXCEEDED',
    });
  }

  return usage;
}
