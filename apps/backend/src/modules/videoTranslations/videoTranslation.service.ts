import fs from 'fs';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import ffmpegStatic from 'ffmpeg-static';
import {
  LanguagePreferenceItem,
  PaginatedResponse,
  SubtitleCue,
  TranscriptVersionItem,
  TranslationJobItem,
  TranslationLanguage,
  TranslationLanguageCode,
  TranslationReportItem,
  TranslationUsageHistoryItem,
  TranslationUsageSummary,
  VideoTranscriptItem,
  VideoTranslationItem,
  VideoTranslationOverviewResponse,
} from '@vyonex/shared-types';
import {
  CreateTranslationJobInput,
  UpdateOriginalTranscriptInput,
  UpdateTranslatedTranscriptInput,
  ViewerLanguagePreferenceInput,
} from '@vyonex/validation';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import {
  getLocalStorageAdapter,
  getStorageAdapter,
  getStorageAdapterForProvider,
} from '../../common/storage/storage.factory';
import { StorageProviderType } from '../../common/storage/storage.types';
import { getEnv } from '../../config/env';
import { notificationService } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
  VideoTranslationReportModel,
  VideoTranslationUsageModel,
} from './models/assetsUsageAndReports.model';
import {
  VideoTranscriptModel,
  VideoTranscriptVersionModel,
  VideoTranslationDocument,
  VideoTranslationModel,
  VideoTranslationSegmentModel,
} from './models/transcriptsAndTranslations.model';
import { VideoTranslationJobModel } from './models/translationConfigAndJobs.model';
import { isTranslationProviderOverridden } from './providers/providerRegistry';
import {
  buildSrt,
  buildWebVtt,
  cleanupTranscriptSegments,
  getLanguageDisplayName,
  normalizeLanguageToCode,
  normalizeSubtitleCues,
  validateSubtitleContent,
} from './subtitleFormatter';
import {
  assertQuotaForTranslationRequest,
  ensureDefaultTranslationConfig,
  getUserUsageAndQuota,
  sanitizeLanguagePreferences,
  toJobDTO,
  toReportDTO,
  toTranscriptDTO,
  toTranscriptVersionDTO,
  toTranslationDTO,
  toUsageHistoryDTO,
} from './translationConfig.service';
import { triggerImmediateQueueTick } from './translationQueue.service';

async function readStoredText(
  storageKey: string,
  provider: StorageProviderType,
): Promise<string> {
  if (provider === 'local') {
    const abs = getLocalStorageAdapter().getAbsoluteFilePath(storageKey);
    return fs.promises.readFile(abs, 'utf8');
  }
  if (provider === 'cloudinary') {
    const readUrl = await getStorageAdapterForProvider('cloudinary').getReadUrl(storageKey);
    const res = await fetch(readUrl);
    if (!res.ok) return '';
    return res.text();
  }
  const env = getEnv();
  const s3 = new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: true } : {}),
    ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });
  const res = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: storageKey }));
  if (!res.Body) return '';
  return res.Body.transformToString('utf8');
}

async function assertCanAccessVideoAssets(
  videoId: string,
  viewer?: { userId: string; isAdmin: boolean },
) {
  const video = await VideoModel.findById(videoId);
  if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

  const isOwner = viewer?.userId === video.creatorId.toString();
  const isAdmin = Boolean(viewer?.isAdmin);
  if (video.status !== 'PUBLISHED' && !isOwner && !isAdmin) {
    throw new ForbiddenError(
      'Translation assets for unapproved videos are restricted to the creator and admins',
      'VIDEO_NOT_PUBLIC',
    );
  }
  return { video, isOwner, isAdmin };
}

async function hydrateTranslationDocs(
  docs: VideoTranslationDocument[],
): Promise<VideoTranslationItem[]> {
  if (docs.length === 0) return [];
  const ids = docs.map((d) => d._id);
  const [segs, subs, audios] = await Promise.all([
    VideoTranslationSegmentModel.find({ translationId: { $in: ids } }).sort({ index: 1 }),
    VideoSubtitleAssetModel.find({ translationId: { $in: ids } }),
    VideoDubbedAudioAssetModel.find({ translationId: { $in: ids } }),
  ]);

  const segMap = new Map<string, typeof segs>();
  for (const s of segs) {
    const key = s.translationId.toString();
    const arr = segMap.get(key) ?? [];
    arr.push(s);
    segMap.set(key, arr);
  }

  const subMap = new Map<string, { vtt?: string; srt?: string }>();
  for (const sub of subs) {
    const key = sub.translationId.toString();
    const entry = subMap.get(key) ?? {};
    const url = await getStorageAdapterForProvider(sub.storageProvider).getReadUrl(sub.storageKey);
    if (sub.format === 'VTT') entry.vtt = url;
    else entry.srt = url;
    subMap.set(key, entry);
  }

  const audioMap = new Map<string, string>();
  for (const aud of audios) {
    const url = await getStorageAdapterForProvider(aud.storageProvider).getReadUrl(aud.storageKey);
    audioMap.set(aud.translationId.toString(), url);
  }

  return docs.map((doc) => {
    const id = doc._id.toString();
    const subUrls = subMap.get(id) ?? {};
    return toTranslationDTO(doc, segMap.get(id) ?? [], {
      subtitleVttUrl: subUrls.vtt,
      subtitleSrtUrl: subUrls.srt,
      dubbedAudioUrl: audioMap.get(id),
    });
  });
}

async function syncVideoTranslationFlags(videoId: string): Promise<void> {
  const [ready, transcript] = await Promise.all([
    VideoTranslationModel.find({
      videoId,
      status: 'READY',
      isDisabledByAdmin: false,
    }).lean(),
    VideoTranscriptModel.findOne({ videoId }).select('originalLanguageCode segments').lean(),
  ]);

  const hasOriginalSubtitles = Boolean(transcript && (transcript.segments?.length ?? 0) > 0);
  const subLangs = Array.from(
    new Set([
      ...(hasOriginalSubtitles && transcript?.originalLanguageCode
        ? [transcript.originalLanguageCode]
        : []),
      ...ready.filter((r) => r.hasSubtitles).map((r) => r.targetLanguageCode),
    ]),
  );

  await VideoModel.updateOne(
    { _id: videoId },
    {
      $set: {
        translationEnabled: ready.length > 0 || hasOriginalSubtitles,
        availableSubtitleLanguages: subLangs,
        availableAudioLanguages: ready
          .filter((r) => r.hasDubbedAudio)
          .map((r) => r.targetLanguageCode),
      },
    },
  );
}

async function resolveTranslationProviderReadiness(): Promise<{
  providerConfigured: boolean;
  providerStatusReason?: string;
}> {
  const cfg = await ensureDefaultTranslationConfig();
  if (!cfg.translationEnabled) {
    return {
      providerConfigured: false,
      providerStatusReason: 'Video translation service is currently disabled by administrator.',
    };
  }
  if (isTranslationProviderOverridden()) {
    return { providerConfigured: true };
  }
  const env = getEnv();
  const hasFfmpeg = Boolean(env.FFMPEG_PATH || (typeof ffmpegStatic === 'string' && ffmpegStatic));
  if (!hasFfmpeg) {
    return {
      providerConfigured: false,
      providerStatusReason:
        'Audio extraction binary (FFmpeg) is unavailable on the translation server.',
    };
  }
  if (cfg.translationProvider === 'DISABLED' || cfg.sttProvider === 'DISABLED') {
    return {
      providerConfigured: false,
      providerStatusReason: 'Translation provider is disabled in platform settings.',
    };
  }
  if (cfg.translationProvider === 'OPENAI' && !env.OPENAI_API_KEY) {
    return {
      providerConfigured: false,
      providerStatusReason:
        'AI translation provider (OPENAI_API_KEY) is not configured on the server yet.',
    };
  }
  return { providerConfigured: true };
}

export const videoTranslationService = {
  async getPublicConfig(): Promise<{
    translationEnabled: boolean;
    languages: TranslationLanguage[];
    maxVideoDurationSeconds: number;
    maxTargetLanguagesPerVideo: number;
    dataProcessingDisclosure: string;
  }> {
    const cfg = await ensureDefaultTranslationConfig();
    return {
      translationEnabled: cfg.translationEnabled,
      languages: cfg.languages,
      maxVideoDurationSeconds: cfg.maxVideoDurationSeconds,
      maxTargetLanguagesPerVideo: cfg.maxTargetLanguagesPerVideo,
      dataProcessingDisclosure: cfg.dataProcessingDisclosure,
    };
  },

  async listLanguages(): Promise<TranslationLanguage[]> {
    const cfg = await ensureDefaultTranslationConfig();
    return cfg.languages;
  },

  async requestTranslation(
    videoId: string,
    userId: string,
    input: CreateTranslationJobInput,
  ): Promise<TranslationJobItem> {
    const [cfg, video, user] = await Promise.all([
      ensureDefaultTranslationConfig(),
      VideoModel.findById(videoId),
      UserModel.findById(userId).select('translationSuspended'),
    ]);

    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== userId) {
      throw new ForbiddenError('Only the video creator can request translations', 'FORBIDDEN');
    }
    if (user?.translationSuspended) {
      throw new ForbiddenError(
        'Your account translation privileges have been suspended by Super Admin',
        'TRANSLATION_PRIVILEGE_SUSPENDED',
      );
    }
    if (!cfg.translationEnabled) {
      throw new AppError({
        message: 'Video translation service is currently disabled by administrator',
        statusCode: 503,
        code: 'TRANSLATION_DISABLED',
      });
    }

    if (video.durationSeconds && video.durationSeconds > cfg.maxVideoDurationSeconds) {
      throw new BadRequestError(
        `Video duration (${video.durationSeconds}s) exceeds maximum allowed limit (${cfg.maxVideoDurationSeconds}s)`,
        'VIDEO_DURATION_EXCEEDS_LIMIT',
      );
    }

    const activeJobStatuses = [
      'QUEUED',
      'AUDIO_EXTRACTING',
      'LANGUAGE_DETECTING',
      'TRANSCRIBING',
      'TRANSLATING',
      'GENERATING_SUBTITLES',
      'GENERATING_AUDIO',
      'VALIDATING',
    ];

    const activeUserJobs = await VideoTranslationJobModel.countDocuments({
      userId,
      status: { $in: activeJobStatuses },
    });
    if (activeUserJobs >= 3) {
      throw new AppError({
        message: 'You already have 3 active translation jobs in progress. Wait for one to finish.',
        statusCode: 429,
        code: 'TOO_MANY_ACTIVE_TRANSLATION_JOBS',
      });
    }

    const langMap = new Map(cfg.languages.map((l) => [l.code, l]));
    const explicitSourceCode = !input.autoDetectLanguage
      ? input.sourceLanguageCode ?? normalizeLanguageToCode(video.originalLanguage, 'EN')
      : input.sourceLanguageCode;

    let uniqueSubTargets = Array.from(new Set(input.targetSubtitleLanguages));
    let uniqueAudioTargets = input.generateDubbedAudio
      ? Array.from(new Set(input.targetAudioLanguages))
      : [];

    if (explicitSourceCode) {
      uniqueSubTargets = uniqueSubTargets.filter((code) => code !== explicitSourceCode);
      uniqueAudioTargets = uniqueAudioTargets.filter((code) => code !== explicitSourceCode);

      if (uniqueSubTargets.length === 0 && uniqueAudioTargets.length === 0) {
        const langName = getLanguageDisplayName(explicitSourceCode);
        throw new BadRequestError(
          `${langName} (${explicitSourceCode}) is already the video's original language. Select another target language.`,
          'SAME_LANGUAGE_TRANSLATION_NOT_REQUIRED',
        );
      }
    }

    for (const code of uniqueSubTargets) {
      const meta = langMap.get(code);
      if (!meta || !meta.isEnabled || !meta.translationSupported) {
        throw new BadRequestError(
          `Target language ${code} is currently disabled or unsupported for translation`,
          'UNSUPPORTED_TRANSLATION_LANGUAGE',
        );
      }
    }
    for (const code of uniqueAudioTargets) {
      const meta = langMap.get(code);
      if (!meta || !meta.isEnabled || !meta.ttsSupported) {
        throw new BadRequestError(
          `Audio dubbing is disabled or unsupported for language ${code}`,
          'UNSUPPORTED_TTS_LANGUAGE',
        );
      }
    }

    // Subset idempotency: reuse matching active job if it already covers all requested targets
    const existingCoveringJob = await VideoTranslationJobModel.findOne({
      videoId: video._id,
      status: { $in: activeJobStatuses },
      targetSubtitleLanguages: { $all: uniqueSubTargets },
      ...(input.generateDubbedAudio && uniqueAudioTargets.length > 0
        ? {
            generateDubbedAudio: true,
            targetAudioLanguages: { $all: uniqueAudioTargets },
          }
        : {}),
    }).sort({ createdAt: -1 });

    if (existingCoveringJob) {
      triggerImmediateQueueTick();
      return toJobDTO(existingCoveringJob);
    }

    const estMins = Math.max(1, Math.ceil((video.durationSeconds || 60) / 60));
    await assertQuotaForTranslationRequest({
      userId,
      estimatedAudioMinutes: estMins,
      targetLanguagesCount: uniqueSubTargets.length,
      requestDubbedAudio: input.generateDubbedAudio && uniqueAudioTargets.length > 0,
    });

    const dedupSignature = [
      uniqueSubTargets.slice().sort().join(','),
      uniqueAudioTargets.slice().sort().join(','),
      input.style,
      input.voiceProfile,
    ].join('|');

    try {
      const job = await VideoTranslationJobModel.create({
        videoId: video._id,
        userId,
        status: 'QUEUED',
        progressPercent: 0,
        currentStepLabel: 'Queued for background processing',
        autoDetectLanguage: input.autoDetectLanguage,
        requestedSourceLanguageCode: input.sourceLanguageCode,
        targetSubtitleLanguages: uniqueSubTargets,
        targetAudioLanguages: uniqueAudioTargets,
        generateDubbedAudio: input.generateDubbedAudio,
        style: input.style,
        voiceProfile: input.voiceProfile,
        dedupSignature,
        attempts: 0,
        maxAttempts: 5,
      });

      await VideoModel.updateOne({ _id: video._id }, { $set: { translationEnabled: true } });
      triggerImmediateQueueTick();
      return toJobDTO(job);
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        throw new ConflictError(
          'An identical translation job is already active for this video',
          'DUPLICATE_TRANSLATION_JOB',
        );
      }
      throw err;
    }
  },

  async getVideoTranslations(
    videoId: string,
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<VideoTranslationOverviewResponse> {
    const { video, isOwner, isAdmin } = await assertCanAccessVideoAssets(videoId, viewer);
    const [cfg, readiness] = await Promise.all([
      ensureDefaultTranslationConfig(),
      resolveTranslationProviderReadiness(),
    ]);

    const translationFilter: Record<string, unknown> = { videoId: video._id };
    if (!isOwner && !isAdmin) {
      translationFilter.status = 'READY';
      translationFilter.isDisabledByAdmin = false;
    }

    const [transcriptDoc, translationDocs, jobDocs] = await Promise.all([
      isOwner || isAdmin ? VideoTranscriptModel.findOne({ videoId: video._id }) : Promise.resolve(null),
      VideoTranslationModel.find(translationFilter).sort({ targetLanguageCode: 1 }),
      isOwner || isAdmin || viewer?.userId
        ? VideoTranslationJobModel.find({ videoId: video._id }).sort({ createdAt: -1 }).limit(15)
        : Promise.resolve([]),
    ]);

    return {
      videoId: video._id.toString(),
      originalLanguage: video.originalLanguage,
      originalLanguageCode: normalizeLanguageToCode(video.originalLanguage, 'EN'),
      translationEnabled: Boolean(video.translationEnabled),
      providerConfigured: readiness.providerConfigured,
      ...(readiness.providerStatusReason
        ? { providerStatusReason: readiness.providerStatusReason }
        : {}),
      transcript: transcriptDoc ? toTranscriptDTO(transcriptDoc) : null,
      translations: await hydrateTranslationDocs(translationDocs),
      jobs: jobDocs.map(toJobDTO),
      supportedLanguages: cfg.languages,
    };
  },

  async requestViewerTranslation(
    videoId: string,
    userId: string,
    targetLanguageCode: TranslationLanguageCode,
  ): Promise<{
    outcome: 'QUEUED' | 'IN_PROGRESS' | 'ALREADY_READY' | 'ORIGINAL_LANGUAGE';
    job?: TranslationJobItem;
    translation?: VideoTranslationItem;
  }> {
    const [cfg, video, user, readiness] = await Promise.all([
      ensureDefaultTranslationConfig(),
      VideoModel.findById(videoId),
      UserModel.findById(userId).select('translationSuspended'),
      resolveTranslationProviderReadiness(),
    ]);

    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    const isOwner = video.creatorId.toString() === userId;
    if (!isOwner && video.status !== 'PUBLISHED') {
      throw new ForbiddenError('Cannot translate a video that is not public', 'VIDEO_NOT_PUBLIC');
    }
    if (user?.translationSuspended) {
      throw new ForbiddenError(
        'Your account translation privileges have been suspended by Super Admin',
        'TRANSLATION_PRIVILEGE_SUSPENDED',
      );
    }

    const sourceCode = normalizeLanguageToCode(video.originalLanguage, 'EN');
    if (targetLanguageCode === sourceCode) {
      return { outcome: 'ORIGINAL_LANGUAGE' };
    }

    const existingReady = await VideoTranslationModel.findOne({
      videoId: video._id,
      targetLanguageCode,
      status: 'READY',
      isDisabledByAdmin: false,
    });
    if (existingReady) {
      const hydrated = await hydrateTranslationDocs([existingReady]);
      return { outcome: 'ALREADY_READY', translation: hydrated[0] };
    }

    const existingActiveJob = await VideoTranslationJobModel.findOne({
      videoId: video._id,
      targetSubtitleLanguages: targetLanguageCode,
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
    }).sort({ createdAt: -1 });
    if (existingActiveJob) {
      return { outcome: 'IN_PROGRESS', job: toJobDTO(existingActiveJob) };
    }

    if (!readiness.providerConfigured) {
      throw new AppError({
        message:
          readiness.providerStatusReason ||
          'AI translation provider is not configured on the server',
        statusCode: 503,
        code: 'AI_PROVIDER_NOT_CONFIGURED',
      });
    }

    const langMeta = cfg.languages.find((l) => l.code === targetLanguageCode);
    if (!langMeta || !langMeta.isEnabled || !langMeta.translationSupported) {
      throw new BadRequestError(
        `Target language ${targetLanguageCode} is currently disabled or unsupported for translation`,
        'UNSUPPORTED_TRANSLATION_LANGUAGE',
      );
    }

    if (video.durationSeconds && video.durationSeconds > cfg.maxVideoDurationSeconds) {
      throw new BadRequestError(
        `Video duration (${video.durationSeconds}s) exceeds maximum allowed limit (${cfg.maxVideoDurationSeconds}s)`,
        'VIDEO_DURATION_EXCEEDED',
      );
    }

    const activeUserJobs = await VideoTranslationJobModel.countDocuments({
      userId,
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
    });
    if (activeUserJobs >= 3) {
      throw new AppError({
        message: 'You already have 3 active translation jobs in progress. Wait for one to finish.',
        statusCode: 429,
        code: 'TOO_MANY_ACTIVE_TRANSLATION_JOBS',
      });
    }

    const estMins = Math.max(1, Math.ceil((video.durationSeconds || 60) / 60));
    await assertQuotaForTranslationRequest({
      userId,
      estimatedAudioMinutes: estMins,
      targetLanguagesCount: 1,
      requestDubbedAudio: false,
    });

    const dedupSignature = `${targetLanguageCode}||PROFESSIONAL_BUSINESS|PROFESSIONAL`;
    try {
      const job = await VideoTranslationJobModel.create({
        videoId: video._id,
        userId,
        status: 'QUEUED',
        progressPercent: 0,
        currentStepLabel: `Queued ${getLanguageDisplayName(targetLanguageCode)} subtitle translation`,
        autoDetectLanguage: false,
        requestedSourceLanguageCode: sourceCode,
        targetSubtitleLanguages: [targetLanguageCode],
        targetAudioLanguages: [],
        generateDubbedAudio: false,
        style: 'PROFESSIONAL_BUSINESS',
        voiceProfile: 'PROFESSIONAL',
        dedupSignature,
        attempts: 0,
        maxAttempts: 5,
      });

      await VideoModel.updateOne({ _id: video._id }, { $set: { translationEnabled: true } });
      triggerImmediateQueueTick();
      return { outcome: 'QUEUED', job: toJobDTO(job) };
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        const dup = await VideoTranslationJobModel.findOne({
          videoId: video._id,
          targetSubtitleLanguages: targetLanguageCode,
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
        }).sort({ createdAt: -1 });
        if (dup) {
          return { outcome: 'IN_PROGRESS', job: toJobDTO(dup) };
        }
      }
      throw err;
    }
  },

  async listVideoJobs(
    videoId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<TranslationJobItem[]> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized to view translation jobs', 'FORBIDDEN');
    }
    const jobs = await VideoTranslationJobModel.find({ videoId }).sort({ createdAt: -1 });
    return jobs.map(toJobDTO);
  },

  async getJobById(
    jobId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<TranslationJobItem> {
    const job = await VideoTranslationJobModel.findById(jobId);
    if (!job) throw new NotFoundError('Translation job not found', 'JOB_NOT_FOUND');
    if (job.userId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized to inspect this translation job', 'FORBIDDEN');
    }
    return toJobDTO(job);
  },

  async retryJob(jobId: string, userId: string, isAdmin: boolean): Promise<TranslationJobItem> {
    const job = await VideoTranslationJobModel.findById(jobId);
    if (!job) throw new NotFoundError('Translation job not found', 'JOB_NOT_FOUND');
    if (job.userId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized to retry this translation job', 'FORBIDDEN');
    }
    if (!['FAILED', 'PARTIALLY_COMPLETED', 'CANCELLED'].includes(job.status)) {
      throw new BadRequestError(
        `Job in status ${job.status} cannot be retried`,
        'INVALID_JOB_STATE',
      );
    }

    job.status = 'QUEUED';
    job.deadLettered = false;
    job.attempts = 0;
    job.maxAttempts = Math.max(5, job.maxAttempts || 5);
    job.nextRetryAt = new Date();
    job.lockUntil = undefined;
    job.errorCode = undefined;
    job.errorMessage = undefined;
    job.completedAt = undefined;
    job.progressPercent = 0;
    job.currentStepLabel = 'Re-queued for retry';
    await job.save();

    // Clear stale FAILED errors on target tracks so UI reflects active retry honestly
    await VideoTranslationModel.updateMany(
      {
        videoId: job.videoId,
        targetLanguageCode: { $in: job.targetSubtitleLanguages },
        status: 'FAILED',
      },
      {
        $set: { status: 'PENDING' },
        $unset: { errorMessage: '' },
      },
    );

    triggerImmediateQueueTick();
    return toJobDTO(job);
  },

  async cancelJob(jobId: string, userId: string, isAdmin: boolean): Promise<TranslationJobItem> {
    const job = await VideoTranslationJobModel.findById(jobId);
    if (!job) throw new NotFoundError('Translation job not found', 'JOB_NOT_FOUND');
    if (job.userId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized to cancel this translation job', 'FORBIDDEN');
    }
    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(job.status)) {
      throw new BadRequestError(
        `Job in terminal status ${job.status} cannot be cancelled`,
        'INVALID_JOB_STATE',
      );
    }

    job.status = 'CANCELLED';
    job.cancelledByUserId = userId as unknown as typeof job.cancelledByUserId;
    job.currentStepLabel = 'Cancelled';
    job.lockUntil = undefined;
    job.completedAt = new Date();
    await job.save();

    return toJobDTO(job);
  },

  async deleteTranslationTrack(
    videoId: string,
    translationId: string,
    userId: string,
  ): Promise<void> {
    const translation = await VideoTranslationModel.findOne({ _id: translationId, videoId });
    if (!translation) {
      throw new NotFoundError('Translation track not found', 'TRANSLATION_NOT_FOUND');
    }
    if (translation.creatorId.toString() !== userId) {
      throw new ForbiddenError('Only the video creator can delete translation tracks', 'FORBIDDEN');
    }

    const [subs, audio] = await Promise.all([
      VideoSubtitleAssetModel.find({ translationId: translation._id }).lean(),
      VideoDubbedAudioAssetModel.findOne({ translationId: translation._id }).lean(),
    ]);

    for (const s of subs) {
      if (s.storageKey) {
        await getStorageAdapterForProvider(s.storageProvider).deleteObject(s.storageKey);
      }
    }
    if (audio?.storageKey) {
      await getStorageAdapterForProvider(audio.storageProvider).deleteObject(audio.storageKey);
    }

    await Promise.all([
      VideoSubtitleAssetModel.deleteMany({ translationId: translation._id }),
      VideoDubbedAudioAssetModel.deleteMany({ translationId: translation._id }),
      VideoTranslationSegmentModel.deleteMany({ translationId: translation._id }),
      VideoTranslationModel.deleteOne({ _id: translation._id }),
    ]);

    await syncVideoTranslationFlags(videoId);
  },

  async getOriginalTranscript(
    videoId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<VideoTranscriptItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized to view raw transcript', 'FORBIDDEN');
    }
    const doc = await VideoTranscriptModel.findOne({ videoId });
    if (!doc) throw new NotFoundError('Transcript not found for this video', 'TRANSCRIPT_NOT_FOUND');
    return toTranscriptDTO(doc);
  },

  async updateOriginalTranscript(
    videoId: string,
    userId: string,
    input: UpdateOriginalTranscriptInput,
  ): Promise<VideoTranscriptItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== userId) {
      throw new ForbiddenError('Only the video creator can edit the original transcript', 'FORBIDDEN');
    }

    const doc = await VideoTranscriptModel.findOne({ videoId });
    if (!doc) throw new NotFoundError('Transcript not found for this video', 'TRANSCRIPT_NOT_FOUND');

    const cleaned = cleanupTranscriptSegments(
      input.segments.map((s, idx) => ({
        segmentId: s.segmentId,
        index: idx,
        startMs: s.startMs,
        endMs: s.endMs,
        text: s.text,
        speakerId: s.speakerId,
      })),
    );
    if (cleaned.length === 0) {
      throw new BadRequestError('Transcript must contain at least one non-empty segment', 'EMPTY_TRANSCRIPT');
    }

    const nextVer = doc.activeVersion + 1;
    doc.activeVersion = nextVer;
    doc.segments = cleaned;
    doc.fullText = cleaned.map((s) => s.text).join(' ');
    if (input.sourceLanguageCode) {
      doc.originalLanguageCode = input.sourceLanguageCode;
    }
    if (input.confirmDetectedLanguage) {
      doc.requiresLanguageConfirmation = false;
    }
    doc.isOutdated = false;
    await doc.save();

    await VideoTranscriptVersionModel.create({
      videoId: video._id,
      transcriptId: doc._id,
      versionNumber: nextVer,
      source: 'USER_EDITED',
      editedByUserId: userId,
      changeNote: input.changeNote ?? 'Creator edited transcript',
      segments: cleaned,
    });

    // Mark existing dependent translations as outdated without erasing them
    await VideoTranslationModel.updateMany(
      { videoId: video._id },
      { $set: { status: 'OUTDATED', isOutdated: true } },
    );

    return toTranscriptDTO(doc);
  },

  async listTranscriptVersions(
    videoId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<TranscriptVersionItem[]> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== userId && !isAdmin) {
      throw new ForbiddenError('Not authorized', 'FORBIDDEN');
    }
    const versions = await VideoTranscriptVersionModel.find({ videoId }).sort({
      versionNumber: -1,
    });
    return versions.map(toTranscriptVersionDTO);
  },

  async getTranslatedTranscript(
    videoId: string,
    languageCode: TranslationLanguageCode,
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<VideoTranslationItem> {
    const { isOwner, isAdmin } = await assertCanAccessVideoAssets(videoId, viewer);
    const doc = await VideoTranslationModel.findOne({ videoId, targetLanguageCode: languageCode });
    if (!doc) {
      throw new NotFoundError(
        `Translation for language ${languageCode} not found`,
        'TRANSLATION_NOT_FOUND',
      );
    }
    if (!isOwner && !isAdmin && (doc.status !== 'READY' || doc.isDisabledByAdmin)) {
      throw new ForbiddenError('Translation track is unavailable', 'TRANSLATION_UNAVAILABLE');
    }
    const [hydrated] = await hydrateTranslationDocs([doc]);
    return hydrated;
  },

  async updateTranslatedTranscript(
    videoId: string,
    languageCode: TranslationLanguageCode,
    actorId: string,
    isAdmin: boolean,
    input: UpdateTranslatedTranscriptInput,
  ): Promise<VideoTranslationItem> {
    const doc = await VideoTranslationModel.findOne({ videoId, targetLanguageCode: languageCode });
    if (!doc) {
      throw new NotFoundError('Translation track not found', 'TRANSLATION_NOT_FOUND');
    }
    if (doc.creatorId.toString() !== actorId && !isAdmin) {
      throw new ForbiddenError('Not authorized to edit this translation', 'FORBIDDEN');
    }

    const editMap = new Map(input.segments.map((s) => [s.segmentId, s.translatedText.trim()]));
    const currentSegs = await VideoTranslationSegmentModel.find({ translationId: doc._id }).sort({
      index: 1,
    });

    const nextVer = doc.version + 1;
    const provenance = isAdmin ? 'ADMIN_CORRECTED' : 'USER_EDITED';
    let charCount = 0;

    for (const seg of currentSegs) {
      const edited = editMap.get(seg.segmentId);
      if (edited) {
        seg.translatedText = edited;
      }
      seg.version = nextVer;
      seg.provenance = provenance;
      charCount += seg.sourceText.length + seg.translatedText.length;
      await seg.save();
    }

    doc.version = nextVer;
    doc.provenance = provenance;
    doc.characterCount = charCount;
    doc.isOutdated = false;
    if (doc.status === 'OUTDATED') {
      doc.status = 'READY';
    }

    if (input.regenerateAssets !== false) {
      const cfg = await ensureDefaultTranslationConfig();
      const langMeta = cfg.languages.find((l) => l.code === languageCode);
      const rtl = Boolean(langMeta?.rtl);
      const cueInput = currentSegs.map((s) => ({
        startMs: s.startMs,
        endMs: s.endMs,
        text: s.translatedText,
      }));
      const vtt = buildWebVtt(cueInput, rtl);
      const srt = buildSrt(cueInput, rtl);
      const vttCheck = validateSubtitleContent(vtt.content, 'VTT');
      const srtCheck = validateSubtitleContent(srt.content, 'SRT');
      if (!vttCheck.valid || !srtCheck.valid) {
        throw new BadRequestError(
          vttCheck.error || srtCheck.error || 'Edited subtitle content failed validation',
          'INVALID_SUBTITLE_CONTENT',
        );
      }

      const storage = getStorageAdapter();
      const [vttObj, srtObj] = await Promise.all([
        storage.saveFile({
          folder: 'subtitles',
          originalName: `${videoId}-${languageCode.toLowerCase()}.vtt`,
          mimeType: 'text/vtt; charset=utf-8',
          buffer: Buffer.from(vtt.content, 'utf8'),
        }),
        storage.saveFile({
          folder: 'subtitles',
          originalName: `${videoId}-${languageCode.toLowerCase()}.srt`,
          mimeType: 'application/x-subrip; charset=utf-8',
          buffer: Buffer.from(srt.content, 'utf8'),
        }),
      ]);

      await VideoSubtitleAssetModel.findOneAndUpdate(
        { translationId: doc._id, format: 'VTT' },
        {
          $set: {
            videoId,
            languageCode,
            storageKey: vttObj.key,
            storageProvider: vttObj.provider,
            url: vttObj.url,
            sizeBytes: vttObj.sizeBytes,
            cueCount: vtt.cues.length,
            rtl,
          },
        },
        { upsert: true },
      );
      await VideoSubtitleAssetModel.findOneAndUpdate(
        { translationId: doc._id, format: 'SRT' },
        {
          $set: {
            videoId,
            languageCode,
            storageKey: srtObj.key,
            storageProvider: srtObj.provider,
            url: srtObj.url,
            sizeBytes: srtObj.sizeBytes,
            cueCount: srt.cues.length,
            rtl,
          },
        },
        { upsert: true },
      );
      doc.hasSubtitles = true;
    }

    await doc.save();
    const [hydrated] = await hydrateTranslationDocs([doc]);
    return hydrated;
  },

  async getSubtitlesAsset(
    videoId: string,
    languageCode: TranslationLanguageCode,
    format: 'VTT' | 'SRT' = 'VTT',
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<{
    languageCode: TranslationLanguageCode;
    rtl: boolean;
    aiGeneratedLabel: string;
    provenance: string;
    format: 'VTT' | 'SRT';
    content: string;
    cues: SubtitleCue[];
    url?: string;
  }> {
    const { isOwner, isAdmin } = await assertCanAccessVideoAssets(videoId, viewer);
    const tr = await VideoTranslationModel.findOne({ videoId, targetLanguageCode: languageCode });
    if (!tr || (!isOwner && !isAdmin && (tr.status !== 'READY' || tr.isDisabledByAdmin))) {
      // Serve original-language subtitles directly from the preserved transcript when requested
      const transcript = await VideoTranscriptModel.findOne({ videoId }).lean();
      if (
        transcript &&
        transcript.segments.length > 0 &&
        transcript.originalLanguageCode === languageCode
      ) {
        const cfg = await ensureDefaultTranslationConfig();
        const langMeta = cfg.languages.find((l) => l.code === languageCode);
        const rtl = Boolean(langMeta?.rtl);
        const cueInput = transcript.segments.map((s) => ({
          startMs: s.startMs,
          endMs: s.endMs,
          text: s.text,
        }));
        const built = format === 'SRT' ? buildSrt(cueInput, rtl) : buildWebVtt(cueInput, rtl);
        return {
          languageCode,
          rtl,
          aiGeneratedLabel: 'Original spoken transcript',
          provenance: 'AI_GENERATED',
          format,
          content: built.content,
          cues: built.cues,
        };
      }
      throw new NotFoundError('Subtitle track unavailable', 'SUBTITLE_NOT_FOUND');
    }

    const asset = await VideoSubtitleAssetModel.findOne({
      translationId: tr._id,
      format,
    });
    if (!asset) {
      throw new NotFoundError(`Subtitle (${format}) asset not found`, 'SUBTITLE_NOT_FOUND');
    }

    const [content, url, segments] = await Promise.all([
      readStoredText(asset.storageKey, asset.storageProvider),
      getStorageAdapterForProvider(asset.storageProvider).getReadUrl(asset.storageKey),
      VideoTranslationSegmentModel.find({ translationId: tr._id }).sort({ index: 1 }),
    ]);

    const cues = normalizeSubtitleCues(
      segments.map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.translatedText })),
      asset.rtl,
    );

    return {
      languageCode,
      rtl: asset.rtl,
      aiGeneratedLabel: tr.aiGeneratedLabel,
      provenance: tr.provenance,
      format,
      content,
      cues,
      url,
    };
  },

  async getDubbedAudioAsset(
    videoId: string,
    languageCode: TranslationLanguageCode,
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<{
    languageCode: TranslationLanguageCode;
    audioUrl: string;
    durationSeconds: number;
    voiceProfile: string;
    voiceLabel: string;
    aiGeneratedLabel: string;
  }> {
    const { isOwner, isAdmin } = await assertCanAccessVideoAssets(videoId, viewer);
    const tr = await VideoTranslationModel.findOne({ videoId, targetLanguageCode: languageCode });
    if (!tr || (!isOwner && !isAdmin && (tr.status !== 'READY' || tr.isDisabledByAdmin))) {
      throw new NotFoundError('Dubbed audio track unavailable', 'DUBBED_AUDIO_NOT_FOUND');
    }

    const asset = await VideoDubbedAudioAssetModel.findOne({ translationId: tr._id });
    if (!asset) {
      throw new NotFoundError('Dubbed audio asset not found', 'DUBBED_AUDIO_NOT_FOUND');
    }

    const audioUrl = await getStorageAdapterForProvider(asset.storageProvider).getReadUrl(
      asset.storageKey,
    );
    return {
      languageCode,
      audioUrl,
      durationSeconds: asset.durationSeconds,
      voiceProfile: asset.voiceProfile,
      voiceLabel: asset.voiceLabel,
      aiGeneratedLabel: asset.aiGeneratedLabel,
    };
  },

  async getMyLanguagePreferences(userId: string): Promise<LanguagePreferenceItem> {
    const user = await UserModel.findById(userId).select('languagePreferences').lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    return sanitizeLanguagePreferences(
      user.languagePreferences as Partial<LanguagePreferenceItem> | undefined,
    );
  },

  async updateMyLanguagePreferences(
    userId: string,
    input: ViewerLanguagePreferenceInput,
  ): Promise<LanguagePreferenceItem> {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const current = sanitizeLanguagePreferences(
      user.languagePreferences as Partial<LanguagePreferenceItem> | undefined,
    );
    const updated: LanguagePreferenceItem = {
      ...current,
      ...input,
    };
    user.languagePreferences = updated;
    await user.save();
    return sanitizeLanguagePreferences(updated);
  },

  async getMyUsageSummary(userId: string): Promise<TranslationUsageSummary> {
    return getUserUsageAndQuota(userId);
  },

  async listMyUsageHistory(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<TranslationUsageHistoryItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoTranslationUsageModel.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoTranslationUsageModel.countDocuments({ userId }),
    ]);
    return {
      items: docs.map(toUsageHistoryDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async createTranslationReport(
    reporterId: string,
    videoId: string,
    input: {
      translationId?: string;
      languageCode?: TranslationLanguageCode;
      reason: string;
      details?: string;
    },
  ): Promise<TranslationReportItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    const report = await VideoTranslationReportModel.create({
      reporterId,
      videoId: video._id,
      translationId: input.translationId,
      languageCode: input.languageCode,
      reason: input.reason,
      details: input.details,
      status: 'OPEN',
    });

    await notificationService.notify({
      recipientId: video.creatorId.toString(),
      actorName: 'VYONEX Moderation',
      type: 'TRANSLATION_REPORTED',
      title: 'Translation Quality Report',
      message: `A viewer reported a translation issue (${input.languageCode ?? 'track'}) on "${video.title}".`,
      entityType: 'VIDEO_TRANSLATION',
      entityId: video._id.toString(),
      idempotencyKey: `tr-report:${report._id.toString()}`,
    });

    return toReportDTO(report);
  },

  async deleteDerivedAssetsForVideo(videoId: string): Promise<void> {
    const [subs, audios] = await Promise.all([
      VideoSubtitleAssetModel.find({ videoId }).lean(),
      VideoDubbedAudioAssetModel.find({ videoId }).lean(),
    ]);

    for (const s of subs) {
      if (s.storageKey) {
        await getStorageAdapterForProvider(s.storageProvider).deleteObject(s.storageKey);
      }
    }
    for (const a of audios) {
      if (a.storageKey) {
        await getStorageAdapterForProvider(a.storageProvider).deleteObject(a.storageKey);
      }
    }

    await Promise.all([
      VideoSubtitleAssetModel.deleteMany({ videoId }),
      VideoDubbedAudioAssetModel.deleteMany({ videoId }),
      VideoTranslationSegmentModel.deleteMany({ videoId }),
      VideoTranslationModel.deleteMany({ videoId }),
      VideoTranscriptVersionModel.deleteMany({ videoId }),
      VideoTranscriptModel.deleteMany({ videoId }),
      VideoTranslationJobModel.deleteMany({ videoId }),
    ]);
  },
};
