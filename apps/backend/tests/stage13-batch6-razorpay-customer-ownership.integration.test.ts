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
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { resolveVerifiedRazorpayCustomerForUser } from '../src/modules/subscriptions/subscriptionCustomer.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_b6cust_001';
const TEST_KEY_SECRET = 'rzp_test_secret_b6cust_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_b6cust_2026_test';
const TEST_PLAN_ID = 'plan_b6cust_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('b6cust.') && lower.endsWith('@vyonex.test.local');
}

function signCheckout(paymentId: string, subscriptionId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

class CustomerOwnershipTestGateway implements IRazorpayGateway {
  public custCounter = 0;
  public subCounter = 0;
  public customersById = new Map<string, RazorpayGatewayCustomerResponse>();
  public subCustomerMap = new Map<string, string>();
  public subPlanMap = new Map<string, string>();
  public paymentCustomerOverride = new Map<string, string>();

  public createCustomerCalls: Array<{
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }> = [];
  public fetchCustomerCalls: string[] = [];
  public createSubscriptionCalls: Array<{
    planId: string;
    totalCount: number;
    customerId: string;
    notes: Record<string, string>;
  }> = [];

  public failCustomerCreateError: Error | null = null;
  public simulateExistingCustomerByContactOrEmail: RazorpayGatewayCustomerResponse | null = null;
  public simulateCustomerCreateDelayMs = 0;
  public omitCustomerIdInCreateSubResponse = false;
  public nextFetchSubStatus = 'active';
  public nextFetchPaymentStatus = 'captured';
  public nextFetchPaymentAmount = 14900;

  resetPerCase(): void {
    this.createCustomerCalls = [];
    this.fetchCustomerCalls = [];
    this.createSubscriptionCalls = [];
    this.paymentCustomerOverride.clear();
    this.failCustomerCreateError = null;
    this.simulateExistingCustomerByContactOrEmail = null;
    this.simulateCustomerCreateDelayMs = 0;
    this.omitCustomerIdInCreateSubResponse = false;
    this.nextFetchSubStatus = 'active';
    this.nextFetchPaymentStatus = 'captured';
    this.nextFetchPaymentAmount = 14900;
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    this.createCustomerCalls.push(params);
    if (this.simulateCustomerCreateDelayMs > 0) {
      await new Promise((r) => setTimeout(r, this.simulateCustomerCreateDelayMs));
    }
    if (this.failCustomerCreateError) {
      throw this.failCustomerCreateError;
    }
    if (this.simulateExistingCustomerByContactOrEmail) {
      if (params.failExisting !== false) {
        throw new Error('BAD_REQUEST_ERROR: Customer already exists for the merchant');
      }
      return this.simulateExistingCustomerByContactOrEmail;
    }
    this.custCounter += 1;
    const id = `cust_b6_${RUN_TAG}_${this.custCounter}`;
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
    this.fetchCustomerCalls.push(customerId);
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
      id: `order_b6_${RUN_TAG}_${Date.now()}`,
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
    this.createSubscriptionCalls.push({
      planId: params.planId,
      totalCount: params.totalCount,
      customerId: params.customerId,
      notes: params.notes,
    });
    const id = `sub_b6_${RUN_TAG}_${this.subCounter}`;
    this.subPlanMap.set(id, params.planId);
    this.subCustomerMap.set(id, params.customerId);
    return {
      id,
      plan_id: params.planId,
      status: 'created',
      short_url: `https://rzp.io/i/${id}`,
      start_at: params.startAtUnix,
      charge_at: params.startAtUnix,
      ...(this.omitCustomerIdInCreateSubResponse ? {} : { customer_id: params.customerId }),
      notes: params.notes,
    };
  }

  async fetchSubscription(subscriptionId: string) {
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: this.subPlanMap.get(subscriptionId) ?? TEST_PLAN_ID,
      status: this.nextFetchSubStatus,
      short_url: `https://rzp.io/i/${subscriptionId}`,
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
      charge_at: nowSec + 30 * 86400,
      customer_id: this.subCustomerMap.get(subscriptionId),
    };
  }

  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: this.nextFetchPaymentAmount,
      currency: 'INR',
      status: this.nextFetchPaymentStatus,
      method: 'upi',
      vpa: 'founder@okicici',
      token_id: `tok_b6_${RUN_TAG}_${paymentId}`,
      customer_id: this.paymentCustomerOverride.get(paymentId),
    };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean) {
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: this.subPlanMap.get(subscriptionId) ?? TEST_PLAN_ID,
      status: 'cancelled',
      current_end: nowSec + 25 * 86400,
      ...(cancelAtCycleEnd ? {} : { ended_at: nowSec }),
    };
  }

  async createRefund(params: { paymentId: string; amountPaise: number }) {
    return {
      id: `rfnd_b6_${RUN_TAG}_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe('Stage 13 Batch 6: Razorpay Customer Ownership & Binding (Isolated vyonex_test)', () => {
  const app = createApp();
  const gateway = new CustomerOwnershipTestGateway();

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

  function assertSafeDbAndEmail(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`Safety abort: connected DB is "${mongoose.connection.name}", expected "vyonex_test"`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(`Safety abort: email provider is "${getActiveEmailProvider().providerName}", expected "noop"`);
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

  function trackSubscription(subId: string, providerSubId?: string): void {
    const objId = new mongoose.Types.ObjectId(subId);
    if (!trackedSubIdStrings.has(subId)) {
      trackedSubIdStrings.add(subId);
      trackedSubIds.push(objId);
    }
    if (providerSubId) trackedProviderSubIds.add(providerSubId);
  }

  async function registerSyntheticUser(label: string, phoneNumber?: string) {
    assertSafeDbAndEmail();
    const email = `b6cust.${label}.${RUN_TAG}@vyonex.test.local`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `B6 User ${label}`,
        email,
        phoneNumber,
        password: 'Password@123',
        roles: [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.FREELANCER],
        preferredLanguage: 'en',
      });
    expect(reg.status).toBe(201);
    const userId = reg.body.data.user.id as string;
    const accessToken = reg.body.data.tokens.accessToken as string;
    trackUser(userId, email);
    return { userId, email, accessToken, user: reg.body.data.user };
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
      trackSubscription(s._id.toString(), s.providerSubscriptionId);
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
      preExistingPlanDocs = (await SubscriptionPlanModel.find().lean()) as Array<Record<string, unknown>>;
      preExistingEntitlementDocs = (await SubscriptionEntitlementModel.find().lean()) as Array<Record<string, unknown>>;
      initialUserCount = await UserModel.countDocuments();
      initialRoleCount = await RoleModel.countDocuments();
      initialPermissionCount = await PermissionModel.countDocuments();

      await Promise.all([UserModel.createIndexes(), SubscriptionModel.createIndexes()]);
      await subscriptionService.ensureDefaultPlansAndConfig();
      await entitlementService.ensureDefaultEntitlements();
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
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeDbAndEmail();
        await cleanupTrackedSyntheticRecords();
        await restoreSharedConfigPlansAndEntitlements();

        expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(
          await SubscriptionWebhookEventModel.countDocuments({
            eventId: { $in: Array.from(trackedWebhookEventIds) },
          }),
        ).toBe(0);
        expect(await UserModel.countDocuments()).toBe(initialUserCount);
        expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);
      }
    } finally {
      setRazorpayGatewayAdapter(null);
      for (const k of ENV_KEYS) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
    }
  });

  beforeEach(() => {
    assertSafeDbAndEmail();
    gateway.resetPerCase();
  });

  it('1, 5, 12: creates and binds a user-specific Razorpay customer with prefill & passes customer_id into subscription creation while preserving ₹149 flow', async () => {
    const user = await registerSyntheticUser('t1', '+919876543210');

    const res = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        upiApp: 'Google Pay',
        consentAccepted: true,
      });

    expect(res.status).toBe(201);
    const subDto = res.body.data.subscription;
    trackSubscription(subDto.id, res.body.data.razorpaySubscriptionId);

    expect(subDto.amountPaise).toBe(14900);
    expect(subDto.providerCustomerId).toBeTruthy();
    expect(res.body.data.customerPrefill).toEqual({
      name: `B6 User t1`,
      email: user.email,
      contact: '+919876543210',
    });

    // Gateway received user's verified details & vyonexUserId ownership note
    expect(gateway.createCustomerCalls).toHaveLength(1);
    expect(gateway.createCustomerCalls[0]).toMatchObject({
      email: user.email,
      contact: '+919876543210',
      failExisting: true,
      notes: { vyonexUserId: user.userId },
    });

    // Subscription creation explicitly received the resolved customer_id
    expect(gateway.createSubscriptionCalls).toHaveLength(1);
    expect(gateway.createSubscriptionCalls[0].customerId).toBe(subDto.providerCustomerId);

    // Persisted persistently on UserModel
    const dbUser = await UserModel.findById(user.userId).lean();
    expect(dbUser?.razorpayCustomerId).toBe(subDto.providerCustomerId);
  });

  it('2: reuses an existing verified Razorpay customer for subsequent subscriptions without creating duplicates', async () => {
    const user = await registerSyntheticUser('t2', '+919876543211');

    const first = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    trackSubscription(first.body.data.subscription.id, first.body.data.razorpaySubscriptionId);
    const firstCustomerId = first.body.data.subscription.providerCustomerId as string;

    // Cancel first subscription so user can initiate a fresh subscription later
    await request(app)
      .post(`/api/v1/subscriptions/${first.body.data.subscription.id}/cancel`)
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ cancelAtCycleEnd: false, reason: 'Testing reuse', confirmCancellation: true })
      .expect(200);

    gateway.resetPerCase();
    const second = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'CARD_RECURRING', consentAccepted: true })
      .expect(201);
    trackSubscription(second.body.data.subscription.id, second.body.data.razorpaySubscriptionId);

    expect(gateway.createCustomerCalls).toHaveLength(0);
    expect(gateway.fetchCustomerCalls).toContain(firstCustomerId);
    expect(second.body.data.subscription.providerCustomerId).toBe(firstCustomerId);
    expect(gateway.createSubscriptionCalls[0].customerId).toBe(firstCustomerId);
  });

  it('3: refuses to share or link a Razorpay customer across different VYONEX users even when email/contact matches at the gateway', async () => {
    const userA = await registerSyntheticUser('t3a', '+919876543212');
    const firstRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    trackSubscription(firstRes.body.data.subscription.id, firstRes.body.data.razorpaySubscriptionId);
    const custAId = firstRes.body.data.subscription.providerCustomerId as string;
    const custADoc = gateway.customersById.get(custAId)!;

    // Register User B (different account), and simulate Razorpay returning User A's customer on email/phone match
    const userB = await registerSyntheticUser('t3b');
    gateway.resetPerCase();
    gateway.simulateExistingCustomerByContactOrEmail = custADoc;

    const resB = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true });

    expect(resB.status).toBe(409);
    expect(resB.body.code).toBe('RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH');

    const dbUserB = await UserModel.findById(userB.userId).lean();
    expect(dbUserB?.razorpayCustomerId).toBeUndefined();
    expect(await SubscriptionModel.countDocuments({ userId: userB.userId })).toBe(0);

    const audit = await AdminAuditLogModel.findOne({
      actorId: userB.userId,
      action: 'RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH',
    }).lean();
    expect(audit).toBeTruthy();
  });

  it('4: concurrent subscription & customer resolution requests create only one Razorpay customer mapping', async () => {
    const user = await registerSyntheticUser('t4', '+919876543213');
    gateway.simulateCustomerCreateDelayMs = 40;

    // Concurrent direct resolver calls + HTTP checkout requests
    const [r1, r2, http1, http2] = await Promise.all([
      resolveVerifiedRazorpayCustomerForUser(user.userId),
      resolveVerifiedRazorpayCustomerForUser(user.userId),
      request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true }),
      request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true }),
    ]);

    expect(r1.customerId).toBe(r2.customerId);
    expect(gateway.createCustomerCalls).toHaveLength(1);

    const statuses = [http1.status, http2.status].sort();
    expect(statuses[0]).toBe(201);
    const createdHttp = http1.status === 201 ? http1 : http2;
    trackSubscription(createdHttp.body.data.subscription.id, createdHttp.body.data.razorpaySubscriptionId);
    expect(createdHttp.body.data.subscription.providerCustomerId).toBe(r1.customerId);

    const dbUser = await UserModel.findById(user.userId).lean();
    expect(dbUser?.razorpayCustomerId).toBe(r1.customerId);
    expect(await SubscriptionModel.countDocuments({ userId: user.userId })).toBe(1);
  });

  it('6, 7: checkout verification persists verified customer ID and rejects/audits mismatches without activating subscription', async () => {
    // Part A: Persisting customer ID when subscription doc omitted providerCustomerId
    const userOk = await registerSyntheticUser('t6ok', '+919876543214');
    gateway.omitCustomerIdInCreateSubResponse = true;
    const createOk = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${userOk.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    const subOkId = createOk.body.data.subscription.id as string;
    const rzpSubOkId = createOk.body.data.razorpaySubscriptionId as string;
    trackSubscription(subOkId, rzpSubOkId);

    // Clear sub.providerCustomerId to prove verifyCheckout persists verified customer ID
    await SubscriptionModel.updateOne({ _id: subOkId }, { $unset: { providerCustomerId: '' } });
    const dbUserOk = await UserModel.findById(userOk.userId).lean();
    const expectedCustId = dbUserOk!.razorpayCustomerId!;

    gateway.nextFetchSubStatus = 'active';
    gateway.nextFetchPaymentStatus = 'captured';
    gateway.nextFetchPaymentAmount = 14900;
    const payOkId = `pay_b6_ok_${RUN_TAG}`;
    const verifyOk = await request(app)
      .post(`/api/v1/subscriptions/${subOkId}/checkout/verify`)
      .set('Authorization', `Bearer ${userOk.accessToken}`)
      .send({
        razorpayPaymentId: payOkId,
        razorpaySignature: signCheckout(payOkId, rzpSubOkId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      });

    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.data.status).toBe('ACTIVE');
    expect(verifyOk.body.data.providerCustomerId).toBe(expectedCustId);

    // Part B: Reject & audit when Razorpay returns a DIFFERENT customer_id during checkout verification
    const userBad = await registerSyntheticUser('t7bad', '+919876543215');
    gateway.omitCustomerIdInCreateSubResponse = false;
    const createBad = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${userBad.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    const subBadId = createBad.body.data.subscription.id as string;
    const rzpSubBadId = createBad.body.data.razorpaySubscriptionId as string;
    trackSubscription(subBadId, rzpSubBadId);

    // Simulate external/browser-cached customer attached on Razorpay
    gateway.subCustomerMap.set(rzpSubBadId, 'cust_foreign_checkout_999');
    const payBadId = `pay_b6_bad_${RUN_TAG}`;
    const verifyBad = await request(app)
      .post(`/api/v1/subscriptions/${subBadId}/checkout/verify`)
      .set('Authorization', `Bearer ${userBad.accessToken}`)
      .send({
        razorpayPaymentId: payBadId,
        razorpaySignature: signCheckout(payBadId, rzpSubBadId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      });

    expect(verifyBad.status).toBe(409);
    expect(verifyBad.body.code).toBe('RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH');

    const dbSubBad = await SubscriptionModel.findById(subBadId).lean();
    expect(dbSubBad?.status).toBe('CREATED');
    expect(dbSubBad?.mandateStatus).toBe('PENDING_AUTHORIZATION');
    expect(await SubscriptionPaymentModel.countDocuments({ subscriptionId: subBadId })).toBe(0);

    const auditBad = await AdminAuditLogModel.findOne({
      targetId: subBadId,
      action: 'RAZORPAY_CHECKOUT_CUSTOMER_MISMATCH',
    }).lean();
    expect(auditBad).toBeTruthy();
  });

  it('8, 9: synchronizes verified customer_id on webhooks, rejects/audits customer mismatch, never maps by customer_id alone, and preserves idempotency', async () => {
    const user = await registerSyntheticUser('t8wh', '+919876543216');
    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    const expectedCustId = createRes.body.data.subscription.providerCustomerId as string;
    trackSubscription(subId, rzpSubId);

    // Clear providerCustomerId on SubscriptionModel to verify webhook synchronization using user.razorpayCustomerId
    await SubscriptionModel.updateOne({ _id: subId }, { $unset: { providerCustomerId: '' } });

    const nowSec = Math.floor(Date.now() / 1000);
    const validEvtId = `evt_b6_auth_${RUN_TAG}`;
    trackedWebhookEventIds.add(validEvtId);
    const validBody = JSON.stringify({
      event: 'subscription.authenticated',
      created_at: nowSec,
      payload: {
        subscription: {
          entity: {
            id: rzpSubId,
            status: 'authenticated',
            customer_id: expectedCustId,
          },
        },
        payment: {
          entity: {
            id: `pay_b6_auth_${RUN_TAG}`,
            amount: 500,
            currency: 'INR',
            status: 'captured',
            token_id: `tok_b6_auth_${RUN_TAG}`,
            vpa: 'founder@okaxis',
            customer_id: expectedCustId,
          },
        },
      },
    });

    const whOk = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(validBody))
      .set('X-Razorpay-Event-Id', validEvtId)
      .send(validBody);
    expect(whOk.status).toBe(200);
    expect(whOk.body.data.status).toBe('PROCESSED');

    const syncedSub = await SubscriptionModel.findById(subId).lean();
    expect(syncedSub?.providerCustomerId).toBe(expectedCustId);
    expect(syncedSub?.mandateStatus).toBe('ACTIVE');

    // Duplicate delivery of same webhook event remains idempotent
    const whDup = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(validBody))
      .set('X-Razorpay-Event-Id', validEvtId)
      .send(validBody);
    expect(whDup.status).toBe(200);
    expect(whDup.body.data.status).toBe('IGNORED_DUPLICATE');

    // Unknown provider subscription with valid customer_id alone does NOT match/modify anything
    const orphanEvtId = `evt_b6_orphan_${RUN_TAG}`;
    trackedWebhookEventIds.add(orphanEvtId);
    const orphanBody = JSON.stringify({
      event: 'subscription.activated',
      created_at: nowSec + 5,
      payload: {
        subscription: {
          entity: {
            id: `sub_unknown_${RUN_TAG}`,
            status: 'active',
            customer_id: expectedCustId,
          },
        },
      },
    });
    const whOrphan = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(orphanBody))
      .set('X-Razorpay-Event-Id', orphanEvtId)
      .send(orphanBody);
    expect(whOrphan.status).toBe(200);
    expect((await SubscriptionModel.findById(subId).lean())?.status).not.toBe('ACTIVE');

    // Webhook with mismatched customer_id rejects, audits, leaves subscription untouched, and duplicate stays idempotent
    const badWhEvtId = `evt_b6_mismatch_${RUN_TAG}`;
    trackedWebhookEventIds.add(badWhEvtId);
    const badBody = JSON.stringify({
      event: 'subscription.charged',
      created_at: nowSec + 10,
      payload: {
        subscription: {
          entity: {
            id: rzpSubId,
            status: 'active',
            customer_id: 'cust_foreign_webhook_888',
            current_start: nowSec,
            current_end: nowSec + 30 * 86400,
          },
        },
        payment: {
          entity: {
            id: `pay_b6_badwh_${RUN_TAG}`,
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            customer_id: 'cust_foreign_webhook_888',
          },
        },
      },
    });

    const whBad = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(badBody))
      .set('X-Razorpay-Event-Id', badWhEvtId)
      .send(badBody);
    expect(whBad.status).toBe(409);
    expect(whBad.body.code).toBe('RAZORPAY_CUSTOMER_OWNERSHIP_MISMATCH');

    expect((await SubscriptionModel.findById(subId).lean())?.status).not.toBe('ACTIVE');
    expect(await SubscriptionPaymentModel.countDocuments({ subscriptionId: subId })).toBe(0);
    expect(
      await AdminAuditLogModel.findOne({
        targetId: subId,
        action: 'RAZORPAY_WEBHOOK_CUSTOMER_MISMATCH',
      }).lean(),
    ).toBeTruthy();

    const whBadDup = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(badBody))
      .set('X-Razorpay-Event-Id', badWhEvtId)
      .send(badBody);
    expect(whBadDup.status).toBe(200);
    expect(whBadDup.body.data.status).toBe('IGNORED_DUPLICATE');
  });

  it('10: preserves cross-user subscription ownership enforcement (FORBIDDEN)', async () => {
    const owner = await registerSyntheticUser('t10owner', '+919876543217');
    const attacker = await registerSyntheticUser('t10attacker', '+919876543218');

    const created = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
      .expect(201);
    const subId = created.body.data.subscription.id as string;
    const rzpSubId = created.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);

    const payId = `pay_b6_atk_${RUN_TAG}`;
    const verifyRes = await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${attacker.accessToken}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySignature: signCheckout(payId, rzpSubId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      });
    expect(verifyRes.status).toBe(403);

    const cancelRes = await request(app)
      .post(`/api/v1/subscriptions/${subId}/cancel`)
      .set('Authorization', `Bearer ${attacker.accessToken}`)
      .send({ cancelAtCycleEnd: true, reason: 'Unauthorized', confirmCancellation: true });
    expect(cancelRes.status).toBe(403);
  });

  it('11: failed customer creation cleans up reserved subscription doc and leaves no unusable subscription', async () => {
    const user = await registerSyntheticUser('t11fail', '+919876543219');
    gateway.failCustomerCreateError = new Error('Simulated Razorpay customer API timeout');

    const res = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true });

    expect(res.status).toBe(500);
    expect(gateway.createSubscriptionCalls).toHaveLength(0);
    expect(await SubscriptionModel.countDocuments({ userId: user.userId })).toBe(0);
    expect(await SubscriptionMandateModel.countDocuments({ userId: user.userId })).toBe(0);
    const dbUser = await UserModel.findById(user.userId).lean();
    expect(dbUser?.razorpayCustomerId).toBeUndefined();
  });
});
