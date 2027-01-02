import { Router } from 'express';
import { z } from 'zod';
import {
  createTranslationJobSchema,
  createTranslationReportSchema,
  translationLanguageCodeSchema,
  updateOriginalTranscriptSchema,
  updateTranslatedTranscriptSchema,
  viewerLanguagePreferenceSchema,
} from '@vyonex/validation';
import { createAiTranslationRateLimiter } from '../../common/middleware/rateLimiter';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { videoTranslationController } from './videoTranslation.controller';

const videoIdParam = z.object({
  videoId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID'),
});

const jobIdParam = z.object({
  jobId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid job ID'),
});

const translationDeleteParam = z.object({
  videoId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID'),
  translationId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid translation ID'),
});

const langParam = z.object({
  videoId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid video ID'),
  languageCode: z
    .string()
    .transform((v) => v.toUpperCase())
    .pipe(translationLanguageCodeSchema),
});

export const videoTranslationMetaRouter = Router();
const aiLimiter = createAiTranslationRateLimiter();
videoTranslationMetaRouter.get('/config', videoTranslationController.getConfig);
videoTranslationMetaRouter.get('/languages', videoTranslationController.listLanguages);
videoTranslationMetaRouter.get('/usage/me', authenticate, videoTranslationController.getMyUsageSummary);
videoTranslationMetaRouter.get(
  '/usage/me/history',
  authenticate,
  videoTranslationController.listMyUsageHistory,
);
videoTranslationMetaRouter.get(
  '/jobs/:jobId',
  authenticate,
  validateRequest({ params: jobIdParam }),
  videoTranslationController.getJobById,
);
videoTranslationMetaRouter.post(
  '/jobs/:jobId/retry',
  aiLimiter,
  authenticate,
  validateRequest({ params: jobIdParam }),
  videoTranslationController.retryJob,
);
videoTranslationMetaRouter.post(
  '/jobs/:jobId/cancel',
  authenticate,
  validateRequest({ params: jobIdParam }),
  videoTranslationController.cancelJob,
);

const viewerTranslationRequestSchema = z.object({
  targetLanguageCode: translationLanguageCodeSchema,
});

// Mounted under /videos
export const videoScopedTranslationRouter = Router();
videoScopedTranslationRouter.post(
  '/:videoId/translations',
  aiLimiter,
  authenticate,
  validateRequest({ params: videoIdParam, body: createTranslationJobSchema }),
  videoTranslationController.requestTranslation,
);
videoScopedTranslationRouter.post(
  '/:videoId/translations/on-demand',
  aiLimiter,
  authenticate,
  validateRequest({ params: videoIdParam, body: viewerTranslationRequestSchema }),
  videoTranslationController.requestViewerTranslation,
);
videoScopedTranslationRouter.get(
  '/:videoId/translations',
  optionalAuthenticate,
  validateRequest({ params: videoIdParam }),
  videoTranslationController.getVideoTranslations,
);
videoScopedTranslationRouter.get(
  '/:videoId/translations/jobs',
  authenticate,
  validateRequest({ params: videoIdParam }),
  videoTranslationController.listVideoJobs,
);
videoScopedTranslationRouter.delete(
  '/:videoId/translations/:translationId',
  authenticate,
  validateRequest({ params: translationDeleteParam }),
  videoTranslationController.deleteTranslation,
);
videoScopedTranslationRouter.get(
  '/:videoId/transcript',
  authenticate,
  validateRequest({ params: videoIdParam }),
  videoTranslationController.getOriginalTranscript,
);
videoScopedTranslationRouter.patch(
  '/:videoId/transcript',
  authenticate,
  validateRequest({ params: videoIdParam, body: updateOriginalTranscriptSchema }),
  videoTranslationController.updateOriginalTranscript,
);
videoScopedTranslationRouter.get(
  '/:videoId/transcript/versions',
  authenticate,
  validateRequest({ params: videoIdParam }),
  videoTranslationController.listTranscriptVersions,
);
videoScopedTranslationRouter.get(
  '/:videoId/translations/:languageCode/transcript',
  optionalAuthenticate,
  validateRequest({ params: langParam }),
  videoTranslationController.getTranslatedTranscript,
);
videoScopedTranslationRouter.patch(
  '/:videoId/translations/:languageCode/transcript',
  authenticate,
  validateRequest({ params: langParam, body: updateTranslatedTranscriptSchema }),
  videoTranslationController.updateTranslatedTranscript,
);
videoScopedTranslationRouter.get(
  '/:videoId/translations/:languageCode/subtitles',
  optionalAuthenticate,
  validateRequest({ params: langParam }),
  videoTranslationController.getSubtitles,
);
videoScopedTranslationRouter.get(
  '/:videoId/translations/:languageCode/audio',
  optionalAuthenticate,
  validateRequest({ params: langParam }),
  videoTranslationController.getDubbedAudio,
);
videoScopedTranslationRouter.post(
  '/:videoId/translations/reports',
  authenticate,
  validateRequest({ params: videoIdParam, body: createTranslationReportSchema }),
  videoTranslationController.createReport,
);

// Mounted under /users
export const userLanguagePreferenceRouter = Router();
userLanguagePreferenceRouter.get(
  '/me/language-preferences',
  authenticate,
  videoTranslationController.getMyLanguagePreferences,
);
userLanguagePreferenceRouter.patch(
  '/me/language-preferences',
  authenticate,
  validateRequest({ body: viewerLanguagePreferenceSchema }),
  videoTranslationController.updateMyLanguagePreferences,
);
