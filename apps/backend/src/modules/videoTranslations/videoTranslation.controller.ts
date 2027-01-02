import { Request, Response } from 'express';
import { ACCOUNT_ROLES, TranslationLanguageCode } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { videoTranslationService } from './videoTranslation.service';

function isAdminAuth(req: Request): boolean {
  return Boolean(req.auth?.scope === 'ADMIN' && req.auth?.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN));
}

export const videoTranslationController = {
  getConfig: asyncHandler(async (_req: Request, res: Response) => {
    const cfg = await videoTranslationService.getPublicConfig();
    return sendSuccess(res, cfg, 'Translation configuration retrieved');
  }),

  listLanguages: asyncHandler(async (_req: Request, res: Response) => {
    const langs = await videoTranslationService.listLanguages();
    return sendSuccess(res, langs, 'Supported languages retrieved');
  }),

  requestTranslation: asyncHandler(async (req: Request, res: Response) => {
    const job = await videoTranslationService.requestTranslation(
      String(req.params.videoId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, job, 'Video translation job queued', 202);
  }),

  requestViewerTranslation: asyncHandler(async (req: Request, res: Response) => {
    const result = await videoTranslationService.requestViewerTranslation(
      String(req.params.videoId),
      req.auth!.userId,
      req.body.targetLanguageCode,
    );
    return sendSuccess(
      res,
      result,
      result.outcome === 'ALREADY_READY'
        ? 'Translation already available'
        : result.outcome === 'IN_PROGRESS'
        ? 'Translation is already processing'
        : result.outcome === 'ORIGINAL_LANGUAGE'
        ? 'Selected language matches video original language'
        : 'Subtitle translation requested',
      result.outcome === 'QUEUED' ? 202 : 200,
    );
  }),

  getVideoTranslations: asyncHandler(async (req: Request, res: Response) => {
    const data = await videoTranslationService.getVideoTranslations(
      String(req.params.videoId),
      req.auth ? { userId: req.auth.userId, isAdmin: isAdminAuth(req) } : undefined,
    );
    return sendSuccess(res, data, 'Video translations retrieved');
  }),

  listVideoJobs: asyncHandler(async (req: Request, res: Response) => {
    const jobs = await videoTranslationService.listVideoJobs(
      String(req.params.videoId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, jobs, 'Video translation jobs retrieved');
  }),

  getJobById: asyncHandler(async (req: Request, res: Response) => {
    const job = await videoTranslationService.getJobById(
      String(req.params.jobId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, job, 'Translation job retrieved');
  }),

  retryJob: asyncHandler(async (req: Request, res: Response) => {
    const job = await videoTranslationService.retryJob(
      String(req.params.jobId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, job, 'Translation job re-queued for retry');
  }),

  cancelJob: asyncHandler(async (req: Request, res: Response) => {
    const job = await videoTranslationService.cancelJob(
      String(req.params.jobId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, job, 'Translation job cancelled');
  }),

  deleteTranslation: asyncHandler(async (req: Request, res: Response) => {
    await videoTranslationService.deleteTranslationTrack(
      String(req.params.videoId),
      String(req.params.translationId),
      req.auth!.userId,
    );
    return sendSuccess(res, { deleted: true }, 'Translation track removed');
  }),

  getOriginalTranscript: asyncHandler(async (req: Request, res: Response) => {
    const transcript = await videoTranslationService.getOriginalTranscript(
      String(req.params.videoId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, transcript, 'Original transcript retrieved');
  }),

  updateOriginalTranscript: asyncHandler(async (req: Request, res: Response) => {
    const transcript = await videoTranslationService.updateOriginalTranscript(
      String(req.params.videoId),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, transcript, 'Original transcript updated');
  }),

  listTranscriptVersions: asyncHandler(async (req: Request, res: Response) => {
    const versions = await videoTranslationService.listTranscriptVersions(
      String(req.params.videoId),
      req.auth!.userId,
      isAdminAuth(req),
    );
    return sendSuccess(res, versions, 'Transcript version history retrieved');
  }),

  getTranslatedTranscript: asyncHandler(async (req: Request, res: Response) => {
    const tr = await videoTranslationService.getTranslatedTranscript(
      String(req.params.videoId),
      String(req.params.languageCode).toUpperCase() as TranslationLanguageCode,
      req.auth ? { userId: req.auth.userId, isAdmin: isAdminAuth(req) } : undefined,
    );
    return sendSuccess(res, tr, 'Translated transcript retrieved');
  }),

  updateTranslatedTranscript: asyncHandler(async (req: Request, res: Response) => {
    const tr = await videoTranslationService.updateTranslatedTranscript(
      String(req.params.videoId),
      String(req.params.languageCode).toUpperCase() as TranslationLanguageCode,
      req.auth!.userId,
      isAdminAuth(req),
      req.body,
    );
    return sendSuccess(res, tr, 'Translated transcript updated');
  }),

  getSubtitles: asyncHandler(async (req: Request, res: Response) => {
    const formatRaw = String(req.query.format ?? 'VTT').toUpperCase();
    const format = formatRaw === 'SRT' ? 'SRT' : 'VTT';
    const sub = await videoTranslationService.getSubtitlesAsset(
      String(req.params.videoId),
      String(req.params.languageCode).toUpperCase() as TranslationLanguageCode,
      format,
      req.auth ? { userId: req.auth.userId, isAdmin: isAdminAuth(req) } : undefined,
    );
    return sendSuccess(res, sub, 'Subtitle track retrieved');
  }),

  getDubbedAudio: asyncHandler(async (req: Request, res: Response) => {
    const audio = await videoTranslationService.getDubbedAudioAsset(
      String(req.params.videoId),
      String(req.params.languageCode).toUpperCase() as TranslationLanguageCode,
      req.auth ? { userId: req.auth.userId, isAdmin: isAdminAuth(req) } : undefined,
    );
    return sendSuccess(res, audio, 'Dubbed audio asset retrieved');
  }),

  getMyLanguagePreferences: asyncHandler(async (req: Request, res: Response) => {
    const prefs = await videoTranslationService.getMyLanguagePreferences(req.auth!.userId);
    return sendSuccess(res, prefs, 'Language preferences retrieved');
  }),

  updateMyLanguagePreferences: asyncHandler(async (req: Request, res: Response) => {
    const prefs = await videoTranslationService.updateMyLanguagePreferences(
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, prefs, 'Language preferences updated');
  }),

  getMyUsageSummary: asyncHandler(async (req: Request, res: Response) => {
    const usage = await videoTranslationService.getMyUsageSummary(req.auth!.userId);
    return sendSuccess(res, usage, 'Translation usage summary retrieved');
  }),

  listMyUsageHistory: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const history = await videoTranslationService.listMyUsageHistory(
      req.auth!.userId,
      page,
      limit,
    );
    return sendSuccess(res, history, 'Translation usage history retrieved');
  }),

  createReport: asyncHandler(async (req: Request, res: Response) => {
    const report = await videoTranslationService.createTranslationReport(
      req.auth!.userId,
      String(req.params.videoId),
      req.body,
    );
    return sendSuccess(res, report, 'Translation report submitted', 201);
  }),
};
