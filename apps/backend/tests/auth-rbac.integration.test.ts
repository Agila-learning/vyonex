import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient, VyonexApiError } from '@vyonex/api-client';
import { ACCOUNT_ROLES, PERMISSIONS } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';

describe('VYONEX Backend Phase 1 Integration Tests (MongoDB Atlas)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        }
        resolve();
      });
    });
  });

  async function cleanupSyntheticRecords(): Promise<void> {
    await UserModel.deleteMany({});
    await RefreshTokenModel.deleteMany({});
    await AdminAuditLogModel.deleteMany({});
    await NotificationModel.deleteMany({});
    await RewardWalletModel.deleteMany({});
  }

  afterAll(async () => {
    await cleanupSyntheticRecords();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    await cleanupSyntheticRecords();
  });

  it('returns healthy status with database connected and no secrets', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database.status).toBe('connected');
    expect(JSON.stringify(res.body)).not.toContain('JWT_ACCESS_SECRET');
  });

  it('registers, logs in, rejects invalid credentials, refreshes tokens with rotation, and logs out', async () => {
    const app = createApp();

    const registerRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Aarav Mehta',
        email: 'aarav@vyonex.io',
        password: 'Password123',
        preferredLanguage: 'English',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
      });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.data.user.email).toBe('aarav@vyonex.io');
    expect(registerRes.body.data.user.roles).toEqual([
      ACCOUNT_ROLES.FREELANCER,
      ACCOUNT_ROLES.PROJECT_OWNER,
    ]);

    const dupRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Aarav Duplicate',
        email: 'aarav@vyonex.io',
        password: 'Password123',
      });
    expect(dupRes.status).toBe(409);

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'aarav@vyonex.io', password: 'WrongPassword1' });
    expect(badLogin.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'aarav@vyonex.io', password: 'Password123' });
    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data.tokens;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    const rotatedRefreshToken = refreshRes.body.data.refreshToken;
    expect(rotatedRefreshToken).not.toBe(refreshToken);

    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.code).toBe('TOKEN_REUSE_DETECTED');

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken: rotatedRefreshToken });
    expect(logoutRes.status).toBe(200);
  });

  it('enforces multi-role switching and blocks SUPER_ADMIN self-assignment', async () => {
    const app = createApp();

    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Priya Sharma',
        email: 'priya@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.INFLUENCER],
      });
    const token = reg.body.data.tokens.accessToken;

    const switchRes = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${token}`)
      .send({ activeRole: ACCOUNT_ROLES.INFLUENCER });
    expect(switchRes.status).toBe(200);
    expect(switchRes.body.data.activeRole).toBe(ACCOUNT_ROLES.INFLUENCER);

    const escalateRes = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${token}`)
      .send({ roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.SUPER_ADMIN] });
    expect(escalateRes.status).toBe(400);

    const regAdminRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Fake Admin',
        email: 'fake@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      });
    expect(regAdminRes.status).toBe(400);
  });

  it('separates Super Admin authentication, protects admin endpoints, and records audit logs', async () => {
    const app = createApp();

    const normalReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Normal Founder',
        email: 'founder@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.COMPANY_OWNER],
      });
    const normalToken = normalReg.body.data.tokens.accessToken;

    const normalAdminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'founder@vyonex.io', password: 'Password123' });
    expect(normalAdminLogin.status).toBe(403);

    const deniedDashboard = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${normalToken}`);
    expect(deniedDashboard.status).toBe(403);

    const adminPassHash = await bcrypt.hash('AdminPass123!', 10);
    await UserModel.create({
      fullName: 'Platform Admin',
      email: 'superadmin@vyonex.io',
      passwordHash: adminPassHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const userScopeLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'superadmin@vyonex.io', password: 'AdminPass123!' });
    expect(userScopeLogin.status).toBe(200);
    const userScopeDashboard = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${userScopeLogin.body.data.tokens.accessToken}`);
    expect(userScopeDashboard.status).toBe(403);

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@vyonex.io', password: 'AdminPass123!' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.scope).toBe('ADMIN');
    const bootstrapAdminToken = adminLogin.body.data.tokens.accessToken as string;

    if (getEnv().ADMIN_MFA_REQUIRED) {
      const mfaBlockedDashboard = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${bootstrapAdminToken}`);
      expect(mfaBlockedDashboard.status).toBe(403);
      expect(mfaBlockedDashboard.body.code).toBe('MFA_ENROLLMENT_REQUIRED');
    }

    const mfaSetupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootstrapAdminToken}`);
    expect(mfaSetupRes.status).toBe(200);
    const mfaSecret = mfaSetupRes.body.data.secret as string;
    expect(typeof mfaSecret).toBe('string');

    const mfaEnableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootstrapAdminToken}`)
      .send({ code: generateTotpCode(mfaSecret, 0) });
    expect(mfaEnableRes.status).toBe(200);
    expect(mfaEnableRes.body.data.enabled).toBe(true);

    const mfaVerifiedLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        email: 'superadmin@vyonex.io',
        password: 'AdminPass123!',
        mfaCode: generateTotpCode(mfaSecret, 1),
      });
    expect(mfaVerifiedLogin.status).toBe(200);
    expect(mfaVerifiedLogin.body.data.scope).toBe('ADMIN');
    const adminToken = mfaVerifiedLogin.body.data.tokens.accessToken as string;

    const dashboardRes = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashboardRes.status).toBe(200);
    expect(dashboardRes.body.data.users.total).toBe(2);

    const targetUserId = normalReg.body.data.user.id;
    const verifyRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isVerified: true, reason: 'KYC verified' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.isVerified).toBe(true);

    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.items.length).toBeGreaterThanOrEqual(2);
  });

  it('connects cleanly through @vyonex/api-client including auth, profile update, and role switch', async () => {
    const client = new VyonexApiClient({
      baseUrl: serverUrl,
      tokenStorage: new MemoryTokenStorage(),
    });

    const health = await client.health.check();
    expect(health.data.status).toBe('ok');

    const reg = await client.auth.register({
      fullName: 'Vikram Rao',
      email: 'vikram@vyonex.io',
      password: 'Password123',
      roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.SPONSOR],
    });
    expect(reg.data.user.fullName).toBe('Vikram Rao');

    const updated = await client.users.updateMyProfile({
      businessName: 'Rao Ventures',
      location: { city: 'Bengaluru', state: 'Karnataka', country: 'India' },
      skills: ['TypeScript', 'Product Strategy'],
      onboardingCompleted: true,
    });
    expect(updated.data.businessName).toBe('Rao Ventures');
    expect(updated.data.onboardingCompleted).toBe(true);

    const switched = await client.roles.switchActiveRole(ACCOUNT_ROLES.SPONSOR);
    expect(switched.data.activeRole).toBe(ACCOUNT_ROLES.SPONSOR);

    await expect(client.admin.getDashboard()).rejects.toBeInstanceOf(VyonexApiError);

    await client.auth.logoutAll();
    expect(await client.getTokens()).toBeNull();
  });

  it('enforces TC2-11 Super Admin self-modification protection across user, deletion, privilege, and role endpoints', async () => {
    const app = createApp();

    const otherReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Other Target User',
        email: 'target-user@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(otherReg.status).toBe(201);
    const otherUserId = otherReg.body.data.user.id as string;

    const adminPassHash = await bcrypt.hash('Tc211AdminPass!99', 10);
    const adminUser = await UserModel.create({
      fullName: 'TC2-11 Platform Admin',
      email: 'tc211.admin@vyonex.io',
      passwordHash: adminPassHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });
    const selfId = adminUser._id.toString();
    const upperSelfId = selfId.toUpperCase();

    const bootstrapLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'tc211.admin@vyonex.io', password: 'Tc211AdminPass!99' });
    expect(bootstrapLogin.status).toBe(200);
    const bootstrapToken = bootstrapLogin.body.data.tokens.accessToken as string;

    const setupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootstrapToken}`);
    expect(setupRes.status).toBe(200);
    const mfaSecret = setupRes.body.data.secret as string;

    const enableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootstrapToken}`)
      .send({ code: generateTotpCode(mfaSecret, 0) });
    expect(enableRes.status).toBe(200);

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        email: 'tc211.admin@vyonex.io',
        password: 'Tc211AdminPass!99',
        mfaCode: generateTotpCode(mfaSecret, 1),
      });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.tokens.accessToken as string;

    // 1. Block self status deactivation/suspension/pending and self role removal (lowercase and uppercase ObjectId)
    for (const targetId of [selfId, upperSelfId]) {
      for (const status of ['SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION'] as const) {
        const statusRes = await request(app)
          .patch(`/api/v1/admin/users/${targetId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status, reason: 'TC2-11 self status test' });
        expect(statusRes.status).toBe(400);
        expect(statusRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');
      }

      const roleRemovalRes = await request(app)
        .patch(`/api/v1/admin/users/${targetId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ roles: [ACCOUNT_ROLES.COMPANY_OWNER], reason: 'TC2-11 self role removal test' });
      expect(roleRemovalRes.status).toBe(400);
      expect(roleRemovalRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');
    }

    // 2. Block SUPER_ADMIN self-deletion via POST /api/v1/users/me/delete-account (both admin & user scope tokens)
    const selfDeleteAdminRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'TC2-11 self-delete attempt' });
    expect(selfDeleteAdminRes.status).toBe(400);
    expect(selfDeleteAdminRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');

    const userScopeLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'tc211.admin@vyonex.io', password: 'Tc211AdminPass!99' });
    expect(userScopeLogin.status).toBe(200);
    const selfDeleteUserRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${userScopeLogin.body.data.tokens.accessToken}`)
      .send({ reason: 'TC2-11 user-scope self-delete attempt' });
    expect(selfDeleteUserRes.status).toBe(400);
    expect(selfDeleteUserRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');

    const persistedAdmin = await UserModel.findById(selfId).lean();
    expect(persistedAdmin?.status).toBe('ACTIVE');
    expect(persistedAdmin?.roles).toContain(ACCOUNT_ROLES.SUPER_ADMIN);
    expect(persistedAdmin?.deletionRequestedAt).toBeUndefined();
    const activeTokenCount = await RefreshTokenModel.countDocuments({
      userId: adminUser._id,
      revokedAt: { $exists: false },
    });
    expect(activeTokenCount).toBeGreaterThanOrEqual(1);

    // 3. Block self-targeted feature-privilege suspension across all 5 endpoints while preserving other-user moderation
    const privilegeRoutes = [
      (id: string) => `/api/v1/admin/users/${id}/project-privileges`,
      (id: string) => `/api/v1/admin/users/${id}/messaging-privileges`,
      (id: string) => `/api/v1/admin/users/${id}/campaign-privileges`,
      (id: string) => `/api/v1/admin/users/${id}/translation-privileges`,
      (id: string) => `/api/v1/admin/rewards/users/${id}/suspend`,
    ];

    for (const buildRoute of privilegeRoutes) {
      for (const targetId of [selfId, upperSelfId]) {
        const selfPrivRes = await request(app)
          .patch(buildRoute(targetId))
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ suspended: true, reason: 'TC2-11 self privilege check' });
        expect(selfPrivRes.status).toBe(400);
        expect(selfPrivRes.body.code).toBe('SELF_MODIFICATION_BLOCKED');
      }

      const otherPrivRes = await request(app)
        .patch(buildRoute(otherUserId))
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ suspended: true, reason: 'Legitimate user moderation check' });
      expect(otherPrivRes.status).toBe(200);
    }

    // 4. Reject modifying SUPER_ADMIN role permissions via the standard role-permissions endpoint
    const permEditRes = await request(app)
      .patch(`/api/v1/admin/roles/${ACCOUNT_ROLES.SUPER_ADMIN}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissions: [PERMISSIONS.USER_READ_SELF] });
    expect(permEditRes.status).toBe(403);
    expect(permEditRes.body.code).toBe('SUPER_ADMIN_ROLE_PROTECTED');

    const superAdminRoleDoc = await RoleModel.findOne({ key: ACCOUNT_ROLES.SUPER_ADMIN }).lean();
    expect(superAdminRoleDoc?.permissions).toContain(PERMISSIONS.ADMIN_ROLE_MANAGE);
    expect(superAdminRoleDoc?.permissions).toContain(PERMISSIONS.ADMIN_USER_UPDATE);
  });

  it('enforces TC2-12 User Update Validation, empty payload rejection, escalation blocks, and audit logging', async () => {
    const app = createApp();

    const targetReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Neha Verma',
        email: 'neha.tc212@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
      });
    expect(targetReg.status).toBe(201);
    const targetUserId = targetReg.body.data.user.id as string;
    const targetUserToken = targetReg.body.data.tokens.accessToken as string;
    const targetRefreshToken = targetReg.body.data.tokens.refreshToken as string;

    const adminPassHash = await bcrypt.hash('Tc212AdminPass!99', 10);
    await UserModel.create({
      fullName: 'TC2-12 Platform Admin',
      email: 'tc212.admin@vyonex.io',
      passwordHash: adminPassHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const bootstrapLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'tc212.admin@vyonex.io', password: 'Tc212AdminPass!99' });
    expect(bootstrapLogin.status).toBe(200);
    const bootstrapToken = bootstrapLogin.body.data.tokens.accessToken as string;

    const setupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootstrapToken}`);
    expect(setupRes.status).toBe(200);
    const mfaSecret = setupRes.body.data.secret as string;

    const enableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootstrapToken}`)
      .send({ code: generateTotpCode(mfaSecret, 0) });
    expect(enableRes.status).toBe(200);

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({
        email: 'tc212.admin@vyonex.io',
        password: 'Tc212AdminPass!99',
        mfaCode: generateTotpCode(mfaSecret, 1),
      });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.tokens.accessToken as string;

    const initialAuditCount = await AdminAuditLogModel.countDocuments({
      action: 'ADMIN_USER_UPDATED',
    });

    // 1. Reject empty payloads and reason-only / unknown-only payloads with 400 VALIDATION_ERROR
    for (const emptyPayload of [{}, { reason: 'Test note' }, { unknownField: 'ignored' }]) {
      const emptyRes = await request(app)
        .patch(`/api/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(emptyPayload);
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.code).toBe('VALIDATION_ERROR');
    }

    // 2. Reject invalid statuses, field bounds, and empty/unsupported roles without altering DB or creating audit logs
    const invalidPayloads: Array<Record<string, unknown>> = [
      { status: 'DELETED' },
      { status: 'UNKNOWN' },
      { fullName: 'A' },
      { fullName: '   ' },
      { fullName: 'X'.repeat(101) },
      { fullName: 'Valid Name', reason: 'R'.repeat(301) },
      { roles: [] },
      { roles: ['INVALID_ROLE'] },
      { roles: ['DEVELOPER'] },
      { roles: ['freelancer'] },
    ];

    for (const invalidPayload of invalidPayloads) {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(invalidPayload);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }

    // 3. Reject malformed and nonexistent user IDs
    const malformedIdRes = await request(app)
      .patch('/api/v1/admin/users/not-a-valid-object-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Valid Name' });
    expect(malformedIdRes.status).toBe(400);
    expect(malformedIdRes.body.code).toBe('VALIDATION_ERROR');

    const nonexistentId = new mongoose.Types.ObjectId().toString();
    const notFoundRes = await request(app)
      .patch(`/api/v1/admin/users/${nonexistentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Valid Name' });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.code).toBe('USER_NOT_FOUND');

    expect(
      await AdminAuditLogModel.countDocuments({ action: 'ADMIN_USER_UPDATED' }),
    ).toBe(initialAuditCount);

    // 4. Unauthorized privilege escalation attempts cannot elevate user roles/status/verification
    const escalAdminRouteRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${targetUserToken}`)
      .send({ roles: [ACCOUNT_ROLES.SUPER_ADMIN], isVerified: true });
    expect(escalAdminRouteRes.status).toBe(403);
    expect(escalAdminRouteRes.body.code).toBe('ADMIN_ACCESS_REQUIRED');

    const switchToAdminRes = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${targetUserToken}`)
      .send({ activeRole: ACCOUNT_ROLES.SUPER_ADMIN });
    expect(switchToAdminRes.status).toBe(403);
    expect(switchToAdminRes.body.code).toBe('ROLE_NOT_ASSIGNED');

    const selfUpdateStripRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${targetUserToken}`)
      .send({
        fullName: 'Neha Updated',
        roles: [ACCOUNT_ROLES.SUPER_ADMIN],
        isVerified: true,
        status: 'BLOCKED',
      });
    expect(selfUpdateStripRes.status).toBe(200);
    expect(selfUpdateStripRes.body.data.fullName).toBe('Neha Updated');
    expect(selfUpdateStripRes.body.data.roles).not.toContain(ACCOUNT_ROLES.SUPER_ADMIN);
    expect(selfUpdateStripRes.body.data.isVerified).toBe(false);
    expect(selfUpdateStripRes.body.data.status).toBe('ACTIVE');

    // 5. Valid role deduplication + activeRole fallback + suspension revokes refresh tokens & records audit diff
    const validUpdateRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Neha Verma Admin Edited',
        status: 'SUSPENDED',
        isVerified: true,
        roles: [ACCOUNT_ROLES.SPONSOR, ACCOUNT_ROLES.SPONSOR, ACCOUNT_ROLES.CONTENT_CREATOR],
        reason: 'TC2-12 valid update',
      });
    expect(validUpdateRes.status).toBe(200);
    expect(validUpdateRes.body.data.fullName).toBe('Neha Verma Admin Edited');
    expect(validUpdateRes.body.data.status).toBe('SUSPENDED');
    expect(validUpdateRes.body.data.isVerified).toBe(true);
    expect(validUpdateRes.body.data.roles).toEqual([
      ACCOUNT_ROLES.SPONSOR,
      ACCOUNT_ROLES.CONTENT_CREATOR,
    ]);
    expect(validUpdateRes.body.data.activeRole).toBe(ACCOUNT_ROLES.SPONSOR);

    const blockedMeRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${targetUserToken}`);
    expect(blockedMeRes.status).toBe(403);
    expect(blockedMeRes.body.code).toBe('ACCOUNT_RESTRICTED');

    const revokedRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: targetRefreshToken });
    expect(revokedRefreshRes.status).toBe(401);

    const storedRefresh = await RefreshTokenModel.findOne({
      userId: new mongoose.Types.ObjectId(targetUserId),
    }).lean();
    expect(storedRefresh?.revokedAt).toBeInstanceOf(Date);
    expect(storedRefresh?.revokedReason).toBe('ADMIN_SUSPENDED');

    // Reactivate user and verify audit logs
    const reactivateRes = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE', reason: 'Reactivated after review' });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.status).toBe('ACTIVE');

    const restoredMeRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${targetUserToken}`);
    expect(restoredMeRes.status).toBe(200);

    const auditLogs = await AdminAuditLogModel.find({
      action: 'ADMIN_USER_UPDATED',
      targetId: targetUserId,
    })
      .sort({ createdAt: 1 })
      .lean();
    expect(auditLogs.length).toBe(2);
    expect(auditLogs[0]?.metadata).toMatchObject({
      reason: 'TC2-12 valid update',
      changes: {
        fullName: { from: 'Neha Updated', to: 'Neha Verma Admin Edited' },
        status: { from: 'ACTIVE', to: 'SUSPENDED' },
        isVerified: { from: false, to: true },
        roles: {
          from: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.PROJECT_OWNER],
          to: [ACCOUNT_ROLES.SPONSOR, ACCOUNT_ROLES.CONTENT_CREATOR],
        },
      },
    });
    expect(auditLogs[1]?.metadata).toMatchObject({
      reason: 'Reactivated after review',
      changes: {
        status: { from: 'SUSPENDED', to: 'ACTIVE' },
      },
    });
  });
});
