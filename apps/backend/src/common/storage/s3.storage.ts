import crypto from 'crypto';
import path from 'path';
import {
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from '../../config/env';
import {
  IStorageAdapter,
  ResumableUploadInit,
  SignedUploadTarget,
  StorageFolder,
  StoredObjectResult,
} from './storage.types';

function toUrlSafeBase64(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/=/g, '_').replace(/\//g, '~');
}

function signCloudFrontUrl(
  resourceUrl: string,
  keyPairId: string,
  privateKeyPem: string,
  expiresInSeconds: number,
): string {
  const expiresAtUnix = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const policy = JSON.stringify({
    Statement: [
      {
        Resource: resourceUrl,
        Condition: {
          DateLessThan: { 'AWS:EpochTime': expiresAtUnix },
        },
      },
    ],
  });
  const formattedKey = privateKeyPem.includes('\\n')
    ? privateKeyPem.replace(/\\n/g, '\n')
    : privateKeyPem;
  const signature = crypto.createSign('RSA-SHA1').update(policy).sign(formattedKey);
  const separator = resourceUrl.includes('?') ? '&' : '?';
  return `${resourceUrl}${separator}Expires=${expiresAtUnix}&Signature=${toUrlSafeBase64(signature)}&Key-Pair-Id=${encodeURIComponent(keyPairId)}`;
}

export class S3StorageAdapter implements IStorageAdapter {
  public readonly provider = 's3' as const;
  private client: S3Client | null = null;

  private getClient(): { client: S3Client; bucket: string } {
    const env = getEnv();
    if (!env.S3_BUCKET || !env.S3_REGION) {
      throw new Error('S3_BUCKET and S3_REGION are required when STORAGE_PROVIDER=s3');
    }

    if (!this.client) {
      this.client = new S3Client({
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
    }

    return { client: this.client, bucket: env.S3_BUCKET };
  }

  async saveFile(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredObjectResult> {
    const { client, bucket } = this.getClient();
    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;

    // Strict private object ACL; reads require short-lived presigned S3 or signed CloudFront URLs
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.mimeType,
        ACL: 'private',
      }),
    );

    const url = await this.getReadUrl(key);
    return {
      key,
      provider: 's3',
      url,
      sizeBytes: params.buffer.length,
      mimeType: params.mimeType,
    };
  }

  async getReadUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const env = getEnv();
    if (env.CDN_BASE_URL && env.CLOUDFRONT_KEY_PAIR_ID && env.CLOUDFRONT_PRIVATE_KEY) {
      return signCloudFrontUrl(
        `${env.CDN_BASE_URL}/${key}`,
        env.CLOUDFRONT_KEY_PAIR_ID,
        env.CLOUDFRONT_PRIVATE_KEY,
        expiresInSeconds,
      );
    }
    const { client, bucket } = this.getClient();
    return getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  async getSignedUploadUrl(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): Promise<SignedUploadTarget> {
    const { client, bucket } = this.getClient();
    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;
    const expiresInSeconds = params.expiresInSeconds ?? 600;

    const uploadUrl = await getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: params.mimeType,
        ACL: 'private',
      }),
      { expiresIn: expiresInSeconds },
    );

    return {
      uploadUrl,
      key,
      provider: 's3',
      expiresInSeconds,
    };
  }

  async deleteObject(key: string): Promise<void> {
    const { client, bucket } = this.getClient();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  async initResumableUpload(params: {
    folder: StorageFolder;
    originalName: string;
    mimeType: string;
  }): Promise<ResumableUploadInit> {
    const { client, bucket } = this.getClient();
    const ext = path.extname(params.originalName).toLowerCase() || '.mp4';
    const key = `${params.folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;

    const created = await client.send(
      new CreateMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        ContentType: params.mimeType,
        ACL: 'private',
      }),
    );

    return {
      uploadId: created.UploadId ?? crypto.randomUUID(),
      key,
      provider: 's3',
      chunkSizeBytes: 5 * 1024 * 1024,
    };
  }
}
