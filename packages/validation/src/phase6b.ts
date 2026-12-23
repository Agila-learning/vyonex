import { z } from 'zod';
import {
  TRANSLATION_JOB_STATUSES,
  TRANSLATION_LANGUAGE_CODES,
  TRANSLATION_PROVIDER_TYPES,
  TRANSLATION_STYLES,
  TTS_VOICE_PROFILES,
} from '@vyonex/shared-types';

export const translationLanguageCodeSchema = z.enum(TRANSLATION_LANGUAGE_CODES);
export const translationStyleSchema = z.enum(TRANSLATION_STYLES);
export const ttsVoiceProfileSchema = z.enum(TTS_VOICE_PROFILES);

export const createTranslationJobSchema = z
  .object({
    autoDetectLanguage: z.boolean().default(true),
    sourceLanguageCode: translationLanguageCodeSchema.optional(),
    targetSubtitleLanguages: z
      .array(translationLanguageCodeSchema)
      .min(1, 'Select at least one target language')
      .max(11),
    generateDubbedAudio: z.boolean().default(false),
    targetAudioLanguages: z.array(translationLanguageCodeSchema).max(11).default([]),
    style: translationStyleSchema.default('PROFESSIONAL_BUSINESS'),
    voiceProfile: ttsVoiceProfileSchema.default('NEUTRAL'),
    confirmQuotaEstimate: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (!val.autoDetectLanguage && !val.sourceLanguageCode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Select a source language when auto-detection is disabled',
        path: ['sourceLanguageCode'],
      });
    }
    if (val.generateDubbedAudio && val.targetAudioLanguages.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Select at least one target language for dubbed audio',
        path: ['targetAudioLanguages'],
      });
    }
  });

export const transcriptSegmentEditSchema = z.object({
  segmentId: z.string().trim().min(1).max(64),
  startMs: z.coerce.number().int().min(0),
  endMs: z.coerce.number().int().min(1),
  text: z.string().trim().min(1, 'Segment text cannot be empty').max(2000),
  speakerId: z.string().trim().max(40).optional(),
});

export const updateOriginalTranscriptSchema = z.object({
  sourceLanguageCode: translationLanguageCodeSchema.optional(),
  confirmDetectedLanguage: z.boolean().optional(),
  changeNote: z.string().trim().max(250).optional(),
  segments: z.array(transcriptSegmentEditSchema).min(1).max(2000),
});

export const translatedSegmentEditSchema = z.object({
  segmentId: z.string().trim().min(1).max(64),
  translatedText: z.string().trim().min(1, 'Translated segment text cannot be empty').max(2500),
});

export const updateTranslatedTranscriptSchema = z.object({
  changeNote: z.string().trim().max(250).optional(),
  regenerateAssets: z.boolean().default(true),
  segments: z.array(translatedSegmentEditSchema).min(1).max(2000),
});

export const viewerLanguagePreferenceSchema = z.object({
  preferredSubtitleLanguage: z
    .union([translationLanguageCodeSchema, z.enum(['OFF', 'ORIGINAL'])])
    .optional(),
  preferredAudioLanguage: z
    .union([translationLanguageCodeSchema, z.literal('ORIGINAL')])
    .optional(),
  fallbackLanguage: translationLanguageCodeSchema.optional(),
  autoEnableSubtitles: z.boolean().optional(),
  useTranslatedAudioByDefault: z.boolean().optional(),
  autoTranslateUploads: z.boolean().optional(),
  defaultTargetLanguages: z.array(translationLanguageCodeSchema).max(11).optional(),
});

export const createTranslationReportSchema = z.object({
  translationId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  languageCode: translationLanguageCodeSchema.optional(),
  reason: z.string().trim().min(4, 'Provide a clear reason').max(200),
  details: z.string().trim().max(1000).optional(),
});

export const adminTranslationJobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(TRANSLATION_JOB_STATUSES).optional(),
  videoId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  userId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const adminUpdateProviderConfigSchema = z.object({
  translationEnabled: z.boolean().optional(),
  workerConcurrency: z.coerce.number().int().min(1).max(10).optional(),
  maxVideoDurationSeconds: z.coerce.number().int().min(30).max(7200).optional(),
  maxTargetLanguagesPerVideo: z.coerce.number().int().min(1).max(11).optional(),
  sttProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  fallbackSttProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  languageDetectionProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  translationProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  fallbackTranslationProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  ttsProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  fallbackTtsProvider: z.enum(TRANSLATION_PROVIDER_TYPES).optional(),
  enforceSubscriptionQuotas: z.boolean().optional(),
  freeMonthlyAudioMinutes: z.coerce.number().int().min(0).max(10000).optional(),
  premiumMonthlyAudioMinutes: z.coerce.number().int().min(0).max(100000).optional(),
  businessMonthlyAudioMinutes: z.coerce.number().int().min(0).max(100000).optional(),
  enterpriseMonthlyAudioMinutes: z.coerce.number().int().min(0).max(1000000).optional(),
  freeMaxTargetLanguages: z.coerce.number().int().min(0).max(11).optional(),
  premiumMaxTargetLanguages: z.coerce.number().int().min(1).max(11).optional(),
  allowFreeDubbing: z.boolean().optional(),
  lowConfidenceThreshold: z.coerce.number().min(0.1).max(0.99).optional(),
});

export const adminUpdateLanguageItemSchema = z.object({
  code: translationLanguageCodeSchema,
  isEnabled: z.boolean().optional(),
  isDefaultTarget: z.boolean().optional(),
  sttSupported: z.boolean().optional(),
  translationSupported: z.boolean().optional(),
  ttsSupported: z.boolean().optional(),
  voiceLabel: z.string().trim().max(80).optional(),
});

export const adminUpdateLanguagesSchema = z.object({
  languages: z.array(adminUpdateLanguageItemSchema).min(1).max(11),
});

export const adminResolveTranslationReportSchema = z.object({
  status: z.enum(['REVIEWED', 'DISMISSED', 'ACTION_TAKEN']),
  resolutionNotes: z.string().trim().min(3).max(500),
  disableTrack: z.boolean().optional(),
});

export const adminToggleTranslationTrackSchema = z.object({
  disabled: z.boolean(),
  reason: z.string().trim().min(3).max(300),
});

export const adminSuspendTranslationPrivilegeSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().min(3).max(300).optional(),
});

export type CreateTranslationJobInput = z.infer<typeof createTranslationJobSchema>;
export type UpdateOriginalTranscriptInput = z.infer<typeof updateOriginalTranscriptSchema>;
export type UpdateTranslatedTranscriptInput = z.infer<typeof updateTranslatedTranscriptSchema>;
export type ViewerLanguagePreferenceInput = z.infer<typeof viewerLanguagePreferenceSchema>;
