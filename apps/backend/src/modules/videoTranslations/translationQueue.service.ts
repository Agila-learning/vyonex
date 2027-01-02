import fs from 'fs';
import os from 'os';
import path from 'path';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  TranscriptSegment,
  TranslationJobItem,
  TranslationLanguageCode,
} from '@vyonex/shared-types';
import { AppError } from '../../common/errors/AppError';
import {
  getLocalStorageAdapter,
  getStorageAdapter,
  getStorageAdapterForProvider,
} from '../../common/storage/storage.factory';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { notificationService } from '../notifications/notification.service';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { VideoDocument, VideoModel } from '../videos/video.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
  VideoTranslationUsageModel,
} from './models/assetsUsageAndReports.model';
import {
  VideoTranscriptModel,
  VideoTranscriptVersionModel,
  VideoTranslationModel,
  VideoTranslationSegmentModel,
} from './models/transcriptsAndTranslations.model';
import {
  VideoTranslationJobDocument,
  VideoTranslationJobModel,
} from './models/translationConfigAndJobs.model';
import {
  OpenAiSpeechToTextProvider,
  sanitizeProviderErrorMessage,
} from './providers/openaiProviders';
import { getTranslationProviders, isTranslationProviderOverridden } from './providers/providerRegistry';
import {
  buildSrt,
  buildWebVtt,
  cleanupTranscriptSegments,
  normalizeLanguageToCode,
  validateSubtitleContent,
} from './subtitleFormatter';
import {
  ensureDefaultTranslationConfig,
  getUtcMonthKey,
  toJobDTO,
} from './translationConfig.service';

const ACTIVE_JOB_STATUSES = [
  'QUEUED',
  'AUDIO_EXTRACTING',
  'LANGUAGE_DETECTING',
  'TRANSCRIBING',
  'TRANSLATING',
  'GENERATING_SUBTITLES',
  'GENERATING_AUDIO',
  'VALIDATING',
] as const;

const ACTIVE_PROCESSING_STATUSES = [
  'AUDIO_EXTRACTING',
  'LANGUAGE_DETECTING',
  'TRANSCRIBING',
  'TRANSLATING',
  'GENERATING_SUBTITLES',
  'GENERATING_AUDIO',
  'VALIDATING',
] as const;

let activeWorkers = 0;
let workerTimer: NodeJS.Timeout | null = null;
const inFlightJobPromises = new Set<Promise<void>>();
const inFlightVideoIds = new Set<string>();

export function extractRetryAfterMsFromError(err: unknown): number | undefined {
  if (!(err instanceof AppError) || !Array.isArray(err.errors)) return undefined;
  const entry = err.errors.find((e) => e.field === 'retryAfterMs');
  if (!entry) return undefined;
  const parsed = Number(entry.message);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined;
}

export function computeTranslationRetryDelayMs(params: {
  attempts: number;
  retryAfterMs?: number;
  disableJitter?: boolean;
}): number {
  const minMs = 15_000;
  const maxMs = 300_000;
  const expMs = minMs * Math.pow(2, Math.max(0, params.attempts - 1));
  const boundedBase = Math.min(maxMs, Math.max(expMs, params.retryAfterMs ?? 0));
  if (params.disableJitter) return boundedBase;
  const jitterWindow = Math.min(5_000, Math.round(boundedBase * 0.15));
  const jitterMs = Math.floor(Math.random() * jitterWindow);
  return Math.min(maxMs, boundedBase + jitterMs);
}

async function resolveVideoToTempFile(
  video: VideoDocument,
  tempDir: string,
): Promise<string> {
  if (!video.storageKey) {
    throw new AppError({
      message: 'Original video storage key missing; cannot extract audio',
      statusCode: 400,
      code: 'VIDEO_MEDIA_MISSING',
    });
  }

  const ext = path.extname(video.storageKey) || '.mp4';
  const tempVideoPath = path.join(tempDir, `source${ext}`);

  if (video.storageProvider === 'local') {
    const localAdapter = getLocalStorageAdapter();
    const absPath = localAdapter.getAbsoluteFilePath(video.storageKey);
    if (!fs.existsSync(absPath)) {
      throw new AppError({
        message: 'Original video file missing from local storage',
        statusCode: 404,
        code: 'VIDEO_FILE_NOT_FOUND',
      });
    }
    // Stream copy or direct reference; copy to temp workspace avoids locking source
    await fs.promises.copyFile(absPath, tempVideoPath);
    return tempVideoPath;
  }

  if (video.storageProvider === 'cloudinary') {
    const readUrl = await getStorageAdapterForProvider('cloudinary').getReadUrl(video.storageKey);
    const res = await fetch(readUrl);
    if (!res.ok) {
      throw new AppError({
        message: `Original video unavailable on Cloudinary (HTTP ${res.status})`,
        statusCode: 502,
        code: 'CLOUDINARY_STREAM_UNAVAILABLE',
      });
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.promises.writeFile(tempVideoPath, buf);
    return tempVideoPath;
  }

  // S3 private stream to temp file (avoids buffering large video objects in Node heap)
  const env = getEnv();
  if (!env.S3_BUCKET || !env.S3_REGION) {
    throw new AppError({
      message: 'S3 storage configuration missing for video translation worker',
      statusCode: 503,
      code: 'S3_NOT_CONFIGURED',
    });
  }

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

  const obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: video.storageKey }));
  if (!obj.Body) {
    throw new AppError({
      message: 'Empty S3 object stream for video',
      statusCode: 500,
      code: 'S3_STREAM_EMPTY',
    });
  }

  await new Promise<void>((resolve, reject) => {
    const writeStream = fs.createWriteStream(tempVideoPath);
    const bodyStream = obj.Body as NodeJS.ReadableStream;
    bodyStream.pipe(writeStream);
    writeStream.on('finish', resolve);
    writeStream.on('error', reject);
    bodyStream.on('error', reject);
  });

  return tempVideoPath;
}

async function isJobCancelled(jobId: string): Promise<boolean> {
  const doc = await VideoTranslationJobModel.findById(jobId).select('status').lean();
  return !doc || doc.status === 'CANCELLED';
}

async function updateJobProgress(
  jobId: string,
  status: VideoTranslationJobDocument['status'],
  progressPercent: number,
  currentStepLabel: string,
): Promise<boolean> {
  if (await isJobCancelled(jobId)) return false;
  await VideoTranslationJobModel.updateOne(
    { _id: jobId, status: { $ne: 'CANCELLED' } },
    {
      $set: {
        status,
        progressPercent,
        currentStepLabel,
        lockUntil: new Date(Date.now() + 5 * 60 * 1000),
      },
    },
  );
  return true;
}

function isRetryableProviderError(err: unknown): boolean {
  if (err instanceof AppError) {
    return (
      err.statusCode === 429 ||
      err.statusCode === 503 ||
      err.statusCode === 504 ||
      err.code === 'PROVIDER_RATE_LIMITED' ||
      err.code === 'PROVIDER_TIMEOUT' ||
      err.code === 'AUDIO_PROCESSING_TIMEOUT'
    );
  }
  return false;
}

export async function processTranslationJobById(jobId: string): Promise<void> {
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), `vyonex-tr-${jobId}-`));
  const periodMonth = getUtcMonthKey();

  try {
    const job = await VideoTranslationJobModel.findById(jobId);
    if (!job || job.status === 'CANCELLED' || job.status === 'COMPLETED') {
      return;
    }

    const cfg = await ensureDefaultTranslationConfig();
    if (!cfg.translationEnabled) {
      throw new AppError({
        message: 'Video translation is currently paused by platform configuration',
        statusCode: 503,
        code: 'TRANSLATION_DISABLED',
      });
    }

    const video = await VideoModel.findById(job.videoId);
    if (!video) {
      throw new AppError({
        message: 'Target video no longer exists',
        statusCode: 404,
        code: 'VIDEO_NOT_FOUND',
      });
    }

    const providers = getTranslationProviders();
    const storage = getStorageAdapter();

    await VideoTranslationJobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          startedAt: job.startedAt ?? new Date(),
          lockUntil: new Date(Date.now() + 5 * 60 * 1000),
          errorCode: undefined,
          errorMessage: undefined,
        },
        $inc: { attempts: 1 },
      },
    );

    // 1. Extract Audio
    if (!(await updateJobProgress(jobId, 'AUDIO_EXTRACTING', 15, 'Extracting audio stream'))) {
      return;
    }
    const tempVideoPath = await resolveVideoToTempFile(video, tempDir);
    const extractedAudioPath = path.join(tempDir, 'extracted.mp3');
    const audioMeta = await providers.audioProcessing.extractAudioFromVideo({
      inputVideoPath: tempVideoPath,
      outputAudioPath: extractedAudioPath,
    });

    if (audioMeta.durationSeconds > cfg.maxVideoDurationSeconds) {
      throw new AppError({
        message: `Audio duration (${audioMeta.durationSeconds}s) exceeds maximum allowed (${cfg.maxVideoDurationSeconds}s)`,
        statusCode: 400,
        code: 'VIDEO_DURATION_EXCEEDED',
      });
    }

    await VideoTranslationJobModel.updateOne(
      { _id: job._id },
      { $set: { audioDurationSeconds: audioMeta.durationSeconds } },
    );

    // 2. Language Detection & 3. Speech-to-Text Transcription
    let transcriptDoc = await VideoTranscriptModel.findOne({ videoId: video._id });
    let sourceLangCode: TranslationLanguageCode =
      transcriptDoc?.originalLanguageCode ??
      job.requestedSourceLanguageCode ??
      normalizeLanguageToCode(video.originalLanguage, 'EN');
    let detectedLanguageCode: TranslationLanguageCode | undefined =
      transcriptDoc?.detectedLanguageCode;
    let detectionConfidence: number | undefined = transcriptDoc?.detectionConfidence;
    let requiresConfirmation = Boolean(transcriptDoc?.requiresLanguageConfirmation);

    if (!transcriptDoc || transcriptDoc.segments.length === 0) {
      const canSinglePassOpenAiStt =
        !isTranslationProviderOverridden() &&
        providers.languageDetection.name === 'OPENAI' &&
        providers.speechToText.name === 'OPENAI' &&
        providers.speechToText instanceof OpenAiSpeechToTextProvider;

      if (job.autoDetectLanguage && !canSinglePassOpenAiStt) {
        if (!(await updateJobProgress(jobId, 'LANGUAGE_DETECTING', 30, 'Detecting spoken language'))) {
          return;
        }
        if (cfg.languageDetectionProvider === 'DISABLED') {
          throw new AppError({
            message: 'Language detection provider is disabled by administrator',
            statusCode: 503,
            code: 'PROVIDER_DISABLED',
          });
        }
        const det = await providers.languageDetection.detectLanguage({
          audioFilePath: extractedAudioPath,
          hintLanguageCode: sourceLangCode,
        });
        detectedLanguageCode = det.languageCode;
        detectionConfidence = det.confidence;
        requiresConfirmation = det.confidence < cfg.lowConfidenceThreshold;
        sourceLangCode = det.languageCode;

        await VideoTranslationJobModel.updateOne(
          { _id: job._id },
          {
            $set: {
              detectedLanguageCode,
              detectionConfidence,
              requiresLanguageConfirmation: requiresConfirmation,
            },
          },
        );

        if (requiresConfirmation) {
          await notificationService.notify({
            recipientId: job.userId.toString(),
            actorName: 'VYONEX Translation',
            type: 'TRANSLATION_LOW_CONFIDENCE',
            title: 'Confirm Spoken Language',
            message: `Detected ${detectedLanguageCode} with ${Math.round(detectionConfidence * 100)}% confidence for "${video.title}". Review or confirm source language.`,
            entityType: 'VIDEO_TRANSLATION',
            entityId: video._id.toString(),
            idempotencyKey: `tr-lowconf:${job._id.toString()}`,
          });
        }
      }

      if (!(await updateJobProgress(jobId, 'TRANSCRIBING', 45, 'Transcribing spoken audio'))) {
        return;
      }
      if (cfg.sttProvider === 'DISABLED') {
        throw new AppError({
          message: 'Speech transcription provider is disabled by administrator',
          statusCode: 503,
          code: 'PROVIDER_DISABLED',
        });
      }

      // Single Whisper invocation for both language detection + transcription when using OpenAI
      const sttRes = await providers.speechToText.transcribeAudio({
        audioFilePath: extractedAudioPath,
        languageCode: job.autoDetectLanguage ? undefined : sourceLangCode,
      });

      const cleanedSegments: TranscriptSegment[] = cleanupTranscriptSegments(sttRes.segments);
      if (cleanedSegments.length === 0) {
        throw new AppError({
          message: 'No intelligible spoken speech detected in video audio',
          statusCode: 422,
          code: 'INSUFFICIENT_SPEECH',
        });
      }

      if (job.autoDetectLanguage && sttRes.detectedLanguageCode && !detectedLanguageCode) {
        sourceLangCode = sttRes.detectedLanguageCode;
        detectedLanguageCode = sttRes.detectedLanguageCode;
        detectionConfidence = sttRes.confidence ?? 0.85;
        requiresConfirmation = detectionConfidence < cfg.lowConfidenceThreshold;

        await VideoTranslationJobModel.updateOne(
          { _id: job._id },
          {
            $set: {
              detectedLanguageCode,
              detectionConfidence,
              requiresLanguageConfirmation: requiresConfirmation,
            },
          },
        );

        if (requiresConfirmation) {
          await notificationService.notify({
            recipientId: job.userId.toString(),
            actorName: 'VYONEX Translation',
            type: 'TRANSLATION_LOW_CONFIDENCE',
            title: 'Confirm Spoken Language',
            message: `Detected ${detectedLanguageCode} with ${Math.round(detectionConfidence * 100)}% confidence for "${video.title}". Review or confirm source language.`,
            entityType: 'VIDEO_TRANSLATION',
            entityId: video._id.toString(),
            idempotencyKey: `tr-lowconf:${job._id.toString()}`,
          });
        }
      }

      transcriptDoc = await VideoTranscriptModel.create({
        videoId: video._id,
        creatorId: video.creatorId,
        originalLanguageCode: sourceLangCode,
        detectedLanguageCode: detectedLanguageCode ?? sourceLangCode,
        detectionConfidence,
        requiresLanguageConfirmation: requiresConfirmation,
        activeVersion: 1,
        segments: cleanedSegments,
        fullText: sttRes.fullText || cleanedSegments.map((s) => s.text).join(' '),
        isOutdated: false,
      });

      await VideoTranscriptVersionModel.create({
        videoId: video._id,
        transcriptId: transcriptDoc._id,
        versionNumber: 1,
        source: 'AI_GENERATED',
        changeNote: 'Initial automated transcription',
        segments: cleanedSegments,
      });

      await VideoTranslationUsageModel.create({
        userId: job.userId,
        videoId: video._id,
        jobId: job._id,
        periodMonth,
        actionType: 'TRANSCRIPTION',
        audioSecondsProcessed: audioMeta.durationSeconds,
        transcriptSegmentsCount: cleanedSegments.length,
        translationCharacters: 0,
        ttsCharacters: 0,
        targetLanguagesCount: 0,
        provider: sttRes.providerName,
        ...(sttRes.costUsdCents !== undefined ? { providerCostUsdCents: sttRes.costUsdCents } : {}),
      });

      await VideoTranslationJobModel.updateOne(
        { _id: job._id },
        {
          $set: {
            providerUsed: sttRes.providerName,
            ...(sttRes.providerJobId ? { providerJobId: sttRes.providerJobId } : {}),
          },
        },
      );
    } else {
      sourceLangCode = transcriptDoc.originalLanguageCode;
    }

    // 4. Translate & Generate Subtitles + Optional Dubbed Audio per Target Language
    const languageCfgMap = new Map(cfg.languages.map((l) => [l.code, l]));
    const readySubtitleLangs: TranslationLanguageCode[] = [];
    const readyAudioLangs: TranslationLanguageCode[] = [];
    let failedTargets = 0;
    let lastTargetErrorCode: string | undefined;
    let lastTargetErrorMessage: string | undefined;

    const targetList = job.targetSubtitleLanguages;
    for (let idx = 0; idx < targetList.length; idx++) {
      if (await isJobCancelled(jobId)) return;
      const targetCode = targetList[idx];
      const langMeta = languageCfgMap.get(targetCode);
      if (!langMeta || !langMeta.isEnabled || !langMeta.translationSupported) {
        failedTargets += 1;
        lastTargetErrorCode = 'UNSUPPORTED_TRANSLATION_LANGUAGE';
        lastTargetErrorMessage = `Target language ${targetCode} is currently disabled or unsupported`;
        continue;
      }

      const pctBase = 55 + Math.floor((idx / Math.max(1, targetList.length)) * 35);
      await updateJobProgress(
        jobId,
        'TRANSLATING',
        pctBase,
        `Translating & packaging ${langMeta.name} (${targetCode})`,
      );

      // Idempotent retry skip: if target already succeeded on current transcript version & covers audio if requested
      const existingReadyTrack = await VideoTranslationModel.findOne({
        videoId: video._id,
        targetLanguageCode: targetCode,
        status: 'READY',
        transcriptVersion: transcriptDoc.activeVersion,
        isOutdated: false,
      }).lean();
      const needsDubForTarget =
        job.generateDubbedAudio &&
        job.targetAudioLanguages.includes(targetCode) &&
        langMeta.ttsSupported &&
        cfg.ttsProvider !== 'DISABLED';
      if (
        existingReadyTrack &&
        existingReadyTrack.hasSubtitles &&
        (!needsDubForTarget || existingReadyTrack.hasDubbedAudio)
      ) {
        readySubtitleLangs.push(targetCode);
        if (existingReadyTrack.hasDubbedAudio) {
          readyAudioLangs.push(targetCode);
        }
        continue;
      }

      try {
        // Translate directly from original transcript
        let translatedSegments = transcriptDoc.segments.map((s) => ({
          segmentId: s.segmentId,
          index: s.index,
          startMs: s.startMs,
          endMs: s.endMs,
          sourceText: s.text,
          translatedText: s.text,
        }));
        let translationChars = 0;
        let translationProviderName = 'ORIGINAL_PASSTHROUGH';
        let translationCostCents: number | undefined;

        if (targetCode !== sourceLangCode) {
          if (cfg.translationProvider === 'DISABLED') {
            throw new AppError({
              message: 'Text translation provider is disabled by administrator',
              statusCode: 503,
              code: 'PROVIDER_DISABLED',
            });
          }
          const trRes = await providers.translation.translateSegments({
            sourceLanguageCode: sourceLangCode,
            targetLanguageCode: targetCode,
            style: job.style,
            segments: transcriptDoc.segments,
          });
          translatedSegments = trRes.segments;
          translationChars = trRes.characterCount;
          translationProviderName = trRes.providerName;
          translationCostCents = trRes.costUsdCents;
        } else {
          translationChars = transcriptDoc.fullText.length;
        }

        const existingTr = await VideoTranslationModel.findOne({
          videoId: video._id,
          targetLanguageCode: targetCode,
        });
        const nextVer = (existingTr?.version ?? 0) + 1;

        const translationDoc = await VideoTranslationModel.findOneAndUpdate(
          { videoId: video._id, targetLanguageCode: targetCode },
          {
            $set: {
              creatorId: video.creatorId,
              jobId: job._id,
              sourceLanguageCode: sourceLangCode,
              targetLanguageCode: targetCode,
              status: 'PROCESSING',
              style: job.style,
              provenance: 'AI_GENERATED',
              aiGeneratedLabel: 'AI-generated translation (not professionally certified)',
              version: nextVer,
              transcriptVersion: transcriptDoc.activeVersion,
              isOutdated: false,
              characterCount: translationChars,
              errorMessage: undefined,
            },
          },
          { upsert: true, new: true },
        );

        await VideoTranslationSegmentModel.deleteMany({ translationId: translationDoc._id });
        await VideoTranslationSegmentModel.insertMany(
          translatedSegments.map((s) => ({
            videoId: video._id,
            translationId: translationDoc._id,
            targetLanguageCode: targetCode,
            segmentId: s.segmentId,
            index: s.index,
            startMs: s.startMs,
            endMs: s.endMs,
            sourceText: s.sourceText,
            translatedText: s.translatedText,
            version: nextVer,
            provenance: 'AI_GENERATED',
          })),
        );

        // Subtitle Generation (WebVTT + SRT) & validation
        await updateJobProgress(
          jobId,
          'GENERATING_SUBTITLES',
          pctBase + 5,
          `Generating ${langMeta.name} VTT & SRT subtitles`,
        );
        const cueInput = translatedSegments.map((s) => ({
          startMs: s.startMs,
          endMs: s.endMs,
          text: s.translatedText,
        }));
        const vtt = buildWebVtt(cueInput, langMeta.rtl);
        const srt = buildSrt(cueInput, langMeta.rtl);

        const vttCheck = validateSubtitleContent(vtt.content, 'VTT');
        const srtCheck = validateSubtitleContent(srt.content, 'SRT');
        if (!vttCheck.valid || !srtCheck.valid) {
          throw new Error(vttCheck.error || srtCheck.error || 'Subtitle validation failed');
        }

        const [vttObj, srtObj] = await Promise.all([
          storage.saveFile({
            folder: 'subtitles',
            originalName: `${video._id.toString()}-${targetCode.toLowerCase()}.vtt`,
            mimeType: 'text/vtt; charset=utf-8',
            buffer: Buffer.from(vtt.content, 'utf8'),
          }),
          storage.saveFile({
            folder: 'subtitles',
            originalName: `${video._id.toString()}-${targetCode.toLowerCase()}.srt`,
            mimeType: 'application/x-subrip; charset=utf-8',
            buffer: Buffer.from(srt.content, 'utf8'),
          }),
        ]);

        // Remove superseded subtitle storage objects if present
        const prevSubs = await VideoSubtitleAssetModel.find({
          translationId: translationDoc._id,
        }).lean();
        for (const ps of prevSubs) {
          if (ps.storageKey) await storage.deleteObject(ps.storageKey);
        }

        await VideoSubtitleAssetModel.findOneAndUpdate(
          { translationId: translationDoc._id, format: 'VTT' },
          {
            $set: {
              videoId: video._id,
              languageCode: targetCode,
              storageKey: vttObj.key,
              storageProvider: vttObj.provider,
              url: vttObj.url,
              sizeBytes: vttObj.sizeBytes,
              cueCount: vtt.cues.length,
              rtl: langMeta.rtl,
            },
          },
          { upsert: true },
        );
        await VideoSubtitleAssetModel.findOneAndUpdate(
          { translationId: translationDoc._id, format: 'SRT' },
          {
            $set: {
              videoId: video._id,
              languageCode: targetCode,
              storageKey: srtObj.key,
              storageProvider: srtObj.provider,
              url: srtObj.url,
              sizeBytes: srtObj.sizeBytes,
              cueCount: srt.cues.length,
              rtl: langMeta.rtl,
            },
          },
          { upsert: true },
        );

        await VideoTranslationUsageModel.create({
          userId: job.userId,
          videoId: video._id,
          jobId: job._id,
          periodMonth,
          actionType: 'TRANSLATION',
          audioSecondsProcessed: 0,
          transcriptSegmentsCount: translatedSegments.length,
          translationCharacters: translationChars,
          ttsCharacters: 0,
          targetLanguagesCount: 1,
          provider: translationProviderName,
          ...(translationCostCents !== undefined
            ? { providerCostUsdCents: translationCostCents }
            : {}),
        });

        let hasDubbedAudio = false;
        const wantsAudio =
          job.generateDubbedAudio &&
          job.targetAudioLanguages.includes(targetCode) &&
          langMeta.ttsSupported &&
          cfg.ttsProvider !== 'DISABLED';

        if (wantsAudio) {
          await updateJobProgress(
            jobId,
            'GENERATING_AUDIO',
            pctBase + 10,
            `Generating ${langMeta.name} dubbed audio`,
          );

          const segmentClips: Array<{ startMs: number; endMs: number; filePath: string }> = [];
          let ttsChars = 0;
          let ttsCostTotal = 0;
          let hasTtsCost = false;
          let ttsProviderName: string = cfg.ttsProvider;
          let voiceLabelUsed = langMeta.voiceLabel || 'alloy (Neural)';

          for (let sIdx = 0; sIdx < translatedSegments.length; sIdx++) {
            const seg = translatedSegments[sIdx];
            const ttsRes = await providers.textToSpeech.synthesizeSpeech({
              text: seg.translatedText,
              languageCode: targetCode,
              voiceProfile: job.voiceProfile,
              voiceLabel: langMeta.voiceLabel,
            });
            ttsChars += ttsRes.characterCount;
            ttsProviderName = ttsRes.providerName;
            voiceLabelUsed = ttsRes.voiceLabel;
            if (typeof ttsRes.costUsdCents === 'number') {
              ttsCostTotal += ttsRes.costUsdCents;
              hasTtsCost = true;
            }
            const clipPath = path.join(tempDir, `tts_${targetCode}_${sIdx}.mp3`);
            await fs.promises.writeFile(clipPath, ttsRes.audioBuffer);
            segmentClips.push({ startMs: seg.startMs, endMs: seg.endMs, filePath: clipPath });
          }

          const dubbedPath = path.join(tempDir, `dubbed_${targetCode}.mp3`);
          const assembled = await providers.audioProcessing.assembleDubbedAudioTrack({
            segmentClips,
            totalDurationSeconds: audioMeta.durationSeconds,
            outputAudioPath: dubbedPath,
          });

          const prevAudio = await VideoDubbedAudioAssetModel.findOne({
            translationId: translationDoc._id,
          }).lean();
          if (prevAudio?.storageKey) {
            await storage.deleteObject(prevAudio.storageKey);
          }

          const audioObj = await storage.saveFile({
            folder: 'dubbed-audio',
            originalName: `${video._id.toString()}-${targetCode.toLowerCase()}.mp3`,
            mimeType: 'audio/mpeg',
            buffer: assembled.audioBuffer,
          });

          await VideoDubbedAudioAssetModel.findOneAndUpdate(
            { translationId: translationDoc._id },
            {
              $set: {
                videoId: video._id,
                languageCode: targetCode,
                storageKey: audioObj.key,
                storageProvider: audioObj.provider,
                url: audioObj.url,
                durationSeconds: assembled.durationSeconds,
                sizeBytes: assembled.sizeBytes,
                voiceProfile: job.voiceProfile,
                voiceLabel: voiceLabelUsed,
                aiGeneratedLabel: 'AI-generated synthetic voice',
              },
            },
            { upsert: true },
          );

          await VideoTranslationUsageModel.create({
            userId: job.userId,
            videoId: video._id,
            jobId: job._id,
            periodMonth,
            actionType: 'TTS_DUBBING',
            audioSecondsProcessed: assembled.durationSeconds,
            transcriptSegmentsCount: translatedSegments.length,
            translationCharacters: 0,
            ttsCharacters: ttsChars,
            targetLanguagesCount: 1,
            provider: ttsProviderName,
            ...(hasTtsCost ? { providerCostUsdCents: ttsCostTotal } : {}),
          });

          hasDubbedAudio = true;
          readyAudioLangs.push(targetCode);
        }

        await VideoTranslationModel.updateOne(
          { _id: translationDoc._id },
          {
            $set: {
              status: 'READY',
              hasSubtitles: true,
              hasDubbedAudio,
            },
          },
        );
        readySubtitleLangs.push(targetCode);
      } catch (targetErr) {
        if (isRetryableProviderError(targetErr)) {
          throw targetErr;
        }
        failedTargets += 1;
        lastTargetErrorCode =
          targetErr instanceof AppError ? targetErr.code : 'TRANSLATION_PIPELINE_ERROR';
        lastTargetErrorMessage =
          targetErr instanceof Error ? targetErr.message : 'Translation failed for target';
        await VideoTranslationModel.findOneAndUpdate(
          { videoId: video._id, targetLanguageCode: targetCode },
          {
            $set: {
              creatorId: video.creatorId,
              jobId: job._id,
              sourceLanguageCode: sourceLangCode,
              targetLanguageCode: targetCode,
              status: 'FAILED',
              errorMessage: lastTargetErrorMessage,
            },
          },
          { upsert: true },
        );
      }
    }

    if (!(await updateJobProgress(jobId, 'VALIDATING', 95, 'Validating generated assets'))) {
      return;
    }

    // Aggregate all currently ready tracks + preserved original transcript (never modifies video.status or video.originalLanguage!)
    const allReady = await VideoTranslationModel.find({
      videoId: video._id,
      status: 'READY',
      isDisabledByAdmin: false,
    }).lean();

    const availableSubtitleLanguages = Array.from(
      new Set([
        ...(transcriptDoc.segments.length > 0 ? [sourceLangCode] : []),
        ...allReady.filter((t) => t.hasSubtitles).map((t) => t.targetLanguageCode),
      ]),
    );

    await VideoModel.updateOne(
      { _id: video._id },
      {
        $set: {
          translationEnabled: true,
          detectedLanguageCode: detectedLanguageCode ?? sourceLangCode,
          availableSubtitleLanguages,
          availableAudioLanguages: allReady
            .filter((t) => t.hasDubbedAudio)
            .map((t) => t.targetLanguageCode),
        },
      },
    );

    const finalStatus =
      readySubtitleLangs.length === 0 && failedTargets > 0
        ? 'FAILED'
        : failedTargets > 0
        ? 'PARTIALLY_COMPLETED'
        : 'COMPLETED';

    const detailedFailureMessage = lastTargetErrorMessage
      ? `${lastTargetErrorMessage}${lastTargetErrorCode ? ` (${lastTargetErrorCode})` : ''}`
      : 'Translation could not complete';

    await VideoTranslationJobModel.updateOne(
      { _id: job._id, status: { $ne: 'CANCELLED' } },
      {
        $set: {
          status: finalStatus,
          progressPercent: 100,
          currentStepLabel:
            finalStatus === 'COMPLETED'
              ? 'All requested translations ready'
              : finalStatus === 'PARTIALLY_COMPLETED'
              ? 'Partially completed (some languages failed)'
              : detailedFailureMessage,
          ...(finalStatus === 'FAILED'
            ? {
                errorCode: lastTargetErrorCode ?? 'TRANSLATION_PIPELINE_ERROR',
                errorMessage: detailedFailureMessage,
              }
            : {}),
          completedAt: new Date(),
          lockUntil: undefined,
        },
      },
    );

    await notificationService.notify({
      recipientId: job.userId.toString(),
      actorName: 'VYONEX Translation',
      type: finalStatus === 'FAILED' ? 'TRANSLATION_JOB_FAILED' : 'TRANSLATION_JOB_COMPLETED',
      title:
        finalStatus === 'FAILED'
          ? 'Video Translation Failed'
          : 'Video Translations Ready',
      message:
        finalStatus === 'FAILED'
          ? `Translation failed for "${video.title}": ${detailedFailureMessage}. Open Translation Manager to retry.`
          : `Subtitles (${readySubtitleLangs.join(', ')}) are ready for "${video.title}".`,
      entityType: 'VIDEO_TRANSLATION',
      entityId: video._id.toString(),
      idempotencyKey: `tr-job-${finalStatus}:${job._id.toString()}`,
    });

    if (finalStatus === 'COMPLETED' && video.status === 'PUBLISHED') {
      await rewardPointsService
        .awardActivityPoints({
          userId: job.userId.toString(),
          activitySource: 'VIDEO_TRANSLATED',
          entityType: 'VIDEO_TRANSLATION',
          entityId: video._id.toString(),
          claimKey: `tr-done:${video._id.toString()}`,
          description: `Published multilingual subtitles (${readySubtitleLangs.join(', ')}) for "${video.title}"`,
          achievementCondition: 'VIDEOS_TRANSLATED',
          achievementIncrement: 1,
        })
        .catch(() => {});
    }
  } catch (err) {
    const freshJob = await VideoTranslationJobModel.findById(jobId);
    if (!freshJob || freshJob.status === 'CANCELLED') return;

    const retryable = isRetryableProviderError(err) && freshJob.attempts < freshJob.maxAttempts;
    const errMsg = sanitizeProviderErrorMessage(
      err instanceof Error ? err.message : 'Translation processing error',
    );
    const errCode = err instanceof AppError ? err.code : 'TRANSLATION_PIPELINE_ERROR';

    if (retryable) {
      const retryAfterMs = extractRetryAfterMsFromError(err);
      const backoffMs = computeTranslationRetryDelayMs({
        attempts: freshJob.attempts,
        retryAfterMs,
        disableJitter: getEnv().NODE_ENV === 'test',
      });
      const waitSeconds = Math.max(1, Math.ceil(backoffMs / 1000));
      await VideoTranslationJobModel.updateOne(
        { _id: freshJob._id },
        {
          $set: {
            status: 'QUEUED',
            nextRetryAt: new Date(Date.now() + backoffMs),
            lockUntil: undefined,
            errorCode: errCode,
            errorMessage: errMsg,
            currentStepLabel: `Provider busy; retrying automatically in ${waitSeconds}s (${freshJob.attempts}/${freshJob.maxAttempts})`,
          },
        },
      );
    } else {
      await VideoTranslationJobModel.updateOne(
        { _id: freshJob._id },
        {
          $set: {
            status: 'FAILED',
            deadLettered: true,
            lockUntil: undefined,
            errorCode: errCode,
            errorMessage: errMsg,
            completedAt: new Date(),
            currentStepLabel: 'Failed (max retries reached)',
          },
        },
      );

      // Persist clean FAILED state on any unfinished target tracks without corrupting READY tracks
      await VideoTranslationModel.updateMany(
        {
          videoId: freshJob.videoId,
          targetLanguageCode: { $in: freshJob.targetSubtitleLanguages },
          status: { $ne: 'READY' },
        },
        {
          $set: {
            status: 'FAILED',
            errorMessage: errMsg,
          },
        },
      );

      await notificationService.notify({
        recipientId: freshJob.userId.toString(),
        actorName: 'VYONEX Translation',
        type: 'TRANSLATION_JOB_FAILED',
        title: 'Video Translation Failed',
        message: `Translation failed: ${errMsg} (${errCode})`,
        entityType: 'TRANSLATION_JOB',
        entityId: freshJob._id.toString(),
        idempotencyKey: `tr-job-FAILED:${freshJob._id.toString()}`,
      });
    }
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function recoverStaleTranslationJobs(): Promise<number> {
  const now = new Date();
  const staleRes = await VideoTranslationJobModel.updateMany(
    {
      status: {
        $in: ACTIVE_JOB_STATUSES.filter((s) => s !== 'QUEUED'),
      },
      $or: [{ lockUntil: { $lt: now } }, { lockUntil: { $exists: false } }],
    },
    {
      $set: {
        status: 'QUEUED',
        currentStepLabel: 'Recovered after server restart; queued',
        nextRetryAt: now,
        lockUntil: undefined,
      },
    },
  );
  return staleRes.modifiedCount ?? 0;
}

export async function processNextQueuedTranslationJobs(): Promise<number> {
  const cfg = await ensureDefaultTranslationConfig();
  if (!cfg.translationEnabled) return 0;

  let dispatched = 0;
  const maxConcurrency = Math.max(1, cfg.workerConcurrency || 2);

  while (activeWorkers < maxConcurrency) {
    const now = new Date();
    // Serialize per videoId: never run two OpenAI/FFmpeg jobs concurrently for the same video
    const busyVideoDocs = await VideoTranslationJobModel.find({
      status: { $in: [...ACTIVE_PROCESSING_STATUSES] },
    })
      .select('videoId')
      .lean();
    const excludedVideoIds = Array.from(
      new Set([
        ...inFlightVideoIds,
        ...busyVideoDocs.map((d) => d.videoId.toString()),
      ]),
    );

    const candidate = await VideoTranslationJobModel.findOneAndUpdate(
      {
        status: 'QUEUED',
        ...(excludedVideoIds.length > 0 ? { videoId: { $nin: excludedVideoIds } } : {}),
        $or: [{ nextRetryAt: { $lte: now } }, { nextRetryAt: { $exists: false } }],
      },
      {
        $set: {
          status: 'AUDIO_EXTRACTING',
          lockUntil: new Date(Date.now() + 5 * 60 * 1000),
          currentStepLabel: 'Claimed by background worker',
        },
      },
      { sort: { createdAt: 1 }, new: true },
    );

    if (!candidate) break;

    const claimedVideoId = candidate.videoId.toString();
    inFlightVideoIds.add(claimedVideoId);
    activeWorkers += 1;
    dispatched += 1;
    const jobPromise = processTranslationJobById(candidate._id.toString())
      .catch((err) => {
        logger.error('Translation worker job exception', {
          jobId: candidate._id.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        activeWorkers = Math.max(0, activeWorkers - 1);
        inFlightVideoIds.delete(claimedVideoId);
      });

    inFlightJobPromises.add(jobPromise);
    void jobPromise.finally(() => {
      inFlightJobPromises.delete(jobPromise);
    });
  }

  return dispatched;
}

export async function flushTranslationQueueForTests(): Promise<void> {
  let passes = 0;
  while (passes < 10) {
    passes += 1;
    await processNextQueuedTranslationJobs();
    if (inFlightJobPromises.size === 0) break;
    await Promise.all([...inFlightJobPromises]);
  }
}

export function startTranslationWorkerLoop(): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void processNextQueuedTranslationJobs();
  }, 3000);
  workerTimer.unref();
}

export function stopTranslationWorkerLoop(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

export function triggerImmediateQueueTick(): void {
  if (getEnv().NODE_ENV === 'test') {
    return;
  }
  setImmediate(() => {
    void processNextQueuedTranslationJobs();
  });
}

export function mapJobDoc(doc: VideoTranslationJobDocument): TranslationJobItem {
  return toJobDTO(doc);
}
