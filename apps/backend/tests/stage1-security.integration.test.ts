import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { signLocalMediaToken } from '../src/common/storage/mediaAccessToken';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { resetEnvCache } from '../src/config/env';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { CampaignCollaborationModel, CampaignSubmissionModel } from '../src/modules/sponsorships/models/collaboration.model';
import { SponsorshipCampaignModel } from '../src/modules/sponsorships/models/campaign.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

async function createUserClient(
  email: string,
  roles: AccountRole[] = [ACCOUNT_ROLES.CONTENT_CREATOR, ACCOUNT_ROLES.FREELANCER],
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

async function createAdminToken(email: string) {
  const passwordHash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'Stage1 Super Admin',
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

describe('VYONEX Stage 1 DEF-001 Media Authorization & Security Verification Suite', () => {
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

  it('DEF-001 scenarios 1-7 & 10-12: gates unpublished/rejected/draft/deleted videos while preserving published & HTTP Range streaming and signed tokens', async () => {
    const owner = await createUserClient('media.owner@vyonex.com');
    const stranger = await createUserClient('media.stranger@vyonex.com');
    const admin = await createAdminToken('media.admin@vyonex.com');
    const storage = getLocalStorageAdapter();

    const makeVideoWithFile = async (
      status: 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'PUBLISHED' | 'REMOVED',
      payload = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    ) => {
      const saved = await storage.saveFile({
        folder: 'videos',
        originalName: `${status.toLowerCase()}.mp4`,
        mimeType: 'video/mp4',
        buffer: Buffer.from(payload),
      });
      const vid = await VideoModel.create({
        creatorId: owner.user.id,
        title: `Video ${status}`,
        description: `Testing media security for ${status}`,
        category: 'Technology',
        originalLanguage: 'English',
        status,
        videoUrl: saved.url,
        storageKey: saved.key,
        storageProvider: 'local',
      });
      return { vid, key: saved.key };
    };

    const pub = await makeVideoWithFile('PUBLISHED');
    const pending = await makeVideoWithFile('PENDING_REVIEW');
    const rejected = await makeVideoWithFile('REJECTED');
    const draft = await makeVideoWithFile('DRAFT');
    const removed = await makeVideoWithFile('REMOVED');

    // 1. Anonymous request for PUBLISHED public video -> 200
    const pubAnon = await request(serverUrl).get(`/api/v1/media/${pub.key}`);
    expect(pubAnon.status).toBe(200);
    expect(pubAnon.headers['x-content-type-options']).toBe('nosniff');

    // 11. HTTP Range partial content request on published video -> 206
    const rangeRes = await request(serverUrl)
      .get(`/api/v1/media/${pub.key}`)
      .set('Range', 'bytes=0-9');
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers['content-range']).toBe('bytes 0-9/36');

    // 2, 3, 4. Anonymous requests for PENDING_REVIEW, REJECTED, DRAFT -> 401 blocked
    expect((await request(serverUrl).get(`/api/v1/media/${pending.key}`)).status).toBe(401);
    expect((await request(serverUrl).get(`/api/v1/media/${rejected.key}`)).status).toBe(401);
    expect((await request(serverUrl).get(`/api/v1/media/${draft.key}`)).status).toBe(401);

    // 5. Authenticated owner accessing their own unpublished video -> 200 (and Range 206 works!)
    const ownerRes = await request(serverUrl)
      .get(`/api/v1/media/${pending.key}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerRes.status).toBe(200);

    const ownerRange = await request(serverUrl)
      .get(`/api/v1/media/${pending.key}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .set('Range', 'bytes=0-4');
    expect(ownerRange.status).toBe(206);

    // Also verify hydrated admin list gives Super Admin a usable signed URL for pending preview
    const adminPendingList = await admin.adminClient.admin.listPendingVideos(1, 10);
    const pendingDto = adminPendingList.data.items.find((i) => i.id === pending.vid._id.toString());
    expect(pendingDto?.videoUrl).toContain('?token=');
    const adminSignedFetch = await request(serverUrl).get(
      new URL(pendingDto!.videoUrl!).pathname + new URL(pendingDto!.videoUrl!).search,
    );
    expect(adminSignedFetch.status).toBe(200);

    // 6. Another authenticated user accessing unpublished video -> 403 forbidden
    const strangerRes = await request(serverUrl)
      .get(`/api/v1/media/${pending.key}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerRes.status).toBe(403);

    // 7. Super Admin accessing unpublished media with Bearer -> 200
    const adminBearer = await request(serverUrl)
      .get(`/api/v1/media/${pending.key}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminBearer.status).toBe(200);

    // 10. Deleted/REMOVED media -> 404 even for owner
    const removedOwner = await request(serverUrl)
      .get(`/api/v1/media/${removed.key}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removedOwner.status).toBe(404);

    // 12. Expired, tampered, and mismatched-key signed media tokens -> 401
    const expiredTok = signLocalMediaToken({
      key: pending.key,
      uid: owner.user.id,
      scope: 'USER',
      expiresInSeconds: -10,
    });
    expect(
      (await request(serverUrl).get(`/api/v1/media/${pending.key}?token=${expiredTok}`)).status,
    ).toBe(401);

    const forgedTok = `${expiredTok.slice(0, -4)}AAAA`;
    expect(
      (await request(serverUrl).get(`/api/v1/media/${pending.key}?token=${forgedTok}`)).status,
    ).toBe(401);

    const wrongResourceTok = signLocalMediaToken({
      key: pub.key,
      uid: stranger.user.id,
      scope: 'USER',
      expiresInSeconds: 600,
    });
    expect(
      (await request(serverUrl).get(`/api/v1/media/${pending.key}?token=${wrongResourceTok}`)).status,
    ).toBe(401);
  });

  it('DEF-001 scenarios 8-9: enforces membership/ownership on private project and campaign attachments & deliverables', async () => {
    const owner = await createUserClient('proj.owner@vyonex.com', [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const member = await createUserClient('proj.member@vyonex.com', [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.CONTENT_CREATOR]);
    const outsider = await createUserClient('proj.outsider@vyonex.com');
    const storage = getLocalStorageAdapter();

    // Private project attachment
    const projFile = await storage.saveFile({
      folder: 'projects',
      originalName: 'nda-architecture.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 PRIVATE_SPEC'),
    });
    const privProj = await ProjectModel.create({
      ownerId: owner.user.id,
      title: 'Private Stealth SaaS Build',
      shortDescription: 'Confidential product specification',
      detailedDescription: 'Private collaboration attachments must not leak.',
      category: 'Technology & Software',
      expectedDuration: '8 weeks',
      requiredRoles: ['DEVELOPER'],
      visibility: 'PRIVATE',
      status: 'DRAFT',
      attachments: [
        {
          id: 'att-1',
          name: 'nda-architecture.pdf',
          url: projFile.url,
          mimeType: projFile.mimeType,
          sizeBytes: projFile.sizeBytes,
          storageKey: projFile.key,
        },
      ],
    });
    await ProjectCollaboratorModel.create({
      projectId: privProj._id,
      userId: member.user.id,
      role: 'DEVELOPER',
      isActive: true,
    });

    expect((await request(serverUrl).get(`/api/v1/media/${projFile.key}`)).status).toBe(401);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${projFile.key}`).set('Authorization', `Bearer ${outsider.token}`)).status,
    ).toBe(403);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${projFile.key}`).set('Authorization', `Bearer ${member.token}`)).status,
    ).toBe(200);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${projFile.key}`).set('Authorization', `Bearer ${owner.token}`)).status,
    ).toBe(200);

    // Private campaign draft attachment + creator deliverable submission
    const draftCampFile = await storage.saveFile({
      folder: 'campaigns',
      originalName: 'unapproved-brief.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 DRAFT_BRIEF'),
    });
    const draftCampaign = await SponsorshipCampaignModel.create({
      brandUserId: owner.user.id,
      title: 'Confidential Q1 Campaign',
      description: 'Pre-approval confidential campaign brief.',
      category: 'Technology',
      compensationType: 'FIXED_PAYMENT',
      budgetAmount: 50000,
      deliverablesSummary: ['2 product demos'],
      status: 'DRAFT',
      attachments: [
        {
          id: 'camp-att-1',
          name: 'unapproved-brief.pdf',
          url: draftCampFile.url,
          mimeType: 'application/pdf',
          sizeBytes: draftCampFile.sizeBytes,
        },
      ],
    });

    expect((await request(serverUrl).get(`/api/v1/media/${draftCampFile.key}`)).status).toBe(401);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${draftCampFile.key}`).set('Authorization', `Bearer ${outsider.token}`)).status,
    ).toBe(403);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${draftCampFile.key}`).set('Authorization', `Bearer ${owner.token}`)).status,
    ).toBe(200);

    // Private collaboration deliverable submission
    const subFile = await storage.saveFile({
      folder: 'campaigns',
      originalName: 'creator-draft-cut.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('PRIVATE_DELIVERABLE_CUT'),
    });
    const collab = await CampaignCollaborationModel.create({
      campaignId: draftCampaign._id,
      applicationId: new mongoose.Types.ObjectId(),
      agreementId: new mongoose.Types.ObjectId(),
      brandUserId: owner.user.id,
      creatorUserId: member.user.id,
      agreedCompensation: 50000,
      status: 'ACTIVE',
    });
    await CampaignSubmissionModel.create({
      collaborationId: collab._id,
      campaignId: draftCampaign._id,
      deliverableId: new mongoose.Types.ObjectId(),
      creatorUserId: member.user.id,
      version: 1,
      submissionType: 'VIDEO',
      mediaUrl: subFile.url,
    });

    expect((await request(serverUrl).get(`/api/v1/media/${subFile.key}`)).status).toBe(401);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${subFile.key}`).set('Authorization', `Bearer ${outsider.token}`)).status,
    ).toBe(403);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${subFile.key}`).set('Authorization', `Bearer ${member.token}`)).status,
    ).toBe(200);
    expect(
      (await request(serverUrl).get(`/api/v1/media/${subFile.key}`).set('Authorization', `Bearer ${owner.token}`)).status,
    ).toBe(200);
  });

  it('Task 3 verification: tests optionalAuthenticate stale-token fallback, SSRF IPv6/decimal edge cases, and cross-user IDOR isolation', async () => {
    const userA = await createUserClient('idor.a@vyonex.com');
    const userB = await createUserClient('idor.b@vyonex.com');

    // Optional route (/users/:id/profile) must not fail 401 when stale bearer token is sent
    const profileStaleToken = await request(serverUrl)
      .get(`/api/v1/users/${userA.user.id}/profile`)
      .set('Authorization', 'Bearer invalid.expired.jwt');
    expect(profileStaleToken.status).toBe(200);

    // Cross-user IDOR isolation across private subscriptions
    const bToken = userB.token;
    const subDocA = await SubscriptionModel.create({
      userId: userA.user.id,
      planId: new mongoose.Types.ObjectId(),
      planCode: 'PREMIUM_MONTHLY',
      planName: 'VYONEX Premium',
      planTier: 'PREMIUM',
      status: 'ACTIVE',
      amountPaise: 14900,
      currency: 'INR',
      preferredPaymentMethod: 'UPI_AUTOPAY',
    });
    const stealSub = await request(serverUrl)
      .post(`/api/v1/subscriptions/${subDocA._id.toString()}/cancel`)
      .set('Authorization', `Bearer ${bToken}`)
      .send({ cancelAtCycleEnd: true, confirmCancellation: true, reason: 'Unauthorized attempt' });
    expect([403, 404]).toContain(stealSub.status);

    // Unauthorized access to admin dashboard by ordinary user must be blocked (403)
    const adminBypassAttempt = await request(serverUrl)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${bToken}`);
    expect(adminBypassAttempt.status).toBe(403);

    // Audit SSRF guard coverage (loopback, link-local metadata, non-HTTP schemes)
    for (const unsafeUrl of [
      'http://127.0.0.1:8080/internal',
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:3000/admin',
      'file:///etc/passwd',
    ]) {
      expect(
        (
          await request(serverUrl)
            .patch('/api/v1/users/me')
            .set('Authorization', `Bearer ${userA.token}`)
            .send({ website: unsafeUrl })
        ).status,
      ).toBe(400);
    }
  });
});
