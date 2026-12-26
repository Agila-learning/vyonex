import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import {
  acquireDistributedLease,
  recordWorkerHeartbeat,
  releaseDistributedLease,
  runMediaCleanupSweep,
} from '../src/common/workers/workerCoordinator';
import { getEnv, resetEnvCache } from '../src/config/env';
import { redactSensitiveData } from '../src/config/logger';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { rewardReconciliationService } from '../src/modules/rewards/services/rewardReconciliation.service';
import { rewardPointsService } from '../src/modules/rewards/services/rewardPoints.service';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { roleService } from '../src/modules/roles/role.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

describe('VYONEX Phase 7 Production Hardening, Security, Workers & Compliance Tests', () => {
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

  it('exposes health, readiness, strict production env validation, PII log redaction, and security headers', async () => {
    const healthRes = await request(serverUrl).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.status).toBe('ok');
    expect(healthRes.headers['x-request-id']).toBeTruthy();
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');

    const readyRes = await request(serverUrl).get('/api/v1/readyz');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.ready).toBe(true);

    // Log redaction hides secrets and keeps non-secret fields intact
    const redacted = redactSensitiveData({
      email: 'safe@vyonex.com',
      password: 'MySecretPassword',
      jwtAccessSecret: 'ok',
      refreshToken: 'abc123token',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.long.secret',
    }) as Record<string, unknown>;
    expect(redacted.email).toBe('safe@vyonex.com');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.refreshToken).toBe('[REDACTED]');
    expect(redacted.authorization).toBe('[REDACTED]');

    // Verify strict production env check rejects unsafe placeholder secrets/local DB
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      resetEnvCache();
      expect(() => getEnv()).toThrow(/Strict production environment validation failed/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      resetEnvCache();
    }
  });

  it('blocks self-follow, SSRF internal URLs, NoSQL operator keys, and executable file uploads', async () => {
    const client = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
      timeoutMs: 30000,
    });
    const reg = await client.auth.register({
      fullName: 'Hardening Tester',
      email: 'hardening.sec@vyonex.com',
      password: 'Password@123',
      roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
    });

    // Self-follow protection
    await expect(client.social.follow(reg.data.user.id)).rejects.toMatchObject({ status: 400 });

    // SSRF protection on profile website
    const accessToken = reg.data.tokens.accessToken;
    const ssrfRes = await request(serverUrl)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ website: 'http://169.254.169.254/latest/meta-data/' });
    expect(ssrfRes.status).toBe(400);
    expect(ssrfRes.body.code).toBe('SSRF_BLOCKED');

    // NoSQL $-operator sanitization strips malicious keys cleanly before validation/query
    const nosqlRes = await request(serverUrl)
      .post('/api/v1/auth/login')
      .send({
        email: 'hardening.sec@vyonex.com',
        password: 'Password@123',
        $where: 'sleep(5000)',
      });
    expect(nosqlRes.status).toBe(200);

    // Executable header MZ upload disguised as video/mp4 must be blocked
    const draft = await client.videos.createDraft({
      title: 'Malicious Header Upload Test',
      description: 'Verifies PE MZ headers cannot spoof MP4 uploads.',
      category: 'Technology',
      hashtags: ['sec'],
      originalLanguage: 'English',
    });
    const fakeExe = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.from('FAKE_EXE')]);
    const uploadRes = await request(serverUrl)
      .post(`/api/v1/videos/${draft.data.id}/upload`)
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('video', fakeExe, { filename: 'trojan.mp4', contentType: 'video/mp4' });
    expect(uploadRes.status).toBe(400);
    expect(uploadRes.body.code).toBe('MALICIOUS_FILE_BLOCKED');
  });

  it('enforces Super Admin TOTP MFA enrollment, login challenge, operations telemetry, and distributed worker leases', async () => {
    const passwordHash = await bcrypt.hash('AdminPass@123', 10);
    await UserModel.create({
      fullName: 'VYONEX Super Admin',
      email: 'mfa.admin@vyonex.com',
      passwordHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isEmailVerified: true,
      isVerified: true,
    });

    const firstLogin = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'mfa.admin@vyonex.com', password: 'AdminPass@123' });
    expect(firstLogin.status).toBe(200);
    const adminToken = firstLogin.body.data.tokens.accessToken as string;

    // Setup MFA -> verify TOTP code to enable -> subsequent login requires TOTP
    const setupRes = await request(serverUrl)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;
    const totp = generateTotpCode(secret);

    const enableRes = await request(serverUrl)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: totp });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.data.enabled).toBe(true);

    // Login without MFA code must be rejected cleanly
    const missingCodeLogin = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'mfa.admin@vyonex.com', password: 'AdminPass@123' });
    expect(missingCodeLogin.status).toBe(401);
    expect(missingCodeLogin.body.code).toBe('ADMIN_MFA_REQUIRED');

    // Reusing the onboarding step code immediately at login must fail replay prevention
    const replayLogin = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({
        email: 'mfa.admin@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: totp,
      });
    expect(replayLogin.status).toBe(401);
    expect(replayLogin.body.code).toBe('MFA_CODE_REPLAYED');

    // Login with next valid TOTP step succeeds
    const validMfaLogin = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({
        email: 'mfa.admin@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: generateTotpCode(secret, 1),
      });
    expect(validMfaLogin.status).toBe(200);

    // Distributed lease lock blocks competing instance & records heartbeat for admin ops health
    const leaseA = await acquireDistributedLease('test_housekeeping', 60_000, 'instance-a');
    const leaseB = await acquireDistributedLease('test_housekeeping', 60_000, 'instance-b');
    expect(leaseA).toBe(true);
    expect(leaseB).toBe(false);
    await releaseDistributedLease('test_housekeeping', 'instance-a');
    const leaseBAfter = await acquireDistributedLease('test_housekeeping', 60_000, 'instance-b');
    expect(leaseBAfter).toBe(true);

    await recordWorkerHeartbeat({
      workerKey: 'translation_worker',
      status: 'RUNNING',
      incrementProcessed: 2,
    });
    await VideoModel.create({
      creatorId: firstLogin.body.data.user.id,
      title: 'Old Abandoned Draft Video',
      description: 'Draft created 20 days ago without media upload',
      category: 'Startup Ideas',
      originalLanguage: 'English',
      status: 'DRAFT',
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000),
    });
    const cleanup = await runMediaCleanupSweep();
    expect(cleanup.staleDraftsArchived).toBeGreaterThanOrEqual(1);

    const opsHealth = await request(serverUrl)
      .get('/api/v1/admin/operations/health')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(opsHealth.status).toBe(200);
    expect(opsHealth.body.data.workers.length).toBeGreaterThanOrEqual(1);
    expect(opsHealth.body.data.database.status).toBe('connected');
  });

  it('supports DPDP privacy policies, consent, data export, deletion revocation, and detects rewards ledger discrepancy', async () => {
    const client = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
      timeoutMs: 30000,
    });
    const reg = await client.auth.register({
      fullName: 'Privacy User',
      email: 'privacy.dpdp@vyonex.com',
      password: 'Password@123',
      roles: [ACCOUNT_ROLES.FREELANCER],
    });
    const token = reg.data.tokens.accessToken;

    // Policy & consent tracking
    const pol = await request(serverUrl).get('/api/v1/users/policies');
    expect(pol.status).toBe(200);
    expect(pol.body.data.versions.privacyPolicy).toBeTruthy();

    const consent = await request(serverUrl)
      .post('/api/v1/users/me/consent')
      .set('Authorization', `Bearer ${token}`)
      .send({ version: pol.body.data.versions.privacyPolicy });
    expect(consent.status).toBe(200);
    expect(consent.body.data.privacyConsentVersion).toBe(pol.body.data.versions.privacyPolicy);

    // Reward activity + reconcile cleanly
    await rewardPointsService.awardActivityPoints({
      userId: reg.data.user.id,
      activitySource: 'EVENT_ATTENDED',
      entityType: 'EVENT',
      entityId: new mongoose.Types.ObjectId().toString(),
      claimKey: `evt-dpdp:${reg.data.user.id}`,
      description: 'Event participation before export',
    });

    const passwordHash = await bcrypt.hash('AdminPass@123', 10);
    await UserModel.create({
      fullName: 'Reconcile Admin',
      email: 'rec.admin@vyonex.com',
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
    });
    const adminLogin = await adminClient.admin.login({ email: 'rec.admin@vyonex.com', password: 'AdminPass@123' });
    const adminToken = adminLogin.data.tokens.accessToken;

    const cleanRec = await request(serverUrl)
      .get('/api/v1/admin/rewards/reconcile')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cleanRec.status).toBe(200);
    expect(cleanRec.body.data.reconciledCleanly).toBe(true);
    expect(cleanRec.body.data.discrepanciesFound).toBe(0);

    // Simulate unlogged wallet drift -> reconciliation must detect without silent mutation
    await RewardWalletModel.updateOne(
      { userId: reg.data.user.id },
      { $inc: { availablePoints: 999 } },
    );
    const dirtyRec = await rewardReconciliationService.reconcileAllWallets(100);
    expect(dirtyRec.reconciledCleanly).toBe(false);
    expect(dirtyRec.discrepanciesFound).toBe(1);
    expect(dirtyRec.discrepancies[0].delta).toBe(999);

    // Personal data export
    const exportRes = await request(serverUrl)
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${token}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.account.email).toBe('privacy.dpdp@vyonex.com');
    expect(exportRes.body.data.rewards.transactions.length).toBeGreaterThanOrEqual(1);

    // Account deletion revokes refresh tokens & anonymizes public fields while keeping ledger
    const delRes = await request(serverUrl)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Testing DPDP erasure flow' });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.requested).toBe(true);

    const activeTokens = await RefreshTokenModel.countDocuments({
      userId: reg.data.user.id,
      revokedAt: { $exists: false },
    });
    expect(activeTokens).toBe(0);

    const auditLogs = await AdminAuditLogModel.countDocuments({
      action: 'ADMIN_REWARDS_LEDGER_RECONCILED',
    });
    expect(auditLogs).toBe(1);
  });

  it('measures concurrent API health and paginated video feed performance against Atlas', async () => {
    const startWall = performance.now();
    const healthDurations: number[] = [];
    const feedDurations: number[] = [];

    const healthBatch = await Promise.all(
      Array.from({ length: 25 }, async () => {
        const t0 = performance.now();
        const r = await request(serverUrl).get('/api/v1/health');
        healthDurations.push(performance.now() - t0);
        return r.status;
      }),
    );

    const feedBatch = await Promise.all(
      Array.from({ length: 15 }, async () => {
        const t0 = performance.now();
        const r = await request(serverUrl).get('/api/v1/videos/feed?tab=for_you&limit=10');
        feedDurations.push(performance.now() - t0);
        return r.status;
      }),
    );

    const totalMs = Math.max(1, performance.now() - startWall);
    healthDurations.sort((a, b) => a - b);
    feedDurations.sort((a, b) => a - b);

    const percentile = (arr: number[], p: number) =>
      Math.round(arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] ?? 0);

    console.info('PHASE7_BENCHMARK_METRICS', JSON.stringify({
      healthRequests: healthBatch.length,
      healthFailures: healthBatch.filter((s) => s !== 200).length,
      healthP50Ms: percentile(healthDurations, 0.5),
      healthP95Ms: percentile(healthDurations, 0.95),
      feedRequests: feedBatch.length,
      feedFailures: feedBatch.filter((s) => s !== 200).length,
      feedP50Ms: percentile(feedDurations, 0.5),
      feedP95Ms: percentile(feedDurations, 0.95),
      totalDurationMs: Math.round(totalMs),
      heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    }));

    expect(healthBatch.every((s) => s === 200)).toBe(true);
    expect(feedBatch.every((s) => s === 200)).toBe(true);
  });
});
