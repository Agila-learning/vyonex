import fs from 'fs';
import os from 'os';
import path from 'path';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { VideoItem } from '@vyonex/shared-types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import {
  getLocalStorageAdapter,
  getStorageAdapter,
  getStorageAdapterForProvider,
} from '../../common/storage/storage.factory';
import { verifySafeMediaMagicBytes } from '../../common/utils/fileValidation';
import { getEnv } from '../../config/env';
import { notificationService } from '../notifications/notification.service';
import { FfmpegAudioProcessingProvider } from '../videoTranslations/providers/ffmpegAudioProvider';
import { ModerationHistoryModel } from './moderationHistory.model';
import { VideoDocument, VideoModel } from './video.model';
import { hydrateVideoItems } from './video.service';

const ffmpegClipper = new FfmpegAudioProcessingProvider();

async function downloadVideoSourceToTemp(
  video: VideoDocument,
  sourceKey: string,
  tempDir: string,
): Promise<string> {
  const ext = path.extname(sourceKey) || '.mp4';
  const tempPath = path.join(tempDir, `raw${ext}`);

  if (video.storageProvider === 'local') {
    const absPath = getLocalStorageAdapter().getAbsoluteFilePath(sourceKey);
    if (!fs.existsSync(absPath)) {
      throw new NotFoundError('Source video file missing from local storage', 'VIDEO_FILE_NOT_FOUND');
    }
    await fs.promises.copyFile(absPath, tempPath);
    return tempPath;
  }

  if (video.storageProvider === 'cloudinary') {
    const readUrl = await getStorageAdapterForProvider('cloudinary').getReadUrl(sourceKey);
    const res = await fetch(readUrl);
    if (!res.ok) {
      throw new NotFoundError('Source video file unavailable on Cloudinary', 'VIDEO_FILE_NOT_FOUND');
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.promises.writeFile(tempPath, buf);
    return tempPath;
  }

  const env = getEnv();
  if (!env.S3_BUCKET || !env.S3_REGION) {
    throw new BadRequestError('S3 configuration missing for video processing', 'S3_NOT_CONFIGURED');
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
  const obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: sourceKey }));
  if (!obj.Body) {
    throw new NotFoundError('Source video stream missing from S3', 'VIDEO_FILE_NOT_FOUND');
  }
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(tempPath);
    const bodyStream = obj.Body as NodeJS.ReadableStream;
    bodyStream.pipe(out);
    out.on('finish', resolve);
    out.on('error', reject);
    bodyStream.on('error', reject);
  });
  return tempPath;
}

export const videoProcessingService = {
  async processVideoTrim(params: {
    videoId: string;
    creatorEmail: string;
    submitForReview?: boolean;
  }): Promise<VideoItem> {
    const claimed = await VideoModel.findOneAndUpdate(
      {
        _id: params.videoId,
        status: { $in: ['PROCESSING', 'FAILED'] },
        processingStatus: { $in: ['PENDING', 'FAILED', 'PROCESSING'] },
      },
      {
        $set: { status: 'PROCESSING', processingStatus: 'PROCESSING' },
        $unset: { processingError: '' },
        $inc: { processingAttempts: 1 },
      },
      { new: true },
    );

    if (!claimed) {
      throw new NotFoundError('Processable video job not found', 'VIDEO_NOT_PROCESSABLE');
    }

    const sourceKey = claimed.sourceStorageKey || claimed.storageKey;
    if (!sourceKey) {
      claimed.status = 'FAILED';
      claimed.processingStatus = 'FAILED';
      claimed.processingError = 'Source media storage key missing';
      await claimed.save();
      throw new BadRequestError('Source media storage key missing', 'VIDEO_MEDIA_MISSING');
    }

    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'vyonex-clip-'));
    const prevKeyBeforeTrim = claimed.storageKey;
    const videoProviderBeforeTrim = claimed.storageProvider;

    try {
      const inputPath = await downloadVideoSourceToTemp(claimed, sourceKey, tempDir);
      const outputPath = path.join(tempDir, 'clipped.mp4');

      const clipped = await ffmpegClipper.clipVideoSegment({
        inputVideoPath: inputPath,
        outputVideoPath: outputPath,
        trimStartSeconds: claimed.trimStartSeconds,
        trimEndSeconds: claimed.trimEndSeconds,
      });

      const clippedBuffer = await fs.promises.readFile(outputPath);
      verifySafeMediaMagicBytes(clippedBuffer, 'video');

      const storage = getStorageAdapter();
      const baseName = path.basename(sourceKey, path.extname(sourceKey)) || 'video';
      const storedClipped = await storage.saveFile({
        folder: 'videos',
        originalName: `${baseName}-trimmed.mp4`,
        mimeType: 'video/mp4',
        buffer: clippedBuffer,
      });

      claimed.videoUrl = storedClipped.url;
      claimed.storageKey = storedClipped.key;
      claimed.storageProvider = storedClipped.provider;
      claimed.fileSizeBytes = storedClipped.sizeBytes;
      claimed.mimeType = storedClipped.mimeType;
      claimed.durationSeconds = clipped.durationSeconds;
      claimed.processingStatus = 'COMPLETED';
      claimed.processingError = undefined;

      if (params.submitForReview !== false) {
        claimed.status = 'PENDING_REVIEW';
        claimed.rejectionReason = undefined;
        await claimed.save();
        await ModerationHistoryModel.create({
          videoId: claimed._id,
          actorId: claimed.creatorId,
          actorEmail: params.creatorEmail,
          fromStatus: 'PROCESSING',
          toStatus: 'PENDING_REVIEW',
          action: 'SUBMIT',
          notes: `FFmpeg clipped video (${claimed.trimStartSeconds ?? 0}s - ${claimed.trimEndSeconds ?? clipped.durationSeconds}s) and submitted for moderation`,
        });

        await notificationService
          .notifySuperAdmins({
            actorId: claimed.creatorId.toString(),
            actorName: params.creatorEmail,
            type: 'ADMIN_MODERATION',
            title: 'Trimmed Video Pending Review',
            message: `"${claimed.title}" finished processing and needs moderation approval.`,
            entityType: 'VIDEO',
            entityId: claimed._id.toString(),
            idempotencyKey: `admin-video-trim:${claimed._id.toString()}:${claimed.updatedAt.getTime()}`,
          })
          .catch(() => {});
      } else {
        claimed.status = 'DRAFT';
        await claimed.save();
      }

      if (prevKeyBeforeTrim && prevKeyBeforeTrim !== storedClipped.key && claimed.sourceStorageKey === prevKeyBeforeTrim) {
        const prevStorage = getStorageAdapterForProvider(videoProviderBeforeTrim);
        await prevStorage.deleteObject(prevKeyBeforeTrim).catch(() => {});
        claimed.sourceStorageKey = undefined;
        await claimed.save();
      }

      const [hydrated] = await hydrateVideoItems([claimed], claimed.creatorId.toString());
      return hydrated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FFmpeg video clipping failed';
      claimed.status = 'FAILED';
      claimed.processingStatus = 'FAILED';
      claimed.processingError = msg.slice(0, 480);
      await claimed.save();
      throw err;
    } finally {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  },

  async retryProcessing(params: {
    videoId: string;
    creatorId: string;
    creatorEmail: string;
    trimStartSeconds?: number;
    trimEndSeconds?: number;
    submitForReview?: boolean;
  }): Promise<VideoItem> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== params.creatorId) {
      throw new ForbiddenError('Only the video owner can retry processing', 'FORBIDDEN');
    }
    if (!['FAILED', 'PROCESSING'].includes(video.status)) {
      throw new BadRequestError(
        `Cannot retry processing when video is in ${video.status} status`,
        'INVALID_VIDEO_STATE',
      );
    }

    if (params.trimStartSeconds !== undefined) video.trimStartSeconds = params.trimStartSeconds;
    if (params.trimEndSeconds !== undefined) video.trimEndSeconds = params.trimEndSeconds;
    video.status = 'PROCESSING';
    video.processingStatus = 'PENDING';
    video.processingError = undefined;
    await video.save();

    return this.processVideoTrim({
      videoId: video._id.toString(),
      creatorEmail: params.creatorEmail,
      submitForReview: params.submitForReview,
    });
  },

  async recoverStaleAndPendingClips(limit = 10): Promise<{ processed: number; failed: number }> {
    const staleCutoff = new Date(Date.now() - 15 * 60 * 1000);
    const candidates = await VideoModel.find({
      status: 'PROCESSING',
      $or: [
        { processingStatus: 'PENDING' },
        { processingStatus: 'PROCESSING', updatedAt: { $lte: staleCutoff } },
      ],
    })
      .select('_id')
      .limit(limit);

    let processed = 0;
    let failed = 0;
    for (const c of candidates) {
      try {
        await this.processVideoTrim({
          videoId: c._id.toString(),
          creatorEmail: 'worker@vyonex.system',
          submitForReview: true,
        });
        processed += 1;
      } catch {
        failed += 1;
      }
    }
    return { processed, failed };
  },
};
