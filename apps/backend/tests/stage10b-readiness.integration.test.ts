import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { acquireDistributedLease, WorkerHeartbeatModel, WorkerLeaseModel } from '../src/common/workers/workerCoordinator';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
const PREV_ADMIN_MFA_REQUIRED = process.env.ADMIN_MFA_REQUIRED;

describe('VYONEX Stage 10B: Super Admin Mandatory MFA & Lease-Guarded Maintenance Tests (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    process.env.ADMIN_MFA_REQUIRED = 'true';
    resetEnvCache();

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  async function cleanupSynthetic(): Promise<void> {
    await UserModel.deleteMany({ email: 'stage10b.admin@vyonex.com' });
    await WorkerLeaseModel.deleteMany({ ownerInstanceId: 'sibling-worker-node' });
    await AdminAuditLogModel.deleteMany({ actorEmail: 'stage10b.admin@vyonex.com' });
  }

  afterAll(async () => {
    await cleanupSynthetic();
    if (PREV_ADMIN_MFA_REQUIRED === undefined) {
      delete process.env.ADMIN_MFA_REQUIRED;
    } else {
      process.env.ADMIN_MFA_REQUIRED = PREV_ADMIN_MFA_REQUIRED;
    }
    resetEnvCache();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    await cleanupSynthetic();
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
    await ensureDefaultRewardEcosystem();
  });

  it('enforces ADMIN_MFA_REQUIRED on dashboard while permitting MFA setup/enable, blocks disable, and runs lease-guarded maintenance', async () => {
    const passwordHash = await bcrypt.hash('Stage10BAdmin@9876', 10);
    await UserModel.create({
      fullName: 'Stage 10B Bootstrapped Admin',
      email: 'stage10b.admin@vyonex.com',
      passwordHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const loginRes = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'stage10b.admin@vyonex.com', password: 'Stage10BAdmin@9876' });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.data.tokens.accessToken as string;

    // 1. Before MFA enrollment, protected admin routes must reject with 403 MFA_ENROLLMENT_REQUIRED
    const blockedDash = await request(serverUrl)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blockedDash.status).toBe(403);
    expect(blockedDash.body.code).toBe('MFA_ENROLLMENT_REQUIRED');

    // 2. Onboarding MFA routes remain reachable so bootstrap admin can enroll immediately
    const setupRes = await request(serverUrl)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;
    const totpCode = generateTotpCode(secret, 0);

    const enableRes = await request(serverUrl)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: totpCode });
    expect(enableRes.status).toBe(200);

    // 3. Disabling MFA is blocked when ADMIN_MFA_REQUIRED=true
    const disableRes = await request(serverUrl)
      .post('/api/v1/admin/auth/mfa/disable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: generateTotpCode(secret, 1) });
    expect(disableRes.status).toBe(403);
    expect(disableRes.body.code).toBe('MFA_MANDATORY');

    // 4. Protected dashboard + lease-guarded maintenance sweep now succeed and record audit/heartbeats
    const dashRes = await request(serverUrl)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashRes.status).toBe(200);

    // Simulate competing lease already held by a sibling worker instance -> rewardSweepRan must be false
    await acquireDistributedLease('reward_expiry_sweep', 60_000, 'sibling-worker-node');
    const maintRes = await request(serverUrl)
      .post('/api/v1/admin/operations/run-maintenance')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(maintRes.status).toBe(200);
    expect(maintRes.body.data.rewardSweepRan).toBe(false);
    expect(maintRes.body.data.mediaSweepRan).toBe(true);
    expect(maintRes.body.data.leadReminderSweepRan).toBe(true);

    const heartbeats = await WorkerHeartbeatModel.countDocuments();
    expect(heartbeats).toBeGreaterThanOrEqual(2);
    const auditLogged = await AdminAuditLogModel.findOne({
      action: 'ADMIN_OPERATIONS_MAINTENANCE_RUN',
    });
    expect(auditLogged).toBeTruthy();
  });
});
