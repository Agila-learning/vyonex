import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import {
  getActiveEmailProvider,
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { encryptMfaSecret, generateBase32Secret, generateTotpCode } from '../src/modules/auth/totp';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { SponsorshipCampaignModel } from '../src/modules/sponsorships/models/campaign.model';
import { SubscriptionPaymentModel } from '../src/modules/subscriptions/models/billingAndEvents.model';
import { SubscriptionPlanModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

describe('Stage 13 Phase C: Visual Analytics & Financial Accuracy (Isolated vyonex_test)', () => {
  const app = createApp();
  const createdUserIds: string[] = [];
  const createdVideoIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdCampaignIds: string[] = [];
  const createdSubIds: string[] = [];
  const createdPaymentIds: string[] = [];
  let createdPlanId: string | null = null;

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`Safety abort: expected vyonex_test, got "${mongoose.connection.name}"`);
    }
    setEmailProviderOverride(new NoopEmailProvider());
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }, 60000);

  afterAll(async () => {
    if (mongoose.connection.name !== 'vyonex_test') return;
    if (createdPaymentIds.length > 0) {
      await SubscriptionPaymentModel.deleteMany({ _id: { $in: createdPaymentIds } });
    }
    if (createdSubIds.length > 0) {
      await SubscriptionModel.deleteMany({ _id: { $in: createdSubIds } });
    }
    if (createdPlanId) {
      await SubscriptionPlanModel.deleteOne({ _id: createdPlanId });
    }
    if (createdCampaignIds.length > 0) {
      await SponsorshipCampaignModel.deleteMany({ _id: { $in: createdCampaignIds } });
    }
    if (createdProjectIds.length > 0) {
      await ProjectModel.deleteMany({ _id: { $in: createdProjectIds } });
    }
    if (createdVideoIds.length > 0) {
      await VideoModel.deleteMany({ _id: { $in: createdVideoIds } });
    }
    if (createdUserIds.length > 0) {
      await AdminAuditLogModel.deleteMany({ actorId: { $in: createdUserIds } });
      await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    setEmailProviderOverride(null);
    await teardownAtlasTestEnvironment();
  });

  it('enforces admin-only RBAC, filters date ranges, and calculates captured net revenue excluding failed/pending/auth payments', async () => {
    const uniq = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const pwHash = await bcrypt.hash('PhaseC@12345', 10);
    const mfaSecret = generateBase32Secret();

    const adminUser = await UserModel.create({
      fullName: `Phase C Super Admin ${uniq}`,
      email: `phasec-admin-${uniq}@vyonex.test.local`,
      passwordHash: pwHash,
      roles: ['SUPER_ADMIN'],
      activeRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      adminMfaEnabled: true,
      adminMfaSecretEncrypted: encryptMfaSecret(mfaSecret),
      location: { country: 'India', state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pinCode: '600001' },
    });
    createdUserIds.push(adminUser._id.toString());

    const memberUser = await UserModel.create({
      fullName: `Phase C Member ${uniq}`,
      email: `phasec-member-${uniq}@vyonex.test.local`,
      passwordHash: pwHash,
      roles: ['COMPANY_OWNER'],
      activeRole: 'COMPANY_OWNER',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      location: { country: 'India', state: 'Karnataka', district: 'Bengaluru Urban', city: 'Bengaluru', pinCode: '560001' },
    });
    createdUserIds.push(memberUser._id.toString());

    // Log in both admin (with valid TOTP MFA) and normal user
    const [adminLogin, userLogin] = await Promise.all([
      request(app)
        .post('/api/v1/admin/auth/login')
        .send({
          email: adminUser.email,
          password: 'PhaseC@12345',
          mfaCode: generateTotpCode(mfaSecret),
        }),
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: memberUser.email, password: 'PhaseC@12345' }),
    ]);
    expect(adminLogin.status).toBe(200);
    expect(userLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.tokens.accessToken as string;
    const memberToken = userLogin.body.data.tokens.accessToken as string;

    // 1. Access control checks (unauthenticated 401 & non-admin 403)
    const unauthRes = await request(app).get('/api/v1/admin/analytics/overview?range=7d');
    expect(unauthRes.status).toBe(401);

    const memberRes = await request(app)
      .get('/api/v1/admin/analytics/overview?range=7d')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberRes.status).toBe(403);

    // 2. Baseline snapshot before seeding synthetic payments & entities
    const todayStr = new Date().toISOString().slice(0, 10);
    const baselineRes = await request(app)
      .get(`/api/v1/admin/analytics/overview?range=custom&startDate=${todayStr}&endDate=${todayStr}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(baselineRes.status).toBe(200);
    const baselineNetToday = baselineRes.body.data.kpis.subscriptionRevenue.netPeriodPaise as number;
    const baselineGrossToday = baselineRes.body.data.kpis.subscriptionRevenue.grossPeriodPaise as number;
    const baselineRefundedToday = baselineRes.body.data.kpis.subscriptionRevenue.refundedPeriodPaise as number;
    const baselineFailedToday = baselineRes.body.data.kpis.subscriptionRevenue.excludedFailedCount as number;
    const baselinePendingToday = baselineRes.body.data.kpis.subscriptionRevenue.excludedPendingOrAuthCount as number;

    // 3. Seed synthetic Video, Project, Campaign, Plan, Subscription & Payment edge cases
    const pubVideo = await VideoModel.create({
      creatorId: memberUser._id,
      title: `PhaseC Video ${uniq}`,
      description: 'Phase C analytics test video',
      category: 'Business Opportunities',
      originalLanguage: 'English',
      status: 'PUBLISHED',
      viewsCount: 250,
      likesCount: 15,
      commentsCount: 4,
      sharesCount: 2,
      publishedAt: new Date(),
    });
    createdVideoIds.push(pubVideo._id.toString());

    const proj = await ProjectModel.create({
      ownerId: memberUser._id,
      title: `PhaseC Project ${uniq}`,
      shortDescription: 'Phase C project',
      detailedDescription: 'Detailed phase C project for analytics test',
      category: 'IT Projects',
      expectedDuration: '1 month',
      status: 'PUBLISHED',
    });
    createdProjectIds.push(proj._id.toString());

    const camp = await SponsorshipCampaignModel.create({
      brandUserId: memberUser._id,
      title: `PhaseC Campaign ${uniq}`,
      description: 'Phase C brand sponsorship campaign for analytics testing',
      category: 'Digital Marketing',
      budgetAmount: 50000,
      compensationType: 'FIXED_PAYMENT',
      status: 'ACTIVE',
    });
    createdCampaignIds.push(camp._id.toString());

    const plan = await SubscriptionPlanModel.create({
      code: `PHASEC_${uniq}`,
      name: `FIC VYONEX Test Plan ${uniq}`,
      description: 'Test plan',
      tier: 'PREMIUM',
      amountPaise: 14900,
      currency: 'INR',
      interval: 'monthly',
      intervalCount: 1,
      trialDays: 7,
      isActive: true,
      isDefault: false,
    });
    createdPlanId = plan._id.toString();

    const sub = await SubscriptionModel.create({
      userId: memberUser._id,
      planId: plan._id,
      planCode: plan.code,
      planName: plan.name,
      planTier: 'PREMIUM',
      amountPaise: 14900,
      currency: 'INR',
      status: 'ACTIVE',
      firstPaymentAt: new Date(),
    });
    createdSubIds.push(sub._id.toString());

    const now = new Date();
    // Captured 14900 with partial refund 4900 => net +10000 paise
    const pCaptured = await SubscriptionPaymentModel.create({
      internalPaymentRef: `TC-CAP-${uniq}`,
      userId: memberUser._id,
      subscriptionId: sub._id,
      amountPaise: 14900,
      refundedAmountPaise: 4900,
      currency: 'INR',
      status: 'PARTIALLY_REFUNDED',
      isAuthorizationCharge: false,
      transactionDate: now,
    });
    // Failed 14900 => MUST NOT be counted in revenue
    const pFailed = await SubscriptionPaymentModel.create({
      internalPaymentRef: `TC-FAIL-${uniq}`,
      userId: memberUser._id,
      subscriptionId: sub._id,
      amountPaise: 14900,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'FAILED',
      isAuthorizationCharge: false,
      transactionDate: now,
    });
    // Authorized-only pending 14900 => MUST NOT be counted in revenue
    const pAuthorized = await SubscriptionPaymentModel.create({
      internalPaymentRef: `TC-AUTHONLY-${uniq}`,
      userId: memberUser._id,
      subscriptionId: sub._id,
      amountPaise: 14900,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'AUTHORIZED',
      isAuthorizationCharge: false,
      transactionDate: now,
    });
    // ₹1 authorization verification charge => MUST NOT be counted in revenue
    const pVerificationFee = await SubscriptionPaymentModel.create({
      internalPaymentRef: `TC-VERIF-${uniq}`,
      userId: memberUser._id,
      subscriptionId: sub._id,
      amountPaise: 100,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'CAPTURED',
      isAuthorizationCharge: true,
      transactionDate: now,
    });
    createdPaymentIds.push(
      pCaptured._id.toString(),
      pFailed._id.toString(),
      pAuthorized._id.toString(),
      pVerificationFee._id.toString(),
    );

    // 4. Verify delta on custom today filter
    const afterRes = await request(app)
      .get(`/api/v1/admin/analytics/overview?range=custom&startDate=${todayStr}&endDate=${todayStr}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterRes.status).toBe(200);
    const rev = afterRes.body.data.kpis.subscriptionRevenue;

    expect(rev.grossPeriodPaise - baselineGrossToday).toBe(14900);
    expect(rev.refundedPeriodPaise - baselineRefundedToday).toBe(4900);
    expect(rev.netPeriodPaise - baselineNetToday).toBe(10000);
    expect(rev.excludedFailedCount - baselineFailedToday).toBe(1);
    expect(rev.excludedPendingOrAuthCount - baselinePendingToday).toBe(1);

    // 5. Verify Today / 7d / 30d / 90d & invalid date rejection
    for (const r of ['today', '7d', '30d', '90d']) {
      const rRes = await request(app)
        .get(`/api/v1/admin/analytics/overview?range=${r}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(rRes.status).toBe(200);
      expect(Array.isArray(rRes.body.data.series)).toBe(true);
      expect(rRes.body.data.series.length).toBeGreaterThan(0);
    }

    const badCustomRes = await request(app)
      .get('/api/v1/admin/analytics/overview?range=custom&startDate=2026-12-20&endDate=2026-12-10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badCustomRes.status).toBe(400);
  });
});
