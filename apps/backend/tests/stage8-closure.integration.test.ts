import { execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import ffmpegStatic from 'ffmpeg-static';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { SubscriptionPaymentModel } from '../src/modules/subscriptions/models/billingAndEvents.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { privacyService } from '../src/modules/users/privacy.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { videoProcessingService } from '../src/modules/videos/videoProcessing.service';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

function generateRealTestMp4(durationSeconds = 3): Buffer {
  const ffmpegPath = typeof ffmpegStatic === 'string' ? ffmpegStatic : '';
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static binary missing');
  }
  const tmpFile = path.join(os.tmpdir(), `vyonex-stage8-src-${Date.now()}-${Math.random()}.mp4`);
  try {
    execFileSync(
      ffmpegPath,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=navy:s=64x64:d=${durationSeconds}`,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        tmpFile,
      ],
      { stdio: 'ignore' },
    );
    return fs.readFileSync(tmpFile);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

async function createUserClient(
  email: string,
  roles: AccountRole[] = [ACCOUNT_ROLES.CONTENT_CREATOR, ACCOUNT_ROLES.PROJECT_OWNER],
) {
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const res = await client.auth.register({
    fullName: email.split('@')[0],
    email,
    password: 'Password@123',
    roles,
  });
  return { client, user: res.data.user, token: res.data.tokens.accessToken };
}

describe('VYONEX Stage 8 Closure Verification (FFmpeg Clipping, Recovery, Prefs, DPDP Anonymization)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    resetEnvCache();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
          serverApiUrl = `${serverUrl}/api/v1`;
          process.env.PUBLIC_BASE_URL = serverUrl;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
    const uploadDir = path.resolve(process.cwd(), '.test-uploads');
    if (fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    const collections = Object.values(mongoose.connection.collections);
    for (const col of collections) {
      await col.deleteMany({});
    }
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
    await ensureDefaultRewardEcosystem();
  });

  it('FFmpeg: clips valid MP4 segments server-side, isolates FAILED jobs on invalid timestamps, and recovers cleanly via retry-processing', async () => {
    const owner = await createUserClient('s8.ffmpeg@vyonex.com');
    const stranger = await createUserClient('s8.stranger@vyonex.com');
    const mp4Buf = generateRealTestMp4(3);

    // 1. Valid FFmpeg clip (trim 1s -> 2s out of a 3s stream)
    const draftOk = await owner.client.videos.createDraft({
      title: 'Server FFmpeg Clipped Demo',
      description: 'Valid 1-second server clip from a 3-second uploaded stream.',
      category: 'Technology',
      durationSeconds: 3,
    });
    const chunkSize = Math.ceil(mp4Buf.length / 2);
    const initOk = await owner.client.videos.initChunkUpload(draftOk.data.id, {
      originalName: 'demo.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: mp4Buf.length,
      chunkSizeBytes: chunkSize,
    });
    for (let i = 0; i < initOk.data.totalChunks; i++) {
      const part = mp4Buf.subarray(i * chunkSize, (i + 1) * chunkSize);
      const fd = new FormData();
      fd.append('chunk', new Blob([new Uint8Array(part)]), `part-${i}.bin`);
      await owner.client.videos.uploadChunkPart(initOk.data.sessionId, i, fd);
    }

    const clippedVideo = await owner.client.videos.completeChunkUpload(initOk.data.sessionId, {
      trimStartSeconds: 1,
      trimEndSeconds: 2,
      applyServerTrim: true,
      submitForReview: true,
    });
    expect(clippedVideo.data.status).toBe('PENDING_REVIEW');
    expect(clippedVideo.data.processingStatus).toBe('COMPLETED');
    expect(clippedVideo.data.durationSeconds).toBe(1);
    expect(clippedVideo.data.fileSizeBytes).toBeGreaterThan(0);

    // 2. Invalid trim timestamps (> actual 3s video length) -> transitions cleanly to FAILED, hidden from public feeds
    const draftFail = await owner.client.videos.createDraft({
      title: 'Invalid Trim Recovery Demo',
      description: 'Demonstrates safe FAILED state and owner retry recovery.',
      category: 'Technology',
      durationSeconds: 3,
    });
    const initFail = await owner.client.videos.initChunkUpload(draftFail.data.id, {
      originalName: 'fail-trim.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: mp4Buf.length,
      chunkSizeBytes: chunkSize,
    });
    for (let i = 0; i < initFail.data.totalChunks; i++) {
      const part = mp4Buf.subarray(i * chunkSize, (i + 1) * chunkSize);
      const fd = new FormData();
      fd.append('chunk', new Blob([new Uint8Array(part)]), `part-${i}.bin`);
      await owner.client.videos.uploadChunkPart(initFail.data.sessionId, i, fd);
    }

    await expect(
      owner.client.videos.completeChunkUpload(initFail.data.sessionId, {
        trimStartSeconds: 10,
        trimEndSeconds: 15,
        applyServerTrim: true,
      }),
    ).rejects.toMatchObject({ status: 400 });

    const failedDoc = await VideoModel.findById(draftFail.data.id).lean();
    expect(failedDoc?.status).toBe('FAILED');
    expect(failedDoc?.processingStatus).toBe('FAILED');
    expect(failedDoc?.processingError).toBeTruthy();

    // Never leaked to public feed
    const pubFeed = await stranger.client.videos.getFeed({ tab: 'for_you' });
    expect(pubFeed.data.items.some((v) => v.id === draftFail.data.id)).toBe(false);

    // Stranger cannot retry owner's failed video
    await expect(
      stranger.client.videos.retryProcessing(draftFail.data.id, {
        trimStartSeconds: 0,
        trimEndSeconds: 1,
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Owner retries with valid trim range -> recovers cleanly to PENDING_REVIEW
    const recovered = await owner.client.videos.retryProcessing(draftFail.data.id, {
      trimStartSeconds: 0,
      trimEndSeconds: 1,
      submitForReview: true,
    });
    expect(recovered.data.status).toBe('PENDING_REVIEW');
    expect(recovered.data.processingStatus).toBe('COMPLETED');
    expect(recovered.data.durationSeconds).toBe(1);

    // Worker recovery sweep handles stale PROCESSING jobs
    await VideoModel.updateOne(
      { _id: draftFail.data.id },
      {
        $set: {
          status: 'PROCESSING',
          processingStatus: 'PENDING',
          sourceStorageKey: recovered.data.storageKey,
        },
      },
    );
    const sweep = await videoProcessingService.recoverStaleAndPendingClips(5);
    expect(sweep.processed).toBe(1);
    expect(sweep.failed).toBe(0);
  });

  it('Notification preferences & scheduled DPDP anonymization preserve billing ledgers', async () => {
    const alice = await createUserClient('s8.alice@vyonex.com');
    const bob = await createUserClient('s8.bob@vyonex.com');

    const defaultPrefs = await alice.client.notifications.getPreferences();
    expect(defaultPrefs.data.socialInteractions).toBe(true);
    expect(defaultPrefs.data.billingAndSecurity).toBe(true);

    // Disable optional social interaction alerts
    const updatedPrefs = await alice.client.notifications.updatePreferences({
      socialInteractions: false,
      marketingEmails: true,
    });
    expect(updatedPrefs.data.socialInteractions).toBe(false);
    expect(updatedPrefs.data.marketingEmails).toBe(true);
    expect(updatedPrefs.data.billingAndSecurity).toBe(true);

    // Bob follows Alice -> NEW_FOLLOWER suppressed per user opt-out
    await bob.client.social.follow(alice.user.id);
    const notifCount = await NotificationModel.countDocuments({
      recipientId: alice.user.id,
      type: 'NEW_FOLLOWER',
    });
    expect(notifCount).toBe(0);

    // Create a statutory payment record before requesting DPDP deletion
    await SubscriptionPaymentModel.create({
      userId: alice.user.id,
      subscriptionId: new mongoose.Types.ObjectId(),
      internalPaymentRef: 'PAY-DPDP-RETAIN-1',
      amountPaise: 14900,
      currency: 'INR',
      paymentMethodCategory: 'UPI_AUTOPAY',
      status: 'CAPTURED',
    });

    await alice.client.users.deleteMyAccount('Closing test account');
    await UserModel.updateOne(
      { _id: alice.user.id },
      { $set: { deletionScheduledAt: new Date(Date.now() - 1000) } },
    );

    const anonymized = await privacyService.processDueAccountDeletions(10);
    expect(anonymized).toBe(1);

    const aliceDb = await UserModel.findById(alice.user.id).lean();
    expect(aliceDb?.fullName).toBe('Deleted VYONEX User');
    expect(aliceDb?.email).toContain('@anonymized.vyonex.local');
    expect(aliceDb?.privacyAnonymizedAt).toBeTruthy();

    // Tax/payment record MUST remain preserved for statutory compliance
    expect(await SubscriptionPaymentModel.countDocuments({ userId: alice.user.id })).toBe(1);
  });
});
