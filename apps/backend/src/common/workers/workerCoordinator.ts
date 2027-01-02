import fs from 'fs';
import os from 'os';
import path from 'path';
import mongoose, { Document, Schema } from 'mongoose';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { JobApplicationModel } from '../../modules/jobs/job.model';
import { MessageModel } from '../../modules/messaging/models/message.model';
import { VideoModel } from '../../modules/videos/video.model';
import { chunkUploadService } from '../../modules/videos/chunkUpload.service';
import { getLocalStorageAdapter, getStorageAdapterForProvider } from '../storage/storage.factory';

export interface WorkerHeartbeatDocument extends Document {
  workerKey: string;
  instanceId: string;
  status: 'RUNNING' | 'STOPPED' | 'DEGRADED';
  lastHeartbeatAt: Date;
  processedCount: number;
  failedCount: number;
  lastErrorMessage?: string;
  metadata?: Record<string, unknown>;
}

const workerHeartbeatSchema = new Schema<WorkerHeartbeatDocument>(
  {
    workerKey: { type: String, required: true, unique: true, trim: true },
    instanceId: { type: String, required: true },
    status: { type: String, enum: ['RUNNING', 'STOPPED', 'DEGRADED'], default: 'RUNNING' },
    lastHeartbeatAt: { type: Date, required: true, default: Date.now },
    processedCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    lastErrorMessage: { type: String },
    metadata: { type: Schema.Types.Mixed },
  },
  { collection: 'workerHeartbeats', timestamps: true },
);

export const WorkerHeartbeatModel = mongoose.model<WorkerHeartbeatDocument>(
  'WorkerHeartbeat',
  workerHeartbeatSchema,
);

export interface WorkerLeaseDocument extends Document {
  leaseKey: string;
  ownerInstanceId: string;
  leaseUntil: Date;
}

const workerLeaseSchema = new Schema<WorkerLeaseDocument>(
  {
    leaseKey: { type: String, required: true, unique: true, trim: true },
    ownerInstanceId: { type: String, required: true },
    leaseUntil: { type: Date, required: true },
  },
  { collection: 'workerLeases', timestamps: true },
);

workerLeaseSchema.index({ leaseUntil: 1 });

export const WorkerLeaseModel = mongoose.model<WorkerLeaseDocument>('WorkerLease', workerLeaseSchema);

export async function acquireDistributedLease(
  leaseKey: string,
  ttlMs: number,
  instanceIdOverride?: string,
): Promise<boolean> {
  const now = new Date();
  const instanceId = instanceIdOverride ?? getEnv().INSTANCE_ID;
  const leaseUntil = new Date(now.getTime() + ttlMs);

  try {
    const acquired = await WorkerLeaseModel.findOneAndUpdate(
      {
        leaseKey,
        $or: [{ leaseUntil: { $lte: now } }, { ownerInstanceId: instanceId }],
      },
      { $set: { ownerInstanceId: instanceId, leaseUntil } },
      { upsert: true, new: true },
    );
    return Boolean(acquired && acquired.ownerInstanceId === instanceId);
  } catch (err: unknown) {
    // E11000 duplicate race on initial creation means a sibling worker won the lease
    if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
      return false;
    }
    throw err;
  }
}

export async function releaseDistributedLease(
  leaseKey: string,
  instanceIdOverride?: string,
): Promise<void> {
  const instanceId = instanceIdOverride ?? getEnv().INSTANCE_ID;
  await WorkerLeaseModel.deleteOne({ leaseKey, ownerInstanceId: instanceId });
}

export async function recordWorkerHeartbeat(params: {
  workerKey: string;
  status: 'RUNNING' | 'STOPPED' | 'DEGRADED';
  incrementProcessed?: number;
  incrementFailed?: number;
  lastErrorMessage?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const env = getEnv();
  await WorkerHeartbeatModel.updateOne(
    { workerKey: params.workerKey },
    {
      $set: {
        instanceId: env.INSTANCE_ID,
        status: params.status,
        lastHeartbeatAt: new Date(),
        ...(params.lastErrorMessage !== undefined
          ? { lastErrorMessage: params.lastErrorMessage }
          : {}),
        ...(params.metadata ? { metadata: params.metadata } : {}),
      },
      $inc: {
        processedCount: params.incrementProcessed ?? 0,
        failedCount: params.incrementFailed ?? 0,
      },
    },
    { upsert: true },
  );
}

export async function runMediaCleanupSweep(): Promise<{
  staleDraftsArchived: number;
  tempDirsCleaned: number;
}> {
  let staleDraftsArchived = 0;
  let tempDirsCleaned = 0;

  // Clean orphaned DRAFT videos older than 14 days without media attachments
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const abandonedDrafts = await VideoModel.find({
    status: 'DRAFT',
    createdAt: { $lte: cutoff },
    $or: [{ storageKey: { $exists: false } }, { storageKey: '' }],
  }).limit(50);

  for (const draft of abandonedDrafts) {
    if (draft.thumbnailStorageKey) {
      await getStorageAdapterForProvider(draft.storageProvider)
        .deleteObject(draft.thumbnailStorageKey)
        .catch(() => {});
    }
    await VideoModel.updateOne(
      { _id: draft._id, status: 'DRAFT' },
      { $set: { status: 'ARCHIVED' } },
    );
    staleDraftsArchived += 1;
  }

  try {
    const expiredChunksCleaned = await chunkUploadService.cleanupExpiredSessions();
    tempDirsCleaned += expiredChunksCleaned;
  } catch (err) {
    logger.warn('Chunk upload session cleanup encountered warning', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Clean orphaned vyonex translation temp directories older than 6 hours
  try {
    const tmpBase = os.tmpdir();
    const entries = await fs.promises.readdir(tmpBase, { withFileTypes: true });
    const tempCutoff = Date.now() - 6 * 60 * 60 * 1000;
    for (const entry of entries) {
      if (
        entry.isDirectory() &&
        (entry.name.startsWith('vyonex-tr-') || entry.name.startsWith('vyonex-clip-'))
      ) {
        const full = path.join(tmpBase, entry.name);
        const stat = await fs.promises.stat(full).catch(() => null);
        if (stat && stat.mtimeMs < tempCutoff) {
          await fs.promises.rm(full, { recursive: true, force: true }).catch(() => {});
          tempDirsCleaned += 1;
        }
      }
    }
  } catch (err) {
    logger.warn('Temp upload directory cleanup encountered warning', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Clean orphaned local private uploads (job-resumes and chat voice/attachments) older than 24h without active DB refs
  try {
    const localAdapter = getLocalStorageAdapter();
    const orphanCutoff = Date.now() - 24 * 60 * 60 * 1000;

    for (const folder of ['job-resumes', 'messages'] as const) {
      const folderPath = path.dirname(localAdapter.getAbsoluteFilePath(`${folder}/probe`));
      if (!fs.existsSync(folderPath)) continue;
      const entries = await fs.promises.readdir(folderPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const fullPath = path.join(folderPath, entry.name);
        const stat = await fs.promises.stat(fullPath).catch(() => null);
        if (!stat || stat.mtimeMs > orphanCutoff) continue;

        const key = `${folder}/${entry.name}`;
        const hasReference =
          folder === 'job-resumes'
            ? Boolean(await JobApplicationModel.exists({ resumeStorageKey: key }))
            : Boolean(
                await MessageModel.exists({ 'attachments.storageKey': key, isDeleted: false }),
              );
        if (!hasReference) {
          await localAdapter.deleteObject(key).catch(() => {});
          tempDirsCleaned += 1;
        }
      }
    }
  } catch (err) {
    logger.warn('Orphaned private media cleanup encountered warning', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { staleDraftsArchived, tempDirsCleaned };
}
