import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  ChunkedUploadChunkResponse,
  ChunkedUploadInitResponse,
  VideoItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import { verifySafeMediaMagicBytes } from '../../common/utils/fileValidation';
import { notificationService } from '../notifications/notification.service';
import { ChunkUploadSessionModel } from './chunkUploadSession.model';
import { ModerationHistoryModel } from './moderationHistory.model';
import { VideoModel } from './video.model';
import { videoProcessingService } from './videoProcessing.service';
import { hydrateVideoItems } from './video.service';

export const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

const DEFAULT_CHUNK_SIZE_BYTES = 5 * 1024 * 1024;
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CHUNKS_PER_SESSION = 250;

function getMaxVideoBytes(): number {
  return (Number(process.env.MAX_VIDEO_SIZE_MB ?? 250) || 250) * 1024 * 1024;
}

function getChunkTempRoot(): string {
  return path.join(os.tmpdir(), 'vyonex-chunks');
}

function validateTrimRange(
  trimStartSeconds?: number,
  trimEndSeconds?: number,
  durationSeconds?: number,
): void {
  if (trimStartSeconds === undefined && trimEndSeconds === undefined) return;
  const start = trimStartSeconds ?? 0;
  if (start < 0) {
    throw new BadRequestError('trimStartSeconds must be >= 0', 'INVALID_TRIM_RANGE');
  }
  if (trimEndSeconds !== undefined) {
    if (trimEndSeconds <= start) {
      throw new BadRequestError(
        'trimEndSeconds must be greater than trimStartSeconds',
        'INVALID_TRIM_RANGE',
      );
    }
    if (durationSeconds && durationSeconds > 0 && trimEndSeconds > durationSeconds + 1) {
      throw new BadRequestError(
        'trimEndSeconds cannot exceed total video duration',
        'INVALID_TRIM_RANGE',
      );
    }
  }
}

export const chunkUploadService = {
  async initSession(params: {
    videoId: string;
    creatorId: string;
    originalName: string;
    mimeType: string;
    totalSizeBytes: number;
    chunkSizeBytes?: number;
  }): Promise<ChunkedUploadInitResponse> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== params.creatorId) {
      throw new ForbiddenError('You can only upload media to your own video', 'FORBIDDEN');
    }
    if (!['DRAFT', 'FAILED', 'REJECTED', 'UPLOADING'].includes(video.status)) {
      throw new BadRequestError(
        `Cannot initiate chunked upload while video is in ${video.status} status`,
        'INVALID_VIDEO_STATE',
      );
    }

    const maxFileSizeBytes = getMaxVideoBytes();
    if (!Number.isFinite(params.totalSizeBytes) || params.totalSizeBytes <= 0) {
      throw new BadRequestError('Total video file size must be positive', 'EMPTY_UPLOAD');
    }
    if (params.totalSizeBytes > maxFileSizeBytes) {
      const maxMb = Math.round(maxFileSizeBytes / (1024 * 1024));
      throw new BadRequestError(
        `Video size exceeds maximum ${maxMb} MB limit`,
        'FILE_TOO_LARGE',
      );
    }

    const ext = path.extname(params.originalName || '').toLowerCase();
    if (!ext || !ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
      throw new BadRequestError(
        `Unsupported video extension "${ext || 'none'}".`,
        'UNSUPPORTED_EXTENSION',
      );
    }
    const mime = (params.mimeType || '').toLowerCase();
    if (!ALLOWED_VIDEO_MIME_TYPES.has(mime)) {
      throw new BadRequestError(
        `Unsupported video MIME type "${mime || 'none'}".`,
        'UNSUPPORTED_MEDIA_TYPE',
      );
    }

    const requestedChunk = params.chunkSizeBytes ?? DEFAULT_CHUNK_SIZE_BYTES;
    const chunkSizeBytes = Math.min(10 * 1024 * 1024, Math.max(16, Math.floor(requestedChunk)));
    const totalChunks = Math.ceil(params.totalSizeBytes / chunkSizeBytes);
    if (totalChunks < 1 || totalChunks > MAX_CHUNKS_PER_SESSION) {
      throw new BadRequestError(
        `Total chunks (${totalChunks}) must be between 1 and ${MAX_CHUNKS_PER_SESSION}`,
        'INVALID_CHUNK_COUNT',
      );
    }

    const sessionId = crypto.randomUUID();
    const tempDir = path.join(getChunkTempRoot(), sessionId);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await ChunkUploadSessionModel.create({
      sessionId,
      videoId: video._id,
      creatorId: video.creatorId,
      originalName: path.basename(params.originalName),
      mimeType: mime,
      expectedTotalSizeBytes: params.totalSizeBytes,
      chunkSizeBytes,
      totalChunks,
      receivedChunkIndices: [],
      chunkChecksums: {},
      chunkByteSizes: {},
      tempDir,
      status: 'ACTIVE',
      expiresAt,
    });

    video.status = 'UPLOADING';
    await video.save();

    return {
      sessionId,
      videoId: video._id.toString(),
      chunkSizeBytes,
      totalChunks,
      maxFileSizeBytes,
      expiresAt: expiresAt.toISOString(),
    };
  },

  async uploadChunkPart(params: {
    sessionId: string;
    creatorId: string;
    chunkIndex: number;
    buffer: Buffer;
    sha256?: string;
  }): Promise<ChunkedUploadChunkResponse> {
    const session = await ChunkUploadSessionModel.findOne({ sessionId: params.sessionId });
    if (!session) throw new NotFoundError('Upload session not found', 'UPLOAD_SESSION_NOT_FOUND');
    if (session.creatorId.toString() !== params.creatorId) {
      throw new ForbiddenError('You do not own this chunked upload session', 'FORBIDDEN');
    }
    if (session.status !== 'ACTIVE') {
      throw new BadRequestError(`Upload session is ${session.status}`, 'UPLOAD_SESSION_CLOSED');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      session.status = 'EXPIRED';
      await session.save();
      await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
      throw new BadRequestError('Upload session has expired', 'UPLOAD_SESSION_EXPIRED');
    }

    if (
      !Number.isInteger(params.chunkIndex) ||
      params.chunkIndex < 0 ||
      params.chunkIndex >= session.totalChunks
    ) {
      throw new BadRequestError(
        `chunkIndex must be between 0 and ${session.totalChunks - 1}`,
        'INVALID_CHUNK_INDEX',
      );
    }

    if (!params.buffer || params.buffer.length === 0) {
      throw new BadRequestError('Chunk payload cannot be empty', 'EMPTY_CHUNK');
    }
    if (params.buffer.length > session.chunkSizeBytes) {
      throw new BadRequestError(
        `Chunk byte length (${params.buffer.length}) exceeds declared chunkSizeBytes (${session.chunkSizeBytes})`,
        'CHUNK_SIZE_EXCEEDED',
      );
    }

    const digest = crypto.createHash('sha256').update(params.buffer).digest('hex');
    if (params.sha256 && params.sha256.trim().toLowerCase() !== digest) {
      throw new BadRequestError('Chunk SHA-256 integrity checksum mismatch', 'CHUNK_INTEGRITY_FAILED');
    }

    const idxKey = String(params.chunkIndex);
    const existingDigest = session.chunkChecksums?.[idxKey];
    if (session.receivedChunkIndices.includes(params.chunkIndex)) {
      if (existingDigest === digest) {
        const uploadedBytes = Object.values(session.chunkByteSizes ?? {}).reduce(
          (acc, n) => acc + (Number(n) || 0),
          0,
        );
        return {
          sessionId: session.sessionId,
          chunkIndex: params.chunkIndex,
          receivedChunks: session.receivedChunkIndices.length,
          totalChunks: session.totalChunks,
          uploadedBytes,
          duplicate: true,
        };
      }
      throw new ConflictError(
        `Chunk ${params.chunkIndex} was already uploaded with different content`,
        'CHUNK_CONFLICT',
      );
    }

    const currentBytes = Object.values(session.chunkByteSizes ?? {}).reduce(
      (acc, n) => acc + (Number(n) || 0),
      0,
    );
    if (currentBytes + params.buffer.length > session.expectedTotalSizeBytes) {
      throw new BadRequestError(
        'Uploaded chunk bytes exceed session expectedTotalSizeBytes',
        'UPLOAD_SIZE_MISMATCH',
      );
    }

    await fs.promises.mkdir(session.tempDir, { recursive: true });
    const chunkPath = path.join(session.tempDir, `part-${params.chunkIndex}.bin`);
    await fs.promises.writeFile(chunkPath, params.buffer);

    const updated = await ChunkUploadSessionModel.findOneAndUpdate(
      { sessionId: session.sessionId, status: 'ACTIVE' },
      {
        $addToSet: { receivedChunkIndices: params.chunkIndex },
        $set: {
          [`chunkChecksums.${idxKey}`]: digest,
          [`chunkByteSizes.${idxKey}`]: params.buffer.length,
        },
      },
      { new: true },
    );

    const finalSizes = updated?.chunkByteSizes ?? session.chunkByteSizes ?? {};
    const uploadedBytes = Object.values(finalSizes).reduce((acc, n) => acc + (Number(n) || 0), 0);

    return {
      sessionId: session.sessionId,
      chunkIndex: params.chunkIndex,
      receivedChunks: updated?.receivedChunkIndices.length ?? session.receivedChunkIndices.length + 1,
      totalChunks: session.totalChunks,
      uploadedBytes,
      duplicate: false,
    };
  },

  async completeSession(params: {
    sessionId: string;
    creatorId: string;
    creatorEmail: string;
    submitForReview?: boolean;
    trimStartSeconds?: number;
    trimEndSeconds?: number;
    applyServerTrim?: boolean;
  }): Promise<VideoItem> {
    const session = await ChunkUploadSessionModel.findOne({ sessionId: params.sessionId });
    if (!session) throw new NotFoundError('Upload session not found', 'UPLOAD_SESSION_NOT_FOUND');
    if (session.creatorId.toString() !== params.creatorId) {
      throw new ForbiddenError('You do not own this chunked upload session', 'FORBIDDEN');
    }
    if (session.status !== 'ACTIVE') {
      throw new BadRequestError(`Upload session is ${session.status}`, 'UPLOAD_SESSION_CLOSED');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      session.status = 'EXPIRED';
      await session.save();
      await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
      throw new BadRequestError('Upload session has expired', 'UPLOAD_SESSION_EXPIRED');
    }

    if (session.receivedChunkIndices.length !== session.totalChunks) {
      throw new BadRequestError(
        `Missing chunks: received ${session.receivedChunkIndices.length} of ${session.totalChunks}`,
        'INCOMPLETE_CHUNK_UPLOAD',
      );
    }

    const video = await VideoModel.findById(session.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    const willRunServerTrim =
      (params.trimStartSeconds !== undefined ||
        params.trimEndSeconds !== undefined ||
        video.trimStartSeconds !== undefined ||
        video.trimEndSeconds !== undefined) &&
      (params.applyServerTrim ??
        (process.env.NODE_ENV !== 'test' || process.env.ENABLE_FFMPEG_TRIM_IN_TEST === 'true'));
    validateTrimRange(
      params.trimStartSeconds,
      params.trimEndSeconds,
      willRunServerTrim ? undefined : video.durationSeconds,
    );

    const buffers: Buffer[] = [];
    for (let i = 0; i < session.totalChunks; i++) {
      const chunkPath = path.join(session.tempDir, `part-${i}.bin`);
      if (!fs.existsSync(chunkPath)) {
        throw new BadRequestError(`Missing chunk payload for index ${i}`, 'INCOMPLETE_CHUNK_UPLOAD');
      }
      const chunkBuf = await fs.promises.readFile(chunkPath);
      const expectedDigest = session.chunkChecksums?.[String(i)];
      if (expectedDigest) {
        const actualDigest = crypto.createHash('sha256').update(chunkBuf).digest('hex');
        if (actualDigest !== expectedDigest) {
          throw new BadRequestError(`Corrupted chunk detected at index ${i}`, 'CHUNK_CORRUPT');
        }
      }
      buffers.push(chunkBuf);
    }

    const assembled = Buffer.concat(buffers);
    if (assembled.length !== session.expectedTotalSizeBytes) {
      throw new BadRequestError(
        `Reassembled file size (${assembled.length}) does not match declared totalSizeBytes (${session.expectedTotalSizeBytes})`,
        'UPLOAD_SIZE_MISMATCH',
      );
    }

    try {
      verifySafeMediaMagicBytes(assembled, 'video');
    } catch (err) {
      session.status = 'ABORTED';
      await session.save();
      video.status = 'FAILED';
      await video.save();
      await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }

    const storage = getStorageAdapter();
    const storedVideo = await storage.saveFile({
      folder: 'videos',
      originalName: session.originalName,
      mimeType: session.mimeType,
      buffer: assembled,
    });

    const prevStatus = video.status;
    video.videoUrl = storedVideo.url;
    video.storageKey = storedVideo.key;
    video.storageProvider = storedVideo.provider;
    video.fileSizeBytes = storedVideo.sizeBytes;
    video.mimeType = storedVideo.mimeType;
    if (params.trimStartSeconds !== undefined) video.trimStartSeconds = params.trimStartSeconds;
    if (params.trimEndSeconds !== undefined) video.trimEndSeconds = params.trimEndSeconds;

    const hasTrimRange =
      video.trimStartSeconds !== undefined || video.trimEndSeconds !== undefined;
    const shouldServerClip =
      hasTrimRange &&
      (params.applyServerTrim ??
        (process.env.NODE_ENV !== 'test' || process.env.ENABLE_FFMPEG_TRIM_IN_TEST === 'true'));

    if (shouldServerClip) {
      video.sourceStorageKey = storedVideo.key;
      video.status = 'PROCESSING';
      video.processingStatus = 'PENDING';
      video.processingError = undefined;
      await video.save();

      session.status = 'COMPLETED';
      await session.save();
      await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});

      return videoProcessingService.processVideoTrim({
        videoId: video._id.toString(),
        creatorEmail: params.creatorEmail,
        submitForReview: params.submitForReview,
      });
    }

    if (params.submitForReview !== false) {
      video.status = 'PENDING_REVIEW';
      video.rejectionReason = undefined;
      await video.save();

      await ModerationHistoryModel.create({
        videoId: video._id,
        actorId: params.creatorId,
        actorEmail: params.creatorEmail,
        fromStatus: prevStatus,
        toStatus: 'PENDING_REVIEW',
        action: 'SUBMIT',
        notes: 'Chunked media reassembled, validated, and submitted for Super Admin moderation',
      });

      await notificationService
        .notifySuperAdmins({
          actorId: params.creatorId,
          actorName: params.creatorEmail,
          type: 'ADMIN_MODERATION',
          title: 'New Video Pending Review',
          message: `"${video.title}" finished chunked upload and needs moderation verification.`,
          entityType: 'VIDEO',
          entityId: video._id.toString(),
          idempotencyKey: `admin-video-chunk:${video._id.toString()}:${video.updatedAt.getTime()}`,
        })
        .catch(() => {});
    } else {
      video.status = 'DRAFT';
      await video.save();
    }

    session.status = 'COMPLETED';
    await session.save();
    await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});

    const [hydrated] = await hydrateVideoItems([video], params.creatorId);
    return hydrated;
  },

  async abortSession(sessionId: string, creatorId: string): Promise<{ aborted: boolean }> {
    const session = await ChunkUploadSessionModel.findOne({ sessionId });
    if (!session) throw new NotFoundError('Upload session not found', 'UPLOAD_SESSION_NOT_FOUND');
    if (session.creatorId.toString() !== creatorId) {
      throw new ForbiddenError('You do not own this chunked upload session', 'FORBIDDEN');
    }
    session.status = 'ABORTED';
    await session.save();
    await fs.promises.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
    return { aborted: true };
  },

  async cleanupExpiredSessions(): Promise<number> {
    const expired = await ChunkUploadSessionModel.find({
      status: 'ACTIVE',
      expiresAt: { $lte: new Date() },
    }).limit(100);
    let cleaned = 0;
    for (const s of expired) {
      await fs.promises.rm(s.tempDir, { recursive: true, force: true }).catch(() => {});
      s.status = 'EXPIRED';
      await s.save();
      cleaned += 1;
    }
    return cleaned;
  },
};
