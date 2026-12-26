import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { generateTotpCode } from '../src/modules/auth/totp';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { chunkUploadService } from '../src/modules/videos/chunkUpload.service';
import { ChunkUploadSessionModel } from '../src/modules/videos/chunkUploadSession.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

function makeMinimalMp4Buffer(payloadSize = 256): Buffer {
  // Authentic ISO BMFF header ('ftyp' at byte offset 4 + 'isom' major brand)
  const buf = Buffer.alloc(payloadSize, 0x41);
  buf.writeUInt32BE(20, 0);
  buf.write('ftypisom', 4, 'ascii');
  return buf;
}

function makeMinimalPngBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('IHDR_TEST_IMAGE_PAYLOAD'),
  ]);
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

async function createAdminClient(email: string) {
  const passwordHash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'Stage7 Super Admin',
    email,
    passwordHash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isEmailVerified: true,
    isVerified: true,
  });
  const adminClient = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const login = await adminClient.admin.login({ email, password: 'AdminPass@123' });
  return { adminClient, adminId: admin._id.toString(), token: login.data.tokens.accessToken };
}

describe('VYONEX Stage 7 Hardening, Security, Compliance & Functional Suite', () => {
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

  afterEach(() => {
    delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
  });

  beforeEach(async () => {
    delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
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

  it('DEF-018: enforces magic-byte, extension, and ownership validation on profile and project uploads', async () => {
    process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';
    const owner = await createUserClient('s7.upload@vyonex.com');
    const stranger = await createUserClient('s7.stranger@vyonex.com');

    // Spoofed executable disguised as avatar.png -> blocked
    const spoofAvatar = await request(serverUrl)
      .post('/api/v1/profiles/me/media')
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('avatar', Buffer.from([0x4d, 0x5a, 0x90, 0x00]), {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    expect(spoofAvatar.status).toBe(400);

    // Random text disguised as image/jpeg -> blocked under strict magic bytes
    const textCover = await request(serverUrl)
      .post('/api/v1/profiles/me/media')
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('cover', Buffer.from('not-a-real-jpeg'), {
        filename: 'cover.jpg',
        contentType: 'image/jpeg',
      });
    expect(textCover.status).toBe(400);

    // Valid PNG magic bytes -> succeeds
    const okAvatar = await request(serverUrl)
      .post('/api/v1/profiles/me/media')
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('avatar', makeMinimalPngBuffer(), {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    expect(okAvatar.status).toBe(200);
    expect(okAvatar.body.data.avatarUrl).toContain('/api/v1/media/avatars/');

    // Project upload validation
    const proj = await owner.client.projects.create({
      title: 'Stage 7 Hardened SaaS Architecture',
      shortDescription: 'Production security hardening for enterprise deployment.',
      detailedDescription: 'Covers magic byte checks, TOTP replay defense, and media isolation.',
      category: 'Technology & Software',
      expectedDuration: '4 weeks',
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });

    // Non-member cannot upload attachment
    const outsiderUpload = await request(serverUrl)
      .post(`/api/v1/projects/${proj.data.id}/attachments`)
      .set('Authorization', `Bearer ${stranger.token}`)
      .attach('file', Buffer.from('%PDF-1.4 valid'), {
        filename: 'spec.pdf',
        contentType: 'application/pdf',
      });
    expect(outsiderUpload.status).toBe(403);

    // Spoofed SVG/HTML claiming .pdf extension -> blocked
    const spoofProj = await request(serverUrl)
      .post(`/api/v1/projects/${proj.data.id}/attachments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'spec.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofProj.status).toBe(400);

    // Valid PDF magic bytes -> succeeds
    const okProj = await request(serverUrl)
      .post(`/api/v1/projects/${proj.data.id}/attachments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', Buffer.from('%PDF-1.4 SECURE SPEC'), {
        filename: 'spec.pdf',
        contentType: 'application/pdf',
      });
    expect(okProj.status).toBe(201);
  });

  it('DEF-018: enforces persistent atomic TOTP step-replay prevention for Super Admin logins', async () => {
    const admin = await createAdminClient('s7.mfa@vyonex.com');
    const setup = await admin.adminClient.admin.setupMfa();
    expect(setup.data.secret.length).toBeGreaterThanOrEqual(16);

    const code = generateTotpCode(setup.data.secret, 0);
    await admin.adminClient.admin.enableMfa(code);

    // Reusing the onboarding code within the same TOTP step must fail atomically
    await expect(
      admin.adminClient.admin.login({
        email: 's7.mfa@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: code,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'MFA_CODE_REPLAYED' });

    // Simulate step advance to allow the next window and verify concurrent login race allows at most 1 win
    await UserModel.updateOne(
      { _id: admin.adminId },
      { $set: { adminMfaLastUsedStep: Math.floor(Date.now() / 30000) - 2 } },
    );

    const freshCode = generateTotpCode(setup.data.secret, 0);
    const raceResults = await Promise.allSettled([
      admin.adminClient.admin.login({
        email: 's7.mfa@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: freshCode,
      }),
      admin.adminClient.admin.login({
        email: 's7.mfa@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: freshCode,
      }),
    ]);

    const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
    const rejected = raceResults.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it('DEF-006: wires DPDP policies, consent, data export, deletion, and secret-free Admin operations health', async () => {
    const user = await createUserClient('s7.dpdp@vyonex.com');
    const admin = await createAdminClient('s7.ops@vyonex.com');

    const policies = await user.client.users.getPolicies();
    expect(policies.data.versions.privacyPolicy).toBeTruthy();

    const consent = await user.client.users.acceptConsent(policies.data.versions.privacyPolicy);
    expect(consent.data.privacyConsentVersion).toBe(policies.data.versions.privacyPolicy);

    const meAfterConsent = await user.client.users.getMyProfile();
    expect(meAfterConsent.data.privacyConsentVersion).toBe(policies.data.versions.privacyPolicy);

    const exported = await user.client.users.exportMyData();
    const exportedJson = JSON.stringify(exported.data);
    expect(exportedJson).toContain('s7.dpdp@vyonex.com');
    expect(exportedJson).not.toContain('passwordHash');
    expect(exportedJson).not.toContain('adminMfaSecretEncrypted');

    const ops = await admin.adminClient.admin.getOperationsHealth();
    expect(ops.data.database.status).toBe('connected');
    expect(['local', 's3']).toContain(ops.data.storage?.driver);
    const opsJson = JSON.stringify(ops.data);
    expect(opsJson).not.toContain('JWT_ACCESS_SECRET');
    expect(opsJson).not.toContain('mongodb+srv');
    expect(opsJson).not.toContain('RAZORPAY_KEY_SECRET');

    const del = await user.client.users.deleteMyAccount('Testing DPDP deletion');
    expect(del.data.requested).toBe(true);
    expect(del.data.deletionScheduledAt).toBeTruthy();
    // Subsequent authenticated request fails immediately because status became BLOCKED
    await expect(user.client.users.getMyProfile()).rejects.toMatchObject({ status: 403 });
  });

  it('DEF-010 & DEF-015 & DEF-017: enforces user blocking, paginated followers/following, and strict URL scheme validation', async () => {
    const alice = await createUserClient('s7.alice@vyonex.com');
    const bob = await createUserClient('s7.bob@vyonex.com');
    const charlie = await createUserClient('s7.charlie@vyonex.com');

    // Give Alice and Bob published videos
    const aliceVideo = await VideoModel.create({
      creatorId: alice.user.id,
      title: 'Alice B2B Growth Strategy',
      description: 'Published business growth presentation.',
      category: 'Startup Ideas',
      status: 'PUBLISHED',
      originalLanguage: 'English',
      publishedAt: new Date(),
    });

    // DEF-017: Reject unsafe social & website URL schemes and bracketed IPv6 loopback
    await expect(
      alice.client.profiles.updateMine({
        socialLinks: { linkedin: 'javascript:alert(1)' },
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      alice.client.profiles.updateMine({
        socialLinks: { website: 'http://[::1]:8080/internal' },
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      alice.client.profiles.updateMine({
        website: 'data:text/html,<script>alert(1)</script>',
      }),
    ).rejects.toMatchObject({ status: 400 });

    const validProf = await alice.client.profiles.updateMine({
      website: 'https://aliceventures.in',
      socialLinks: { linkedin: 'https://linkedin.com/in/aliceventures' },
    });
    expect(validProf.data.website).toBe('https://aliceventures.in');

    // Bob and Charlie follow Alice
    await bob.client.social.follow(alice.user.id);
    await charlie.client.social.follow(alice.user.id);

    const followersList = await alice.client.social.getFollowers(alice.user.id, 1, 10);
    expect(followersList.data.items.map((f) => f.userId).sort()).toEqual(
      [bob.user.id, charlie.user.id].sort(),
    );

    // Alice blocks Bob -> must sever follow, hide from followers list, block DM/comments/profile/enquiries
    const blockRes = await alice.client.social.block(bob.user.id, 'Unsolicited spam');
    expect(blockRes.data.blocked).toBe(true);

    const followersAfterBlock = await alice.client.social.getFollowers(alice.user.id, 1, 10);
    expect(followersAfterBlock.data.items.map((f) => f.userId)).toEqual([charlie.user.id]);

    const blockedMine = await alice.client.social.getBlockedUsers();
    expect(blockedMine.data.items).toHaveLength(1);
    expect(blockedMine.data.items[0]?.userId).toBe(bob.user.id);

    // Bob cannot follow, comment, DM, view Alice's profile, or submit enquiry
    await expect(bob.client.social.follow(alice.user.id)).rejects.toMatchObject({ status: 403 });
    await expect(
      bob.client.comments.create(aliceVideo._id.toString(), 'Spam comment'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      bob.client.messages.createOrGetDirectConversation(alice.user.id),
    ).rejects.toMatchObject({ status: 403 });
    await expect(bob.client.profiles.getByIdOrUsername(alice.user.id)).rejects.toMatchObject({
      status: 403,
    });

    // Ensure Alice still sees Bob's profile with isBlockedByMe: true so she can unblock
    const bobViewedByAlice = await alice.client.profiles.getByIdOrUsername(bob.user.id);
    expect(bobViewedByAlice.data.isBlockedByMe).toBe(true);

    // Alice's video disappears from Bob's feed & discovery
    const bobFeed = await bob.client.videos.getFeed({ tab: 'for_you' });
    expect(bobFeed.data.items.some((v) => v.creatorId === alice.user.id)).toBe(false);

    // Unblock restores profile access
    await alice.client.social.unblock(bob.user.id);
    const aliceViewedByBob = await bob.client.profiles.getByIdOrUsername(alice.user.id);
    expect(aliceViewedByBob.data.userId).toBe(alice.user.id);
  });

  it('DEF-011: supports secure chunked video upload, dedupe, checksum validation, magic-byte gating, trimming, and abandoned cleanup', async () => {
    process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';
    const creator = await createUserClient('s7.chunker@vyonex.com');
    const intruder = await createUserClient('s7.intruder@vyonex.com');

    // Grant active subscription so any future checks pass cleanly
    await SubscriptionModel.updateOne(
      { userId: creator.user.id },
      { $set: { status: 'ACTIVE' } },
    ).catch(() => {});

    const draft = await creator.client.videos.createDraft({
      title: 'Chunked B2B Pitch Video',
      description: 'Multi-part uploaded corporate pitch with trim points.',
      category: 'Startup Ideas',
      durationSeconds: 60,
    });

    const fullMp4 = makeMinimalMp4Buffer(120);
    const init = await creator.client.videos.initChunkUpload(draft.data.id, {
      originalName: 'pitch.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: fullMp4.length,
      chunkSizeBytes: 64,
    });
    expect(init.data.totalChunks).toBe(2);

    const chunk0 = fullMp4.subarray(0, 64);
    const chunk1 = fullMp4.subarray(64);
    const sha0 = crypto.createHash('sha256').update(chunk0).digest('hex');

    // Intruder cannot upload to creator's session
    const intruderRes = await request(serverUrl)
      .put(`/api/v1/videos/upload-chunks/${init.data.sessionId}/part?chunkIndex=0`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .attach('chunk', chunk0, 'part-0.bin');
    expect(intruderRes.status).toBe(403);

    // Wrong checksum rejected
    const badShaRes = await request(serverUrl)
      .put(`/api/v1/videos/upload-chunks/${init.data.sessionId}/part?chunkIndex=0&sha256=deadbeef`)
      .set('Authorization', `Bearer ${creator.token}`)
      .attach('chunk', chunk0, 'part-0.bin');
    expect(badShaRes.status).toBe(400);

    // Upload chunk 0 via multipart
    const fd0 = new FormData();
    fd0.append('chunk', new Blob([new Uint8Array(chunk0)]), 'part-0.bin');
    const part0 = await creator.client.videos.uploadChunkPart(init.data.sessionId, 0, fd0, sha0);
    expect(part0.data.duplicate).toBe(false);
    expect(part0.data.receivedChunks).toBe(1);

    // Duplicate retry of chunk 0 succeeds idempotently with duplicate: true
    const fd0Retry = new FormData();
    fd0Retry.append('chunk', new Blob([new Uint8Array(chunk0)]), 'part-0.bin');
    const part0Dup = await creator.client.videos.uploadChunkPart(
      init.data.sessionId,
      0,
      fd0Retry,
      sha0,
    );
    expect(part0Dup.data.duplicate).toBe(true);
    expect(part0Dup.data.receivedChunks).toBe(1);

    // Attempting completion before chunk 1 arrives fails
    await expect(
      creator.client.videos.completeChunkUpload(init.data.sessionId),
    ).rejects.toMatchObject({ status: 400 });

    // Upload chunk 1
    const fd1 = new FormData();
    fd1.append('chunk', new Blob([new Uint8Array(chunk1)]), 'part-1.bin');
    const part1 = await creator.client.videos.uploadChunkPart(init.data.sessionId, 1, fd1);
    expect(part1.data.receivedChunks).toBe(2);
    expect(part1.data.uploadedBytes).toBe(fullMp4.length);

    // Invalid trim range rejected without discarding valid session
    await expect(
      creator.client.videos.completeChunkUpload(init.data.sessionId, {
        trimStartSeconds: 30,
        trimEndSeconds: 10,
      }),
    ).rejects.toMatchObject({ status: 400 });

    // Complete with valid trim bounds
    const completed = await creator.client.videos.completeChunkUpload(init.data.sessionId, {
      submitForReview: true,
      trimStartSeconds: 2,
      trimEndSeconds: 45,
    });
    expect(completed.data.status).toBe('PENDING_REVIEW');
    expect(completed.data.fileSizeBytes).toBe(fullMp4.length);
    expect(completed.data.trimStartSeconds).toBe(2);
    expect(completed.data.trimEndSeconds).toBe(45);

    // Verify abandoned chunk session cleanup sweep works
    const abandonedDraft = await creator.client.videos.createDraft({
      title: 'Abandoned Video Upload',
      description: 'Should be cleaned when chunk session expires.',
      category: 'Technology',
    });
    const staleInit = await creator.client.videos.initChunkUpload(abandonedDraft.data.id, {
      originalName: 'stale.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: 64,
      chunkSizeBytes: 64,
    });
    await ChunkUploadSessionModel.updateOne(
      { sessionId: staleInit.data.sessionId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const cleaned = await chunkUploadService.cleanupExpiredSessions();
    expect(cleaned).toBe(1);

    // Spoofed final bytes via chunks must be rejected during completion
    const spoofDraft = await creator.client.videos.createDraft({
      title: 'Spoofed Binary Video',
      description: 'Fake MP4 header must fail final magic byte verification.',
      category: 'Technology',
    });
    const spoofInit = await creator.client.videos.initChunkUpload(spoofDraft.data.id, {
      originalName: 'fake.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: 32,
      chunkSizeBytes: 32,
    });
    const spoofFd = new FormData();
    spoofFd.append('chunk', new Blob([Buffer.alloc(32, 0x58)]), 'part-0.bin');
    await creator.client.videos.uploadChunkPart(spoofInit.data.sessionId, 0, spoofFd);
    await expect(
      creator.client.videos.completeChunkUpload(spoofInit.data.sessionId),
    ).rejects.toMatchObject({ status: 400 });
  });
});
