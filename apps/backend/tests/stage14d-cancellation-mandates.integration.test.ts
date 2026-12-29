import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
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
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import {
  runSubscriptionLifecycleSweep,
  subscriptionService,
} from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_s14d_001';
const TEST_KEY_SECRET = 'rzp_test_secret_s14d_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_s14d_2026_test';
const TEST_PLAN_ID = 'plan_s14d_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('s14d.') && lower.endsWith('@vyonex.test.local');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

class Stage14dTestGateway implements IRazorpayGateway {
  public custCounter = 0;
  public subCounter = 0;
  public customersById = new Map<string, RazorpayGatewayCustomerResponse>();
  public subCustomerMap = new Map<string, string>();
  public subPlanMap = new Map<string, string>();
  public fetchedSubsStatus = new Map<string, { status: string; ended_at?: number | null }>();

  resetPerCase(): void {
    this.fetchedSubsStatus.clear();
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    this.custCounter += 1;
    const id = `cust_s14d_${RUN_TAG}_${this.custCounter}`;
    const cust: RazorpayGatewayCustomerResponse = {
      id,
      entity: 'customer',
      name: params.name,
      email: params.email,
      contact: params.contact,
      notes: { ...params.notes },
      created_at: Math.floor(Date.now() / 1000),
    };
    this.customersById.set(id, cust);
    return cust;
  }

  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    const existing = this.customersById.get(customerId);
    if (!existing) {
      throw new Error(`Customer ${customerId} does not exist`);
    }
    return existing;
  }

  async createOrder(params: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }) {
    return {
      id: `order_s14d_${RUN_TAG}_${Date.now()}`,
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
  }) {
    this.subCounter += 1;
    const id = `sub_s14d_${RUN_TAG}_${this.subCounter}`;
    this.subCustomerMap.set(id, params.customerId);
    this.subPlanMap.set(id, params.planId);
    return {
      id,
      plan_id: params.planId,
      customer_id: params.customerId,
      status: 'created',
      short_url: `https://rzp.io/i/${id}`,
    };
  }

  async fetchSubscription(subscriptionId: string) {
    const override = this.fetchedSubsStatus.get(subscriptionId);
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: this.subPlanMap.get(subscriptionId) ?? TEST_PLAN_ID,
      customer_id: this.subCustomerMap.get(subscriptionId),
      status: override?.status ?? 'active',
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
      charge_at: nowSec + 30 * 86400,
      ended_at: override?.ended_at ?? null,
    };
  }

  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: 14900,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      vpa: 's14d@okaxis',
      token_id: `tok_${paymentId}`,
    };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean) {
    return {
      id: subscriptionId,
      status: cancelAtCycleEnd ? 'active' : 'cancelled',
      ended_at: cancelAtCycleEnd ? null : Math.floor(Date.now() / 1000),
    };
  }

  async createRefund(params: { paymentId: string; amountPaise: number }) {
    return {
      id: `rfnd_s14d_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe('Stage 14D: Subscription Cancellation & Mandate Synchronization (Isolated vyonex_test)', () => {
  const app = createApp();
  const gateway = new Stage14dTestGateway();

  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedSubIds: mongoose.Types.ObjectId[] = [];
  const trackedSubIdStrings = new Set<string>();
  const trackedProviderSubIds = new Set<string>();
  const trackedWebhookEventIds = new Set<string>();

  const ENV_KEYS = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'RAZORPAY_PLAN_ID_MONTHLY',
    'RAZORPAY_MODE',
  ] as const;
  const savedEnv: Record<string, string | undefined> = {};

  let preExistingConfigDoc: Record<string, unknown> | null = null;
  let preExistingPlanDocs: Array<Record<string, unknown>> = [];
  let preExistingEntitlementDocs: Array<Record<string, unknown>> = [];
  let initialUserCount = 0;
  let initialRoleCount = 0;
  let initialPermissionCount = 0;
  let monthlyPlanId!: mongoose.Types.ObjectId;
  let eventSeq = 0;

  function assertSafeDbAndEmail(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Safety abort: connected DB is "${mongoose.connection.name}", expected "vyonex_test"`,
      );
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `Safety abort: email provider is "${getActiveEmailProvider().providerName}", expected "noop"`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): void {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedUserIdStrings.has(hex)) {
      trackedUserIdStrings.add(hex);
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Email(email));
  }

  function trackSubscription(subId: string | mongoose.Types.ObjectId, providerSubId?: string): void {
    const objId = typeof subId === 'string' ? new mongoose.Types.ObjectId(subId) : subId;
    const hex = objId.toString();
    if (!trackedSubIdStrings.has(hex)) {
      trackedSubIdStrings.add(hex);
      trackedSubIds.push(objId);
    }
    if (providerSubId) trackedProviderSubIds.add(providerSubId);
  }

  async function registerSyntheticUser(label: string) {
    assertSafeDbAndEmail();
    const email = `s14d.${label}.${RUN_TAG}@vyonex.test.local`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage14D ${label}`,
        email,
        password: 'Password@123',
        roles: [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.FREELANCER],
        preferredLanguage: 'en',
      });
    expect(reg.status).toBe(201);
    const userId = reg.body.data.user.id as string;
    const accessToken = reg.body.data.tokens.accessToken as string;
    trackUser(userId, email);
    return { userId, email, accessToken };
  }

  async function seedPaidActiveSubscription(params: {
    userId: string;
    label: string;
    status?:
      | 'ACTIVE'
      | 'TRIALING'
      | 'CREATED'
      | 'AUTHENTICATION_PENDING'
      | 'PAST_DUE'
      | 'CANCEL_PENDING'
      | 'CANCELLED'
      | 'EXPIRED'
      | 'SUSPENDED';
    currentPeriodEnd?: Date;
    entitlementExpiresAt?: Date;
    trialExpiresAt?: Date;
    gracePeriodEndsAt?: Date;
    nextBillingAt?: Date;
    tokenId?: string;
    mandateStatus?: 'ACTIVE' | 'REVOKED' | 'CANCELLED' | 'PENDING_AUTHORIZATION';
    withPaidPayment?: boolean;
  }) {
    const providerCustomerId = `cust_s14d_${params.label}_${RUN_TAG}`;
    const providerSubscriptionId = `sub_s14d_${params.label}_${RUN_TAG}`;
    const tokenId = params.tokenId ?? `tok_s14d_${params.label}_${RUN_TAG}`;

    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(params.userId) },
      { $set: { razorpayCustomerId: providerCustomerId } },
    );

    const sub = await SubscriptionModel.create({
      userId: new mongoose.Types.ObjectId(params.userId),
      planId: monthlyPlanId,
      planCode: 'PREMIUM_MONTHLY',
      planName: 'FIC VYONEX Pro Monthly',
      planTier: 'PREMIUM',
      amountPaise: 14900,
      currency: 'INR',
      status: params.status ?? 'ACTIVE',
      provider: 'RAZORPAY',
      providerCustomerId,
      providerSubscriptionId,
      mandateStatus: params.mandateStatus ?? 'ACTIVE',
      currentPeriodStart: new Date(Date.now() - 5 * 86400_000),
      currentPeriodEnd: params.currentPeriodEnd,
      entitlementExpiresAt: params.entitlementExpiresAt,
      trialExpiresAt: params.trialExpiresAt,
      gracePeriodEndsAt: params.gracePeriodEndsAt,
      nextBillingAt: params.nextBillingAt,
    });

    if (params.withPaidPayment !== false) {
      await SubscriptionTrialModel.updateOne(
        { userId: new mongoose.Types.ObjectId(params.userId) },
        { $set: { status: 'CONVERTED', convertedAt: new Date(Date.now() - 5 * 86400_000) } },
      );
      const payment = await SubscriptionPaymentModel.create({
        internalPaymentRef: `PAY_S14D_${params.label}_${RUN_TAG}`,
        subscriptionId: sub._id,
        userId: new mongoose.Types.ObjectId(params.userId),
        amountPaise: 14900,
        currency: 'INR',
        status: 'CAPTURED',
        paymentMethodCategory: 'UPI_AUTOPAY',
        providerPaymentId: `pay_s14d_${params.label}_${RUN_TAG}`,
        providerSubscriptionId,
        transactionDate: new Date(Date.now() - 5 * 86400_000),
      });
      sub.lastSuccessfulPaymentId = payment._id;
      await sub.save();
    }

    const mandate = await SubscriptionMandateModel.create({
      subscriptionId: sub._id,
      userId: new mongoose.Types.ObjectId(params.userId),
      providerSubscriptionId,
      methodCategory: 'UPI_AUTOPAY',
      providerTokenId: tokenId,
      maxAmountPaise: 14900,
      frequency: 'monthly',
      status: params.mandateStatus ?? 'ACTIVE',
      authorizedAt: new Date(Date.now() - 5 * 86400_000),
    });

    trackSubscription(sub._id, providerSubscriptionId);
    return { sub, mandate, providerCustomerId, providerSubscriptionId, tokenId };
  }

  async function sendSignedWebhook(
    payload: Record<string, unknown>,
    customEventId?: string,
  ) {
    eventSeq += 1;
    const eventId = customEventId ?? `evt_s14d_${RUN_TAG}_${eventSeq}`;
    trackedWebhookEventIds.add(eventId);
    const rawBody = JSON.stringify(payload);
    const sig = signWebhook(rawBody);
    return request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', eventId)
      .set('content-type', 'application/json')
      .send(rawBody);
  }

  async function restoreSharedConfigPlansAndEntitlements(): Promise<void> {
    if (preExistingConfigDoc) {
      await SubscriptionPlatformConfigModel.replaceOne(
        { _id: preExistingConfigDoc._id },
        preExistingConfigDoc,
        { upsert: true },
      );
    } else {
      await SubscriptionPlatformConfigModel.deleteOne({ singletonKey: 'GLOBAL' });
    }

    const prePlanIds = preExistingPlanDocs.map((d) => d._id);
    if (prePlanIds.length > 0) {
      await SubscriptionPlanModel.deleteMany({ _id: { $nin: prePlanIds } });
      for (const d of preExistingPlanDocs) {
        await SubscriptionPlanModel.replaceOne({ _id: d._id }, d, { upsert: true });
      }
    } else {
      await SubscriptionPlanModel.deleteMany({
        code: {
          $in: [
            'PREMIUM_MONTHLY',
            'FREE_BASIC',
            'PREMIUM_YEARLY',
            'BUSINESS_MONTHLY',
            'ENTERPRISE_MONTHLY',
          ],
        },
      });
    }

    const preEntIds = preExistingEntitlementDocs.map((d) => d._id);
    if (preEntIds.length > 0) {
      await SubscriptionEntitlementModel.deleteMany({ _id: { $nin: preEntIds } });
      for (const d of preExistingEntitlementDocs) {
        await SubscriptionEntitlementModel.replaceOne({ _id: d._id }, d, { upsert: true });
      }
    } else {
      await SubscriptionEntitlementModel.deleteMany({
        featureKey: {
          $in: [
            'VIDEO_FEED',
            'ADVANCED_VIDEO_ANALYTICS',
            'PROJECT_MARKETPLACE',
            'DIRECT_MESSAGING',
            'SPONSORSHIP_MARKETPLACE',
            'SPONSOR_CAMPAIGN_MANAGEMENT',
            'CREATOR_PRO_ANALYTICS',
            'BRAND_CAMPAIGN_ANALYTICS',
            'AFFILIATE_PRO_TOOLS',
            'AI_VIDEO_SUBTITLES',
            'AI_AUDIO_DUBBING',
            'BUSINESS_LEAD_CRM',
          ],
        },
      });
    }
  }

  async function cleanupTrackedSyntheticRecords(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    assertSafeDbAndEmail();

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isSyntheticEmail(u.email)) {
          throw new Error(`Safety abort: user ${u._id.toString()} is non-synthetic`);
        }
      }
    }

    const dbSubs = trackedUserIds.length
      ? await SubscriptionModel.find({ userId: { $in: trackedUserIds } })
          .select('_id providerSubscriptionId')
          .lean()
      : [];
    for (const s of dbSubs) {
      trackSubscription(s._id, s.providerSubscriptionId);
    }

    if (trackedWebhookEventIds.size > 0 || trackedProviderSubIds.size > 0) {
      await SubscriptionWebhookEventModel.deleteMany({
        $or: [
          { eventId: { $in: Array.from(trackedWebhookEventIds) } },
          { providerSubscriptionId: { $in: Array.from(trackedProviderSubIds) } },
        ],
      });
    }

    if (trackedUserIds.length > 0) {
      const targetStrings = [...Array.from(trackedUserIdStrings), ...Array.from(trackedSubIdStrings)];
      await Promise.all([
        SubscriptionRefundModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionInvoiceModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionPaymentModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionMandateModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionStatusHistoryModel.deleteMany({
          $or: [{ subscriptionId: { $in: trackedSubIds } }, { userId: { $in: trackedUserIds } }],
        }),
        SubscriptionModel.deleteMany({
          $or: [{ _id: { $in: trackedSubIds } }, { userId: { $in: trackedUserIds } }],
        }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } }),
        AdminAuditLogModel.deleteMany({
          $or: [{ actorId: { $in: trackedUserIds } }, { targetId: { $in: targetStrings } }],
        }),
        NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } }),
        RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: trackedUserIds } }),
      ]);
      await UserModel.deleteMany({ _id: { $in: trackedUserIds } });
    }

    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
  }

  beforeAll(async () => {
    for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
    await setupAtlasTestEnvironment();

    try {
      assertSafeDbAndEmail();
      process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
      process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
      process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
      process.env.RAZORPAY_PLAN_ID_MONTHLY = TEST_PLAN_ID;
      process.env.RAZORPAY_MODE = 'test';
      resetEnvCache();
      setRazorpayGatewayAdapter(gateway);

      preExistingConfigDoc = (await SubscriptionPlatformConfigModel.findOne({
        singletonKey: 'GLOBAL',
      }).lean()) as Record<string, unknown> | null;
      preExistingPlanDocs = (await SubscriptionPlanModel.find().lean()) as Array<
        Record<string, unknown>
      >;
      preExistingEntitlementDocs = (await SubscriptionEntitlementModel.find().lean()) as Array<
        Record<string, unknown>
      >;
      initialUserCount = await UserModel.countDocuments();
      initialRoleCount = await RoleModel.countDocuments();
      initialPermissionCount = await PermissionModel.countDocuments();

      await Promise.all([UserModel.createIndexes(), SubscriptionModel.createIndexes()]);
      await subscriptionService.ensureDefaultPlansAndConfig();
      await entitlementService.ensureDefaultEntitlements();

      const monthlyPlan = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
      if (!monthlyPlan) {
        throw new Error('PREMIUM_MONTHLY plan missing after ensureDefaultPlansAndConfig');
      }
      monthlyPlanId = monthlyPlan._id;
    } catch (err) {
      setRazorpayGatewayAdapter(null);
      for (const k of ENV_KEYS) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
      throw err;
    }
  }, 30000);

  beforeEach(() => {
    assertSafeDbAndEmail();
    gateway.resetPerCase();
  });

  afterAll(async () => {
    try {
      await cleanupTrackedSyntheticRecords();
      await restoreSharedConfigPlansAndEntitlements();

      expect(await UserModel.countDocuments()).toBe(initialUserCount);
      expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
      expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);
    } finally {
      setRazorpayGatewayAdapter(null);
      for (const k of ENV_KEYS) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
    }
  }, 30000);

  it('Scenario 1: Active paid subscription cancelled ordinarily retains paid access (CANCEL_PENDING) and does not falsely mark mandate REVOKED', async () => {
    const user = await registerSyntheticUser('sc1');
    const periodEnd = new Date(Date.now() + 20 * 86400_000);
    const { sub, mandate, providerCustomerId, providerSubscriptionId } =
      await seedPaidActiveSubscription({
        userId: user.userId,
        label: 'sc1',
        currentPeriodEnd: periodEnd,
        entitlementExpiresAt: periodEnd,
        nextBillingAt: periodEnd,
      });

    const whRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
            source: 'api',
            // Attempted extended current_end in webhook must NOT extend paid entitlement
            current_end: Math.floor((Date.now() + 90 * 86400_000) / 1000),
          },
        },
      },
    });
    expect(whRes.status).toBe(200);
    expect(whRes.body.data.status).toBe('PROCESSED');

    const updatedSub = await SubscriptionModel.findById(sub._id).lean();
    expect(updatedSub?.status).toBe('CANCEL_PENDING');
    expect(updatedSub?.cancelAtCycleEnd).toBe(true);
    expect(updatedSub?.currentPeriodEnd?.getTime()).toBe(periodEnd.getTime());
    expect(updatedSub?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect(updatedSub?.nextBillingAt).toBeUndefined();
    expect(updatedSub?.mandateStatus).toBe('ACTIVE');

    const unchangedMandate = await SubscriptionMandateModel.findById(mandate._id).lean();
    expect(unchangedMandate?.status).toBe('ACTIVE');

    const entRes = await request(app)
      .get('/api/v1/subscriptions/me/entitlements')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(entRes.status).toBe(200);
    expect(entRes.body.data.hasActiveSubscriptionOrTrial).toBe(true);
    expect(entRes.body.data.effectiveTier).toBe('PREMIUM');
    expect(entRes.body.data.features?.BUSINESS_LEAD_CRM?.allowed).toBe(true);

    const crmRes = await request(app)
      .get('/api/v1/leads/analytics/overview')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(crmRes.status).toBe(200);
  });

  it('Scenario 2: subscription.cancelled with confirmed mandate revocation retains paid cycle (CANCEL_PENDING) and marks mandate REVOKED', async () => {
    const user = await registerSyntheticUser('sc2');
    const periodEnd = new Date(Date.now() + 18 * 86400_000);
    const { sub, mandate, providerCustomerId, providerSubscriptionId, tokenId } =
      await seedPaidActiveSubscription({
        userId: user.userId,
        label: 'sc2',
        currentPeriodEnd: periodEnd,
        entitlementExpiresAt: periodEnd,
      });

    const whRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
            source: 'mandate_revoked',
          },
        },
        token: {
          entity: {
            id: tokenId,
            status: 'cancelled',
          },
        },
      },
    });
    expect(whRes.status).toBe(200);

    const updatedSub = await SubscriptionModel.findById(sub._id).lean();
    expect(updatedSub?.status).toBe('CANCEL_PENDING');
    expect(updatedSub?.cancelAtCycleEnd).toBe(true);
    expect(updatedSub?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect(updatedSub?.mandateStatus).toBe('REVOKED');

    const updatedMandate = await SubscriptionMandateModel.findById(mandate._id).lean();
    expect(updatedMandate?.status).toBe('REVOKED');
    expect(updatedMandate?.revokedAt).toBeInstanceOf(Date);

    const crmRes = await request(app)
      .get('/api/v1/leads/analytics/overview')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(crmRes.status).toBe(200);
  });

  it('Scenario 3: subscription.cancelled on unpaid trial, incomplete CREATED, and expired PAST_DUE immediately cancels and revokes CRM access', async () => {
    const trialUser = await registerSyntheticUser('sc3_trial');
    const futureTrialEnd = new Date(Date.now() + 5 * 86400_000);
    const trialSeed = await seedPaidActiveSubscription({
      userId: trialUser.userId,
      label: 'sc3_trial',
      status: 'TRIALING',
      trialExpiresAt: futureTrialEnd,
      entitlementExpiresAt: futureTrialEnd,
      withPaidPayment: false,
    });

    const createdUser = await registerSyntheticUser('sc3_created');
    const createdSeed = await seedPaidActiveSubscription({
      userId: createdUser.userId,
      label: 'sc3_created',
      status: 'CREATED',
      mandateStatus: 'PENDING_AUTHORIZATION',
      withPaidPayment: false,
    });

    const pastDueUser = await registerSyntheticUser('sc3_pastdue');
    const expiredPeriod = new Date(Date.now() - 2 * 86400_000);
    const graceWindow = new Date(Date.now() + 2 * 86400_000);
    const pastDueSeed = await seedPaidActiveSubscription({
      userId: pastDueUser.userId,
      label: 'sc3_pastdue',
      status: 'PAST_DUE',
      currentPeriodEnd: expiredPeriod,
      entitlementExpiresAt: expiredPeriod,
      gracePeriodEndsAt: graceWindow,
    });

    // Ensure registration's standalone 7-day trial is not masking subscription revocation checks
    await SubscriptionTrialModel.updateMany(
      {
        userId: {
          $in: [
            new mongoose.Types.ObjectId(trialUser.userId),
            new mongoose.Types.ObjectId(createdUser.userId),
            new mongoose.Types.ObjectId(pastDueUser.userId),
          ],
        },
      },
      { $set: { status: 'EXPIRED', expiresAt: expiredPeriod } },
    );

    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: trialSeed.providerSubscriptionId,
            customer_id: trialSeed.providerCustomerId,
            status: 'cancelled',
            source: 'api',
          },
        },
      },
    });
    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: createdSeed.providerSubscriptionId,
            customer_id: createdSeed.providerCustomerId,
            status: 'cancelled',
            source: 'dashboard',
          },
        },
      },
    });
    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: pastDueSeed.providerSubscriptionId,
            customer_id: pastDueSeed.providerCustomerId,
            status: 'cancelled',
            cancellation_reason: 'mandate_revoked',
          },
        },
      },
    });

    const dbTrial = await SubscriptionModel.findById(trialSeed.sub._id).lean();
    expect(dbTrial?.status).toBe('CANCELLED');
    expect(dbTrial?.cancelAtCycleEnd).toBe(false);
    // Subscription and mandate states are uncoupled: ordinary cancellation without revocation proof preserves mandate state
    expect(dbTrial?.mandateStatus).toBe('ACTIVE');
    expect(dbTrial?.entitlementExpiresAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await SubscriptionMandateModel.findById(trialSeed.mandate._id).lean())?.status).toBe(
      'ACTIVE',
    );

    const dbCreated = await SubscriptionModel.findById(createdSeed.sub._id).lean();
    expect(dbCreated?.status).toBe('CANCELLED');
    expect(dbCreated?.mandateStatus).toBe('PENDING_AUTHORIZATION');
    expect((await SubscriptionMandateModel.findById(createdSeed.mandate._id).lean())?.status).toBe(
      'PENDING_AUTHORIZATION',
    );

    const dbPastDue = await SubscriptionModel.findById(pastDueSeed.sub._id).lean();
    expect(dbPastDue?.status).toBe('CANCELLED');
    expect(dbPastDue?.gracePeriodEndsAt).toBeUndefined();
    expect(dbPastDue?.mandateStatus).toBe('REVOKED');
    expect((await SubscriptionMandateModel.findById(pastDueSeed.mandate._id).lean())?.status).toBe(
      'REVOKED',
    );

    for (const u of [trialUser, createdUser, pastDueUser]) {
      const ent = await request(app)
        .get('/api/v1/subscriptions/me/entitlements')
        .set('Authorization', `Bearer ${u.accessToken}`);
      expect(ent.status).toBe(200);
      expect(ent.body.data.hasActiveSubscriptionOrTrial).toBe(false);
      expect(ent.body.data.features?.BUSINESS_LEAD_CRM?.allowed).toBe(false);

      const crm = await request(app)
        .get('/api/v1/leads/analytics/overview')
        .set('Authorization', `Bearer ${u.accessToken}`);
      expect(crm.status).toBe(402);
    }
  });

  it('Scenario 4: CANCEL_PENDING revokes access once entitlementExpiresAt elapses and lifecycle sweep finalizes to CANCELLED', async () => {
    const user = await registerSyntheticUser('sc4');
    const shortEnd = new Date(Date.now() + 60_000);
    const { sub, providerCustomerId, providerSubscriptionId } = await seedPaidActiveSubscription({
      userId: user.userId,
      label: 'sc4',
      currentPeriodEnd: shortEnd,
      entitlementExpiresAt: shortEnd,
    });

    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
          },
        },
      },
    });

    // While future, access works
    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${user.accessToken}`)
      ).status,
    ).toBe(200);

    // Simulate cycle end elapsed
    const pastTime = new Date(Date.now() - 10_000);
    await SubscriptionModel.updateOne(
      { _id: sub._id },
      { $set: { currentPeriodEnd: pastTime, entitlementExpiresAt: pastTime } },
    );

    const entAfter = await request(app)
      .get('/api/v1/subscriptions/me/entitlements')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(entAfter.body.data.hasActiveSubscriptionOrTrial).toBe(false);
    expect(entAfter.body.data.features?.BUSINESS_LEAD_CRM?.allowed).toBe(false);

    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${user.accessToken}`)
      ).status,
    ).toBe(402);

    await runSubscriptionLifecycleSweep(500);

    const finalized = await SubscriptionModel.findById(sub._id).lean();
    expect(finalized?.status).toBe('CANCELLED');
  });

  it('Scenario 5: token.cancelled followed by ordinary subscription.cancelled keeps mandate REVOKED and preserves paid cycle', async () => {
    const user = await registerSyntheticUser('sc5');
    const periodEnd = new Date(Date.now() + 14 * 86400_000);
    const { sub, mandate, providerCustomerId, providerSubscriptionId, tokenId } =
      await seedPaidActiveSubscription({
        userId: user.userId,
        label: 'sc5',
        currentPeriodEnd: periodEnd,
        entitlementExpiresAt: periodEnd,
      });

    const t0 = Math.floor(Date.now() / 1000);
    await sendSignedWebhook({
      event: 'token.cancelled',
      created_at: t0,
      payload: {
        subscription: { entity: { id: providerSubscriptionId, customer_id: providerCustomerId } },
        token: { entity: { id: tokenId, status: 'cancelled' } },
      },
    });

    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: t0 + 10,
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
            source: 'api',
          },
        },
      },
    });

    const updatedSub = await SubscriptionModel.findById(sub._id).lean();
    expect(updatedSub?.status).toBe('CANCEL_PENDING');
    expect(updatedSub?.mandateStatus).toBe('REVOKED');
    expect(updatedSub?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect((await SubscriptionMandateModel.findById(mandate._id).lean())?.status).toBe('REVOKED');
  });

  it('Scenario 6: ordinary subscription.cancelled followed by token.cancelled upgrades mandateStatus to REVOKED while keeping CANCEL_PENDING paid period', async () => {
    const user = await registerSyntheticUser('sc6');
    const periodEnd = new Date(Date.now() + 12 * 86400_000);
    const { sub, mandate, providerCustomerId, providerSubscriptionId, tokenId } =
      await seedPaidActiveSubscription({
        userId: user.userId,
        label: 'sc6',
        currentPeriodEnd: periodEnd,
        entitlementExpiresAt: periodEnd,
      });

    const t0 = Math.floor(Date.now() / 1000);
    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: t0,
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
            source: 'dashboard',
          },
        },
      },
    });

    expect((await SubscriptionModel.findById(sub._id).lean())?.mandateStatus).toBe('ACTIVE');

    await sendSignedWebhook({
      event: 'token.cancelled',
      created_at: t0 + 10,
      payload: {
        subscription: { entity: { id: providerSubscriptionId, customer_id: providerCustomerId } },
        token: { entity: { id: tokenId, status: 'cancelled' } },
      },
    });

    const updatedSub = await SubscriptionModel.findById(sub._id).lean();
    expect(updatedSub?.status).toBe('CANCEL_PENDING');
    expect(updatedSub?.mandateStatus).toBe('REVOKED');
    expect(updatedSub?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect((await SubscriptionMandateModel.findById(mandate._id).lean())?.status).toBe('REVOKED');
  });

  it('Scenario 7: Multi-mandate isolation & cross-subscription token spoofing prevention', async () => {
    const userA = await registerSyntheticUser('sc7_a');
    const userB = await registerSyntheticUser('sc7_b');
    const periodEnd = new Date(Date.now() + 15 * 86400_000);

    const seedA = await seedPaidActiveSubscription({
      userId: userA.userId,
      label: 'sc7_a',
      currentPeriodEnd: periodEnd,
      entitlementExpiresAt: periodEnd,
      tokenId: `tok_s14d_sc7_a_target_${RUN_TAG}`,
    });

    // Second mandate on same subscription (e.g. a separate/replacement mandate token)
    const secondaryMandateA = await SubscriptionMandateModel.create({
      subscriptionId: seedA.sub._id,
      userId: new mongoose.Types.ObjectId(userA.userId),
      providerSubscriptionId: seedA.providerSubscriptionId,
      methodCategory: 'CARD_RECURRING',
      providerTokenId: `tok_s14d_sc7_a_other_${RUN_TAG}`,
      maxAmountPaise: 14900,
      frequency: 'monthly',
      status: 'ACTIVE',
      authorizedAt: new Date(),
    });

    const seedB = await seedPaidActiveSubscription({
      userId: userB.userId,
      label: 'sc7_b',
      currentPeriodEnd: periodEnd,
      entitlementExpiresAt: periodEnd,
      tokenId: `tok_s14d_sc7_b_${RUN_TAG}`,
    });

    // 1. Spoofing attempt: subscription.cancelled for subA referencing userB's tokenId must NOT mutate either sub or mandate
    const spoofRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: seedA.providerSubscriptionId,
            customer_id: seedA.providerCustomerId,
            status: 'cancelled',
            source: 'mandate_revoked',
          },
        },
        token: { entity: { id: seedB.tokenId, status: 'cancelled' } },
      },
    });
    expect(spoofRes.status).toBe(200);
    expect((await SubscriptionModel.findById(seedA.sub._id).lean())?.status).toBe('ACTIVE');
    expect((await SubscriptionMandateModel.findById(seedB.mandate._id).lean())?.status).toBe(
      'ACTIVE',
    );

    // 2. Scoped revocation for seedA's target token must leave secondaryMandateA & seedB untouched
    await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000) + 5,
      payload: {
        subscription: {
          entity: {
            id: seedA.providerSubscriptionId,
            customer_id: seedA.providerCustomerId,
            status: 'cancelled',
            source: 'mandate_revoked',
          },
        },
        token: { entity: { id: seedA.tokenId, status: 'cancelled' } },
      },
    });

    expect((await SubscriptionMandateModel.findById(seedA.mandate._id).lean())?.status).toBe(
      'REVOKED',
    );
    expect((await SubscriptionMandateModel.findById(secondaryMandateA._id).lean())?.status).toBe(
      'ACTIVE',
    );
    expect((await SubscriptionMandateModel.findById(seedB.mandate._id).lean())?.status).toBe(
      'ACTIVE',
    );
  });

  it('Scenario 8: Duplicate webhook eventId and out-of-order stale events are safely ignored without duplicating history or notifications', async () => {
    const user = await registerSyntheticUser('sc8');
    const periodEnd = new Date(Date.now() + 20 * 86400_000);
    const { sub, providerCustomerId, providerSubscriptionId } = await seedPaidActiveSubscription({
      userId: user.userId,
      label: 'sc8',
      currentPeriodEnd: periodEnd,
      entitlementExpiresAt: periodEnd,
    });

    const tNow = Math.floor(Date.now() / 1000);
    await SubscriptionModel.updateOne(
      { _id: sub._id },
      { $set: { lastWebhookEventAt: new Date(tNow * 1000) } },
    );

    // Stale event (older than lastWebhookEventAt) -> IGNORED_STALE
    const staleRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: tNow - 300,
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
          },
        },
      },
    });
    expect(staleRes.status).toBe(200);
    expect(staleRes.body.data.status).toBe('IGNORED_STALE');
    expect((await SubscriptionModel.findById(sub._id).lean())?.status).toBe('ACTIVE');

    // Valid event with fixed eventId sent twice -> PROCESSED then IGNORED_DUPLICATE
    const fixedEvtId = `evt_s14d_dup_${RUN_TAG}`;
    const payload = {
      event: 'subscription.cancelled',
      created_at: tNow + 60,
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: providerCustomerId,
            status: 'cancelled',
          },
        },
      },
    };
    const first = await sendSignedWebhook(payload, fixedEvtId);
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe('PROCESSED');

    const second = await sendSignedWebhook(payload, fixedEvtId);
    expect(second.status).toBe(200);
    expect(second.body.data.status).toBe('IGNORED_DUPLICATE');

    const histories = await SubscriptionStatusHistoryModel.find({
      subscriptionId: sub._id,
      toStatus: 'CANCEL_PENDING',
    }).lean();
    expect(histories).toHaveLength(1);
  });

  it('Scenario 9: Invalid webhook signature fails closed and mismatched customer_id cannot hijack or mutate subscription', async () => {
    const user = await registerSyntheticUser('sc9');
    const periodEnd = new Date(Date.now() + 20 * 86400_000);
    const { sub, mandate, providerCustomerId, providerSubscriptionId } =
      await seedPaidActiveSubscription({
        userId: user.userId,
        label: 'sc9',
        currentPeriodEnd: periodEnd,
        entitlementExpiresAt: periodEnd,
      });

    const badSigRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'invalid_signature_value')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ event: 'subscription.cancelled' }));
    expect(badSigRes.status).toBe(400);

    const mismatchRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: providerSubscriptionId,
            customer_id: `cust_wrong_owner_${RUN_TAG}`,
            status: 'cancelled',
            source: 'mandate_revoked',
          },
        },
      },
    });
    expect(mismatchRes.status).toBe(409);

    const unchangedSub = await SubscriptionModel.findById(sub._id).lean();
    expect(unchangedSub?.status).toBe('ACTIVE');
    expect(unchangedSub?.providerCustomerId).toBe(providerCustomerId);
    expect((await SubscriptionMandateModel.findById(mandate._id).lean())?.status).toBe('ACTIVE');
  });

  it('Scenario 10: Terminal states (EXPIRED, SUSPENDED, already CANCELLED) are never reopened or extended by cancellation webhooks', async () => {
    const expUser = await registerSyntheticUser('sc10_exp');
    const suspUser = await registerSyntheticUser('sc10_susp');
    const cancUser = await registerSyntheticUser('sc10_canc');
    const pastEnd = new Date(Date.now() - 3 * 86400_000);

    const expSeed = await seedPaidActiveSubscription({
      userId: expUser.userId,
      label: 'sc10_exp',
      status: 'EXPIRED',
      currentPeriodEnd: pastEnd,
      entitlementExpiresAt: pastEnd,
    });
    const suspSeed = await seedPaidActiveSubscription({
      userId: suspUser.userId,
      label: 'sc10_susp',
      status: 'SUSPENDED',
      currentPeriodEnd: pastEnd,
      entitlementExpiresAt: pastEnd,
    });
    const cancSeed = await seedPaidActiveSubscription({
      userId: cancUser.userId,
      label: 'sc10_canc',
      status: 'CANCELLED',
      currentPeriodEnd: new Date(Date.now() + 10 * 86400_000),
      entitlementExpiresAt: pastEnd,
    });

    for (const seed of [expSeed, suspSeed, cancSeed]) {
      await sendSignedWebhook({
        event: 'subscription.cancelled',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          subscription: {
            entity: {
              id: seed.providerSubscriptionId,
              customer_id: seed.providerCustomerId,
              status: 'cancelled',
              current_end: Math.floor((Date.now() + 30 * 86400_000) / 1000),
            },
          },
        },
      });
    }

    const dbExp = await SubscriptionModel.findById(expSeed.sub._id).lean();
    expect(dbExp?.status).toBe('EXPIRED');
    expect(dbExp?.entitlementExpiresAt?.getTime()).toBe(pastEnd.getTime());

    const dbSusp = await SubscriptionModel.findById(suspSeed.sub._id).lean();
    expect(dbSusp?.status).toBe('SUSPENDED');
    expect(dbSusp?.entitlementExpiresAt?.getTime()).toBe(pastEnd.getTime());

    const dbCanc = await SubscriptionModel.findById(cancSeed.sub._id).lean();
    expect(dbCanc?.status).toBe('CANCELLED');
    expect(dbCanc?.entitlementExpiresAt?.getTime()).toBe(pastEnd.getTime());
  });

  it('Scenario 11: External revocation via token-only token.cancelled and recurring_details.status=revoked immediately marks mandate REVOKED while preserving paid access', async () => {
    const userA = await registerSyntheticUser('sc11_token_only');
    const userB = await registerSyntheticUser('sc11_recurring');
    const periodEnd = new Date(Date.now() + 21 * 86400_000);

    const seedA = await seedPaidActiveSubscription({
      userId: userA.userId,
      label: 'sc11_a',
      currentPeriodEnd: periodEnd,
      entitlementExpiresAt: periodEnd,
      nextBillingAt: periodEnd,
    });
    const seedB = await seedPaidActiveSubscription({
      userId: userB.userId,
      label: 'sc11_b',
      currentPeriodEnd: periodEnd,
      entitlementExpiresAt: periodEnd,
      nextBillingAt: periodEnd,
    });

    // 1. Token-only token.cancelled payload (no subscription.entity)
    const tokOnlyRes = await sendSignedWebhook({
      event: 'token.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        token: {
          entity: {
            id: seedA.tokenId,
            customer_id: seedA.providerCustomerId,
            status: 'cancelled',
          },
        },
      },
    });
    expect(tokOnlyRes.status).toBe(200);
    expect(tokOnlyRes.body.data.status).toBe('PROCESSED');

    const dbSubA = await SubscriptionModel.findById(seedA.sub._id).lean();
    expect(dbSubA?.status).toBe('CANCEL_PENDING');
    expect(dbSubA?.mandateStatus).toBe('REVOKED');
    expect(dbSubA?.cancelAtCycleEnd).toBe(true);
    expect(dbSubA?.nextBillingAt).toBeUndefined();
    expect(dbSubA?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect((await SubscriptionMandateModel.findById(seedA.mandate._id).lean())?.status).toBe(
      'REVOKED',
    );
    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${userA.accessToken}`)
      ).status,
    ).toBe(200);

    // 2. subscription.cancelled with recurring_details.status = 'revoked' and no source field
    const recRes = await sendSignedWebhook({
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: seedB.providerSubscriptionId,
            customer_id: seedB.providerCustomerId,
            status: 'cancelled',
          },
        },
        token: {
          entity: {
            id: seedB.tokenId,
            customer_id: seedB.providerCustomerId,
            status: 'confirmed',
            recurring_details: { status: 'revoked' },
          },
        },
      },
    });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.status).toBe('PROCESSED');

    const dbSubB = await SubscriptionModel.findById(seedB.sub._id).lean();
    expect(dbSubB?.status).toBe('CANCEL_PENDING');
    expect(dbSubB?.mandateStatus).toBe('REVOKED');
    expect(dbSubB?.cancelAtCycleEnd).toBe(true);
    expect(dbSubB?.nextBillingAt).toBeUndefined();
    expect(dbSubB?.entitlementExpiresAt?.getTime()).toBe(periodEnd.getTime());
    expect((await SubscriptionMandateModel.findById(seedB.mandate._id).lean())?.status).toBe(
      'REVOKED',
    );
    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${userB.accessToken}`)
      ).status,
    ).toBe(200);
  });
});
