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
  RazorpayGatewaySubscriptionResponse,
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import {
  runSubscriptionLifecycleSweep,
  subscriptionService,
} from '../src/modules/subscriptions/subscription.service';
import {
  runPeriodicGatewayReconciliation,
  subscriptionWebhookService,
} from '../src/modules/subscriptions/subscriptionWebhook.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_s14e_001';
const TEST_KEY_SECRET = 'rzp_test_secret_s14e_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_s14e_2026_test';
const TEST_PLAN_ID = 'plan_s14e_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('s14e.') && lower.endsWith('@vyonex.test.local');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

class Stage14eTestGateway implements IRazorpayGateway {
  public fetchSubscriptionCalls: string[] = [];
  public responsesBySubId = new Map<string, RazorpayGatewaySubscriptionResponse>();
  public errorQueueBySubId = new Map<string, Error[]>();
  public delayMsBySubId = new Map<string, number>();

  resetPerCase(): void {
    this.fetchSubscriptionCalls = [];
    this.responsesBySubId.clear();
    this.errorQueueBySubId.clear();
    this.delayMsBySubId.clear();
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    return {
      id: `cust_s14e_${Date.now()}`,
      entity: 'customer',
      name: params.name,
      email: params.email,
      notes: { ...params.notes },
    };
  }

  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    return { id: customerId, entity: 'customer' };
  }

  async createOrder(params: { amountPaise: number; currency: string; receipt: string }) {
    return {
      id: `order_s14e_${Date.now()}`,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
  }

  async fetchOrder(orderId: string) {
    return { id: orderId, amount: 14900, currency: 'INR', status: 'paid' };
  }

  async createSubscription(params: { planId: string; customerId: string }) {
    return {
      id: `sub_s14e_${Date.now()}`,
      plan_id: params.planId,
      customer_id: params.customerId,
      status: 'created',
    };
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    this.fetchSubscriptionCalls.push(subscriptionId);
    const delay = this.delayMsBySubId.get(subscriptionId) ?? 0;
    if (delay > 0) {
      await new Promise((r) => setTimeout(r, delay));
    }
    const queue = this.errorQueueBySubId.get(subscriptionId);
    if (queue && queue.length > 0) {
      const nextErr = queue.shift()!;
      throw nextErr;
    }
    const custom = this.responsesBySubId.get(subscriptionId);
    if (custom) {
      return custom;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: 'active',
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
      charge_at: nowSec + 30 * 86400,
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
      id: `rfnd_s14e_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe.sequential('Stage 14E: Subscription Resume & Gateway Reconciliation (Isolated vyonex_test)', () => {
  const app = createApp();
  const gateway = new Stage14eTestGateway();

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
    'SUBSCRIPTION_RECONCILIATION_ENABLED',
    'SUBSCRIPTION_RECONCILIATION_INTERVAL_MS',
    'SUBSCRIPTION_RECONCILIATION_BATCH_SIZE',
    'SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS',
    'SUBSCRIPTION_RECONCILIATION_MAX_RETRIES',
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
    const email = `s14e.${label}.${RUN_TAG}@vyonex.test.local`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage14E ${label}`,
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

  async function seedSubscription(params: {
    userId: string;
    label: string;
    status:
      | 'CREATED'
      | 'AUTHENTICATION_PENDING'
      | 'TRIALING'
      | 'ACTIVE'
      | 'PAST_DUE'
      | 'PAYMENT_FAILED'
      | 'PAUSED'
      | 'CANCEL_PENDING'
      | 'CANCELLED'
      | 'EXPIRED'
      | 'SUSPENDED';
    mandateStatus?: 'ACTIVE' | 'REVOKED' | 'CANCELLED' | 'PENDING_AUTHORIZATION';
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
    nextBillingAt?: Date;
    entitlementExpiresAt?: Date;
    gracePeriodEndsAt?: Date;
    lastFailureReason?: string;
    lastWebhookEventAt?: Date;
    lastReconciledAt?: Date;
    withPaidPayment?: boolean;
  }) {
    const providerCustomerId = `cust_s14e_${params.label}_${RUN_TAG}`;
    const providerSubscriptionId = `sub_s14e_${params.label}_${RUN_TAG}`;
    const tokenId = `tok_s14e_${params.label}_${RUN_TAG}`;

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
      status: params.status,
      provider: 'RAZORPAY',
      providerCustomerId,
      providerSubscriptionId,
      mandateStatus: params.mandateStatus ?? 'ACTIVE',
      currentPeriodStart: params.currentPeriodStart,
      currentPeriodEnd: params.currentPeriodEnd,
      nextBillingAt: params.nextBillingAt,
      entitlementExpiresAt: params.entitlementExpiresAt,
      gracePeriodEndsAt: params.gracePeriodEndsAt,
      lastFailureReason: params.lastFailureReason,
      lastWebhookEventAt: params.lastWebhookEventAt,
      lastReconciledAt: params.lastReconciledAt,
    });

    if (params.withPaidPayment !== false) {
      await SubscriptionTrialModel.updateOne(
        { userId: new mongoose.Types.ObjectId(params.userId) },
        { $set: { status: 'CONVERTED', convertedAt: new Date(Date.now() - 5 * 86400_000) } },
      );
      const payment = await SubscriptionPaymentModel.create({
        internalPaymentRef: `PAY_S14E_${params.label}_${RUN_TAG}`,
        subscriptionId: sub._id,
        userId: new mongoose.Types.ObjectId(params.userId),
        amountPaise: 14900,
        currency: 'INR',
        status: 'CAPTURED',
        paymentMethodCategory: 'UPI_AUTOPAY',
        providerPaymentId: `pay_s14e_${params.label}_${RUN_TAG}`,
        providerSubscriptionId,
        transactionDate: new Date(Date.now() - 5 * 86400_000),
      });
      sub.lastSuccessfulPaymentId = payment._id;
      sub.firstPaymentAt = new Date(Date.now() - 5 * 86400_000);
      await sub.save();
    } else {
      await SubscriptionTrialModel.updateOne(
        { userId: new mongoose.Types.ObjectId(params.userId) },
        { $set: { status: 'EXPIRED', expiresAt: new Date(Date.now() - 86400_000) } },
      );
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

  async function sendSignedWebhook(payload: Record<string, unknown>, customEventId?: string) {
    eventSeq += 1;
    const eventId = customEventId ?? `evt_s14e_${RUN_TAG}_${eventSeq}`;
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
    }

    const preEntIds = preExistingEntitlementDocs.map((d) => d._id);
    if (preEntIds.length > 0) {
      await SubscriptionEntitlementModel.deleteMany({ _id: { $nin: preEntIds } });
      for (const d of preExistingEntitlementDocs) {
        await SubscriptionEntitlementModel.replaceOne({ _id: d._id }, d, { upsert: true });
      }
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
      process.env.SUBSCRIPTION_RECONCILIATION_ENABLED = 'true';
      process.env.SUBSCRIPTION_RECONCILIATION_INTERVAL_MS = '3600000';
      process.env.SUBSCRIPTION_RECONCILIATION_BATCH_SIZE = '10';
      process.env.SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS = '10';
      process.env.SUBSCRIPTION_RECONCILIATION_MAX_RETRIES = '2';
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
      if (!monthlyPlan) throw new Error('PREMIUM_MONTHLY plan missing');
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

  it('Scenarios 1-4: subscription.resumed refreshes valid dates, preserves missing/rejects invalid dates, and enforces customer ownership & payment checks', async () => {
    // 1. Valid resume refreshes dates & clears grace/failure state
    const user1 = await registerSyntheticUser('sc1');
    const oldStart = new Date(Date.now() - 25 * 86400_000);
    const oldEnd = new Date(Date.now() + 2 * 86400_000);
    const seed1 = await seedSubscription({
      userId: user1.userId,
      label: 'sc1',
      status: 'PAUSED',
      currentPeriodStart: oldStart,
      currentPeriodEnd: oldEnd,
      entitlementExpiresAt: oldEnd,
      gracePeriodEndsAt: new Date(Date.now() + 86400_000),
      lastFailureReason: 'Old temporary failure',
    });

    const newStartSec = Math.floor(Date.now() / 1000);
    const newEndSec = newStartSec + 30 * 86400;
    const newChargeSec = newStartSec + 30 * 86400;
    const res1 = await sendSignedWebhook({
      event: 'subscription.resumed',
      created_at: newStartSec,
      payload: {
        subscription: {
          entity: {
            id: seed1.providerSubscriptionId,
            customer_id: seed1.providerCustomerId,
            status: 'active',
            current_start: newStartSec,
            current_end: newEndSec,
            charge_at: newChargeSec,
          },
        },
      },
    });
    expect(res1.status).toBe(200);
    expect(res1.body.data.status).toBe('PROCESSED');

    const dbSub1 = await SubscriptionModel.findById(seed1.sub._id).lean();
    expect(dbSub1?.status).toBe('ACTIVE');
    expect(dbSub1?.currentPeriodStart?.getTime()).toBe(newStartSec * 1000);
    expect(dbSub1?.currentPeriodEnd?.getTime()).toBe(newEndSec * 1000);
    expect(dbSub1?.nextBillingAt?.getTime()).toBe(newChargeSec * 1000);
    expect(dbSub1?.entitlementExpiresAt?.getTime()).toBe(newEndSec * 1000);
    expect(dbSub1?.gracePeriodEndsAt).toBeUndefined();
    expect(dbSub1?.lastFailureReason).toBeUndefined();

    // 2 & 3. Missing or invalid billing dates do not overwrite existing valid dates; unpaid CREATED rejected
    const user2 = await registerSyntheticUser('sc2');
    const keepStart = new Date(Date.now() - 3 * 86400_000);
    const keepEnd = new Date(Date.now() + 27 * 86400_000);
    const keepCharge = new Date(Date.now() + 27 * 86400_000);
    const seed2 = await seedSubscription({
      userId: user2.userId,
      label: 'sc2',
      status: 'PAUSED',
      currentPeriodStart: keepStart,
      currentPeriodEnd: keepEnd,
      nextBillingAt: keepCharge,
      entitlementExpiresAt: keepEnd,
    });

    await sendSignedWebhook({
      event: 'subscription.resumed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: seed2.providerSubscriptionId,
            customer_id: seed2.providerCustomerId,
            status: 'active',
            current_start: -50,
            current_end: 0,
            charge_at: 'not_a_timestamp',
          },
        },
      },
    });
    const dbSub2 = await SubscriptionModel.findById(seed2.sub._id).lean();
    expect(dbSub2?.status).toBe('ACTIVE');
    expect(dbSub2?.currentPeriodStart?.getTime()).toBe(keepStart.getTime());
    expect(dbSub2?.currentPeriodEnd?.getTime()).toBe(keepEnd.getTime());
    expect(dbSub2?.nextBillingAt?.getTime()).toBe(keepCharge.getTime());

    // Unpaid CREATED cannot become ACTIVE merely via subscription.resumed
    const unpaidUser = await registerSyntheticUser('sc3_unpaid');
    const unpaidSeed = await seedSubscription({
      userId: unpaidUser.userId,
      label: 'sc3_unpaid',
      status: 'CREATED',
      mandateStatus: 'PENDING_AUTHORIZATION',
      withPaidPayment: false,
    });
    await sendSignedWebhook({
      event: 'subscription.resumed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: unpaidSeed.providerSubscriptionId,
            customer_id: unpaidSeed.providerCustomerId,
            status: 'active',
          },
        },
      },
    });
    expect((await SubscriptionModel.findById(unpaidSeed.sub._id).lean())?.status).toBe('CREATED');

    // 4. Customer ownership mismatch on resume rejected (409) without mutating PAUSED state
    const user4 = await registerSyntheticUser('sc4_cust');
    const seed4 = await seedSubscription({
      userId: user4.userId,
      label: 'sc4_cust',
      status: 'PAUSED',
      currentPeriodEnd: keepEnd,
      entitlementExpiresAt: keepEnd,
    });
    const mismatchRes = await sendSignedWebhook({
      event: 'subscription.resumed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: seed4.providerSubscriptionId,
            customer_id: `cust_wrong_s14e_${RUN_TAG}`,
            status: 'active',
          },
        },
      },
    });
    expect(mismatchRes.status).toBe(409);
    expect((await SubscriptionModel.findById(seed4.sub._id).lean())?.status).toBe('PAUSED');
  });

  it('Scenarios 5-9: reconcileFromGateway accurately reconciles active, paused, halted, cancelled, completed, and expired states', async () => {
    const futureEnd = new Date(Date.now() + 20 * 86400_000);
    const nowSec = Math.floor(Date.now() / 1000);

    // 5. Gateway active reconciles PAUSED -> ACTIVE & updates dates
    const uActive = await registerSyntheticUser('sc5_act');
    const sActive = await seedSubscription({
      userId: uActive.userId,
      label: 'sc5_act',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(sActive.providerSubscriptionId, {
      id: sActive.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sActive.providerCustomerId,
      status: 'active',
      current_start: nowSec,
      current_end: nowSec + 28 * 86400,
      charge_at: nowSec + 28 * 86400,
    });
    const rActive = await subscriptionWebhookService.reconcileFromGateway(sActive.sub._id.toString());
    expect(rActive.outcome).toBe('UPDATED');
    expect((await SubscriptionModel.findById(sActive.sub._id).lean())?.status).toBe('ACTIVE');

    // 6. Gateway paused reconciles ACTIVE -> PAUSED
    const uPaused = await registerSyntheticUser('sc6_pause');
    const sPaused = await seedSubscription({
      userId: uPaused.userId,
      label: 'sc6_pause',
      status: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      nextBillingAt: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(sPaused.providerSubscriptionId, {
      id: sPaused.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sPaused.providerCustomerId,
      status: 'paused',
    });
    await subscriptionWebhookService.reconcileFromGateway(sPaused.sub._id.toString());
    const dbPaused = await SubscriptionModel.findById(sPaused.sub._id).lean();
    expect(dbPaused?.status).toBe('PAUSED');
    expect(dbPaused?.nextBillingAt).toBeUndefined();

    // 7. Gateway halted reconciles ACTIVE -> PAYMENT_FAILED with grace window
    const uHalted = await registerSyntheticUser('sc7_halt');
    const sHalted = await seedSubscription({
      userId: uHalted.userId,
      label: 'sc7_halt',
      status: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(sHalted.providerSubscriptionId, {
      id: sHalted.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sHalted.providerCustomerId,
      status: 'halted',
    });
    await subscriptionWebhookService.reconcileFromGateway(sHalted.sub._id.toString());
    const dbHalted = await SubscriptionModel.findById(sHalted.sub._id).lean();
    expect(dbHalted?.status).toBe('PAYMENT_FAILED');
    expect(dbHalted?.gracePeriodEndsAt).toBeInstanceOf(Date);

    // 8. Gateway cancelled preserves paid cycle (CANCEL_PENDING) & preserves mandate status
    const uCanc = await registerSyntheticUser('sc8_canc');
    const sCanc = await seedSubscription({
      userId: uCanc.userId,
      label: 'sc8_canc',
      status: 'ACTIVE',
      mandateStatus: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(sCanc.providerSubscriptionId, {
      id: sCanc.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sCanc.providerCustomerId,
      status: 'cancelled',
    });
    await subscriptionWebhookService.reconcileFromGateway(sCanc.sub._id.toString());
    const dbCanc = await SubscriptionModel.findById(sCanc.sub._id).lean();
    expect(dbCanc?.status).toBe('CANCEL_PENDING');
    expect(dbCanc?.mandateStatus).toBe('ACTIVE');
    expect(dbCanc?.entitlementExpiresAt?.getTime()).toBe(futureEnd.getTime());
    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${uCanc.accessToken}`)
      ).status,
    ).toBe(200);

    // 9. Gateway completed & expired revoke future entitlement -> EXPIRED & 402 CRM
    const uExp = await registerSyntheticUser('sc9_exp');
    const sExp = await seedSubscription({
      userId: uExp.userId,
      label: 'sc9_exp',
      status: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(sExp.providerSubscriptionId, {
      id: sExp.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sExp.providerCustomerId,
      status: 'completed',
    });
    await subscriptionWebhookService.reconcileFromGateway(sExp.sub._id.toString());
    const dbExp = await SubscriptionModel.findById(sExp.sub._id).lean();
    expect(dbExp?.status).toBe('EXPIRED');
    expect(dbExp?.entitlementExpiresAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect(
      (
        await request(app)
          .get('/api/v1/leads/analytics/overview')
          .set('Authorization', `Bearer ${uExp.accessToken}`)
      ).status,
    ).toBe(402);
  });

  it('Scenarios 10-14: Ownership mismatches, cross-user customer hijacking, REVOKED mandate preservation, and stale gateway rejection cause zero improper DB changes', async () => {
    const futureEnd = new Date(Date.now() + 20 * 86400_000);
    const nowSec = Math.floor(Date.now() / 1000);

    const userA = await registerSyntheticUser('sc10_a');
    const userB = await registerSyntheticUser('sc10_b');
    const seedA = await seedSubscription({
      userId: userA.userId,
      label: 'sc10_a',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    const seedB = await seedSubscription({
      userId: userB.userId,
      label: 'sc10_b',
      status: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });

    // 10. Gateway customer_id mismatch -> REJECTED_OWNERSHIP_MISMATCH
    gateway.responsesBySubId.set(seedA.providerSubscriptionId, {
      id: seedA.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: `cust_foreign_${RUN_TAG}`,
      status: 'active',
    });
    const res10 = await subscriptionWebhookService.reconcileFromGateway(seedA.sub._id.toString());
    expect(res10.outcome).toBe('REJECTED_OWNERSHIP_MISMATCH');
    expect((await SubscriptionModel.findById(seedA.sub._id).lean())?.status).toBe('PAUSED');

    // 11. Provider subscription ID mismatch -> REJECTED_PROVIDER_MISMATCH
    gateway.responsesBySubId.set(seedA.providerSubscriptionId, {
      id: `sub_wrong_${RUN_TAG}`,
      plan_id: TEST_PLAN_ID,
      customer_id: seedA.providerCustomerId,
      status: 'active',
    });
    const res11 = await subscriptionWebhookService.reconcileFromGateway(seedA.sub._id.toString());
    expect(res11.outcome).toBe('REJECTED_PROVIDER_MISMATCH');
    expect((await SubscriptionModel.findById(seedA.sub._id).lean())?.status).toBe('PAUSED');

    // 12. Another user's customer_id cannot reconcile seedA
    gateway.responsesBySubId.set(seedA.providerSubscriptionId, {
      id: seedA.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: seedB.providerCustomerId,
      status: 'active',
    });
    const res12 = await subscriptionWebhookService.reconcileFromGateway(seedA.sub._id.toString());
    expect(res12.outcome).toBe('REJECTED_OWNERSHIP_MISMATCH');
    expect((await SubscriptionModel.findById(seedA.sub._id).lean())?.status).toBe('PAUSED');

    // 13. REVOKED mandate never restored to ACTIVE
    const userRev = await registerSyntheticUser('sc13_rev');
    const seedRev = await seedSubscription({
      userId: userRev.userId,
      label: 'sc13_rev',
      status: 'CANCEL_PENDING',
      mandateStatus: 'REVOKED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.responsesBySubId.set(seedRev.providerSubscriptionId, {
      id: seedRev.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: seedRev.providerCustomerId,
      status: 'active',
    });
    const res13 = await subscriptionWebhookService.reconcileFromGateway(seedRev.sub._id.toString());
    expect(res13.outcome).toBe('NO_CHANGE');
    const dbRev = await SubscriptionModel.findById(seedRev.sub._id).lean();
    expect(dbRev?.status).toBe('CANCEL_PENDING');
    expect(dbRev?.mandateStatus).toBe('REVOKED');

    // 14. Stale gateway updated_at rejected
    const userStale = await registerSyntheticUser('sc14_stale');
    const seedStale = await seedSubscription({
      userId: userStale.userId,
      label: 'sc14_stale',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
      lastWebhookEventAt: new Date(nowSec * 1000),
    });
    gateway.responsesBySubId.set(seedStale.providerSubscriptionId, {
      id: seedStale.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: seedStale.providerCustomerId,
      status: 'active',
      updated_at: nowSec - 600,
    });
    const res14 = await subscriptionWebhookService.reconcileFromGateway(seedStale.sub._id.toString());
    expect(res14.outcome).toBe('REJECTED_STALE');
    expect((await SubscriptionModel.findById(seedStale.sub._id).lean())?.status).toBe('PAUSED');
  });

  it('Scenarios 15-19: Periodic interval gating, concurrency lock, timeout isolation, retry/backoff, and bounded sweep continuation', async () => {
    const futureEnd = new Date(Date.now() + 20 * 86400_000);
    const nowSec = Math.floor(Date.now() / 1000);

    // 16. Duplicate concurrent calls for same subscription deduplicate to 1 gateway call
    const uConc = await registerSyntheticUser('sc16_conc');
    const sConc = await seedSubscription({
      userId: uConc.userId,
      label: 'sc16_conc',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
      lastReconciledAt: new Date(Date.now() - 86400_000),
    });
    gateway.delayMsBySubId.set(sConc.providerSubscriptionId, 50);
    gateway.responsesBySubId.set(sConc.providerSubscriptionId, {
      id: sConc.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sConc.providerCustomerId,
      status: 'paused',
    });
    const [c1, c2] = await Promise.all([
      subscriptionWebhookService.reconcileFromGateway(sConc.sub._id.toString()),
      subscriptionWebhookService.reconcileFromGateway(sConc.sub._id.toString()),
    ]);
    expect(c1).toEqual(c2);
    expect(
      gateway.fetchSubscriptionCalls.filter((id) => id === sConc.providerSubscriptionId),
    ).toHaveLength(1);

    // 19. Retry/backoff recovers transient timeouts without duplicate history entries
    const uRetry = await registerSyntheticUser('sc19_retry');
    const sRetry = await seedSubscription({
      userId: uRetry.userId,
      label: 'sc19_retry',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
    });
    gateway.errorQueueBySubId.set(sRetry.providerSubscriptionId, [
      new Error('Gateway timeout ETIME'),
      new Error('HTTP 503 temporarily unavailable'),
    ]);
    gateway.responsesBySubId.set(sRetry.providerSubscriptionId, {
      id: sRetry.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sRetry.providerCustomerId,
      status: 'active',
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
    });
    const retryRes = await subscriptionWebhookService.reconcileFromGateway(
      sRetry.sub._id.toString(),
      { maxRetries: 2, retryBaseDelayMs: 5 },
    );
    expect(retryRes.outcome).toBe('UPDATED');
    expect((await SubscriptionModel.findById(sRetry.sub._id).lean())?.status).toBe('ACTIVE');
    expect(
      await SubscriptionStatusHistoryModel.countDocuments({
        subscriptionId: sRetry.sub._id,
        toStatus: 'ACTIVE',
      }),
    ).toBe(1);

    // Mark all previously created subscriptions in this suite as recently reconciled
    // so Scenarios 15-19 isolate only the intended candidates.
    await SubscriptionModel.updateMany(
      { _id: { $in: trackedSubIds } },
      { $set: { lastReconciledAt: new Date() } },
    );

    // 15, 17, 18. Periodic sweep: one permanently failing gateway sub does NOT block another eligible sub,
    // recently reconciled subs are skipped inside intervalMs, and terminal subs are excluded.
    const uFail = await registerSyntheticUser('sc17_fail');
    const sFail = await seedSubscription({
      userId: uFail.userId,
      label: 'sc17_fail',
      status: 'ACTIVE',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
      lastReconciledAt: new Date(Date.now() - 10 * 86400_000),
    });
    gateway.errorQueueBySubId.set(sFail.providerSubscriptionId, [
      new Error('Gateway timeout 504'),
      new Error('Gateway timeout 504'),
      new Error('Gateway timeout 504'),
    ]);

    const uGood = await registerSyntheticUser('sc18_good');
    const sGood = await seedSubscription({
      userId: uGood.userId,
      label: 'sc18_good',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
      lastReconciledAt: new Date(Date.now() - 9 * 86400_000),
    });
    gateway.responsesBySubId.set(sGood.providerSubscriptionId, {
      id: sGood.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sGood.providerCustomerId,
      status: 'active',
    });

    const uTerm = await registerSyntheticUser('sc15_term');
    const sTerm = await seedSubscription({
      userId: uTerm.userId,
      label: 'sc15_term',
      status: 'CANCELLED',
      currentPeriodEnd: new Date(Date.now() - 2 * 86400_000),
      entitlementExpiresAt: new Date(Date.now() - 2 * 86400_000),
      lastReconciledAt: new Date(Date.now() - 11 * 86400_000),
    });

    // Clear trace and run periodic reconciliation
    gateway.fetchSubscriptionCalls = [];
    const periodic1 = await runPeriodicGatewayReconciliation({
      limit: 5,
      intervalMs: 3600_000,
      requestDelayMs: 5,
      maxRetries: 1,
      retryBaseDelayMs: 5,
    });
    expect(periodic1.checked).toBe(2);
    expect(periodic1.failed).toBe(1);
    expect(periodic1.updated).toBe(1);

    // sGood transitioned despite sFail timeout; sTerm never called; sConc & sRetry skipped inside interval
    expect((await SubscriptionModel.findById(sGood.sub._id).lean())?.status).toBe('ACTIVE');
    expect(gateway.fetchSubscriptionCalls).not.toContain(sTerm.providerSubscriptionId);
    expect(gateway.fetchSubscriptionCalls).not.toContain(sConc.providerSubscriptionId);
    expect(gateway.fetchSubscriptionCalls).not.toContain(sRetry.providerSubscriptionId);

    // Also verify runSubscriptionLifecycleSweep integrates periodic reconciliation non-fatally
    const uSweep = await registerSyntheticUser('sc15_sweep');
    const sSweep = await seedSubscription({
      userId: uSweep.userId,
      label: 'sc15_sweep',
      status: 'PAUSED',
      currentPeriodEnd: futureEnd,
      entitlementExpiresAt: futureEnd,
      lastReconciledAt: new Date(Date.now() - 8 * 86400_000),
    });
    gateway.responsesBySubId.set(sSweep.providerSubscriptionId, {
      id: sSweep.providerSubscriptionId,
      plan_id: TEST_PLAN_ID,
      customer_id: sSweep.providerCustomerId,
      status: 'active',
    });
    // Fail sFail once again during sweep to prove sweep still finishes cleanly
    gateway.errorQueueBySubId.set(sFail.providerSubscriptionId, [
      new Error('Gateway timeout 504'),
      new Error('Gateway timeout 504'),
      new Error('Gateway timeout 504'),
    ]);

    // Mark sFail recently reconciled ONLY if we didn't want retry, actually keep sFail due so sweep hits both sFail & sSweep
    const sweepRes = await runSubscriptionLifecycleSweep(10);
    expect(sweepRes).toMatchObject({
      trialsWarned: expect.any(Number),
      trialsExpired: expect.any(Number),
      cancelPendingFinalized: expect.any(Number),
      gracePeriodsExpired: expect.any(Number),
    });
    expect((await SubscriptionModel.findById(sSweep.sub._id).lean())?.status).toBe('ACTIVE');
  });
});
