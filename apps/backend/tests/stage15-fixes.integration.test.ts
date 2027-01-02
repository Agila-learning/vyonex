import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, TranslationLanguageCode } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { BrandProfileModel } from '../src/modules/sponsorships/models/profiles.model';
import {
  SubscriptionInvoiceModel,
  SubscriptionPaymentModel,
  SubscriptionRefundModel,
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
import {
  notifyUpcomingSubscriptionRenewals,
  runSubscriptionLifecycleSweep,
  subscriptionService,
} from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setTranslationProviderOverrides } from '../src/modules/videoTranslations/providers/providerRegistry';
import {
  VideoTranslationUsageModel,
} from '../src/modules/videoTranslations/models/assetsUsageAndReports.model';
import {
  ensureDefaultTranslationConfig,
} from '../src/modules/videoTranslations/translationConfig.service';
import {
  flushTranslationQueueForTests,
} from '../src/modules/videoTranslations/translationQueue.service';
import { videoTranslationService } from '../src/modules/videoTranslations/videoTranslation.service';
import {
  VideoTranslationProviderConfigModel,
} from '../src/modules/videoTranslations/models/translationConfigAndJobs.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_s15_001';
const TEST_KEY_SECRET = 'rzp_test_secret_s15_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_s15_2026_test';
const TEST_PLAN_ID = 'plan_s15_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('s15.') && lower.endsWith('@vyonex.test.local');
}

class Stage15RazorpayGateway implements IRazorpayGateway {
  public createCounter = 0;
  public customerCounter = 0;
  public cancelledSubIds: string[] = [];
  public omitShortUrlOnNextCreate = false;
  public createCalls: Array<{ planId: string; customerId: string; startAtUnix?: number }> = [];
  public fetchResponses = new Map<string, RazorpayGatewaySubscriptionResponse>();
  public customersById = new Map<string, RazorpayGatewayCustomerResponse>();

  resetPerCase(): void {
    this.cancelledSubIds = [];
    this.omitShortUrlOnNextCreate = false;
    this.createCalls = [];
    this.fetchResponses.clear();
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    this.customerCounter += 1;
    const customer: RazorpayGatewayCustomerResponse = {
      id: `cust_s15_${RUN_TAG}_${this.customerCounter}`,
      entity: 'customer',
      name: params.name,
      email: params.email,
      notes: { ...params.notes },
    };
    this.customersById.set(customer.id, customer);
    return customer;
  }

  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    return (
      this.customersById.get(customerId) ?? {
        id: customerId,
        entity: 'customer',
      }
    );
  }

  async createOrder(params: { amountPaise: number; currency: string; receipt: string }) {
    return {
      id: `order_s15_${Date.now()}`,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
  }

  async fetchOrder(orderId: string) {
    return { id: orderId, amount: 14900, currency: 'INR', status: 'paid' };
  }

  async createSubscription(params: {
    planId: string;
    totalCount: number;
    customerId: string;
    startAtUnix?: number;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse> {
    this.createCounter += 1;
    this.createCalls.push({
      planId: params.planId,
      customerId: params.customerId,
      startAtUnix: params.startAtUnix,
    });
    const id = `sub_s15_${RUN_TAG}_${this.createCounter}`;
    const shortUrl = this.omitShortUrlOnNextCreate ? undefined : `https://rzp.io/i/${id}`;
    this.omitShortUrlOnNextCreate = false;
    return {
      id,
      plan_id: params.planId,
      customer_id: params.customerId,
      status: 'created',
      ...(shortUrl ? { short_url: shortUrl } : {}),
    };
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    const custom = this.fetchResponses.get(subscriptionId);
    if (custom) {
      return custom;
    }
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: 'created',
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
    this.cancelledSubIds.push(subscriptionId);
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: cancelAtCycleEnd ? 'active' : 'cancelled',
    };
  }

  async createRefund(params: { paymentId: string; amountPaise: number }) {
    return {
      id: `rfnd_s15_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe.sequential('Stage 15 Integration — Subscription Recovery, Trial/Renewal Reminders, Brand Profile, Translations & Push', () => {
  const app = createApp();
  const gateway = new Stage15RazorpayGateway();

  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdEmails: string[] = [];
  const createdSubscriptionIds: mongoose.Types.ObjectId[] = [];
  const createdProviderSubIds: string[] = [];
  const createdVideoIds: mongoose.Types.ObjectId[] = [];
  const createdLocalKeys: string[] = [];
  const createdBrandProfileIds: mongoose.Types.ObjectId[] = [];
  const createdDeviceTokenIds: mongoose.Types.ObjectId[] = [];

  let savedEnv: Record<string, string | undefined> = {};
  let configSnap: Record<string, unknown> | null = null;
  let planSnap: Record<string, unknown>[] = [];
  let entitlementSnap: Record<string, unknown>[] = [];
  let translationConfigSnap: Record<string, unknown> | null = null;

  function assertSafetyPreconditions(): void {
    expect(mongoose.connection.name).toBe('vyonex_test');
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }

  async function registerSyntheticUser(label: string) {
    assertSafetyPreconditions();
    const email = `s15.${label}.${RUN_TAG}@vyonex.test.local`;
    if (!isSyntheticEmail(email)) throw new Error('Non-synthetic email blocked');
    createdEmails.push(email);

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage15 ${label}`,
        email,
        password: 'Password@123',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.CONTENT_CREATOR],
        preferredLanguage: 'English',
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    const accessToken = res.body.data.tokens.accessToken as string;
    createdUserIds.push(new mongoose.Types.ObjectId(userId));
    return { userId, accessToken, email };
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
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
      FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
      FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
      SUBSCRIPTION_RECONCILIATION_ENABLED: process.env.SUBSCRIPTION_RECONCILIATION_ENABLED,
    };

    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_PLAN_ID_MONTHLY = TEST_PLAN_ID;
    process.env.RAZORPAY_MODE = 'test';
    delete process.env.OPENAI_API_KEY;
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    process.env.SUBSCRIPTION_RECONCILIATION_ENABLED = 'false';
    resetEnvCache();

    const [cfg, plans, ents, trCfg] = await Promise.all([
      SubscriptionPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
      SubscriptionPlanModel.find().lean(),
      SubscriptionEntitlementModel.find().lean(),
      VideoTranslationProviderConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
    ]);
    configSnap = cfg ? (cfg as Record<string, unknown>) : null;
    planSnap = plans as Record<string, unknown>[];
    entitlementSnap = ents as Record<string, unknown>[];
    translationConfigSnap = trCfg ? (trCfg as Record<string, unknown>) : null;

    await subscriptionService.ensureDefaultPlansAndConfig();
    await ensureDefaultTranslationConfig();
    setRazorpayGatewayAdapter(gateway);
  });

  beforeEach(() => {
    gateway.resetPerCase();
    setRazorpayGatewayAdapter(gateway);
    setTranslationProviderOverrides(null);
    delete process.env.OPENAI_API_KEY;
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    resetEnvCache();
  });

  afterAll(async () => {
    setRazorpayGatewayAdapter(null);
    setTranslationProviderOverrides(null);

    try {
      for (const vid of createdVideoIds) {
        await videoTranslationService.deleteDerivedAssetsForVideo(vid.toString()).catch(() => {});
      }
      if (createdVideoIds.length > 0) {
        await VideoModel.deleteMany({ _id: { $in: createdVideoIds } });
      }
      for (const key of createdLocalKeys) {
        await getLocalStorageAdapter().deleteObject(key).catch(() => {});
      }
      if (createdBrandProfileIds.length > 0) {
        await BrandProfileModel.deleteMany({ _id: { $in: createdBrandProfileIds } });
      }
      if (createdDeviceTokenIds.length > 0) {
        await DevicePushTokenModel.deleteMany({ _id: { $in: createdDeviceTokenIds } });
      }
      if (createdSubscriptionIds.length > 0 || createdUserIds.length > 0) {
        await SubscriptionMandateModel.deleteMany({
          $or: [
            ...(createdSubscriptionIds.length > 0
              ? [{ subscriptionId: { $in: createdSubscriptionIds } }]
              : []),
            ...(createdUserIds.length > 0 ? [{ userId: { $in: createdUserIds } }] : []),
          ],
        });
        await SubscriptionStatusHistoryModel.deleteMany({
          $or: [
            ...(createdSubscriptionIds.length > 0
              ? [{ subscriptionId: { $in: createdSubscriptionIds } }]
              : []),
            ...(createdUserIds.length > 0 ? [{ userId: { $in: createdUserIds } }] : []),
          ],
        });
      }
      if (createdUserIds.length > 0) {
        await Promise.all([
          SubscriptionInvoiceModel.deleteMany({ userId: { $in: createdUserIds } }),
          SubscriptionRefundModel.deleteMany({ userId: { $in: createdUserIds } }),
          SubscriptionPaymentModel.deleteMany({ userId: { $in: createdUserIds } }),
          SubscriptionModel.deleteMany({ userId: { $in: createdUserIds } }),
          SubscriptionTrialModel.deleteMany({ userId: { $in: createdUserIds } }),
          NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } }),
          RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } }),
          ProfileModel.deleteMany({ userId: { $in: createdUserIds } }),
          RewardWalletModel.deleteMany({ userId: { $in: createdUserIds } }),
          AdminAuditLogModel.deleteMany({ actorUserId: { $in: createdUserIds } }),
          BrandProfileModel.deleteMany({ userId: { $in: createdUserIds } }),
          DevicePushTokenModel.deleteMany({ userId: { $in: createdUserIds } }),
          VideoTranslationUsageModel.deleteMany({ userId: { $in: createdUserIds } }),
          UserModel.deleteMany({ _id: { $in: createdUserIds } }),
        ]);
      }
      if (createdProviderSubIds.length > 0) {
        await SubscriptionWebhookEventModel.deleteMany({
          providerSubscriptionId: { $in: createdProviderSubIds },
        });
      }
      if (createdEmails.length > 0) {
        await EmailDispatchLogModel.deleteMany({
          recipientEmailHash: { $in: createdEmails.map(sha256Email) },
        });
      }

      if (configSnap?._id) {
        await SubscriptionPlatformConfigModel.replaceOne({ _id: configSnap._id }, configSnap, {
          upsert: true,
        });
      }
      for (const p of planSnap) {
        await SubscriptionPlanModel.replaceOne({ _id: p._id }, p, { upsert: true });
      }
      for (const e of entitlementSnap) {
        await SubscriptionEntitlementModel.replaceOne({ _id: e._id }, e, { upsert: true });
      }
      if (translationConfigSnap?._id) {
        await VideoTranslationProviderConfigModel.replaceOne(
          { _id: translationConfigSnap._id },
          translationConfigSnap,
          { upsert: true },
        );
      }

      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetEnvCache();
      await PermissionModel.deleteMany({ code: '__nonexistent_s15_noop__' });
      await RoleModel.deleteMany({ name: '__nonexistent_s15_noop__' });
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. Module A: supersedes stale/unusable hosted checkouts, validates short_url, and refreshes verified status from Razorpay', async () => {
    const { userId, accessToken } = await registerSyntheticUser('mod_a');

    // A) Gateway omitting short_url rejects safely without leaving orphaned unverified row
    gateway.omitShortUrlOnNextCreate = true;
    const missingUrlRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(missingUrlRes.status).toBe(502);
    expect(missingUrlRes.body.code).toBe('RAZORPAY_HOSTED_CHECKOUT_UNAVAILABLE');
    expect(await SubscriptionModel.countDocuments({ userId })).toBe(0);

    // B) Valid checkout returns checkoutUrl & persists providerCustomerId + providerSubscriptionId
    const firstRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        upiApp: 'Google Pay',
        consentAccepted: true,
      });
    expect(firstRes.status).toBe(201);
    const firstSubId = firstRes.body.data.subscription.id as string;
    const firstRzpSubId = firstRes.body.data.razorpaySubscriptionId as string;
    createdSubscriptionIds.push(new mongoose.Types.ObjectId(firstSubId));
    createdProviderSubIds.push(firstRzpSubId);
    expect(firstRes.body.data.checkoutUrl).toBe(`https://rzp.io/i/${firstRzpSubId}`);

    // C) Simulate Razorpay marking hosted checkout cancelled/expired on gateway -> next create supersedes cleanly
    gateway.fetchResponses.set(firstRzpSubId, {
      id: firstRzpSubId,
      plan_id: TEST_PLAN_ID,
      customer_id: firstRes.body.data.subscription.providerCustomerId,
      status: 'cancelled',
    });

    const recoveredRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(recoveredRes.status).toBe(201);
    expect(recoveredRes.body.data.replacedPreviousCheckout).toBe(true);
    const secondSubId = recoveredRes.body.data.subscription.id as string;
    const secondRzpSubId = recoveredRes.body.data.razorpaySubscriptionId as string;
    expect(secondSubId).not.toBe(firstSubId);
    createdSubscriptionIds.push(new mongoose.Types.ObjectId(secondSubId));
    createdProviderSubIds.push(secondRzpSubId);

    const retiredOld = await SubscriptionModel.findById(firstSubId).lean();
    expect(retiredOld?.status).toBe('CANCELLED');

    // D) Explicit replacePendingCheckout replaces valid pending attempt
    const replacedExplicit = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'CARD_RECURRING',
        replacePendingCheckout: true,
        consentAccepted: true,
      });
    expect(replacedExplicit.status).toBe(201);
    expect(replacedExplicit.body.data.replacedPreviousCheckout).toBe(true);
    const thirdSubId = replacedExplicit.body.data.subscription.id as string;
    const thirdRzpSubId = replacedExplicit.body.data.razorpaySubscriptionId as string;
    createdSubscriptionIds.push(new mongoose.Types.ObjectId(thirdSubId));
    createdProviderSubIds.push(thirdRzpSubId);
    expect(gateway.cancelledSubIds).toContain(secondRzpSubId);

    // E) POST /subscriptions/:id/refresh queries live gateway with ownership check & updates mandate state
    gateway.fetchResponses.set(thirdRzpSubId, {
      id: thirdRzpSubId,
      plan_id: TEST_PLAN_ID,
      customer_id: replacedExplicit.body.data.subscription.providerCustomerId,
      status: 'authenticated',
      short_url: `https://rzp.io/i/${thirdRzpSubId}_updated`,
    });

    const refreshRes = await request(app)
      .post(`/api/v1/subscriptions/${thirdSubId}/refresh`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send();
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.reconciled).toBe(true);
    expect(refreshRes.body.data.subscription.mandateStatus).toBe('ACTIVE');
    expect(refreshRes.body.data.subscription.shortUrl).toBe(`https://rzp.io/i/${thirdRzpSubId}_updated`);
    expect(refreshRes.body.data.gatewayStatusReason).toContain('Mandate is authorized');
  });

  it('2. Exposes pending trial remainingDays accurately and sends idempotent 5-day paid renewal/expiry reminders', async () => {
    const { accessToken: trialToken } = await registerSyntheticUser('trial_ui');
    const meTrial = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${trialToken}`);
    expect(meTrial.status).toBe(200);
    expect(meTrial.body.data.trial.status).toBe('ACTIVE');
    expect(meTrial.body.data.trial.remainingDays).toBeGreaterThanOrEqual(6);

    const { userId: renewUserId } = await registerSyntheticUser('renew_5d');
    const { userId: cancelEndUserId } = await registerSyntheticUser('cancel_5d');
    const { userId: farUserId } = await registerSyntheticUser('far_20d');

    const defaultPlan = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
    expect(defaultPlan).toBeTruthy();

    const in4Days = new Date(Date.now() + 4 * 86400_000);
    const in3Days = new Date(Date.now() + 3 * 86400_000);
    const in20Days = new Date(Date.now() + 20 * 86400_000);

    const activeRenewSub = await SubscriptionModel.create({
      userId: renewUserId,
      planId: defaultPlan!._id,
      planCode: defaultPlan!.code,
      planName: defaultPlan!.name,
      planTier: defaultPlan!.tier,
      amountPaise: defaultPlan!.amountPaise,
      currency: 'INR',
      status: 'ACTIVE',
      provider: 'RAZORPAY',
      providerSubscriptionId: `sub_s15_renew_${RUN_TAG}`,
      nextBillingAt: in4Days,
      currentPeriodEnd: in4Days,
      entitlementExpiresAt: in4Days,
      cancelAtCycleEnd: false,
    });
    const cancelEndingSub = await SubscriptionModel.create({
      userId: cancelEndUserId,
      planId: defaultPlan!._id,
      planCode: defaultPlan!.code,
      planName: defaultPlan!.name,
      planTier: defaultPlan!.tier,
      amountPaise: defaultPlan!.amountPaise,
      currency: 'INR',
      status: 'CANCEL_PENDING',
      provider: 'RAZORPAY',
      providerSubscriptionId: `sub_s15_cend_${RUN_TAG}`,
      entitlementExpiresAt: in3Days,
      currentPeriodEnd: in3Days,
      cancelAtCycleEnd: true,
    });
    const farSub = await SubscriptionModel.create({
      userId: farUserId,
      planId: defaultPlan!._id,
      planCode: defaultPlan!.code,
      planName: defaultPlan!.name,
      planTier: defaultPlan!.tier,
      amountPaise: defaultPlan!.amountPaise,
      currency: 'INR',
      status: 'ACTIVE',
      provider: 'RAZORPAY',
      providerSubscriptionId: `sub_s15_far_${RUN_TAG}`,
      nextBillingAt: in20Days,
      currentPeriodEnd: in20Days,
      entitlementExpiresAt: in20Days,
      cancelAtCycleEnd: false,
    });
    createdSubscriptionIds.push(activeRenewSub._id, cancelEndingSub._id, farSub._id);

    const firstReminderCount = await notifyUpcomingSubscriptionRenewals(200);
    expect(firstReminderCount).toBeGreaterThanOrEqual(2);

    const renewNotifs = await NotificationModel.find({
      recipientId: renewUserId,
      type: 'SUBSCRIPTION_RENEWAL_REMINDER',
    }).lean();
    expect(renewNotifs).toHaveLength(1);
    expect(renewNotifs[0].message).toContain('renews in 4 day(s)');

    const cancelNotifs = await NotificationModel.find({
      recipientId: cancelEndUserId,
      type: 'SUBSCRIPTION_RENEWAL_REMINDER',
    }).lean();
    expect(cancelNotifs).toHaveLength(1);
    expect(cancelNotifs[0].message).toContain('ends in 3 day(s)');

    expect(
      await NotificationModel.countDocuments({
        recipientId: farUserId,
        type: 'SUBSCRIPTION_RENEWAL_REMINDER',
      }),
    ).toBe(0);

    // Repeat notification check is strictly idempotent & sweep preserves 4-key contract
    const secondReminderCount = await notifyUpcomingSubscriptionRenewals(200);
    expect(secondReminderCount).toBe(0);

    const sweepRes = await runSubscriptionLifecycleSweep(50);
    expect(Object.keys(sweepRes).sort()).toEqual([
      'cancelPendingFinalized',
      'gracePeriodsExpired',
      'trialsExpired',
      'trialsWarned',
    ]);
  });

  it('3. Module B: normalizes Brand website URL (www.forgeindiaconnect.com), rejects SSRF/unsafe URLs, persists and clears optional fields safely', async () => {
    const { accessToken } = await registerSyntheticUser('brand');

    const saveRes = await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AGILA',
        industry: 'Forge india connect',
        description: '',
        website: 'www.forgeindiaconnect.com',
        requestVerification: true,
      });

    expect(saveRes.status).toBe(200);
    const profileId = saveRes.body.data.id as string;
    createdBrandProfileIds.push(new mongoose.Types.ObjectId(profileId));
    expect(saveRes.body.data.companyName).toBe('AGILA');
    expect(saveRes.body.data.website).toBe('https://www.forgeindiaconnect.com');
    expect(saveRes.body.data.verificationRequested).toBe(true);
    expect(saveRes.body.data.isVerified).toBe(false);

    // Reload persistence check
    const getRes = await request(app)
      .get('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.website).toBe('https://www.forgeindiaconnect.com');
    expect(getRes.body.data.description).toBeUndefined();

    // Update then explicitly clear optional fields without resurrecting old values
    await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AGILA',
        industry: 'Software',
        description: 'Temp desc',
        website: 'forgeindiaconnect.com',
        requestVerification: false,
      });

    const clearedRes = await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AGILA Updated',
        industry: '',
        description: '',
        website: '',
        requestVerification: false,
      });
    expect(clearedRes.status).toBe(200);
    expect(clearedRes.body.data.companyName).toBe('AGILA Updated');
    expect(clearedRes.body.data.description).toBeUndefined();
    expect(clearedRes.body.data.website).toBeUndefined();

    // Reject SSRF & javascript schemes
    const ssrfRes = await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AGILA',
        website: 'http://127.0.0.1:8080/internal',
      });
    expect(ssrfRes.status).toBe(400);

    const jsRes = await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AGILA',
        website: 'javascript:alert(1)',
      });
    expect(jsRes.status).toBe(400);
  });

  it('4. Module C: exposes AI readiness, prevents duplicate viewer jobs, translates EN->TA subtitles cleanly, and reports missing provider cleanly', async () => {
    const { userId: creatorId } = await registerSyntheticUser('tr_creator');
    const { accessToken: viewerToken } = await registerSyntheticUser('tr_viewer');

    const stored = await getLocalStorageAdapter().saveFile({
      folder: 'videos',
      originalName: `s15-${RUN_TAG}.mp4`,
      buffer: Buffer.from('stage15-synthetic-video-bytes'),
      mimeType: 'video/mp4',
    });
    createdLocalKeys.push(stored.key);

    const video = await VideoModel.create({
      creatorId,
      title: 'FIC VYONEX Tamil Translation Test',
      description: 'Testing on-demand TA translation and readiness',
      category: 'Startup Ideas',
      hashtags: ['vyonex'],
      originalLanguage: 'English',
      status: 'PUBLISHED',
      processingStatus: 'COMPLETED',
      durationSeconds: 30,
      fileSizeBytes: 29,
      mimeType: 'video/mp4',
      storageKey: stored.key,
      storageProvider: 'local',
      videoUrl: stored.url,
      publishedAt: new Date(),
    });
    createdVideoIds.push(video._id);

    // Without OPENAI_API_KEY & without overrides -> providerConfigured is false and on-demand returns 503 AI_PROVIDER_NOT_CONFIGURED
    const unconfGet = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/translations`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(unconfGet.status).toBe(200);
    expect(unconfGet.body.data.providerConfigured).toBe(false);
    expect(unconfGet.body.data.providerStatusReason).toContain('OPENAI_API_KEY');

    const unconfReq = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/translations/on-demand`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ targetLanguageCode: 'TA' });
    expect(unconfReq.status).toBe(503);
    expect(unconfReq.body.code).toBe('AI_PROVIDER_NOT_CONFIGURED');

    // Configure deterministic translation providers
    setTranslationProviderOverrides({
      audioProcessing: {
        extractAudioFromVideo: async ({ outputAudioPath }) => {
          const buf = Buffer.from('audio-pcm-mock');
          await fs.promises.writeFile(outputAudioPath, buf);
          return { durationSeconds: 30, sampleRateHz: 16000, channels: 1, sizeBytes: buf.length };
        },
        assembleDubbedAudio: async ({ segmentAudioFiles, outputAudioPath }) => {
          const buf = Buffer.from('dub-audio-mock');
          await fs.promises.writeFile(outputAudioPath, buf);
          return {
            audioBuffer: buf,
            durationSeconds: segmentAudioFiles.length > 0 ? 30 : 30,
            sizeBytes: buf.length,
          };
        },
      },
      languageDetection: {
        name: 'MOCK_DETECT',
        detectLanguage: async () => ({
          languageCode: 'EN',
          confidence: 0.99,
          providerName: 'MOCK_DETECT',
        }),
      },
      speechToText: {
        name: 'MOCK_STT',
        transcribeAudio: async () => ({
          detectedLanguageCode: 'EN',
          confidence: 0.99,
          segments: [
            {
              segmentId: 'seg_1',
              index: 0,
              startMs: 0,
              endMs: 4000,
              text: 'Welcome to FIC VYONEX.',
            },
          ],
          fullText: 'Welcome to FIC VYONEX.',
          providerName: 'MOCK_STT',
        }),
      },
      translation: {
        name: 'MOCK_TR',
        translateSegments: async ({ targetLanguageCode, segments }) => ({
          providerName: 'MOCK_TR',
          characterCount: 42,
          segments: segments.map((s, idx) => ({
            segmentId: s.segmentId,
            index: s.index ?? idx,
            startMs: s.startMs,
            endMs: s.endMs,
            sourceText: s.text,
            translatedText:
              targetLanguageCode === ('TA' as TranslationLanguageCode)
                ? 'எஃப்ஐசி வியோனெக்ஸுக்கு வரவேற்கிறோம்.'
                : s.text,
          })),
        }),
      },
    });

    const readyGet = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/translations`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(readyGet.status).toBe(200);
    expect(readyGet.body.data.providerConfigured).toBe(true);

    // Same-language returns ORIGINAL_LANGUAGE
    const sameLangRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/translations/on-demand`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ targetLanguageCode: 'EN' });
    expect(sameLangRes.status).toBe(200);
    expect(sameLangRes.body.data.outcome).toBe('ORIGINAL_LANGUAGE');

    // Viewer requests TA translation -> QUEUED
    const queueRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/translations/on-demand`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ targetLanguageCode: 'TA' });
    expect(queueRes.status).toBe(202);
    expect(queueRes.body.data.outcome).toBe('QUEUED');

    // Immediate duplicate TA request returns IN_PROGRESS (no duplicate job created)
    const dupRes = await request(app)
      .post(`/api/v1/videos/${video._id.toString()}/translations/on-demand`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ targetLanguageCode: 'TA' });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.outcome).toBe('IN_PROGRESS');

    await flushTranslationQueueForTests();

    const afterGet = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/translations`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(afterGet.status).toBe(200);
    const taTrack = afterGet.body.data.translations.find(
      (t: { targetLanguageCode: string }) => t.targetLanguageCode === 'TA',
    );
    expect(taTrack?.status).toBe('READY');
    expect(taTrack?.hasSubtitles).toBe(true);
    expect(taTrack?.hasDubbedAudio).toBe(false);

    const vttRes = await request(app)
      .get(`/api/v1/videos/${video._id.toString()}/translations/TA/subtitles?format=VTT`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(vttRes.status).toBe(200);
    expect(vttRes.body.data.content).toContain('வரவேற்கிறோம்');
  });

  it('5. Exposes non-secret Firebase FCM readiness and active device token status via GET /notifications/push-status', async () => {
    const { accessToken } = await registerSyntheticUser('push_diag');

    const beforeStatus = await request(app)
      .get('/api/v1/notifications/push-status')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(beforeStatus.status).toBe(200);
    expect(beforeStatus.body.data.fcmConfigured).toBe(false);
    expect(beforeStatus.body.data.activeDeviceCount).toBe(0);

    const tok = `fcm_s15_${RUN_TAG}_device_token_001`;
    const regRes = await request(app)
      .post('/api/v1/notifications/devices')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        token: tok,
        platform: 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
        deviceName: 'Pixel Test',
      });
    expect(regRes.status).toBe(201);
    createdDeviceTokenIds.push(new mongoose.Types.ObjectId(regRes.body.data.id as string));

    const activeStatus = await request(app)
      .get('/api/v1/notifications/push-status')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(activeStatus.status).toBe(200);
    expect(activeStatus.body.data.activeDeviceCount).toBe(1);

    await request(app)
      .post('/api/v1/notifications/devices/unregister')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ token: tok });

    const finalStatus = await request(app)
      .get('/api/v1/notifications/push-status')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(finalStatus.status).toBe(200);
    expect(finalStatus.body.data.activeDeviceCount).toBe(0);
  });
});
