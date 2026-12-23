import http from 'http';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient, VyonexApiError } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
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

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    await UserModel.deleteMany({});
    await RefreshTokenModel.deleteMany({});
    await AdminAuditLogModel.deleteMany({});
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
    const adminToken = adminLogin.body.data.tokens.accessToken;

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
});
