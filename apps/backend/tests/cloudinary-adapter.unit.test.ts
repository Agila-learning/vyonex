import crypto from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CloudinaryStorageAdapter,
  generateCloudinaryApiSignature,
  generateCloudinaryDeliverySignature,
  resolveCloudinaryAssetDescriptor,
} from '../src/common/storage/cloudinary.storage';
import { getStorageAdapter, getStorageAdapterForProvider } from '../src/common/storage/storage.factory';
import { getEnv, resetEnvCache } from '../src/config/env';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

function applyBaseStagingEnv(): void {
  process.env.NODE_ENV = 'staging';
  process.env.MONGODB_URI = 'mongodb+srv://stageuser:stagepass@cluster.mongodb.net/vyonex_staging';
  process.env.JWT_ACCESS_SECRET = 'A_Very_Strong_Random_Staging_Access_Secret_9876543210';
  process.env.JWT_REFRESH_SECRET = 'B_Another_Strong_Random_Staging_Refresh_Secret_1234567';
  process.env.CLIENT_ORIGINS = 'https://vyonex-staging-admin.pages.dev';
  process.env.PUBLIC_BASE_URL = 'https://vyonex-staging-api.onrender.com';
  process.env.ADMIN_MFA_REQUIRED = 'true';
  process.env.RAZORPAY_MODE = 'test';
  process.env.STORAGE_PROVIDER = 'cloudinary';
  process.env.CLOUDINARY_CLOUD_NAME = 'vyonex-stage-cloud';
  process.env.CLOUDINARY_API_KEY = '998877665544332';
  process.env.CLOUDINARY_API_SECRET = 'super_secret_cloudinary_signing_key';
  process.env.CLOUDINARY_FOLDER_PREFIX = 'vyonex-staging';
  process.env.MAX_VIDEO_SIZE_MB = '95';
  process.env.MAX_IMAGE_SIZE_MB = '10';
  process.env.FIREBASE_PROJECT_ID = 'vyonex-staging-unit';
  process.env.FIREBASE_CLIENT_EMAIL = 'fcm-unit@vyonex-staging-unit.iam.gserviceaccount.com';
  process.env.FIREBASE_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\\n${'A'.repeat(96)}\\n-----END PRIVATE KEY-----`;
}

describe('VYONEX Stage 10A: CloudinaryStorageAdapter & Staging Env Validation (Mocked)', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    applyBaseStagingEnv();
    resetEnvCache();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    global.fetch = ORIGINAL_FETCH;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('computes spec-compliant SHA-1 API and delivery URL signatures without leaking secret', () => {
    const sig = generateCloudinaryApiSignature(
      {
        timestamp: 1717158000,
        public_id: 'sample_image',
        invalidate: true,
        empty: undefined,
      },
      'abcd1234secret',
    );
    const expected = crypto
      .createHash('sha1')
      .update('invalidate=true&public_id=sample_image&timestamp=1717158000abcd1234secret')
      .digest('hex');
    expect(sig).toBe(expected);

    const deliverySig = generateCloudinaryDeliverySignature('vyonex/videos/clip.mp4', 'my_secret');
    expect(deliverySig).toMatch(/^s--[A-Za-z0-9_-]{8}--$/);
    expect(deliverySig).not.toContain('my_secret');
  });

  it('maps folders & extensions cleanly to resource_type, delivery type, and public_id', () => {
    const videoDesc = resolveCloudinaryAssetDescriptor('videos/123-abc.mp4', 'vyonex-staging');
    expect(videoDesc).toEqual({
      resourceType: 'video',
      deliveryType: 'authenticated',
      publicId: 'vyonex-staging/videos/123-abc',
      signedPath: 'vyonex-staging/videos/123-abc.mp4',
      ext: '.mp4',
    });

    const avatarDesc = resolveCloudinaryAssetDescriptor('avatars/u1.png', 'vyonex-staging');
    expect(avatarDesc.resourceType).toBe('image');
    expect(avatarDesc.deliveryType).toBe('upload');

    const subtitleDesc = resolveCloudinaryAssetDescriptor('subtitles/sub1.vtt', 'vyonex-staging');
    expect(subtitleDesc.resourceType).toBe('raw');
    expect(subtitleDesc.deliveryType).toBe('authenticated');
    expect(subtitleDesc.publicId).toBe('vyonex-staging/subtitles/sub1.vtt');
  });

  it('saves images & videos with signed requests, signs private reads, retries transient 5xx, and deletes idempotently', async () => {
    const calls: Array<{ url: string }> = [];
    let attempt = 0;

    global.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push({ url });

      if (url.endsWith('/video/upload')) {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ error: { message: 'Temporary gateway error' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ public_id: 'ok', version: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/image/destroy')) {
        return new Response(JSON.stringify({ result: 'not found' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ public_id: 'ok' }), { status: 200 });
    }) as unknown as typeof fetch;

    const adapter = getStorageAdapter();
    expect(adapter).toBeInstanceOf(CloudinaryStorageAdapter);
    expect(getStorageAdapterForProvider('s3').provider).toBe('s3');
    expect(getStorageAdapterForProvider('local').provider).toBe('local');

    const videoSaved = await adapter.saveFile({
      folder: 'videos',
      originalName: 'pitch.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('00000018ftypmp42', 'utf8'),
    });
    expect(attempt).toBe(2);
    expect(videoSaved.provider).toBe('cloudinary');
    expect(videoSaved.key).toMatch(/^videos\/.+\.mp4$/);
    expect(videoSaved.url).toContain('/video/authenticated/s--');
    expect(videoSaved.url).not.toContain('super_secret_cloudinary_signing_key');

    const signedUpload = await adapter.getSignedUploadUrl({
      folder: 'avatars',
      originalName: 'avatar.jpg',
      mimeType: 'image/jpeg',
    });
    expect(signedUpload.uploadUrl).toContain('https://api.cloudinary.com/v1_1/vyonex-stage-cloud/image/upload?');
    expect(signedUpload.uploadUrl).toContain('signature=');
    expect(signedUpload.uploadUrl).not.toContain('super_secret_cloudinary_signing_key');

    await expect(adapter.deleteObject('avatars/missing.jpg')).resolves.toBeUndefined();
    expect(calls.some((c) => c.url.endsWith('/image/destroy'))).toBe(true);
  });

  it('rejects unsupported MIME types, oversized payloads, and invalid 4xx errors without retry', async () => {
    const adapter = new CloudinaryStorageAdapter();

    await expect(
      adapter.saveFile({
        folder: 'videos',
        originalName: 'malware.exe',
        mimeType: 'application/x-msdownload',
        buffer: Buffer.from('MZ'),
      }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });

    process.env.MAX_IMAGE_SIZE_MB = '1';
    resetEnvCache();
    await expect(
      adapter.saveFile({
        folder: 'avatars',
        originalName: 'huge.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(2 * 1024 * 1024),
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE' });

    let count = 0;
    global.fetch = vi.fn(async () => {
      count += 1;
      return new Response(JSON.stringify({ error: { message: 'Invalid signature' } }), {
        status: 400,
      });
    }) as unknown as typeof fetch;

    await expect(
      adapter.saveFile({
        folder: 'avatars',
        originalName: 'ok.png',
        mimeType: 'image/png',
        buffer: Buffer.from('pngdata'),
      }),
    ).rejects.toMatchObject({ code: 'CLOUDINARY_CLIENT_ERROR' });
    expect(count).toBe(1);
  });

  it('enforces strict staging environment validation for Cloudinary, RAZORPAY_MODE, and DB isolation', () => {
    const valid = getEnv();
    expect(valid.STORAGE_PROVIDER).toBe('cloudinary');
    expect(valid.NODE_ENV).toBe('staging');

    // Reject missing Cloudinary credentials when STORAGE_PROVIDER=cloudinary
    delete process.env.CLOUDINARY_API_SECRET;
    resetEnvCache();
    expect(() => getEnv()).toThrow(/CLOUDINARY_API_SECRET/);

    // Reject live Razorpay keys in staging
    applyBaseStagingEnv();
    process.env.RAZORPAY_MODE = 'live';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/RAZORPAY_MODE=live is forbidden/);

    // Reject vyonex_test DB inside staging
    applyBaseStagingEnv();
    process.env.MONGODB_URI = 'mongodb+srv://u:p@c.mongodb.net/vyonex_test';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/vyonex_test/);

    // Reject ADMIN_MFA_REQUIRED=false in staging
    applyBaseStagingEnv();
    process.env.ADMIN_MFA_REQUIRED = 'false';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/ADMIN_MFA_REQUIRED=true is mandatory/);

    // Reject STORAGE_PROVIDER=local in staging
    applyBaseStagingEnv();
    process.env.STORAGE_PROVIDER = 'local';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/local disk is ephemeral/);
  });
});
