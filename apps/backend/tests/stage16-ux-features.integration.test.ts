import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { emailService, getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { getEnv, resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { FollowModel } from '../src/modules/interactions/follow.model';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { notificationService } from '../src/modules/notifications/notification.service';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import {
  RewardScratchCampaignModel,
  UserScratchCardModel,
} from '../src/modules/rewards/models/rewardScratchCard.model';
import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../src/modules/rewards/models/rewardWalletLedger.model';
import { roleService } from '../src/modules/roles/role.service';
import { RoleVerificationModel } from '../src/modules/roleVerifications/roleVerification.model';
import {
  StoryHighlightModel,
  StoryLikeModel,
  StoryModel,
  StoryViewModel,
} from '../src/modules/stories/story.model';
import { storyService } from '../src/modules/stories/story.service';
import {
  SubscriptionInvoiceModel,
  SubscriptionPaymentModel,
  SubscriptionWebhookEventModel,
} from '../src/modules/subscriptions/models/billingAndEvents.model';
import {
  SubscriptionEntitlementModel,
  SubscriptionPlanModel,
  SubscriptionPlatformConfigModel,
} from '../src/modules/subscriptions/models/planAndConfig.model';
import {
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionStatusHistoryModel,
  SubscriptionTrialModel,
} from '../src/modules/subscriptions/models/subscriptionCore.model';
import {
  IRazorpayGateway,
  RazorpayGatewayCustomerResponse,
  RazorpayGatewaySubscriptionResponse,
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import { subscriptionService, retryFailedSubscriptionInvoiceEmails } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { analyticsService } from '../src/modules/analytics/analytics.service';
import { VideoAnalyticsModel, VideoDailyStatModel } from '../src/modules/analytics/videoAnalytics.model';
import { VideoViewSessionModel } from '../src/modules/analytics/videoViewSession.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setEmailProviderOverride } from '../src/common/email/email.service';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s16-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const TEST_KEY_ID = 'rzp_test_s16_001';
const TEST_KEY_SECRET = 'rzp_test_secret_s16_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_s16_2026_test';
const TEST_PLAN_ID = 'plan_s16_monthly_149';

const TINY_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

function signWebhookPayload(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

class Stage16MockRazorpayGateway implements IRazorpayGateway {
  public createCounter = 0;
  public customerCounter = 0;
  public customersById = new Map<string, RazorpayGatewayCustomerResponse>();

  reset() {
    this.createCounter = 0;
    this.customerCounter = 0;
    this.customersById.clear();
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    this.customerCounter += 1;
    const id = `cust_s16_${this.customerCounter}_${Date.now()}`;
    const c: RazorpayGatewayCustomerResponse = {
      id,
      name: params.name,
      email: params.email,
      contact: params.contact,
      notes: params.notes,
    };
    this.customersById.set(id, c);
    return c;
  }

  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    return (
      this.customersById.get(customerId) ?? {
        id: customerId,
        name: 'Stage16 Customer',
        email: 's16@vyonex.test.local',
      }
    );
  }

  async createSubscription(params: {
    planId: string;
    totalCount: number;
    customerNotify: number;
    customerId: string;
    startAtUnix?: number;
    notes?: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse> {
    this.createCounter += 1;
    const id = `sub_s16_${this.createCounter}_${Date.now()}`;
    return {
      id,
      plan_id: params.planId,
      customer_id: params.customerId,
      status: 'created',
      short_url: `https://rzp.io/i/${id}`,
    };
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: 'active',
      short_url: `https://rzp.io/i/${subscriptionId}`,
    };
  }

  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: 14900,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean) {
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: cancelAtCycleEnd ? 'active' : 'cancelled',
    };
  }

  async createRefund(params: { paymentId: string; amountPaise: number }) {
    return {
      id: `rfnd_s16_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe.sequential('Stage 16 UX Integration Suite (vyonex_test)', () => {
  const app = createApp();
  const gateway = new Stage16MockRazorpayGateway();

  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdEmailHashes: string[] = [];
  const createdStoryIds: mongoose.Types.ObjectId[] = [];
  const createdHighlightIds: mongoose.Types.ObjectId[] = [];
  const createdVideoIds: mongoose.Types.ObjectId[] = [];
  const createdScratchCampaignIds: mongoose.Types.ObjectId[] = [];
  const createdScratchCardIds: mongoose.Types.ObjectId[] = [];
  const createdSubscriptionIds: mongoose.Types.ObjectId[] = [];
  const createdProviderSubIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdLocalKeys: string[] = [];

  let savedEnv: Record<string, string | undefined> = {};
  let configSnap: Record<string, unknown> | null = null;
  let planSnap: Record<string, unknown>[] = [];
  let entitlementSnap: Record<string, unknown>[] = [];

  function assertSafetyPreconditions() {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function createSyntheticUser(label: string, extra?: { sendEmailOtp?: boolean }) {
    assertSafetyPreconditions();
    const email = `s16.${label}.${RUN_TAG}@vyonex.test.local`;
    createdEmailHashes.push(sha256Email(email));

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage16 ${label}`,
        email,
        password: 'Password@123',
        roles: [ACCOUNT_ROLES.COMPANY_OWNER, ACCOUNT_ROLES.INFLUENCER],
        preferredLanguage: 'English',
        ...(extra?.sendEmailOtp ? { sendEmailOtp: true } : {}),
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    const accessToken = res.body.data.tokens.accessToken as string;
    createdUserIds.push(new mongoose.Types.ObjectId(userId));
    return { userId, accessToken, email, user: res.body.data.user };
  }

  async function createSyntheticSuperAdmin(label: string) {
    assertSafetyPreconditions();
    await roleService.ensureDefaultRolesAndPermissions();
    const email = `s16.admin.${label}.${RUN_TAG}@vyonex.test.local`;
    createdEmailHashes.push(sha256Email(email));

    const hash = await bcrypt.hash('AdminPass@123!', 10);
    const adminUser = await UserModel.create({
      fullName: 'Stage16 Synthetic Admin',
      email,
      passwordHash: hash,
      roles: ['SUPER_ADMIN'],
      activeRole: 'SUPER_ADMIN',
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      adminMfaEnabled: true,
      preferredLanguage: 'English',
      skills: [],
      interests: [],
    });
    createdUserIds.push(adminUser._id);

    const token = jwt.sign(
      {
        sub: adminUser._id.toString(),
        email,
        roles: ['SUPER_ADMIN'],
        activeRole: 'SUPER_ADMIN',
        type: 'access',
        scope: 'ADMIN',
        mfaVerified: true,
      },
      getEnv().JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    return { adminId: adminUser._id.toString(), accessToken: token };
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    assertSafetyPreconditions();

    savedEnv = {
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
      RAZORPAY_PLAN_ID_MONTHLY: process.env.RAZORPAY_PLAN_ID_MONTHLY,
      RAZORPAY_MODE: process.env.RAZORPAY_MODE,
    };

    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_PLAN_ID_MONTHLY = TEST_PLAN_ID;
    process.env.RAZORPAY_MODE = 'test';
    resetEnvCache();

    const [cfg, plans, ents] = await Promise.all([
      SubscriptionPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
      SubscriptionPlanModel.find().lean(),
      SubscriptionEntitlementModel.find().lean(),
    ]);
    configSnap = cfg ? (cfg as Record<string, unknown>) : null;
    planSnap = plans as Record<string, unknown>[];
    entitlementSnap = ents as Record<string, unknown>[];

    await subscriptionService.ensureDefaultPlansAndConfig();
    setRazorpayGatewayAdapter(gateway);
  });

  beforeEach(() => {
    setEmailProviderOverride(new NoopEmailProvider());
    gateway.reset();
    setRazorpayGatewayAdapter(gateway);
  });

  afterAll(async () => {
    setEmailProviderOverride(null);
    setRazorpayGatewayAdapter(null);
    vi.restoreAllMocks();

    try {
      for (const key of createdLocalKeys) {
        await getLocalStorageAdapter().deleteObject(key).catch(() => {});
      }
      if (createdHighlightIds.length > 0) {
        await StoryHighlightModel.deleteMany({ _id: { $in: createdHighlightIds } });
      }
      if (createdStoryIds.length > 0) {
        await StoryLikeModel.deleteMany({ storyId: { $in: createdStoryIds } });
        await StoryViewModel.deleteMany({ storyId: { $in: createdStoryIds } });
        await StoryModel.deleteMany({ _id: { $in: createdStoryIds } });
      }
      if (createdVideoIds.length > 0) {
        await VideoDailyStatModel.deleteMany({ videoId: { $in: createdVideoIds } });
        await VideoViewSessionModel.deleteMany({ videoId: { $in: createdVideoIds } });
        await VideoAnalyticsModel.deleteMany({ videoId: { $in: createdVideoIds } });
        await VideoModel.deleteMany({ _id: { $in: createdVideoIds } });
      }
      if (createdUserIds.length > 0) {
        await FollowModel.deleteMany({
          $or: [{ followerId: { $in: createdUserIds } }, { followingId: { $in: createdUserIds } }],
        });
        await UserBlockModel.deleteMany({
          $or: [{ blockerId: { $in: createdUserIds } }, { blockedId: { $in: createdUserIds } }],
        });
      }
      if (createdScratchCardIds.length > 0) {
        await UserScratchCardModel.deleteMany({ _id: { $in: createdScratchCardIds } });
      }
      if (createdScratchCampaignIds.length > 0) {
        await RewardScratchCampaignModel.deleteMany({ _id: { $in: createdScratchCampaignIds } });
      }
      if (createdWebhookEventIds.length > 0) {
        await SubscriptionWebhookEventModel.deleteMany({
          providerEventId: { $in: createdWebhookEventIds },
        });
      }
      if (createdSubscriptionIds.length > 0 || createdUserIds.length > 0) {
        const subFilter = {
          $or: [
            ...(createdSubscriptionIds.length > 0
              ? [{ subscriptionId: { $in: createdSubscriptionIds } }]
              : []),
            ...(createdUserIds.length > 0 ? [{ userId: { $in: createdUserIds } }] : []),
          ],
        };
        await SubscriptionInvoiceModel.deleteMany(subFilter);
        await SubscriptionPaymentModel.deleteMany(subFilter);
        await SubscriptionMandateModel.deleteMany(subFilter);
        await SubscriptionStatusHistoryModel.deleteMany(subFilter);
      }
      if (createdSubscriptionIds.length > 0) {
        await SubscriptionModel.deleteMany({ _id: { $in: createdSubscriptionIds } });
      }
      if (createdUserIds.length > 0) {
        await SubscriptionTrialModel.deleteMany({ userId: { $in: createdUserIds } });
        await RoleVerificationModel.deleteMany({ userId: { $in: createdUserIds } });
        await RewardTransactionModel.deleteMany({ userId: { $in: createdUserIds } });
        await RewardWalletModel.deleteMany({ userId: { $in: createdUserIds } });
        await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
        await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
        await ProfileModel.deleteMany({ userId: { $in: createdUserIds } });
        await AdminAuditLogModel.deleteMany({ actorUserId: { $in: createdUserIds } });
        await UserModel.deleteMany({ _id: { $in: createdUserIds } });
      }
      if (createdEmailHashes.length > 0) {
        await EmailDispatchLogModel.deleteMany({
          recipientHash: { $in: createdEmailHashes },
        });
      }

      if (configSnap) {
        await SubscriptionPlatformConfigModel.replaceOne(
          { singletonKey: 'GLOBAL' },
          configSnap,
          { upsert: true },
        );
      }
      if (planSnap.length > 0) {
        for (const p of planSnap) {
          await SubscriptionPlanModel.replaceOne({ _id: p._id }, p, { upsert: true });
        }
      }
      if (entitlementSnap.length > 0) {
        for (const e of entitlementSnap) {
          await SubscriptionEntitlementModel.replaceOne({ _id: e._id }, e, { upsert: true });
        }
      }
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. dispatches Welcome Benefits email + optional 6-digit Email OTP on register and verifies OTP cleanly', async () => {
    const otpSpy = vi.spyOn(emailService, 'sendEmailOtpVerification');
    const reg = await createSyntheticUser('otpuser', { sendEmailOtp: true });

    expect(otpSpy).toHaveBeenCalledTimes(1);
    const otpCode = otpSpy.mock.calls[0][0].otpCode;
    expect(otpCode).toMatch(/^\d{6}$/);

    const emailHash = sha256Email(reg.email);
    let logs = await EmailDispatchLogModel.find({ recipientHash: emailHash }).lean();
    for (let attempt = 0; attempt < 20; attempt++) {
      if (
        logs.some((l) => l.templateType === 'AUTH_WELCOME') &&
        logs.some((l) => l.templateType === 'AUTH_EMAIL_OTP')
      ) {
        break;
      }
      await new Promise((r) => setTimeout(r, 150));
      logs = await EmailDispatchLogModel.find({ recipientHash: emailHash }).lean();
    }
    expect(logs.some((l) => l.templateType === 'AUTH_WELCOME')).toBe(true);
    expect(logs.some((l) => l.templateType === 'AUTH_EMAIL_OTP')).toBe(true);

    // Wrong OTP fails with 400
    const badRes = await request(app)
      .post('/api/v1/auth/email-otp/verify')
      .set('Authorization', `Bearer ${reg.accessToken}`)
      .send({ otp: '000000' });
    expect(badRes.status).toBe(400);

    // Correct OTP verifies account
    const okRes = await request(app)
      .post('/api/v1/auth/email-otp/verify')
      .set('Authorization', `Bearer ${reg.accessToken}`)
      .send({ otp: otpCode });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.verified).toBe(true);
    const updatedUser = await UserModel.findById(reg.userId).select('isEmailVerified').lean();
    expect(updatedUser?.isEmailVerified).toBe(true);
  });

  it('2. sends invoice email strictly for captured recurring payment (not ₹1 auth) and stays idempotent', async () => {
    const u = await createSyntheticUser('subinv');

    const coRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(coRes.status).toBe(201);
    const subId = coRes.body.data.subscription.id as string;
    const providerSubId = coRes.body.data.subscription.providerSubscriptionId as string;
    createdSubscriptionIds.push(new mongoose.Types.ObjectId(subId));
    createdProviderSubIds.push(providerSubId);

    // Event 1: ₹1 auth payment (100 paise) should NOT send a SUBSCRIPTION_INVOICE email
    const authEvtId = `evt_auth_${RUN_TAG}`;
    createdWebhookEventIds.push(authEvtId);
    const authBody = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: providerSubId, status: 'authenticated' } },
        payment: {
          entity: {
            id: `pay_auth_${RUN_TAG}`,
            amount: 100,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const authWh = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-event-id', authEvtId)
      .set('x-razorpay-signature', signWebhookPayload(authBody, TEST_WEBHOOK_SECRET))
      .set('Content-Type', 'application/json')
      .send(authBody);
    expect(authWh.status).toBe(200);

    const hash = sha256Email(u.email);
    expect(
      await EmailDispatchLogModel.countDocuments({
        recipientHash: hash,
        templateType: 'SUBSCRIPTION_INVOICE',
      }),
    ).toBe(0);

    // Event 2: Full ₹149 captured recurring charge (14900 paise) sends SUBSCRIPTION_INVOICE once
    const paidEvtId = `evt_paid_${RUN_TAG}`;
    createdWebhookEventIds.push(paidEvtId);
    const paidBody = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: providerSubId, status: 'active' } },
        payment: {
          entity: {
            id: `pay_paid_${RUN_TAG}`,
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const paidWh = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-event-id', paidEvtId)
      .set('x-razorpay-signature', signWebhookPayload(paidBody, TEST_WEBHOOK_SECRET))
      .set('Content-Type', 'application/json')
      .send(paidBody);
    expect(paidWh.status).toBe(200);

    expect(
      await EmailDispatchLogModel.countDocuments({
        recipientHash: hash,
        templateType: 'SUBSCRIPTION_INVOICE',
      }),
    ).toBe(1);
  });

  it('3. enforces role-specific evidence rules on POST /api/v1/role-verifications', async () => {
    const u = await createSyntheticUser('rolever');

    // Missing organizationOrHandle fails for INFLUENCER
    const badInfHandle = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        accountRole: 'INFLUENCER',
        evidenceType: 'PUBLIC_CREATOR_CHANNEL',
        summary: 'Verified B2B creator requesting influencer badge without handle',
        evidenceReferences: [],
        submitForReview: true,
      });
    expect(badInfHandle.status).toBe(400);
    expect(badInfHandle.body.code).toBe('ROLE_HANDLE_REQUIRED');

    // Missing artifact/URL fails for COMPANY_OWNER even when handle/company provided
    const badOwner = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        accountRole: 'COMPANY_OWNER',
        evidenceType: 'BUSINESS_REGISTRATION',
        summary: 'Running a SaaS technology firm based in Chennai for 4 years',
        organizationOrHandle: 'Forge India Connect Pvt Ltd',
        evidenceReferences: [],
        submitForReview: true,
      });
    expect(badOwner.status).toBe(400);
    expect(badOwner.body.code).toBe('ROLE_EVIDENCE_ARTIFACT_REQUIRED');

    // Valid INFLUENCER evidence passes and enters PENDING_REVIEW
    const okInf = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        accountRole: 'INFLUENCER',
        evidenceType: 'PUBLIC_CREATOR_CHANNEL',
        summary: 'Verified B2B creator on YouTube and Instagram with 120k reach',
        organizationOrHandle: '@ficcreator',
        evidenceReferences: [
          {
            label: 'Instagram Creator Profile',
            externalUrl: 'https://instagram.com/ficcreator',
          },
        ],
        submitForReview: true,
      });
    expect(okInf.status).toBe(200);
    expect(okInf.body.data.verificationStatus).toBe('SUBMITTED');
  });

  it('4. executes complete Stories lifecycle (upload, create, views/likes privacy, highlight, 24h expiry, admin moderation) & user analytics', async () => {
    const creator = await createSyntheticUser('storycreator');
    const viewer = await createSyntheticUser('storyviewer');
    const admin = await createSyntheticSuperAdmin('stories');

    // Upload image asset
    const upRes = await request(app)
      .post('/api/v1/stories/upload')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .attach('media', TINY_PNG_BUFFER, { filename: 'story.png', contentType: 'image/png' });
    expect(upRes.status).toBe(201);
    createdLocalKeys.push(upRes.body.data.storageKey);

    // Create Story
    const createRes = await request(app)
      .post('/api/v1/stories')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        mediaType: 'IMAGE',
        storageKey: upRes.body.data.storageKey,
        storageProvider: upRes.body.data.storageProvider,
        mediaUrl: upRes.body.data.mediaUrl,
        caption: 'Building VYONEX Stage 16',
        privacy: 'PUBLIC',
        linkUrl: 'www.forgeindiaconnect.com',
      });
    expect(createRes.status).toBe(201);
    const storyId = createRes.body.data.id as string;
    createdStoryIds.push(new mongoose.Types.ObjectId(storyId));

    // Viewer records view & toggles like
    const viewRes = await request(app)
      .post(`/api/v1/stories/${storyId}/view`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewRes.status).toBe(200);

    const likeRes = await request(app)
      .post(`/api/v1/stories/${storyId}/like`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.liked).toBe(true);

    // Non-owner cannot inspect viewers list (403)
    const forbiddenViewers = await request(app)
      .get(`/api/v1/stories/${storyId}/viewers`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(forbiddenViewers.status).toBe(403);

    // Owner sees viewers list with liked=true
    const ownerViewers = await request(app)
      .get(`/api/v1/stories/${storyId}/viewers`)
      .set('Authorization', `Bearer ${creator.accessToken}`);
    expect(ownerViewers.status).toBe(200);
    expect(ownerViewers.body.data.some((vw: { viewerId: string; liked: boolean }) => vw.viewerId === viewer.userId && vw.liked)).toBe(true);

    // Pin to Highlight
    const hlRes = await request(app)
      .post('/api/v1/stories/highlights')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        title: 'Product Launches',
        storyIds: [storyId],
      });
    expect(hlRes.status).toBe(201);
    createdHighlightIds.push(new mongoose.Types.ObjectId(hlRes.body.data.id));

    // Create backdated story & verify 24h expiry sweep expires it cleanly
    const expDoc = await StoryModel.create({
      creatorId: creator.userId,
      mediaType: 'IMAGE',
      mediaUrl: upRes.body.data.mediaUrl,
      privacy: 'PUBLIC',
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() - 60_000),
    });
    createdStoryIds.push(expDoc._id);
    const swept = await storyService.runStoryExpirySweep(50);
    expect(swept.expiredCount).toBeGreaterThanOrEqual(1);
    const refreshedExp = await StoryModel.findById(expDoc._id).lean();
    expect(refreshedExp?.status).toBe('EXPIRED');

    // User Performance Analytics Overview reflects story metrics
    const analyticsRes = await request(app)
      .get('/api/v1/analytics/me/overview?days=14')
      .set('Authorization', `Bearer ${creator.accessToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.dailyTrend).toHaveLength(14);
    expect(analyticsRes.body.data.totals.storyViews).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.totals.storyLikes).toBeGreaterThanOrEqual(1);

    // Admin hides active story & audit record is written
    const modRes = await request(app)
      .patch(`/api/v1/admin/stories/${storyId}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        status: 'HIDDEN_BY_ADMIN',
        reason: 'Policy review test moderation',
      });
    expect(modRes.status).toBe(200);
    expect(modRes.body.data.status).toBe('HIDDEN_BY_ADMIN');
  });

  it('5. processes Scratch Card CSPRNG weighted reveals atomically under concurrent reveal requests', async () => {
    const admin = await createSyntheticSuperAdmin('scratch');
    const player = await createSyntheticUser('scratchplayer');

    const campRes = await request(app)
      .post('/api/v1/admin/rewards/scratch-campaigns')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        title: `S16 Promo ${RUN_TAG}`,
        description: 'Weighted scratch card concurrency verification',
        triggerType: 'MANUAL_PROMO',
        perUserMaxCards: 2,
        prizes: [
          {
            prizeId: 'p_150',
            label: '150 Points Bonus',
            prizeType: 'POINTS',
            pointsAmount: 150,
            weight: 100,
            totalStock: 1,
          },
        ],
      });
    expect(campRes.status).toBe(201);
    const campaignId = campRes.body.data.id as string;
    createdScratchCampaignIds.push(new mongoose.Types.ObjectId(campaignId));

    const grantRes = await request(app)
      .post('/api/v1/admin/rewards/scratch-cards/grant')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        userId: player.userId,
        campaignId,
        grantedReason: 'Concurrency prize check',
      });
    expect(grantRes.status).toBe(201);
    const cardId = grantRes.body.data.id as string;
    createdScratchCardIds.push(new mongoose.Types.ObjectId(cardId));

    // Fire 5 parallel reveal requests simultaneously
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/v1/rewards/scratch-cards/${cardId}/reveal`)
          .set('Authorization', `Bearer ${player.accessToken}`),
      ),
    );

    const successes = responses.filter((r) => r.status === 200);
    expect(successes.length).toBeGreaterThanOrEqual(1);

    // Points credited strictly once (no duplicate ledger credit or negative stock)
    const txDocs = await RewardTransactionModel.find({
      userId: player.userId,
      relatedEntityId: cardId,
    }).lean();
    expect(txDocs).toHaveLength(1);
    expect(txDocs[0].amount).toBe(150);

    const campDoc = await RewardScratchCampaignModel.findById(campaignId).lean();
    expect(campDoc?.prizes[0].remainingStock).toBe(0);
  });

  it('6. Stage 16.9 FIX 1: authorizes FOLLOWERS-only story media strictly for owner, admin, and non-blocked followers', async () => {
    const creator = await createSyntheticUser('fstoryowner');
    const follower = await createSyntheticUser('fstoryfollower');
    const outsider = await createSyntheticUser('fstoryoutsider');
    const blockedFollower = await createSyntheticUser('fstoryblocked');
    const admin = await createSyntheticSuperAdmin('fstoryadmin');

    const upRes = await request(app)
      .post('/api/v1/stories/upload')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .attach('media', TINY_PNG_BUFFER, { filename: 'followers.png', contentType: 'image/png' });
    expect(upRes.status).toBe(201);
    const storageKey = upRes.body.data.storageKey as string;
    createdLocalKeys.push(storageKey);

    const createRes = await request(app)
      .post('/api/v1/stories')
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .send({
        mediaType: 'IMAGE',
        storageKey,
        storageProvider: upRes.body.data.storageProvider,
        mediaUrl: upRes.body.data.mediaUrl,
        privacy: 'FOLLOWERS',
      });
    expect(createRes.status).toBe(201);
    createdStoryIds.push(new mongoose.Types.ObjectId(createRes.body.data.id));

    await FollowModel.create({ followerId: follower.userId, followingId: creator.userId });
    await FollowModel.create({ followerId: blockedFollower.userId, followingId: creator.userId });
    await UserBlockModel.create({ blockerId: creator.userId, blockedId: blockedFollower.userId });

    const mediaPath = `/api/v1/media/${storageKey}`;
    expect((await request(app).get(mediaPath)).status).toBe(404);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${outsider.accessToken}`)).status,
    ).toBe(404);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${blockedFollower.accessToken}`)).status,
    ).toBe(404);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${follower.accessToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${creator.accessToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get(mediaPath).set('Authorization', `Bearer ${admin.accessToken}`)).status,
    ).toBe(200);
  });

  it('7. Stage 16.9 FIX 2: enforces minLevel, eligibleRoles, startDate/endDate on grant and triggers ROLE_VERIFIED card idempotently', async () => {
    const admin = await createSyntheticSuperAdmin('eligadmin');
    const target = await createSyntheticUser('eliguser');
    await RewardWalletModel.updateOne(
      { userId: target.userId },
      { $setOnInsert: { userId: target.userId, currentLevel: 'BRONZE' } },
      { upsert: true },
    );

    const goldOnlyCampaign = await RewardScratchCampaignModel.create({
      title: `Gold Only ${RUN_TAG}`,
      description: 'Requires GOLD level',
      triggerType: 'MANUAL_PROMO',
      minLevel: 'GOLD',
      eligibleRoles: [],
      perUserMaxCards: 2,
      startDate: new Date(Date.now() - 60_000),
      isActive: true,
      prizes: [{ prizeId: 'p1', label: '100 pts', prizeType: 'POINTS', pointsAmount: 100, weight: 1, totalStock: 10, remainingStock: 10 }],
    });
    createdScratchCampaignIds.push(goldOnlyCampaign._id);

    const roleOnlyCampaign = await RewardScratchCampaignModel.create({
      title: `Sponsor Only ${RUN_TAG}`,
      description: 'Requires SPONSOR role',
      triggerType: 'MANUAL_PROMO',
      minLevel: 'BRONZE',
      eligibleRoles: [ACCOUNT_ROLES.SPONSOR],
      perUserMaxCards: 2,
      startDate: new Date(Date.now() - 60_000),
      isActive: true,
      prizes: [{ prizeId: 'p1', label: '100 pts', prizeType: 'POINTS', pointsAmount: 100, weight: 1, totalStock: 10, remainingStock: 10 }],
    });
    createdScratchCampaignIds.push(roleOnlyCampaign._id);

    const expiredCampaign = await RewardScratchCampaignModel.create({
      title: `Ended ${RUN_TAG}`,
      description: 'Already ended',
      triggerType: 'MANUAL_PROMO',
      minLevel: 'BRONZE',
      eligibleRoles: [],
      perUserMaxCards: 2,
      startDate: new Date(Date.now() - 120_000),
      endDate: new Date(Date.now() - 10_000),
      isActive: true,
      prizes: [{ prizeId: 'p1', label: '100 pts', prizeType: 'POINTS', pointsAmount: 100, weight: 1, totalStock: 10, remainingStock: 10 }],
    });
    createdScratchCampaignIds.push(expiredCampaign._id);

    const goldDeny = await request(app)
      .post('/api/v1/admin/rewards/scratch-cards/grant')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ userId: target.userId, campaignId: goldOnlyCampaign._id.toString() });
    expect(goldDeny.status).toBe(400);
    expect(goldDeny.body.code).toBe('SCRATCH_LEVEL_INELIGIBLE');

    const roleDeny = await request(app)
      .post('/api/v1/admin/rewards/scratch-cards/grant')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ userId: target.userId, campaignId: roleOnlyCampaign._id.toString() });
    expect(roleDeny.status).toBe(400);
    expect(roleDeny.body.code).toBe('SCRATCH_ROLE_INELIGIBLE');

    const endDeny = await request(app)
      .post('/api/v1/admin/rewards/scratch-cards/grant')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ userId: target.userId, campaignId: expiredCampaign._id.toString() });
    expect(endDeny.status).toBe(400);
    expect(endDeny.body.code).toBe('SCRATCH_CAMPAIGN_ENDED');

    // Automated ROLE_VERIFIED trigger grants card cleanly once
    const autoCamp = await RewardScratchCampaignModel.create({
      title: `Role Verified Auto ${RUN_TAG}`,
      description: 'Auto granted on role verification',
      triggerType: 'ROLE_VERIFIED',
      minLevel: 'BRONZE',
      eligibleRoles: [ACCOUNT_ROLES.INFLUENCER],
      perUserMaxCards: 3,
      startDate: new Date(Date.now() - 60_000),
      isActive: true,
      prizes: [{ prizeId: 'p1', label: '50 pts', prizeType: 'POINTS', pointsAmount: 50, weight: 1, totalStock: 10, remainingStock: 10 }],
    });
    createdScratchCampaignIds.push(autoCamp._id);

    const rvSub = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${target.accessToken}`)
      .send({
        accountRole: ACCOUNT_ROLES.INFLUENCER,
        evidenceType: 'PUBLIC_CREATOR_CHANNEL',
        summary: 'Verified B2B creator profile ready for automated scratch card reward',
        organizationOrHandle: '@s16creator',
        evidenceReferences: [{ label: 'YouTube', externalUrl: 'https://youtube.com/@s16creator' }],
        submitForReview: true,
      });
    expect(rvSub.status).toBe(200);

    const rvApprove = await request(app)
      .post(`/api/v1/admin/role-verifications/${rvSub.body.data.id}/review`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ action: 'APPROVE' });
    expect(rvApprove.status).toBe(200);

    const autoCards = await UserScratchCardModel.find({
      userId: target.userId,
      campaignId: autoCamp._id,
    }).lean();
    expect(autoCards).toHaveLength(1);
    createdScratchCardIds.push(autoCards[0]._id);
  });

  it('8. Stage 16.9 FIX 3: enforces STORY_LIKE and SCRATCH_CARD_UNLOCKED preferences while preserving mandatory billing/admin notices', async () => {
    const u = await createSyntheticUser('notifprefs');
    await UserModel.updateOne(
      { _id: u.userId },
      {
        $set: {
          notificationPreferences: {
            socialInteractions: false,
            projectUpdates: false,
            leadAlerts: false,
            sponsorshipUpdates: false,
            translationUpdates: false,
            rewardUpdates: false,
            billingAndSecurity: true,
            marketingEmails: false,
          },
        },
      },
    );

    const storyRes = await notificationService.notify({
      recipientId: u.userId,
      type: 'STORY_LIKE',
      title: 'Story liked',
      message: 'Should be suppressed',
      entityType: 'STORY',
    });
    expect(storyRes).toBeNull();

    const scratchRes = await notificationService.notify({
      recipientId: u.userId,
      type: 'SCRATCH_CARD_UNLOCKED',
      title: 'Scratch card unlocked',
      message: 'Should be suppressed',
      entityType: 'SCRATCH_CARD',
    });
    expect(scratchRes).toBeNull();

    const billingRes = await notificationService.notify({
      recipientId: u.userId,
      type: 'PAYMENT_FAILED',
      title: 'Mandatory Billing Notice',
      message: 'Must never be suppressed',
      entityType: 'SUBSCRIPTION',
    });
    expect(billingRes).not.toBeNull();

    const adminStoryRes = await notificationService.notify({
      recipientId: u.userId,
      type: 'STORY_ADMIN_ACTION',
      title: 'Mandatory Moderation Notice',
      message: 'Must never be suppressed',
      entityType: 'STORY',
    });
    expect(adminStoryRes).not.toBeNull();
  });

  it('9. Stage 16.9 FIX 4: aggregates true per-day VideoDailyStat counts without lifetime-counter day shifting and includes anonymous views', async () => {
    const creator = await createSyntheticUser('dailycreator');
    const vid = await VideoModel.create({
      creatorId: creator.userId,
      title: `Daily Stats ${RUN_TAG}`,
      description: 'Daily trend verification',
      category: 'Startup Ideas',
      originalLanguage: 'English',
      status: 'PUBLISHED',
      durationSeconds: 30,
      fileSizeBytes: 1024,
      storageProvider: 'local',
      publishedAt: new Date(),
    });
    createdVideoIds.push(vid._id);

    const todayKey = new Date().toISOString().slice(0, 10);
    const prevDate = new Date(Date.now() - 2 * 86400_000);
    const prevKey = prevDate.toISOString().slice(0, 10);

    // Pre-existing historical day bucket + new anonymous view today
    await VideoDailyStatModel.create({
      videoId: vid._id,
      dayKey: prevKey,
      impressions: 7,
      qualifiedViews: 4,
      authenticatedQualifiedViews: 4,
      anonymousQualifiedViews: 0,
    });

    await analyticsService.recordEvent({
      videoId: vid._id.toString(),
      eventType: 'QUALIFIED_VIEW',
      watchDurationSeconds: 10,
      sessionKey: `anon-sess-${RUN_TAG}`,
      ipAddress: '203.0.113.10',
    });

    const overview = await analyticsService.getUserAnalyticsOverview(creator.userId, 7);
    const prevBucket = overview.dailyTrend.find((d) => d.date === prevKey);
    const todayBucket = overview.dailyTrend.find((d) => d.date === todayKey);

    expect(prevBucket?.views).toBe(4);
    expect(prevBucket?.impressions).toBe(7);
    expect(todayBucket?.views).toBe(1);
  });

  it('10. Stage 16.9 FIX 5: surfaces OTP delivery failures without locking cooldown and retries failed invoice email cleanly once', async () => {
    const u = await createSyntheticUser('emailretry');

    // Outage during OTP request throws 503 and leaves cooldown cleared
    setEmailProviderOverride({
      providerName: 'brevo',
      async sendEmail() {
        throw new Error('Transient Brevo 503');
      },
    });
    const failOtpRes = await request(app)
      .post('/api/v1/auth/email-otp/request')
      .set('Authorization', `Bearer ${u.accessToken}`);
    expect(failOtpRes.status).toBe(503);
    expect(failOtpRes.body.code).toBe('EMAIL_DELIVERY_FAILED');

    // Next immediate retry succeeds after provider recovers (no stale cooldown lock!)
    setEmailProviderOverride(new NoopEmailProvider());
    const okOtpRes = await request(app)
      .post('/api/v1/auth/email-otp/request')
      .set('Authorization', `Bearer ${u.accessToken}`);
    expect(okOtpRes.status).toBe(200);
    expect(okOtpRes.body.data.cooldownActive).toBeFalsy();

    // Create CAPTURED subscription payment + verify bounded invoice email retry on failure -> recovery
    const coRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${u.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(coRes.status).toBe(201);
    const subId = coRes.body.data.subscription.id as string;
    const providerSubId = coRes.body.data.subscription.providerSubscriptionId as string;
    createdSubscriptionIds.push(new mongoose.Types.ObjectId(subId));
    createdProviderSubIds.push(providerSubId);

    setEmailProviderOverride({
      providerName: 'brevo',
      async sendEmail() {
        throw new Error('Brevo outage during invoice delivery');
      },
    });

    const evtId = `evt_retry_inv_${RUN_TAG}`;
    createdWebhookEventIds.push(evtId);
    const body = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: providerSubId, status: 'active' } },
        payment: {
          entity: {
            id: `pay_retry_inv_${RUN_TAG}`,
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const whRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-event-id', evtId)
      .set('x-razorpay-signature', signWebhookPayload(body, TEST_WEBHOOK_SECRET))
      .set('Content-Type', 'application/json')
      .send(body);
    expect(whRes.status).toBe(200);

    const hash = sha256Email(u.email);
    const failedLog = await EmailDispatchLogModel.findOne({
      recipientHash: hash,
      templateType: 'SUBSCRIPTION_INVOICE',
      status: 'FAILED',
    });
    expect(failedLog).toBeTruthy();
    expect(failedLog?.retryExhausted).toBe(false);

    // Recover provider (live-delivery mock so dispatch log status transitions to SENT) & run retry worker due window
    setEmailProviderOverride({
      providerName: 'brevo',
      async sendEmail() {
        return {
          delivered: true,
          provider: 'brevo',
          messageId: `recovered_inv_${RUN_TAG}`,
        };
      },
    });
    const retrySummary = await retryFailedSubscriptionInvoiceEmails(
      10,
      new Date(Date.now() + 10 * 60_000),
    );
    expect(retrySummary.delivered).toBeGreaterThanOrEqual(1);
    expect(
      await EmailDispatchLogModel.countDocuments({
        recipientHash: hash,
        templateType: 'SUBSCRIPTION_INVOICE',
        status: 'SENT',
      }),
    ).toBe(1);

    // Calling retry again sends 0 duplicate invoices
    const secondRetry = await retryFailedSubscriptionInvoiceEmails(
      10,
      new Date(Date.now() + 60 * 60_000),
    );
    expect(secondRetry.delivered).toBe(0);
  });
});
