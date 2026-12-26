import crypto from 'crypto';
import path from 'path';
import { getEnv } from '../../config/env';
import { AppError, BadRequestError } from '../errors/AppError';
import {
  IStorageAdapter,
  ResumableUploadInit,
  SignedUploadTarget,
  StorageFolder,
  StoredObjectResult,
} from './storage.types';

export type CloudinaryResourceType = 'image' | 'video' | 'raw';
export type CloudinaryDeliveryType = 'upload' | 'authenticated';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const VIDEO_AND_AUDIO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.m4v',
  '.mp3',
  '.wav',
  '.aac',
  '.ogg',
]);

const ALLOWED_CLOUDINARY_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const ALLOWED_RAW_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/vtt',
  'application/x-subrip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const PUBLIC_DELIVERY_FOLDERS = new Set<string>(['avatars', 'covers']);

export interface CloudinaryAssetDescriptor {
  resourceType: CloudinaryResourceType;
  deliveryType: CloudinaryDeliveryType;
  publicId: string;
  signedPath: string;
  ext: string;
}

/**
 * Generates a Cloudinary REST API SHA-1 signature over alphabetically sorted non-empty parameters.
 */
export function generateCloudinaryApiSignature(
  params: Record<string, string | number | boolean | undefined>,
  apiSecret: string,
): string {
  const serialized = Object.keys(params)
    .filter((k) => {
      const val = params[k];
      return val !== undefined && val !== '';
    })
    .sort()
    .map((k) => `${k}=${String(params[k])}`)
    .join('&');

  return crypto
    .createHash('sha1')
    .update(`${serialized}${apiSecret}`)
    .digest('hex');
}

/**
 * Generates a Cloudinary delivery URL signature segment (`s--XXXXXXXX--`) using SHA-1 + URL-safe Base64.
 */
export function generateCloudinaryDeliverySignature(
  signedPath: string,
  apiSecret: string,
): string {
  const rawHash = crypto
    .createHash('sha1')
    .update(`${signedPath}${apiSecret}`)
    .digest();

  const b64Url = rawHash
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return `s--${b64Url.slice(0, 8)}--`;
}

/**
 * Infers Cloudinary resource_type, delivery type, public_id, and signed delivery path
 * from VYONEX's canonical `<folder>/<filename>` storage key.
 */
export function resolveCloudinaryAssetDescriptor(
  key: string,
  prefix = 'vyonex',
  mimeType?: string,
): CloudinaryAssetDescriptor {
  const cleanedKey = key.replace(/^\/+/, '').replace(/\.\./g, '');
  if (!cleanedKey || !cleanedKey.includes('/')) {
    throw new BadRequestError('Invalid storage key for Cloudinary asset', 'INVALID_STORAGE_KEY');
  }

  const folder = cleanedKey.split('/')[0];
  const ext = path.extname(cleanedKey).toLowerCase();
  const normalizedMime = mimeType?.split(';')[0].trim().toLowerCase() ?? '';

  let resourceType: CloudinaryResourceType = 'raw';
  if (IMAGE_EXTENSIONS.has(ext) || normalizedMime.startsWith('image/')) {
    resourceType = 'image';
  } else if (
    VIDEO_AND_AUDIO_EXTENSIONS.has(ext) ||
    normalizedMime.startsWith('video/') ||
    normalizedMime.startsWith('audio/')
  ) {
    resourceType = 'video';
  }

  const deliveryType: CloudinaryDeliveryType = PUBLIC_DELIVERY_FOLDERS.has(folder)
    ? 'upload'
    : 'authenticated';

  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  const keyWithoutExt =
    ext && resourceType !== 'raw'
      ? cleanedKey.slice(0, cleanedKey.length - ext.length)
      : cleanedKey;

  const publicId = cleanPrefix ? `${cleanPrefix}/${keyWithoutExt}` : keyWithoutExt;
  const signedPath =
    ext && resourceType !== 'raw' ? `${publicId}${ext}` : publicId;

  return {
    resourceType,
    deliveryType,
    publicId,
    signedPath,
    ext,
  };
}

function validateUploadInputs(params: {
  folder: StorageFolder;
  mimeType: string;
  sizeBytes: number;
  maxVideoMb: number;
  maxImageMb: number;
}): void {
  const baseMime = params.mimeType.split(';')[0].trim().toLowerCase();
  const isMimeAllowed =
    ALLOWED_CLOUDINARY_MIME_PREFIXES.some((prefix) => baseMime.startsWith(prefix)) ||
    ALLOWED_RAW_MIME_TYPES.has(baseMime);

  if (!isMimeAllowed) {
    throw new BadRequestError(
      `Unsupported MIME type for Cloudinary upload: ${params.mimeType}`,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  if (params.sizeBytes <= 0) {
    throw new BadRequestError('Cannot upload empty file buffer', 'EMPTY_MEDIA_BUFFER');
  }

  const maxBytes =
    params.folder === 'videos' || baseMime.startsWith('video/')
      ? params.maxVideoMb * 1024 * 1024
      : params.maxImageMb * 1024 * 1024;

  if (params.sizeBytes > maxBytes) {
    throw new BadRequestError(
      `File exceeds maximum configured size (${Math.round(maxBytes / (1024 * 1024))} MB)`,
      'MEDIA_TOO_LARGE',
    );
  }
}

export class CloudinaryStorageAdapter implements IStorageAdapter {
  public readonly provider = 'cloudinary' as const;

  private getConfig() {
    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      throw new AppError({
        message:
          'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when STORAGE_PROVIDER=cloudinary',
        statusCode: 503,
        code: 'CLOUDINARY_NOT_CONFIGURED',
      });
    }
    return {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      folderPrefix: env.CLOUDINARY_FOLDER_PREFIX || 'vyonex',
      maxVideoMb: env.MAX_VIDEO_SIZE_MB,
      maxImageMb: env.MAX_IMAGE_SIZE_MB,
    };
  }

  private async postWithRetry<T>(
    url: string,
    buildBody: () => FormData,
    operationName: string,
    maxAttempts = 3,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          body: buildBody(),
        });

        const text = await response.text();
        let json: Record<string, unknown> = {};
        if (text) {
          try {
            json = JSON.parse(text) as Record<string, unknown>;
          } catch {
            json = { raw: text };
          }
        }

        if (response.ok) {
          return json as T;
        }

        const errorObj = json.error as Record<string, unknown> | undefined;
        const providerMsg =
          (typeof errorObj?.message === 'string' && errorObj.message) ||
          `HTTP ${response.status}`;

        // Do not retry non-transient 4xx client errors (except 429 rate limit)
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new AppError({
            message: `Cloudinary ${operationName} failed: ${providerMsg}`,
            statusCode: 502,
            code: 'CLOUDINARY_CLIENT_ERROR',
          });
        }

        lastError = new Error(`Cloudinary ${operationName} transient error: ${providerMsg}`);
      } catch (err) {
        if (err instanceof AppError && err.code === 'CLOUDINARY_CLIENT_ERROR') {
          throw err;
        }
        lastError = err;
      }

      if (attempt < maxAttempts) {
        const backoffMs = 150 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw new AppError({
      message:
        lastError instanceof Error
          ? lastError.message
          : `Cloudinary ${operationName} failed after retries`,
      statusCode: 502,
      code: 'CLOUDINARY_UNAVAILABLE',
    });
  }

  async saveFile(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const cfg = this.getConfig();
    validateUploadInputs({
      folder: params.folder,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      maxVideoMb: cfg.maxVideoMb,
      maxImageMb: cfg.maxImageMb,
    });

    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    const desc = resolveCloudinaryAssetDescriptor(key, cfg.folderPrefix, params.mimeType);

    const timestamp = Math.floor(Date.now() / 1000);
    const signParams: Record<string, string | number> = {
      public_id: desc.publicId,
      timestamp,
      type: desc.deliveryType,
    };
    const signature = generateCloudinaryApiSignature(signParams, cfg.apiSecret);
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${desc.resourceType}/upload`;

    await this.postWithRetry(
      endpoint,
      () => {
        const form = new FormData();
        form.append(
          'file',
          new Blob([new Uint8Array(params.buffer)], { type: params.mimeType }),
          path.basename(key),
        );
        form.append('api_key', cfg.apiKey);
        form.append('timestamp', String(timestamp));
        form.append('public_id', desc.publicId);
        form.append('type', desc.deliveryType);
        form.append('signature', signature);
        return form;
      },
      'upload',
    );

    const url = await this.getReadUrl(key);
    return {
      key,
      provider: 'cloudinary',
      url,
      sizeBytes: params.buffer.length,
      mimeType: params.mimeType,
    };
  }

  async getReadUrl(key: string, _expiresInSeconds = 3600): Promise<string> {
    const cfg = this.getConfig();
    const desc = resolveCloudinaryAssetDescriptor(key, cfg.folderPrefix);

    if (desc.deliveryType === 'upload') {
      return `https://res.cloudinary.com/${encodeURIComponent(cfg.cloudName)}/${desc.resourceType}/upload/${desc.signedPath}`;
    }

    const sig = generateCloudinaryDeliverySignature(desc.signedPath, cfg.apiSecret);
    return `https://res.cloudinary.com/${encodeURIComponent(cfg.cloudName)}/${desc.resourceType}/authenticated/${sig}/${desc.signedPath}`;
  }

  async getSignedUploadUrl(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): Promise<SignedUploadTarget> {
    const cfg = this.getConfig();
    validateUploadInputs({
      folder: params.folder,
      mimeType: params.mimeType,
      sizeBytes: 1, // Direct client upload size enforced by upload preset/server verify
      maxVideoMb: cfg.maxVideoMb,
      maxImageMb: cfg.maxImageMb,
    });

    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    const desc = resolveCloudinaryAssetDescriptor(key, cfg.folderPrefix, params.mimeType);
    const timestamp = Math.floor(Date.now() / 1000);
    const expiresInSeconds = params.expiresInSeconds ?? 600;

    const signParams: Record<string, string | number> = {
      public_id: desc.publicId,
      timestamp,
      type: desc.deliveryType,
    };
    const signature = generateCloudinaryApiSignature(signParams, cfg.apiSecret);

    const qs = new URLSearchParams({
      api_key: cfg.apiKey,
      timestamp: String(timestamp),
      public_id: desc.publicId,
      type: desc.deliveryType,
      signature,
    });

    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${desc.resourceType}/upload?${qs.toString()}`,
      key,
      provider: 'cloudinary',
      expiresInSeconds,
    };
  }

  async deleteObject(key: string): Promise<void> {
    const cfg = this.getConfig();
    const desc = resolveCloudinaryAssetDescriptor(key, cfg.folderPrefix);
    const timestamp = Math.floor(Date.now() / 1000);
    const signParams: Record<string, string | number | boolean> = {
      invalidate: true,
      public_id: desc.publicId,
      timestamp,
      type: desc.deliveryType,
    };
    const signature = generateCloudinaryApiSignature(signParams, cfg.apiSecret);
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${desc.resourceType}/destroy`;

    const result = await this.postWithRetry<{ result?: string }>(
      endpoint,
      () => {
        const form = new FormData();
        form.append('api_key', cfg.apiKey);
        form.append('timestamp', String(timestamp));
        form.append('public_id', desc.publicId);
        form.append('type', desc.deliveryType);
        form.append('invalidate', 'true');
        form.append('signature', signature);
        return form;
      },
      'destroy',
    );

    if (result.result && result.result !== 'ok' && result.result !== 'not found') {
      throw new AppError({
        message: `Cloudinary destroy returned unexpected status: ${result.result}`,
        statusCode: 502,
        code: 'CLOUDINARY_DESTROY_FAILED',
      });
    }
  }

  async initResumableUpload(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
  }): Promise<ResumableUploadInit> {
    this.getConfig();
    const ext = path.extname(params.originalName).toLowerCase() || '.mp4';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    return {
      uploadId: crypto.randomUUID(),
      key,
      provider: 'cloudinary',
      chunkSizeBytes: 5 * 1024 * 1024,
    };
  }
}
