import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getEnv } from '../../config/env';
import {
  IStorageAdapter,
  ResumableUploadInit,
  SignedUploadTarget,
  StorageFolder,
  StoredObjectResult,
} from './storage.types';

export class LocalStorageAdapter implements IStorageAdapter {
  public readonly provider = 'local' as const;

  private getBaseDir(): string {
    const env = getEnv();
    return path.isAbsolute(env.LOCAL_STORAGE_DIR)
      ? env.LOCAL_STORAGE_DIR
      : path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
  }

  private resolveSafePath(key: string): string {
    const baseDir = this.getBaseDir();
    const cleaned = key.replace(/^\/+/, '').replace(/\.\./g, '');
    const target = path.resolve(baseDir, cleaned);
    if (!target.startsWith(baseDir)) {
      throw new Error('Unsafe storage path');
    }
    return target;
  }

  async saveFile(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const safeFileName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    const key = `${params.folder}/${safeFileName}`;
    const fullPath = this.resolveSafePath(key);

    await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.promises.writeFile(fullPath, params.buffer);

    const url = await this.getReadUrl(key);
    return {
      key,
      provider: 'local',
      url,
      sizeBytes: params.buffer.length,
      mimeType: params.mimeType,
    };
  }

  async getReadUrl(key: string, _expiresInSeconds?: number): Promise<string> {
    const env = getEnv();
    return `${env.PUBLIC_BASE_URL}${env.API_PREFIX}/media/${key}`;
  }

  async getSignedUploadUrl(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): Promise<SignedUploadTarget> {
    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    const env = getEnv();
    return {
      uploadUrl: `${env.PUBLIC_BASE_URL}${env.API_PREFIX}/videos`,
      key,
      provider: 'local',
      expiresInSeconds: params.expiresInSeconds ?? 600,
    };
  }

  async deleteObject(key: string): Promise<void> {
    try {
      const fullPath = this.resolveSafePath(key);
      if (fs.existsSync(fullPath)) {
        await fs.promises.unlink(fullPath);
      }
    } catch {
      // Ignore missing cleanup files
    }
  }

  async initResumableUpload(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
  }): Promise<ResumableUploadInit> {
    const ext = path.extname(params.originalName).toLowerCase() || '.mp4';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    return {
      uploadId: crypto.randomUUID(),
      key,
      provider: 'local',
      chunkSizeBytes: 5 * 1024 * 1024,
    };
  }

  public getAbsoluteFilePath(key: string): string {
    return this.resolveSafePath(key);
  }
}
