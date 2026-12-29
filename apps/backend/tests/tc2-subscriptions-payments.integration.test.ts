import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import {
  acquireDistributedLease,
  recordWorkerHeartbeat,
  releaseDistributedLease,
  WorkerHeartbeatModel,
  WorkerLeaseModel,
} from '../src/common/workers/workerCoordinator';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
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
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import {
  runSubscriptionLifecycleSweep,
  subscriptionService,
} from '../src/modules/subscriptions/subscription.service';
import { privacyService } from '../src/modules/users/privacy.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_tc2sub_001';
const TEST_KEY_SECRET = 'rzp_test_secret_tc2sub_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_tc2sub_2026_test';
const TEST_PLAN_ID = 'plan_tc2sub_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string, trackedIds: Set<string>): boolean {
  const lower = email.trim().toLowerCase();
  if (lower.startsWith('tc2sub.') && lower.endsWith('@vyonex.test.local')) {
    return true;
  }
  const match = /^deleted-([a-f\d]{24})@anonymized\.vyonex\.local$/.exec(lower);
  return Boolean(match && trackedIds.has(match[1]));
}

function signCheckout(paymentId: string, subscriptionId: string, secret = TEST_KEY_SECRET): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
}

function signWebhook(rawBody: string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

class DeterministicTestRazorpayGateway implements IRazorpayGateway {
  public subCounter = 0;
  public custCounter = 0;
  public refundCounter = 0;
  public customers = new Map<
    string,
    { id: string; name?: string; email?: string; contact?: string; notes?: Record<string, string | number> }
  >();
  public subCustomerMap = new Map<string, string>();
  public createSubscriptionCalls: Array<{
    planId: string;
    totalCount: number;
    customerId: string;
    startAtUnix?: number;
  }> = [];
  public cancelSubscriptionCalls: Array<{
    subscriptionId: string;
    cancelAtCycleEnd: boolean;
  }> = [];
  public createRefundCalls: Array<{
    paymentId: string;
    amountPaise: number;
  }> = [];

  public fetchSubscriptionCalls: string[] = [];
  public cancelledSubIds = new Set<string>();
  public endedSubIds = new Set<string>();
  public failCancelSubIds = new Set<string>();
  public throwOnFetchSubscription = false;
  public throwOnCancelSubscription = false;

  public nextFetchSubStatus = 'active';
  public nextFetchPaymentStatus = 'captured';
  public nextFetchPaymentAmount = 14900;
  public nextFetchPaymentCurrency = 'INR';
  public nextFetchPaymentMethod = 'upi';
  public nextRefundStatus = 'processed';
  public subPlanMap = new Map<string, string>();

  resetPerCase(): void {
    this.throwOnFetchSubscription = false;
    this.throwOnCancelSubscription = false;
    this.failCancelSubIds.clear();
    this.nextFetchSubStatus = 'active';
    this.nextFetchPaymentStatus = 'captured';
    this.nextFetchPaymentAmount = 14900;
    this.nextFetchPaymentCurrency = 'INR';
    this.nextFetchPaymentMethod = 'upi';
    this.nextRefundStatus = 'processed';
  }

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }) {
    this.custCounter += 1;
    const id = `cust_tc2sub_${RUN_TAG}_${this.custCounter}`;
    const cust = {
      id,
      name: params.name,
      email: params.email,
      contact: params.contact,
      notes: params.notes,
    };
    this.customers.set(id, cust);
    return cust;
  }

  async fetchCustomer(customerId: string) {
    return this.customers.get(customerId) ?? { id: customerId };
  }

  async createOrder(params: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }) {
    return {
      id: `order_tc2sub_${RUN_TAG}_${Date.now()}`,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
  }

  async fetchOrder(orderId: string) {
    return {
      id: orderId,
      amount: 14900,
      currency: 'INR',
      status: 'paid',
    };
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
      startAtUnix: params.startAtUnix,
    });
    const id = `sub_tc2sub_${RUN_TAG}_${this.subCounter}`;
    this.subPlanMap.set(id, params.planId);
    this.subCustomerMap.set(id, params.customerId);
    return {
      id,
      plan_id: params.planId,
      status: 'created',
      short_url: `https://rzp.io/i/${id}`,
      start_at: params.startAtUnix,
      charge_at: params.startAtUnix,
      customer_id: params.customerId,
    };
  }

  async fetchSubscription(subscriptionId: string) {
    this.fetchSubscriptionCalls.push(subscriptionId);
    if (this.throwOnFetchSubscription) {
      throw new Error('Simulated Razorpay fetchSubscription gateway outage');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const isCancelled = this.cancelledSubIds.has(subscriptionId);
    const hasEnded = this.endedSubIds.has(subscriptionId);
    return {
      id: subscriptionId,
      plan_id: this.subPlanMap.get(subscriptionId) ?? TEST_PLAN_ID,
      status: isCancelled ? 'cancelled' : this.nextFetchSubStatus,
      short_url: `https://rzp.io/i/${subscriptionId}`,
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
      charge_at: nowSec + 30 * 86400,
      customer_id: this.subCustomerMap.get(subscriptionId),
      ...(hasEnded ? { ended_at: nowSec } : {}),
    };
  }

  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: this.nextFetchPaymentAmount,
      currency: this.nextFetchPaymentCurrency,
      status: this.nextFetchPaymentStatus,
      method: this.nextFetchPaymentMethod,
      vpa: 'founder@okicici',
      token_id: `tok_tc2sub_${RUN_TAG}_${paymentId}`,
    };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean) {
    this.cancelSubscriptionCalls.push({ subscriptionId, cancelAtCycleEnd });
    if (this.throwOnCancelSubscription || this.failCancelSubIds.has(subscriptionId)) {
      throw new Error(`Simulated Razorpay cancelSubscription failure for ${subscriptionId}`);
    }
    this.cancelledSubIds.add(subscriptionId);
    if (!cancelAtCycleEnd) {
      this.endedSubIds.add(subscriptionId);
    }
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: this.subPlanMap.get(subscriptionId) ?? TEST_PLAN_ID,
      status: 'cancelled',
      current_end: nowSec + 25 * 86400,
      ended_at: cancelAtCycleEnd ? null : nowSec,
    };
  }

  async createRefund(params: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }) {
    this.refundCounter += 1;
    this.createRefundCalls.push({
      paymentId: params.paymentId,
      amountPaise: params.amountPaise,
    });
    return {
      id: `rfnd_tc2sub_${RUN_TAG}_${this.refundCounter}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: this.nextRefundStatus,
    };
  }
}

describe.sequential('TC2-SUB: Subscriptions, Payments & Membership Entitlements (Isolated vyonex_test)', () => {
  const app = createApp();
  const mockGateway = new DeterministicTestRazorpayGateway();

  const savedEnv: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'RAZORPAY_PLAN_ID_MONTHLY',
    'RAZORPAY_MODE',
  ] as const;

  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedSubscriptionIds: mongoose.Types.ObjectId[] = [];
  const trackedSubscriptionIdStrings = new Set<string>();
  const trackedProviderSubIds = new Set<string>();
  const trackedPaymentIds: mongoose.Types.ObjectId[] = [];
  const trackedInvoiceIds: mongoose.Types.ObjectId[] = [];
  const trackedRefundIds: mongoose.Types.ObjectId[] = [];
  const trackedRefundIdStrings = new Set<string>();
  const trackedMandateIds: mongoose.Types.ObjectId[] = [];
  const trackedWebhookEventIds = new Set<string>();

  let preExistingConfigDoc: Record<string, unknown> | null = null;
  let preExistingPlanDocs: Array<Record<string, unknown>> = [];
  let preExistingEntitlementDocs: Array<Record<string, unknown>> = [];
  let initialUserCount = 0;
  let initialRoleCount = 0;
  let initialPermissionCount = 0;

  let cachedAdminToken = '';
  let cachedAdminId = '';

  function assertSafeDatabaseAndEmailProvider(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(
        `Safety abort: connected database is "${mongoose.connection.name}", expected "vyonex_test"`,
      );
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `Safety abort: email provider is "${getActiveEmailProvider().providerName}", expected "noop"`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedUserIdStrings.has(hex)) {
      trackedUserIdStrings.add(hex);
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Email(email));
    return objId;
  }

  function trackSubscription(
    id: string | mongoose.Types.ObjectId,
    providerSubscriptionId?: string,
  ): mongoose.Types.ObjectId {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    const hex = objId.toString();
    if (!trackedSubscriptionIdStrings.has(hex)) {
      trackedSubscriptionIdStrings.add(hex);
      trackedSubscriptionIds.push(objId);
    }
    if (providerSubscriptionId) {
      trackedProviderSubIds.add(providerSubscriptionId);
    }
    return objId;
  }

  function trackWebhookEvent(eventId: string | undefined): void {
    if (eventId) trackedWebhookEventIds.add(eventId);
  }

  async function snapshotAllSubscriptionRecordsForUsers(): Promise<void> {
    if (trackedUserIds.length === 0) return;

    const [subs, mandates, payments, invoices, refunds] = await Promise.all([
      SubscriptionModel.find({ userId: { $in: trackedUserIds } })
        .select('_id providerSubscriptionId')
        .lean(),
      SubscriptionMandateModel.find({ userId: { $in: trackedUserIds } }).select('_id').lean(),
      SubscriptionPaymentModel.find({ userId: { $in: trackedUserIds } }).select('_id').lean(),
      SubscriptionInvoiceModel.find({ userId: { $in: trackedUserIds } }).select('_id').lean(),
      SubscriptionRefundModel.find({ userId: { $in: trackedUserIds } }).select('_id').lean(),
    ]);

    for (const s of subs) {
      trackSubscription(s._id as mongoose.Types.ObjectId, s.providerSubscriptionId);
    }
    for (const m of mandates) {
      trackedMandateIds.push(m._id as mongoose.Types.ObjectId);
    }
    for (const p of payments) {
      trackedPaymentIds.push(p._id as mongoose.Types.ObjectId);
    }
    for (const inv of invoices) {
      trackedInvoiceIds.push(inv._id as mongoose.Types.ObjectId);
    }
    for (const r of refunds) {
      const rId = r._id as mongoose.Types.ObjectId;
      trackedRefundIds.push(rId);
      trackedRefundIdStrings.add(rId.toString());
    }
  }

  async function restoreSharedConfigPlansAndEntitlements(): Promise<void> {
    assertSafeDatabaseAndEmailProvider();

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
      for (const planDoc of preExistingPlanDocs) {
        await SubscriptionPlanModel.replaceOne({ _id: planDoc._id }, planDoc, { upsert: true });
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
      for (const entDoc of preExistingEntitlementDocs) {
        await SubscriptionEntitlementModel.replaceOne({ _id: entDoc._id }, entDoc, {
          upsert: true,
        });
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
    assertSafeDatabaseAndEmailProvider();

    await snapshotAllSubscriptionRecordsForUsers();

    if (trackedWebhookEventIds.size > 0 || trackedProviderSubIds.size > 0) {
      await SubscriptionWebhookEventModel.deleteMany({
        $or: [
          { eventId: { $in: Array.from(trackedWebhookEventIds) } },
          { providerSubscriptionId: { $in: Array.from(trackedProviderSubIds) } },
        ],
      });
    }

    if (trackedUserIds.length > 0) {
      const usersToDelete = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of usersToDelete) {
        if (!isSyntheticEmail(u.email, trackedUserIdStrings)) {
          throw new Error(
            `Safety abort: tracked user ${u._id.toString()} has non-synthetic email and will not be deleted`,
          );
        }
      }

      const idStrings = Array.from(trackedUserIdStrings);
      const targetStrings = [
        ...idStrings,
        ...Array.from(trackedSubscriptionIdStrings),
        ...Array.from(trackedRefundIdStrings),
      ];

      await SubscriptionRefundModel.deleteMany({
        $or: [{ _id: { $in: trackedRefundIds } }, { userId: { $in: trackedUserIds } }],
      });
      await SubscriptionInvoiceModel.deleteMany({
        $or: [{ _id: { $in: trackedInvoiceIds } }, { userId: { $in: trackedUserIds } }],
      });
      await SubscriptionPaymentModel.deleteMany({
        $or: [{ _id: { $in: trackedPaymentIds } }, { userId: { $in: trackedUserIds } }],
      });
      await SubscriptionMandateModel.deleteMany({
        $or: [{ _id: { $in: trackedMandateIds } }, { userId: { $in: trackedUserIds } }],
      });
      await SubscriptionStatusHistoryModel.deleteMany({
        $or: [
          { subscriptionId: { $in: trackedSubscriptionIds } },
          { userId: { $in: trackedUserIds } },
        ],
      });
      await SubscriptionModel.deleteMany({
        $or: [{ _id: { $in: trackedSubscriptionIds } }, { userId: { $in: trackedUserIds } }],
      });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await AdminAuditLogModel.deleteMany({
        $or: [{ actorId: { $in: trackedUserIds } }, { targetId: { $in: targetStrings } }],
      });
      await NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } });
      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await ProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserModel.deleteMany({ _id: { $in: trackedUserIds } });
    }

    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
  }

  async function registerSyntheticUser(label: string) {
    assertSafeDatabaseAndEmailProvider();
    const email = `tc2sub.${label}.${RUN_TAG}@vyonex.test.local`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `TC2Sub ${label}`,
        email,
        password: 'Password@123',
        roles: [ACCOUNT_ROLES.CONTENT_CREATOR, ACCOUNT_ROLES.COMPANY_OWNER],
        preferredLanguage: 'en',
      });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;
    const accessToken = res.body.data.tokens.accessToken as string;
    trackUser(userId, email);
    return { userId, email, accessToken, user: res.body.data.user };
  }

  async function getVerifiedSuperAdminToken(): Promise<{ adminId: string; adminToken: string }> {
    if (cachedAdminToken) {
      return { adminId: cachedAdminId, adminToken: cachedAdminToken };
    }
    assertSafeDatabaseAndEmailProvider();

    const email = `tc2sub.admin.${RUN_TAG}@vyonex.test.local`;
    const password = 'AdminPass@12345';
    const passwordHash = await bcrypt.hash(password, 10);

    const adminUser = await UserModel.create({
      fullName: 'TC2Sub Synthetic Admin',
      email,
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
    trackUser(adminUser._id, email);

    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email, password });
    expect(loginRes.status).toBe(200);
    const bootstrapToken = loginRes.body.data.tokens.accessToken as string;

    const mfaSetupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootstrapToken}`);
    expect(mfaSetupRes.status).toBe(200);
    const mfaSecret = mfaSetupRes.body.data.secret as string;

    const mfaEnableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootstrapToken}`)
      .send({ code: generateTotpCode(mfaSecret, 0) });
    expect(mfaEnableRes.status).toBe(200);

    const mfaLoginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email, password, mfaCode: generateTotpCode(mfaSecret, 1) });
    expect(mfaLoginRes.status).toBe(200);

    cachedAdminId = adminUser._id.toString();
    cachedAdminToken = mfaLoginRes.body.data.tokens.accessToken as string;
    return { adminId: cachedAdminId, adminToken: cachedAdminToken };
  }

  beforeAll(async () => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
    }

    await setupAtlasTestEnvironment();

    try {
      assertSafeDatabaseAndEmailProvider();

      process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
      process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
      process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
      process.env.RAZORPAY_PLAN_ID_MONTHLY = TEST_PLAN_ID;
      process.env.RAZORPAY_MODE = 'test';
      resetEnvCache();
      setRazorpayGatewayAdapter(mockGateway);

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

      await SubscriptionModel.createIndexes();
      await subscriptionService.ensureDefaultPlansAndConfig();
      await entitlementService.ensureDefaultEntitlements();
    } catch (err) {
      setRazorpayGatewayAdapter(null);
      for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = savedEnv[key];
        }
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
      throw err;
    }
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        assertSafeDatabaseAndEmailProvider();
        await cleanupTrackedSyntheticRecords();
        await restoreSharedConfigPlansAndEntitlements();

        expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionTrialModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionPaymentModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionInvoiceModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionRefundModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(await SubscriptionMandateModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        expect(
          await SubscriptionWebhookEventModel.countDocuments({
            eventId: { $in: Array.from(trackedWebhookEventIds) },
          }),
        ).toBe(0);
        expect(await UserModel.countDocuments()).toBe(initialUserCount);
        expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);

        const afterConfig = await SubscriptionPlatformConfigModel.findOne({
          singletonKey: 'GLOBAL',
        }).lean();
        if (preExistingConfigDoc) {
          expect(afterConfig).toMatchObject({
            monthlyPricePaise: preExistingConfigDoc.monthlyPricePaise,
            defaultTrialDays: preExistingConfigDoc.defaultTrialDays,
            gracePeriodDays: preExistingConfigDoc.gracePeriodDays,
            gstEnabled: preExistingConfigDoc.gstEnabled,
          });
        } else {
          expect(afterConfig).toBeNull();
        }
      }
    } finally {
      setRazorpayGatewayAdapter(null);
      for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = savedEnv[key];
        }
      }
      resetEnvCache();
      await teardownAtlasTestEnvironment();
    }
  });

  it('Suite 1: 7-day free trial creation, eligibility, boundary expiry, and confirmed fallback-trial-on-read defect', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();

    const { userId, accessToken } = await registerSyntheticUser('trial');

    // Auto-started 7-day trial upon registration
    const meRes = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.trial.status).toBe('ACTIVE');
    expect(meRes.body.data.trial.trialDays).toBe(7);
    expect(meRes.body.data.trial.remainingDays).toBeGreaterThanOrEqual(6);
    const initialStartedAt = meRes.body.data.trial.startedAt as string;

    // Trial grant is idempotent on role switch and repeated start calls
    const switchRes = await request(app)
      .post('/api/v1/roles/switch')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ activeRole: ACCOUNT_ROLES.COMPANY_OWNER });
    expect(switchRes.status).toBe(200);
    await subscriptionService.startEligibleTrialForUser(userId);
    expect(await SubscriptionTrialModel.countDocuments({ userId })).toBe(1);

    // Gated endpoints allowed during trial
    const crmDuringTrial = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(crmDuringTrial.status).toBe(200);

    const creatorAnalyticsTrial = await request(app)
      .get('/api/v1/sponsorships/analytics/creator')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(creatorAnalyticsTrial.status).toBe(200);

    // 48h TRIAL_ENDING_SOON window + notification deduplication
    await SubscriptionTrialModel.updateOne(
      { userId },
      { $set: { expiresAt: new Date(Date.now() + 24 * 3600_000) } },
    );
    await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(
      await NotificationModel.countDocuments({ recipientId: userId, type: 'TRIAL_ENDING_SOON' }),
    ).toBe(1);

    // Exact boundary expiry (expiresAt <= now) -> EXPIRED & HTTP 402 gating
    await SubscriptionTrialModel.updateOne(
      { userId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const expiredMeRes = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(expiredMeRes.status).toBe(200);
    expect(expiredMeRes.body.data.trial.status).toBe('EXPIRED');
    expect(expiredMeRes.body.data.trial.startedAt).toBe(initialStartedAt);
    expect(
      await NotificationModel.countDocuments({ recipientId: userId, type: 'TRIAL_EXPIRED' }),
    ).toBe(1);

    const entExpiredRes = await request(app)
      .get('/api/v1/subscriptions/me/entitlements')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(entExpiredRes.status).toBe(200);
    expect(entExpiredRes.body.data.effectiveTier).toBe('FREE');
    expect(entExpiredRes.body.data.hasActiveSubscriptionOrTrial).toBe(false);

    const crmAfterExpiry = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(crmAfterExpiry.status).toBe(402);
    expect(crmAfterExpiry.body.code).toBe('SUBSCRIPTION_ENTITLEMENT_REQUIRED');

    const analyticsAfterExpiry = await request(app)
      .get('/api/v1/sponsorships/analytics/creator')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(analyticsAfterExpiry.status).toBe(402);

    // DEF-SUB-07 FIXED: syncAndGetTrial MUST NOT recreate a deleted/missing trial on GET read
    await SubscriptionTrialModel.deleteOne({ userId });
    const reGrantedRes = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(reGrantedRes.status).toBe(200);
    expect(reGrantedRes.body.data.trial.status).toBe('NOT_STARTED');
    expect(await SubscriptionTrialModel.countDocuments({ userId })).toBe(0);
    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(402);
  });

  it('Suite 2: INR 149 checkout, method checks, trial deferral, signature security & confirmed checkout defects', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();
    const { adminToken } = await getVerifiedSuperAdminToken();

    // Public plan listing (₹149 = 14900 paise INR)
    const plansRes = await request(app).get('/api/v1/subscriptions/plans');
    expect(plansRes.status).toBe(200);
    const monthly = (plansRes.body.data as Array<Record<string, unknown>>).find(
      (p) => p.code === 'PREMIUM_MONTHLY',
    );
    expect(monthly).toBeDefined();
    expect(monthly!.amountPaise).toBe(14900);
    expect(monthly!.currency).toBe('INR');
    expect(monthly!.trialDays).toBe(7);

    const singlePlanRes = await request(app).get(`/api/v1/subscriptions/plans/${String(monthly!.id)}`);
    expect(singlePlanRes.status).toBe(200);
    expect(singlePlanRes.body.data.code).toBe('PREMIUM_MONTHLY');

    const { userId, accessToken } = await registerSyntheticUser('checkout');

    // Explicit consent required
    const noConsent = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: false,
      });
    expect(noConsent.status).toBe(400);

    // Disabled payment method rejected without silent switch
    try {
      await request(app)
        .patch('/api/v1/admin/subscriptions/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ cardsRecurringEnabled: false })
        .expect(200);

      const disabledMethod = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'CARD_RECURRING',
          consentAccepted: true,
        });
      expect(disabledMethod.status).toBe(400);
      expect(disabledMethod.body.code).toBe('PAYMENT_METHOD_UNAVAILABLE');
    } finally {
      await request(app)
        .patch('/api/v1/admin/subscriptions/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ cardsRecurringEnabled: true })
        .expect(200);
    }

    // Trial-deferred checkout creation (>15m left in trial)
    const beforeCallIdx = mockGateway.createSubscriptionCalls.length;
    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        upiApp: 'Google Pay',
        consentAccepted: true,
      });
    expect(createRes.status).toBe(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);
    expect(createRes.body.data.subscription.status).toBe('CREATED');
    expect(createRes.body.data.subscription.mandateStatus).toBe('PENDING_AUTHORIZATION');
    expect(createRes.body.data.firstChargeAmountPaise).toBe(14900);
    expect(mockGateway.createSubscriptionCalls[beforeCallIdx].startAtUnix).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 6 * 86400,
    );

    // DEF-SUB-06 FIXED: Sequential repeat checkout reuses existing CREATED checkout without duplicate DB or gateway calls
    const callsAfterCreate = mockGateway.createSubscriptionCalls.length;
    const dupInFlightRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(dupInFlightRes.status).toBe(201);
    expect(dupInFlightRes.body.data.subscription.id).toBe(subId);
    expect(dupInFlightRes.body.data.razorpaySubscriptionId).toBe(rzpSubId);
    expect(mockGateway.createSubscriptionCalls).toHaveLength(callsAfterCreate);
    expect(await SubscriptionModel.countDocuments({ userId })).toBe(1);

    // Invalid checkout signature -> 400 INVALID_PAYMENT_SIGNATURE + AUTHENTICATION_PENDING
    const badVerify = await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        razorpayPaymentId: `pay_bad_${RUN_TAG}`,
        razorpaySignature: 'deadbeef0000bad',
        paymentMethodCategory: 'UPI_AUTOPAY',
      });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.code).toBe('INVALID_PAYMENT_SIGNATURE');

    const subAfterBadSig = await SubscriptionModel.findById(subId).lean();
    expect(subAfterBadSig?.status).toBe('AUTHENTICATION_PENDING');

    // Valid checkout signature with trial-deferred ₹1 mandate auth (authenticated + 100 paise)
    mockGateway.nextFetchSubStatus = 'authenticated';
    mockGateway.nextFetchPaymentStatus = 'captured';
    mockGateway.nextFetchPaymentAmount = 100;
    const authPayId = `pay_auth_${RUN_TAG}_1`;
    const verifyDeferred = await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        razorpayPaymentId: authPayId,
        razorpaySignature: signCheckout(authPayId, rzpSubId),
        paymentMethodCategory: 'UPI_AUTOPAY',
        upiApp: 'Google Pay',
      });
    expect(verifyDeferred.status).toBe(200);
    expect(verifyDeferred.body.data.status).toBe('TRIALING');
    expect(verifyDeferred.body.data.mandateStatus).toBe('ACTIVE');
    expect(verifyDeferred.body.data.hasActiveEntitlement).toBe(true);

    const authPayDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: authPayId }).lean();
    expect(authPayDoc?.amountPaise).toBe(100);
    expect(authPayDoc?.isAuthorizationCharge).toBe(true);
    // Auth charge MUST NOT create a monthly invoice
    expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);

    // Active/TRIALING user CANNOT create another subscription
    const blockedDupRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(blockedDupRes.status).toBe(409);
    expect(blockedDupRes.body.code).toBe('SUBSCRIPTION_ALREADY_ACTIVE');

    // DEF-SUB-03 FIXED: gwSub.status='active' with FAILED gwPay MUST reject (400), keep AUTHENTICATION_PENDING, and NOT set lastSuccessfulPaymentId
    const secondUser = await registerSyntheticUser('badpayactive');
    await SubscriptionTrialModel.updateOne(
      { userId: secondUser.userId },
      { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
    );
    const secondCreate = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${secondUser.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'CARD_RECURRING',
        consentAccepted: true,
      });
    expect(secondCreate.status).toBe(201);
    const sub2Id = secondCreate.body.data.subscription.id as string;
    const rzpSub2Id = secondCreate.body.data.razorpaySubscriptionId as string;
    trackSubscription(sub2Id, rzpSub2Id);

    mockGateway.nextFetchSubStatus = 'active';
    mockGateway.nextFetchPaymentStatus = 'failed';
    mockGateway.nextFetchPaymentAmount = 14900;
    const failPayId = `pay_failed_active_${RUN_TAG}`;
    const verifyFixedRes = await request(app)
      .post(`/api/v1/subscriptions/${sub2Id}/checkout/verify`)
      .set('Authorization', `Bearer ${secondUser.accessToken}`)
      .send({
        razorpayPaymentId: failPayId,
        razorpaySignature: signCheckout(failPayId, rzpSub2Id),
        paymentMethodCategory: 'CARD_RECURRING',
      });
    expect(verifyFixedRes.status).toBe(400);
    expect(verifyFixedRes.body.code).toBe('PAYMENT_NOT_CAPTURED');
    const sub2AfterFail = await SubscriptionModel.findById(sub2Id).lean();
    expect(sub2AfterFail?.status).toBe('AUTHENTICATION_PENDING');
    expect(sub2AfterFail?.lastSuccessfulPaymentId).toBeUndefined();
    expect(sub2AfterFail?.firstPaymentAt).toBeUndefined();
    const failedPayDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: failPayId }).lean();
    expect(failedPayDoc?.status).toBe('FAILED');
    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${secondUser.accessToken}`)
      .expect(402);
  });

  it('Suite 3: Webhook security, GST invoice math, renewal, grace-period gating, retry, stale events & token revocation', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();
    const { adminToken } = await getVerifiedSuperAdminToken();

    const { userId, accessToken } = await registerSyntheticUser('webhook');
    await SubscriptionTrialModel.updateOne(
      { userId },
      { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
    );

    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      });
    expect(createRes.status).toBe(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);

    // Missing & invalid webhook signatures rejected
    const dummyBody = JSON.stringify({ event: 'subscription.charged', payload: {} });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(dummyBody)
      .expect(400);

    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'invalid_webhook_sig')
      .send(dummyBody)
      .expect(400);

    // Enable 18% GST briefly to verify integer paise invoice breakdown
    const nowSec = Math.floor(Date.now() / 1000);
    const chargePayload = JSON.stringify({
      event: 'subscription.charged',
      created_at: nowSec,
      payload: {
        subscription: {
          entity: {
            id: rzpSubId,
            status: 'active',
            current_start: nowSec,
            current_end: nowSec + 30 * 86400,
            charge_at: nowSec + 30 * 86400,
          },
        },
        payment: {
          entity: {
            id: `pay_wh_gst_${RUN_TAG}`,
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            vpa: 'gstuser@okaxis',
            token_id: `tok_wh_${RUN_TAG}`,
          },
        },
      },
    });

    try {
      await request(app)
        .patch('/api/v1/admin/subscriptions/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ gstEnabled: true, gstPercent: 18, gracePeriodDays: 3 })
        .expect(200);

      // Headerless webhook (without X-Razorpay-Event-Id) uses SHA256 fallback eventId & deduplicates
      const wh1 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(chargePayload))
        .send(chargePayload);
      expect(wh1.status).toBe(200);
      expect(wh1.body.data.status).toBe('PROCESSED');
      expect(wh1.body.data.eventId).toMatch(/^rzp_hash_/);
      trackWebhookEvent(wh1.body.data.eventId as string);

      const whDup = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(chargePayload))
        .send(chargePayload);
      expect(whDup.status).toBe(200);
      expect(whDup.body.data.status).toBe('IGNORED_DUPLICATE');
    } finally {
      await request(app)
        .patch('/api/v1/admin/subscriptions/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ gstEnabled: false, gstPercent: 0 })
        .expect(200);
    }

    // Invoice integer paise math + PDF check
    const invRes = await request(app)
      .get('/api/v1/subscriptions/me/invoices')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data).toHaveLength(1);
    const inv = invRes.body.data[0];
    expect(inv.totalAmountPaise).toBe(14900);
    expect(inv.taxPercent).toBe(18);
    expect(inv.subtotalPaise).toBe(Math.round((14900 * 100) / 118));
    expect(inv.subtotalPaise + inv.taxAmountPaise).toBe(14900);

    const pdfRes = await request(app)
      .get(`/api/v1/subscriptions/invoices/${String(inv.id)}/pdf`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).subarray(0, 4).toString()).toBe('%PDF');

    // Trial converted & subscription ACTIVE
    const trialAfterPay = await SubscriptionTrialModel.findOne({ userId }).lean();
    expect(trialAfterPay?.status).toBe('CONVERTED');

    // payment.failed -> PAST_DUE with 3-day grace window
    const failEventId = `evt_fail_${RUN_TAG}`;
    trackWebhookEvent(failEventId);
    const failPayload = JSON.stringify({
      event: 'payment.failed',
      created_at: nowSec + 20,
      payload: {
        subscription: { entity: { id: rzpSubId, status: 'pending' } },
        payment: {
          entity: {
            id: `pay_wh_fail_${RUN_TAG}`,
            amount: 14900,
            currency: 'INR',
            status: 'failed',
            method: 'upi',
            error_code: 'INSUFFICIENT_FUNDS',
            error_description: 'UPI bank balance insufficient',
          },
        },
      },
    });
    const failWh = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(failPayload))
      .set('X-Razorpay-Event-Id', failEventId)
      .send(failPayload);
    expect(failWh.status).toBe(200);
    expect(failWh.body.data.status).toBe('PROCESSED');

    // During grace period -> entitlement STILL ALLOWED with inGracePeriod: true
    const entGrace = await request(app)
      .get('/api/v1/subscriptions/me/entitlements')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(entGrace.status).toBe(200);
    expect(entGrace.body.data.subscriptionStatus).toBe('PAST_DUE');
    expect(entGrace.body.data.hasActiveSubscriptionOrTrial).toBe(true);
    expect(entGrace.body.data.inGracePeriod).toBe(true);
    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // Retry payment endpoint on FAILED payment succeeds; on CAPTURED fails with 400
    const myPayments = await request(app)
      .get('/api/v1/subscriptions/me/payments')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const failedPayRow = (myPayments.body.data as Array<{ id: string; status: string }>).find(
      (p) => p.status === 'FAILED',
    )!;
    const capturedPayRow = (myPayments.body.data as Array<{ id: string; status: string }>).find(
      (p) => p.status === 'CAPTURED',
    )!;

    const retryOk = await request(app)
      .post(`/api/v1/subscriptions/payments/${failedPayRow.id}/retry`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(retryOk.status).toBe(200);
    expect(retryOk.body.data.retryGuidance).toBeTruthy();

    const retryNotFailed = await request(app)
      .post(`/api/v1/subscriptions/payments/${capturedPayRow.id}/retry`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(retryNotFailed.status).toBe(400);
    expect(retryNotFailed.body.code).toBe('NOT_FAILED_PAYMENT');

    // Stale out-of-order webhook (created_at older than lastWebhookEventAt) MUST be ignored
    const staleEventId = `evt_stale_${RUN_TAG}`;
    trackWebhookEvent(staleEventId);
    const stalePayload = JSON.stringify({
      event: 'subscription.paused',
      created_at: nowSec - 120,
      payload: { subscription: { entity: { id: rzpSubId, status: 'paused' } } },
    });
    const staleWh = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(stalePayload))
      .set('X-Razorpay-Event-Id', staleEventId)
      .send(stalePayload);
    expect(staleWh.status).toBe(200);
    expect(staleWh.body.data.status).toBe('IGNORED_STALE');
    expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('PAST_DUE');

    // Post-grace period expiry -> 402 gating & PAST_DUE -> EXPIRED auto-transition
    await SubscriptionModel.updateOne(
      { _id: subId },
      { $set: { gracePeriodEndsAt: new Date(Date.now() - 60_000) } },
    );
    const blockedAfterGrace = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(blockedAfterGrace.status).toBe(402);
    expect(blockedAfterGrace.body.code).toBe('SUBSCRIPTION_ENTITLEMENT_REQUIRED');

    const meAfterGrace = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meAfterGrace.status).toBe(200);
    expect(meAfterGrace.body.data.subscription.status).toBe('EXPIRED');

    // token.cancelled webhook revokes mandate; paused/resumed/completed lifecycle webhooks
    const resumeEvt = `evt_resumed_${RUN_TAG}`;
    const tokenCancelEvt = `evt_tok_cancel_${RUN_TAG}`;
    const completeEvt = `evt_completed_${RUN_TAG}`;
    trackWebhookEvent(resumeEvt);
    trackWebhookEvent(tokenCancelEvt);
    trackWebhookEvent(completeEvt);

    const resumedBody = JSON.stringify({
      event: 'subscription.resumed',
      created_at: nowSec + 40,
      payload: { subscription: { entity: { id: rzpSubId, status: 'active' } } },
    });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(resumedBody))
      .set('X-Razorpay-Event-Id', resumeEvt)
      .send(resumedBody)
      .expect(200);
    expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('ACTIVE');

    const tokCancelBody = JSON.stringify({
      event: 'token.cancelled',
      created_at: nowSec + 50,
      payload: {
        subscription: { entity: { id: rzpSubId } },
        token: { entity: { id: `tok_wh_${RUN_TAG}`, status: 'cancelled' } },
      },
    });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(tokCancelBody))
      .set('X-Razorpay-Event-Id', tokenCancelEvt)
      .send(tokCancelBody)
      .expect(200);

    const subAfterTokenCancel = await SubscriptionModel.findById(subId).lean();
    expect(subAfterTokenCancel?.mandateStatus).toBe('REVOKED');
    // DEF-SUB-08 FIXED: token.cancelled stops recurring renewal (CANCEL_PENDING until paid period end; never remains ACTIVE)
    expect(subAfterTokenCancel?.status).toBe('CANCEL_PENDING');
    expect(subAfterTokenCancel?.cancelAtCycleEnd).toBe(true);
    const mandateDoc = await SubscriptionMandateModel.findOne({ subscriptionId: subId }).lean();
    expect(mandateDoc?.status).toBe('REVOKED');

    const completedBody = JSON.stringify({
      event: 'subscription.completed',
      created_at: nowSec + 60,
      payload: { subscription: { entity: { id: rzpSubId, status: 'completed' } } },
    });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(completedBody))
      .set('X-Razorpay-Event-Id', completeEvt)
      .send(completedBody)
      .expect(200);
    expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('EXPIRED');
  });

  it('Suite 4: Cross-user 403 ownership isolation, cancellation, cycle-end retention & reactivation gateway-desync defect', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();

    const userA = await registerSyntheticUser('owner_a');
    const userB = await registerSyntheticUser('other_b');

    await SubscriptionTrialModel.updateOne(
      { userId: userA.userId },
      { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
    );

    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      })
      .expect(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);

    const payId = `pay_own_${RUN_TAG}`;
    mockGateway.nextFetchSubStatus = 'active';
    mockGateway.nextFetchPaymentStatus = 'captured';
    mockGateway.nextFetchPaymentAmount = 14900;
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySignature: signCheckout(payId, rzpSubId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      })
      .expect(200);

    const paymentsA = await request(app)
      .get('/api/v1/subscriptions/me/payments')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .expect(200);
    const invoicesA = await request(app)
      .get('/api/v1/subscriptions/me/invoices')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .expect(200);
    const paymentAId = paymentsA.body.data[0].id as string;
    const invoiceAId = invoicesA.body.data[0].id as string;

    // Cross-user ownership protections (User B MUST get 403 on User A resources)
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySignature: signCheckout(payId, rzpSubId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      })
      .expect(403);
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/cancel`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ cancelAtCycleEnd: true, reason: 'Hijack test', confirmCancellation: true })
      .expect(403);
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/reactivate`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .expect(403);
    await request(app)
      .get(`/api/v1/subscriptions/payments/${paymentAId}`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .expect(403);
    await request(app)
      .post(`/api/v1/subscriptions/payments/${paymentAId}/refund-request`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ reason: 'Unauthorized refund probe' })
      .expect(403);
    await request(app)
      .get(`/api/v1/subscriptions/invoices/${invoiceAId}/pdf`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .expect(403);

    // Cancel requires explicit confirmCancellation: true
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/cancel`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ cancelAtCycleEnd: true, reason: 'Missing confirm', confirmCancellation: false })
      .expect(400);

    // Cycle-end cancel calls Razorpay cancelSubscription and transitions to CANCEL_PENDING retaining entitlement
    const cancelCountBefore = mockGateway.cancelSubscriptionCalls.length;
    const cancelRes = await request(app)
      .post(`/api/v1/subscriptions/${subId}/cancel`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ cancelAtCycleEnd: true, reason: 'Budget pause', confirmCancellation: true });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCEL_PENDING');
    expect(cancelRes.body.data.cancelAtCycleEnd).toBe(true);
    expect(cancelRes.body.data.hasActiveEntitlement).toBe(true);
    expect(mockGateway.cancelSubscriptionCalls).toHaveLength(cancelCountBefore + 1);
    expect(mockGateway.cancelSubscriptionCalls[cancelCountBefore]).toEqual({
      subscriptionId: rzpSubId,
      cancelAtCycleEnd: true,
    });

    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .expect(200);

    // DEF-SUB-02 FIXED: Reactivation checks gateway state and refuses local ACTIVE flip when Razorpay sub is already cancelled
    const fetchCountBeforeReactivate = mockGateway.fetchSubscriptionCalls.length;
    const reactivateRes = await request(app)
      .post(`/api/v1/subscriptions/${subId}/reactivate`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(reactivateRes.status).toBe(400);
    expect(reactivateRes.body.code).toBe('RECHECKOUT_REQUIRED');
    expect(mockGateway.fetchSubscriptionCalls.length).toBeGreaterThan(fetchCountBeforeReactivate);

    const subAfterRejectedReactivate = await SubscriptionModel.findById(subId).lean();
    expect(subAfterRejectedReactivate?.status).toBe('CANCEL_PENDING');
    expect(subAfterRejectedReactivate?.cancelAtCycleEnd).toBe(true);
    // Paid access stays retained until cycle end even after blocked reactivation
    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .expect(200);

    // Expire period -> auto-transitions CANCEL_PENDING to CANCELLED, blocks CRM with 402, blocks reactivate

    const pastDate = new Date(Date.now() - 60_000);
    await SubscriptionModel.updateOne(
      { _id: subId },
      { $set: { currentPeriodEnd: pastDate, entitlementExpiresAt: pastDate } },
    );

    const crmAfterCycleEnd = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(crmAfterCycleEnd.status).toBe(402);

    const meAfterCycleEnd = await request(app)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(meAfterCycleEnd.status).toBe(200);
    expect(meAfterCycleEnd.body.data.subscription.status).toBe('CANCELLED');

    const reactivateExpired = await request(app)
      .post(`/api/v1/subscriptions/${subId}/reactivate`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(reactivateExpired.status).toBe(400);
    expect(reactivateExpired.body.code).toBe('RECHECKOUT_REQUIRED');
  });

  it('Suite 5: Refund guards, integer paise accounting, post-refund entitlement defect & partial-refund webhook double-count defect', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();
    const { adminToken } = await getVerifiedSuperAdminToken();

    const { userId, accessToken } = await registerSyntheticUser('refunds');
    await SubscriptionTrialModel.updateOne(
      { userId },
      { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
    );

    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'CARD_RECURRING',
        consentAccepted: true,
      })
      .expect(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);

    // Capture full INR 149 payment
    const fullPayId = `pay_ref_full_${RUN_TAG}`;
    mockGateway.nextFetchSubStatus = 'active';
    mockGateway.nextFetchPaymentStatus = 'captured';
    mockGateway.nextFetchPaymentAmount = 14900;
    mockGateway.nextFetchPaymentMethod = 'card';
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        razorpayPaymentId: fullPayId,
        razorpaySignature: signCheckout(fullPayId, rzpSubId),
        paymentMethodCategory: 'CARD_RECURRING',
      })
      .expect(200);

    const fullPayDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: fullPayId }).lean();
    expect(fullPayDoc).toBeDefined();
    const fullPayMongoId = fullPayDoc!._id.toString();

    // Create a FAILED payment under this subscription to test NOT_CAPTURED refund guard
    const failedPayDoc = await SubscriptionPaymentModel.create({
      internalPaymentRef: `VX-PAY-FAIL-${RUN_TAG}`,
      userId,
      subscriptionId: subId,
      providerPaymentId: `pay_ref_fail_${RUN_TAG}`,
      providerSubscriptionId: rzpSubId,
      amountPaise: 14900,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'FAILED',
      paymentMethodCategory: 'CARD_RECURRING',
      transactionDate: new Date(),
      isAuthorizationCharge: false,
    });
    trackedPaymentIds.push(failedPayDoc._id as mongoose.Types.ObjectId);

    const notCapturedRes = await request(app)
      .post(`/api/v1/subscriptions/payments/${failedPayDoc._id.toString()}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Should reject failed payment refund' });
    expect(notCapturedRes.status).toBe(400);
    expect(notCapturedRes.body.code).toBe('NOT_CAPTURED');

    // Submit refund request, test duplicate request 409, then admin REJECT
    const req1 = await request(app)
      .post(`/api/v1/subscriptions/payments/${fullPayMongoId}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Initial refund request for review' });
    expect(req1.status).toBe(201);
    const refund1Id = req1.body.data.id as string;
    trackedRefundIds.push(new mongoose.Types.ObjectId(refund1Id));
    trackedRefundIdStrings.add(refund1Id);

    const dupReq = await request(app)
      .post(`/api/v1/subscriptions/payments/${fullPayMongoId}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Duplicate open request' });
    expect(dupReq.status).toBe(409);
    expect(dupReq.body.code).toBe('REFUND_EXISTS');

    const rejectRes = await request(app)
      .post(`/api/v1/admin/subscriptions/refunds/${refund1Id}/process`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'REJECT', adminNotes: 'Rejected in test before approval path' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');

    // Finalized refund cannot be processed again
    await request(app)
      .post(`/api/v1/admin/subscriptions/refunds/${refund1Id}/process`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE', adminNotes: 'Retry finalized refund' })
      .expect(400);

    // Re-submit & Admin APPROVE -> integer paise accounting preserved
    const req2 = await request(app)
      .post(`/api/v1/subscriptions/payments/${fullPayMongoId}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Duplicate debit refund confirmed' });
    expect(req2.status).toBe(201);
    const refund2Id = req2.body.data.id as string;
    trackedRefundIds.push(new mongoose.Types.ObjectId(refund2Id));
    trackedRefundIdStrings.add(refund2Id);

    const approveRes = await request(app)
      .post(`/api/v1/admin/subscriptions/refunds/${refund2Id}/process`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE', adminNotes: 'Approved full INR 149 refund' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('PROCESSED');
    expect(approveRes.body.data.amountPaise).toBe(14900);

    const payAfterRefund = await SubscriptionPaymentModel.findById(fullPayMongoId).lean();
    expect(payAfterRefund?.amountPaise).toBe(14900);
    expect(payAfterRefund?.refundedAmountPaise).toBe(14900);
    expect(payAfterRefund?.status).toBe('REFUNDED');

    // DEF-SUB-09 FIXED: Already-refunded payment returns 409 ALREADY_REFUNDED cleanly
    const alreadyRefunded = await request(app)
      .post(`/api/v1/subscriptions/payments/${fullPayMongoId}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Already refunded check' });
    expect(alreadyRefunded.status).toBe(409);
    expect(alreadyRefunded.body.code).toBe('ALREADY_REFUNDED');

    // DEF-SUB-01 FIXED: Full refund cancels active subscription and immediately blocks CRM entitlement with 402
    const subAfterRefund = await SubscriptionModel.findById(subId).lean();
    expect(subAfterRefund?.status).toBe('CANCELLED');
    const entAfterRefund = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(entAfterRefund.status).toBe(402);
    expect(entAfterRefund.body.code).toBe('SUBSCRIPTION_ENTITLEMENT_REQUIRED');

    // DEF-SUB-04 FIXED: Partial refund processed strictly once even if refund.processed arrives twice with distinct event IDs
    const secondCapPay = await SubscriptionPaymentModel.create({
      internalPaymentRef: `VX-PAY-PARTIAL-${RUN_TAG}`,
      userId,
      subscriptionId: subId,
      providerPaymentId: `pay_ref_partial_${RUN_TAG}`,
      providerSubscriptionId: rzpSubId,
      amountPaise: 14900,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'CAPTURED',
      paymentMethodCategory: 'UPI_AUTOPAY',
      transactionDate: new Date(),
      isAuthorizationCharge: false,
    });
    trackedPaymentIds.push(secondCapPay._id as mongoose.Types.ObjectId);

    const nowSec = Math.floor(Date.now() / 1000);
    const partialPayload = JSON.stringify({
      event: 'refund.processed',
      created_at: nowSec,
      payload: {
        refund: {
          entity: {
            id: `rfnd_partial_${RUN_TAG}`,
            payment_id: secondCapPay.providerPaymentId,
            amount: 7000,
            status: 'processed',
          },
        },
      },
    });
    const partEvtA = `evt_part_ref_${RUN_TAG}_a`;
    const partEvtB = `evt_part_ref_${RUN_TAG}_b`;
    trackWebhookEvent(partEvtA);
    trackWebhookEvent(partEvtB);

    const partResA = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(partialPayload))
      .set('X-Razorpay-Event-Id', partEvtA)
      .send(partialPayload);
    expect(partResA.status).toBe(200);
    expect(partResA.body.data.status).toBe('PROCESSED');

    const partResB = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(partialPayload))
      .set('X-Razorpay-Event-Id', partEvtB)
      .send(partialPayload);
    expect(partResB.status).toBe(200);
    expect(partResB.body.data.status).toBe('IGNORED_DUPLICATE');

    const singleCountPay = await SubscriptionPaymentModel.findById(secondCapPay._id).lean();
    expect(singleCountPay?.refundedAmountPaise).toBe(7000);
    expect(singleCountPay?.status).toBe('PARTIALLY_REFUNDED');

    // DEF-SUB-09 FIXED: ₹1 authorization charge rejected from refund requests
    const authChargeDoc = await SubscriptionPaymentModel.create({
      internalPaymentRef: `VX-PAY-AUTH1-${RUN_TAG}`,
      userId,
      subscriptionId: subId,
      providerPaymentId: `pay_auth_refund_${RUN_TAG}`,
      providerSubscriptionId: rzpSubId,
      amountPaise: 100,
      refundedAmountPaise: 0,
      currency: 'INR',
      status: 'CAPTURED',
      paymentMethodCategory: 'UPI_AUTOPAY',
      transactionDate: new Date(),
      isAuthorizationCharge: true,
    });
    trackedPaymentIds.push(authChargeDoc._id as mongoose.Types.ObjectId);

    const authRefundReq = await request(app)
      .post(`/api/v1/subscriptions/payments/${authChargeDoc._id.toString()}/refund-request`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Testing whether auth charge allows refund request' });
    expect(authRefundReq.status).toBe(400);
    expect(authRefundReq.body.code).toBe('AUTH_CHARGE_NOT_REFUNDABLE');
  });

  it('Suite 6: Admin RBAC, verified-payment guard, dynamic entitlement toggle & financial analytics', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();
    const { adminToken } = await getVerifiedSuperAdminToken();

    const normalUser = await registerSyntheticUser('admin_rbac');
    await SubscriptionTrialModel.updateOne(
      { userId: normalUser.userId },
      { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
    );

    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${normalUser.accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      })
      .expect(201);
    const unpaidSubId = createRes.body.data.subscription.id as string;
    trackSubscription(unpaidSubId, createRes.body.data.razorpaySubscriptionId as string);

    // Non-admin rejected with 403 across admin subscription endpoints
    const adminPaths = [
      ['get', '/api/v1/admin/subscriptions/analytics'],
      ['get', '/api/v1/admin/subscriptions'],
      ['get', `/api/v1/admin/subscriptions/${unpaidSubId}`],
      ['get', '/api/v1/admin/subscriptions/payments'],
      ['get', '/api/v1/admin/subscriptions/mandates'],
      ['get', '/api/v1/admin/subscriptions/refunds'],
      ['get', '/api/v1/admin/subscriptions/config'],
      ['get', '/api/v1/admin/subscriptions/plans'],
      ['get', '/api/v1/admin/subscriptions/entitlements'],
      ['get', '/api/v1/admin/subscriptions/reports'],
    ] as const;

    for (const [method, url] of adminPaths) {
      const res = await request(app)[method](url).set(
        'Authorization',
        `Bearer ${normalUser.accessToken}`,
      );
      expect(res.status).toBe(403);
    }

    // Super Admin cannot force ACTIVE without verified payment -> 400 VERIFIED_PAYMENT_REQUIRED
    const forceActiveUnpaid = await request(app)
      .patch(`/api/v1/admin/subscriptions/${unpaidSubId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE', reason: 'Attempt bypass without payment' });
    expect(forceActiveUnpaid.status).toBe(400);
    expect(forceActiveUnpaid.body.code).toBe('VERIFIED_PAYMENT_REQUIRED');

    // Admin detail view & legitimate status transition with audit + history
    const detailRes = await request(app)
      .get(`/api/v1/admin/subscriptions/${unpaidSubId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.subscription.id).toBe(unpaidSubId);

    const suspendSub = await request(app)
      .patch(`/api/v1/admin/subscriptions/${unpaidSubId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Administrative compliance hold' });
    expect(suspendSub.status).toBe(200);
    expect(suspendSub.body.data.status).toBe('SUSPENDED');
    expect(
      await AdminAuditLogModel.countDocuments({
        action: 'ADMIN_SUBSCRIPTION_STATUS_UPDATED',
        targetId: unpaidSubId,
      }),
    ).toBe(1);

    // Admin dynamic entitlement toggle: un-enforcing BUSINESS_LEAD_CRM unlocks CRM, re-enforcing blocks 402
    try {
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${normalUser.accessToken}`)
        .expect(402);

      const disableRule = await request(app)
        .patch('/api/v1/admin/subscriptions/entitlements/BUSINESS_LEAD_CRM')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ requiredTier: 'PREMIUM', isEnforced: false });
      expect(disableRule.status).toBe(200);
      expect(disableRule.body.data.isEnforced).toBe(false);

      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${normalUser.accessToken}`)
        .expect(200);
    } finally {
      await request(app)
        .patch('/api/v1/admin/subscriptions/entitlements/BUSINESS_LEAD_CRM')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ requiredTier: 'PREMIUM', isEnforced: true })
        .expect(200);
    }

    await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${normalUser.accessToken}`)
      .expect(402);

    // Admin analytics & CSV report return integer paise structures
    const analyticsRes = await request(app)
      .get('/api/v1/admin/subscriptions/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(typeof analyticsRes.body.data.totalCollectedRevenuePaise).toBe('number');
    expect(typeof analyticsRes.body.data.totalRefundedPaise).toBe('number');

    const csvRes = await request(app)
      .get('/api/v1/admin/subscriptions/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.body.data.csv).toContain(
      'InternalRef,UserId,SubscriptionId,ProviderPaymentId,AmountPaise,RefundedPaise,Currency',
    );
  });

  it('Suite 7: Account suspension & self-service deletion entitlement revocation vs recurring-billing defect', async () => {
    assertSafeDatabaseAndEmailProvider();
    mockGateway.resetPerCase();

    const { userId, accessToken } = await registerSyntheticUser('deletion');
    const createRes = await request(app)
      .post('/api/v1/subscriptions/create')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      })
      .expect(201);
    const subId = createRes.body.data.subscription.id as string;
    const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
    trackSubscription(subId, rzpSubId);

    const payId = `pay_del_${RUN_TAG}`;
    mockGateway.nextFetchSubStatus = 'active';
    mockGateway.nextFetchPaymentStatus = 'captured';
    mockGateway.nextFetchPaymentAmount = 14900;
    await request(app)
      .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySignature: signCheckout(payId, rzpSubId),
        paymentMethodCategory: 'UPI_AUTOPAY',
      })
      .expect(200);

    // Confirm active entitlement before deletion
    const snapBefore = await entitlementService.getUserEntitlementSnapshot(userId);
    expect(snapBefore.effectiveTier).toBe('PREMIUM');
    expect(snapBefore.hasActiveSubscriptionOrTrial).toBe(true);

    // Self-service account deletion blocks user account & revokes sessions + entitlements
    const cancelCountBeforeDelete = mockGateway.cancelSubscriptionCalls.length;
    const delRes = await request(app)
      .post('/api/v1/users/me/delete-account')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Closing business account' });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.requested).toBe(true);

    const deletedUser = await UserModel.findById(userId).lean();
    expect(deletedUser?.status).toBe('BLOCKED');

    // Entitlement snapshot drops to FREE immediately
    const snapAfter = await entitlementService.getUserEntitlementSnapshot(userId);
    expect(snapAfter.effectiveTier).toBe('FREE');
    expect(snapAfter.hasActiveSubscriptionOrTrial).toBe(false);
    expect(snapAfter.features.BUSINESS_LEAD_CRM.allowed).toBe(false);

    // DEF-SUB-05 FIXED: Account deletion cancels active Razorpay subscription & mandate
    const subAfterDelete = await SubscriptionModel.findById(subId).lean();
    expect(subAfterDelete?.status).toBe('CANCELLED');
    expect(subAfterDelete?.mandateStatus).toBe('CANCELLED');
    expect(mockGateway.cancelSubscriptionCalls).toHaveLength(cancelCountBeforeDelete + 1);
    expect(mockGateway.cancelSubscriptionCalls[cancelCountBeforeDelete]).toEqual({
      subscriptionId: rzpSubId,
      cancelAtCycleEnd: false,
    });
    const mandateAfterDelete = await SubscriptionMandateModel.findOne({ subscriptionId: subId }).lean();
    expect(mandateAfterDelete?.status).toBe('CANCELLED');
  });

  describe.sequential('DEF-SUB-03 Regression: Checkout Payment Verification Guards', () => {
    it('DEF-SUB-03-1: rejects gateway subscription active + payment failed, locks entitlements (402), and leaves lastSuccessfulPaymentId/firstPaymentAt unset', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_fail');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'failed';
      mockGateway.nextFetchPaymentAmount = 14900;
      const payId = `pay_d3_fail_${RUN_TAG}`;

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: payId,
          razorpaySignature: signCheckout(payId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('PAYMENT_NOT_CAPTURED');

      const subDoc = await SubscriptionModel.findById(subId).lean();
      expect(subDoc?.status).toBe('AUTHENTICATION_PENDING');
      expect(subDoc?.mandateStatus).toBe('PENDING_AUTHORIZATION');
      expect(subDoc?.lastSuccessfulPaymentId).toBeUndefined();
      expect(subDoc?.firstPaymentAt).toBeUndefined();
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);

      const crmRes = await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(crmRes.status).toBe(402);
      expect(crmRes.body.code).toBe('SUBSCRIPTION_ENTITLEMENT_REQUIRED');

      const creatorAnalyticsRes = await request(app)
        .get('/api/v1/sponsorships/analytics/creator')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(creatorAnalyticsRes.status).toBe(402);
    });

    it('DEF-SUB-03-2: rejects gateway subscription active + payment authorized (not captured)', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_authonly');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'CARD_RECURRING',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'authorized';
      mockGateway.nextFetchPaymentAmount = 14900;
      const payId = `pay_d3_authonly_${RUN_TAG}`;

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: payId,
          razorpaySignature: signCheckout(payId, rzpSubId),
          paymentMethodCategory: 'CARD_RECURRING',
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('PAYMENT_NOT_CAPTURED');

      const subDoc = await SubscriptionModel.findById(subId).lean();
      expect(subDoc?.status).toBe('AUTHENTICATION_PENDING');
      expect(subDoc?.lastSuccessfulPaymentId).toBeUndefined();
      expect(subDoc?.firstPaymentAt).toBeUndefined();
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);
    });

    it('DEF-SUB-03-3: rejects gateway subscription active + wrong currency (USD vs INR)', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_currency');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'CARD_RECURRING',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 14900;
      mockGateway.nextFetchPaymentCurrency = 'USD';
      const payId = `pay_d3_usd_${RUN_TAG}`;

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: payId,
          razorpaySignature: signCheckout(payId, rzpSubId),
          paymentMethodCategory: 'CARD_RECURRING',
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_PAYMENT_CURRENCY');

      const subDoc = await SubscriptionModel.findById(subId).lean();
      expect(subDoc?.status).toBe('AUTHENTICATION_PENDING');
      expect(subDoc?.lastSuccessfulPaymentId).toBeUndefined();
      expect(subDoc?.firstPaymentAt).toBeUndefined();
      expect(await SubscriptionPaymentModel.countDocuments({ providerPaymentId: payId })).toBe(0);
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);
    });

    it('DEF-SUB-03-4: rejects gateway subscription active + incorrect amount (underpayment 100 paise and overpayment 29900 paise)', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_amount');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      for (const badAmount of [100, 29900]) {
        mockGateway.nextFetchSubStatus = 'active';
        mockGateway.nextFetchPaymentStatus = 'captured';
        mockGateway.nextFetchPaymentAmount = badAmount;
        mockGateway.nextFetchPaymentCurrency = 'INR';
        const payId = `pay_d3_amt_${badAmount}_${RUN_TAG}`;

        const res = await request(app)
          .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            razorpayPaymentId: payId,
            razorpaySignature: signCheckout(payId, rzpSubId),
            paymentMethodCategory: 'UPI_AUTOPAY',
          });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_PAYMENT_AMOUNT');
        expect(await SubscriptionPaymentModel.countDocuments({ providerPaymentId: payId })).toBe(0);
      }

      const subDoc = await SubscriptionModel.findById(subId).lean();
      expect(subDoc?.status).toBe('AUTHENTICATION_PENDING');
      expect(subDoc?.lastSuccessfulPaymentId).toBeUndefined();
      expect(subDoc?.firstPaymentAt).toBeUndefined();
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);
    });

    it('DEF-SUB-03-5: activates ACTIVE subscription on captured INR 14900 payment and refuses to overwrite lastSuccessfulPaymentId/firstPaymentAt on later invalid verify', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_valid_preserve');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      // Valid full captured INR 14900 payment succeeds
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 14900;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      const validPayId = `pay_d3_ok_${RUN_TAG}`;

      const okRes = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: validPayId,
          razorpaySignature: signCheckout(validPayId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.status).toBe('ACTIVE');
      expect(okRes.body.data.hasActiveEntitlement).toBe(true);
      const originalFirstPaymentAt = okRes.body.data.firstPaymentAt as string;
      const originalPaymentId = okRes.body.data.lastSuccessfulPaymentId as string;
      expect(originalFirstPaymentAt).toBeTruthy();
      expect(originalPaymentId).toBeTruthy();

      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      // Subsequent invalid failed payment verification MUST fail (400) without overwriting ACTIVE state or successful payment references
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'failed';
      mockGateway.nextFetchPaymentAmount = 14900;
      const badReplayPayId = `pay_d3_replay_fail_${RUN_TAG}`;

      const badReplayRes = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: badReplayPayId,
          razorpaySignature: signCheckout(badReplayPayId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        });
      expect(badReplayRes.status).toBe(400);
      expect(badReplayRes.body.code).toBe('PAYMENT_NOT_CAPTURED');

      const preservedSub = await SubscriptionModel.findById(subId).lean();
      expect(preservedSub?.status).toBe('ACTIVE');
      expect(preservedSub?.lastSuccessfulPaymentId?.toString()).toBe(originalPaymentId);
      expect(preservedSub?.firstPaymentAt?.toISOString()).toBe(originalFirstPaymentAt);
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(1);
    });

    it('DEF-SUB-03-6: preserves valid INR 1 authorization charge resulting in TRIALING without recording a monthly payment', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d3_trial_auth');
      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      mockGateway.nextFetchSubStatus = 'authenticated';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 100;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      const trialAuthPayId = `pay_d3_trial1_${RUN_TAG}`;

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: trialAuthPayId,
          razorpaySignature: signCheckout(trialAuthPayId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
          upiApp: 'PhonePe',
        });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('TRIALING');
      expect(res.body.data.mandateStatus).toBe('ACTIVE');
      expect(res.body.data.hasActiveEntitlement).toBe(true);
      expect(res.body.data.firstPaymentAt).toBeUndefined();
      expect(res.body.data.lastSuccessfulPaymentId).toBeUndefined();

      const authPay = await SubscriptionPaymentModel.findOne({ providerPaymentId: trialAuthPayId }).lean();
      expect(authPay?.isAuthorizationCharge).toBe(true);
      expect(authPay?.amountPaise).toBe(100);
      expect(await SubscriptionInvoiceModel.countDocuments({ userId })).toBe(0);
    });
  });

  describe.sequential('DEF-SUB-04 Regression: Atomic Duplicate & Concurrent Refund Webhook Idempotency', () => {
    async function createCapturedSubscriptionPayment(label: string) {
      assertSafeDatabaseAndEmailProvider();
      const { userId, accessToken } = await registerSyntheticUser(label);
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      const providerPaymentId = `pay_${label}_${RUN_TAG}`;
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 14900;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: providerPaymentId,
          razorpaySignature: signCheckout(providerPaymentId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        })
        .expect(200);

      const paymentDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId }).lean();
      expect(paymentDoc).toBeDefined();
      return { userId, accessToken, subId, rzpSubId, paymentDoc: paymentDoc! };
    }

    it('DEF-SUB-04-1: processes first refund.processed webhook once and ignores exact duplicate event ID', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { paymentDoc } = await createCapturedSubscriptionPayment('d4_exact_dup');
      const nowSec = Math.floor(Date.now() / 1000);
      const eventId = `evt_d4_exact_${RUN_TAG}`;
      trackWebhookEvent(eventId);

      const body = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: `rfnd_d4_exact_${RUN_TAG}`,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });

      const first = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(body))
        .set('X-Razorpay-Event-Id', eventId)
        .send(body);
      expect(first.status).toBe(200);
      expect(first.body.data.status).toBe('PROCESSED');

      const exactDup = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(body))
        .set('X-Razorpay-Event-Id', eventId)
        .send(body);
      expect(exactDup.status).toBe(200);
      expect(exactDup.body.data.status).toBe('IGNORED_DUPLICATE');

      const updatedPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(updatedPay?.amountPaise).toBe(14900);
      expect(updatedPay?.refundedAmountPaise).toBe(7000);
      expect(updatedPay?.status).toBe('PARTIALLY_REFUNDED');
      expect(updatedPay?.processedRefundIds).toEqual([`rfnd_d4_exact_${RUN_TAG}`]);
    });

    it('DEF-SUB-04-2: ignores same Razorpay refund ID arriving with a different webhook event ID and after synchronous admin processRefund', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();
      const { adminToken } = await getVerifiedSuperAdminToken();

      // Case A: Duplicate refund ID across distinct X-Razorpay-Event-Id values
      const { paymentDoc } = await createCapturedSubscriptionPayment('d4_diff_evt');
      const nowSec = Math.floor(Date.now() / 1000);
      const refundId = `rfnd_d4_same_${RUN_TAG}`;
      const payload = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: refundId,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const evt1 = `evt_d4_diff1_${RUN_TAG}`;
      const evt2 = `evt_d4_diff2_${RUN_TAG}`;
      trackWebhookEvent(evt1);
      trackWebhookEvent(evt2);

      const res1 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(payload))
        .set('X-Razorpay-Event-Id', evt1)
        .send(payload);
      expect(res1.status).toBe(200);
      expect(res1.body.data.status).toBe('PROCESSED');

      const res2 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(payload))
        .set('X-Razorpay-Event-Id', evt2)
        .send(payload);
      expect(res2.status).toBe(200);
      expect(res2.body.data.status).toBe('IGNORED_DUPLICATE');

      const afterDiffEvt = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(afterDiffEvt?.refundedAmountPaise).toBe(7000);
      expect(afterDiffEvt?.processedRefundIds).toEqual([refundId]);

      // Case B: Admin processRefund synchronous approval + delayed refund.processed webhook with same providerRefundId
      const adminCase = await createCapturedSubscriptionPayment('d4_admin_wh');
      const refReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${adminCase.paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${adminCase.accessToken}`)
        .send({ reason: 'Admin then async webhook idempotency check' })
        .expect(201);
      const refundMongoId = refReq.body.data.id as string;
      trackedRefundIds.push(new mongoose.Types.ObjectId(refundMongoId));
      trackedRefundIdStrings.add(refundMongoId);

      const approveRes = await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${refundMongoId}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Approved partial/full test refund' })
        .expect(200);
      const adminProviderRefundId = approveRes.body.data.providerRefundId as string;
      expect(adminProviderRefundId).toBeTruthy();

      const adminWhEvt = `evt_d4_post_admin_${RUN_TAG}`;
      trackWebhookEvent(adminWhEvt);
      const adminWhBody = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 5,
        payload: {
          refund: {
            entity: {
              id: adminProviderRefundId,
              payment_id: adminCase.paymentDoc.providerPaymentId,
              amount: 14900,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const postAdminWh = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(adminWhBody))
        .set('X-Razorpay-Event-Id', adminWhEvt)
        .send(adminWhBody);
      expect(postAdminWh.status).toBe(200);
      expect(postAdminWh.body.data.status).toBe('IGNORED_DUPLICATE');

      const adminPayDoc = await SubscriptionPaymentModel.findById(adminCase.paymentDoc._id).lean();
      expect(adminPayDoc?.refundedAmountPaise).toBe(14900);
      expect(adminPayDoc?.processedRefundIds).toEqual([adminProviderRefundId]);
    });

    it('DEF-SUB-04-3: processes two different legitimate refund IDs cleanly and transitions REQUESTED refund record to PROCESSED', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken, paymentDoc } = await createCapturedSubscriptionPayment('d4_two_refs');
      const refReqRes = await request(app)
        .post(`/api/v1/subscriptions/payments/${paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ reason: 'Verify refund status transition via webhook' })
        .expect(201);
      const refundMongoId = refReqRes.body.data.id as string;
      trackedRefundIds.push(new mongoose.Types.ObjectId(refundMongoId));
      trackedRefundIdStrings.add(refundMongoId);

      const nowSec = Math.floor(Date.now() / 1000);
      const rfnd1 = `rfnd_d4_legit1_${RUN_TAG}`;
      const rfnd2 = `rfnd_d4_legit2_${RUN_TAG}`;
      const evt1 = `evt_d4_legit1_${RUN_TAG}`;
      const evt2 = `evt_d4_legit2_${RUN_TAG}`;
      trackWebhookEvent(evt1);
      trackWebhookEvent(evt2);

      const body1 = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: rfnd1,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const body2 = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 5,
        payload: {
          refund: {
            entity: {
              id: rfnd2,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7900,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });

      const r1 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(body1))
        .set('X-Razorpay-Event-Id', evt1)
        .send(body1);
      expect(r1.status).toBe(200);
      expect(r1.body.data.status).toBe('PROCESSED');

      const midPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(midPay?.refundedAmountPaise).toBe(7000);
      expect(midPay?.status).toBe('PARTIALLY_REFUNDED');

      const linkedRefund = await SubscriptionRefundModel.findById(refundMongoId).lean();
      expect(linkedRefund?.status).toBe('PROCESSED');
      expect(linkedRefund?.providerRefundId).toBe(rfnd1);
      expect(linkedRefund?.processedAt).toBeDefined();

      const r2 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(body2))
        .set('X-Razorpay-Event-Id', evt2)
        .send(body2);
      expect(r2.status).toBe(200);
      expect(r2.body.data.status).toBe('PROCESSED');

      const finalPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(finalPay?.amountPaise).toBe(14900);
      expect(finalPay?.refundedAmountPaise).toBe(14900);
      expect(finalPay?.status).toBe('REFUNDED');
      expect(finalPay?.processedRefundIds).toEqual([rfnd1, rfnd2]);
      expect(
        await NotificationModel.countDocuments({
          recipientId: userId,
          type: 'REFUND_COMPLETED',
        }),
      ).toBeGreaterThanOrEqual(2);
    });

    it('DEF-SUB-04-4: concurrent duplicate webhook deliveries for the same refund ID apply the refund strictly once', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { paymentDoc } = await createCapturedSubscriptionPayment('d4_concurrent');
      const nowSec = Math.floor(Date.now() / 1000);
      const refundId = `rfnd_d4_race_${RUN_TAG}`;
      const body = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: refundId,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const sig = signWebhook(body);

      const eventIds = Array.from({ length: 5 }, (_, idx) => {
        const id = `evt_d4_race_${idx}_${RUN_TAG}`;
        trackWebhookEvent(id);
        return id;
      });

      const responses = await Promise.all(
        eventIds.map((evtId) =>
          request(app)
            .post('/api/v1/webhooks/razorpay')
            .set('Content-Type', 'application/json')
            .set('X-Razorpay-Signature', sig)
            .set('X-Razorpay-Event-Id', evtId)
            .send(body),
        ),
      );

      for (const r of responses) {
        expect(r.status).toBe(200);
      }
      const statuses = responses.map((r) => r.body.data.status as string);
      expect(statuses.filter((s) => s === 'PROCESSED')).toHaveLength(1);
      expect(statuses.filter((s) => s === 'IGNORED_DUPLICATE')).toHaveLength(4);

      const afterRacePay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(afterRacePay?.refundedAmountPaise).toBe(7000);
      expect(afterRacePay?.status).toBe('PARTIALLY_REFUNDED');
      expect(afterRacePay?.processedRefundIds).toEqual([refundId]);
    });

    it('DEF-SUB-04-5: failed, invalid, unmatched, currency-mismatched, or mis-associated refund events do not modify payment totals', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { paymentDoc } = await createCapturedSubscriptionPayment('d4_invalid');
      const otherCase = await createCapturedSubscriptionPayment('d4_other_own');
      const nowSec = Math.floor(Date.now() / 1000);

      // Link a known refund ID to otherCase's payment, then attempt a webhook claiming that refund ID against paymentDoc
      const foreignRefund = await SubscriptionRefundModel.create({
        userId: otherCase.userId,
        subscriptionId: otherCase.subId,
        paymentId: otherCase.paymentDoc._id,
        providerRefundId: `rfnd_d4_foreign_${RUN_TAG}`,
        amountPaise: 5000,
        currency: 'INR',
        reason: 'Foreign refund ownership check',
        status: 'PROCESSED',
      });
      trackedRefundIds.push(foreignRefund._id as mongoose.Types.ObjectId);
      trackedRefundIdStrings.add(foreignRefund._id.toString());

      const badCases: Array<{ tag: string; payload: Record<string, unknown> }> = [
        {
          tag: 'unmatched_payment',
          payload: {
            event: 'refund.processed',
            created_at: nowSec,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_d4_unmatched_${RUN_TAG}`,
                  payment_id: `pay_nonexistent_${RUN_TAG}`,
                  amount: 7000,
                  currency: 'INR',
                  status: 'processed',
                },
              },
            },
          },
        },
        {
          tag: 'failed_status',
          payload: {
            event: 'refund.processed',
            created_at: nowSec + 1,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_d4_failed_${RUN_TAG}`,
                  payment_id: paymentDoc.providerPaymentId,
                  amount: 7000,
                  currency: 'INR',
                  status: 'failed',
                },
              },
            },
          },
        },
        {
          tag: 'zero_amount',
          payload: {
            event: 'refund.processed',
            created_at: nowSec + 2,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_d4_zero_${RUN_TAG}`,
                  payment_id: paymentDoc.providerPaymentId,
                  amount: 0,
                  currency: 'INR',
                  status: 'processed',
                },
              },
            },
          },
        },
        {
          tag: 'wrong_currency',
          payload: {
            event: 'refund.processed',
            created_at: nowSec + 3,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_d4_usd_${RUN_TAG}`,
                  payment_id: paymentDoc.providerPaymentId,
                  amount: 7000,
                  currency: 'USD',
                  status: 'processed',
                },
              },
            },
          },
        },
        {
          tag: 'mismatched_association',
          payload: {
            event: 'refund.processed',
            created_at: nowSec + 4,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_d4_foreign_${RUN_TAG}`,
                  payment_id: paymentDoc.providerPaymentId,
                  amount: 5000,
                  currency: 'INR',
                  status: 'processed',
                },
              },
            },
          },
        },
      ];

      for (const bad of badCases) {
        const evtId = `evt_d4_bad_${bad.tag}_${RUN_TAG}`;
        trackWebhookEvent(evtId);
        const raw = JSON.stringify(bad.payload);
        const res = await request(app)
          .post('/api/v1/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('X-Razorpay-Signature', signWebhook(raw))
          .set('X-Razorpay-Event-Id', evtId)
          .send(raw);
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('PROCESSED');
      }

      const unchangedPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(unchangedPay?.refundedAmountPaise).toBe(0);
      expect(unchangedPay?.status).toBe('CAPTURED');
      expect(unchangedPay?.processedRefundIds ?? []).toEqual([]);
    });

    it('DEF-SUB-04-6: rejects over-limit refunds (409 REFUND_OVER_LIMIT), allows exact remaining balance, and distinguishes over-limit from duplicate IDs', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { paymentDoc } = await createCapturedSubscriptionPayment('d4_overlimit');
      const nowSec = Math.floor(Date.now() / 1000);

      // 1. Valid partial refund (10000 of 14900 paise -> remaining 4900)
      const evt1 = `evt_d4_ol1_${RUN_TAG}`;
      const rfnd1 = `rfnd_d4_ol1_${RUN_TAG}`;
      trackWebhookEvent(evt1);
      const raw1 = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: rfnd1,
              payment_id: paymentDoc.providerPaymentId,
              amount: 10000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const r1 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(raw1))
        .set('X-Razorpay-Event-Id', evt1)
        .send(raw1);
      expect(r1.status).toBe(200);
      expect(r1.body.data.status).toBe('PROCESSED');

      // 2. Over-limit new refund (8000 > 4900 remaining) MUST reject 409 REFUND_OVER_LIMIT without capping
      const evtOver = `evt_d4_ol_excess_${RUN_TAG}`;
      const rfndOver = `rfnd_d4_ol_excess_${RUN_TAG}`;
      trackWebhookEvent(evtOver);
      const rawOver = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 1,
        payload: {
          refund: {
            entity: {
              id: rfndOver,
              payment_id: paymentDoc.providerPaymentId,
              amount: 8000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const rOver = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(rawOver))
        .set('X-Razorpay-Event-Id', evtOver)
        .send(rawOver);
      expect(rOver.status).toBe(409);
      expect(rOver.body.code).toBe('REFUND_OVER_LIMIT');

      const midPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(midPay?.refundedAmountPaise).toBe(10000);
      expect(midPay?.status).toBe('PARTIALLY_REFUNDED');
      expect(midPay?.processedRefundIds).toEqual([rfnd1]);
      expect((await SubscriptionWebhookEventModel.findOne({ eventId: evtOver }).lean())?.processingStatus).toBe('FAILED');

      // 3. Exact remaining balance (4900 paise) succeeds -> REFUNDED (14900)
      const evtExact = `evt_d4_ol_exact_${RUN_TAG}`;
      const rfndExact = `rfnd_d4_ol_exact_${RUN_TAG}`;
      trackWebhookEvent(evtExact);
      const rawExact = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 2,
        payload: {
          refund: {
            entity: {
              id: rfndExact,
              payment_id: paymentDoc.providerPaymentId,
              amount: 4900,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const rExact = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(rawExact))
        .set('X-Razorpay-Event-Id', evtExact)
        .send(rawExact);
      expect(rExact.status).toBe(200);
      expect(rExact.body.data.status).toBe('PROCESSED');

      // 4. Unprocessed refund ID on already-REFUNDED payment -> 409 REFUND_OVER_LIMIT (NOT IGNORED_DUPLICATE)
      const evtAfterFull = `evt_d4_ol_afterfull_${RUN_TAG}`;
      trackWebhookEvent(evtAfterFull);
      const rawAfterFull = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 3,
        payload: {
          refund: {
            entity: {
              id: `rfnd_d4_ol_new_${RUN_TAG}`,
              payment_id: paymentDoc.providerPaymentId,
              amount: 2000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const rAfterFull = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(rawAfterFull))
        .set('X-Razorpay-Event-Id', evtAfterFull)
        .send(rawAfterFull);
      expect(rAfterFull.status).toBe(409);
      expect(rAfterFull.body.code).toBe('REFUND_OVER_LIMIT');

      // 5. True duplicate rfndExact with distinct eventId -> 200 IGNORED_DUPLICATE
      const evtTrueDup = `evt_d4_ol_truedup_${RUN_TAG}`;
      trackWebhookEvent(evtTrueDup);
      const rTrueDup = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(rawExact))
        .set('X-Razorpay-Event-Id', evtTrueDup)
        .send(rawExact);
      expect(rTrueDup.status).toBe(200);
      expect(rTrueDup.body.data.status).toBe('IGNORED_DUPLICATE');

      const finalPay = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(finalPay?.amountPaise).toBe(14900);
      expect(finalPay?.refundedAmountPaise).toBe(14900);
      expect(finalPay?.status).toBe('REFUNDED');
      expect(finalPay?.processedRefundIds).toEqual([rfnd1, rfndExact]);
    });
  });

  describe.sequential('DEF-SUB-01 Regression: Full Refund & Subscription Entitlement Revocation', () => {
    async function createActivePaidSubscriber(label: string) {
      assertSafeDatabaseAndEmailProvider();
      const { userId, accessToken } = await registerSyntheticUser(label);
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      const providerPaymentId = `pay_d1_${label}_${RUN_TAG}`;
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 14900;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: providerPaymentId,
          razorpaySignature: signCheckout(providerPaymentId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        })
        .expect(200);

      const paymentDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId }).lean();
      expect(paymentDoc).toBeDefined();
      return { userId, accessToken, subId, rzpSubId, paymentDoc: paymentDoc! };
    }

    it('DEF-SUB-01-1: admin full refund marks payment REFUNDED, revokes paid entitlements (402), logs audit/history, and notifies idempotently', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();
      const { adminToken } = await getVerifiedSuperAdminToken();

      const { userId, accessToken, subId, paymentDoc } = await createActivePaidSubscriber('d1_admin');

      // Confirmed access before refund
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const refReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ reason: 'Admin full refund revocation check' })
        .expect(201);
      const refundMongoId = refReq.body.data.id as string;
      trackedRefundIds.push(new mongoose.Types.ObjectId(refundMongoId));
      trackedRefundIdStrings.add(refundMongoId);

      const approveRes = await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${refundMongoId}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Approved full refund & revoke access' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('PROCESSED');

      const payAfter = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(payAfter?.status).toBe('REFUNDED');
      expect(payAfter?.refundedAmountPaise).toBe(14900);

      const subAfter = await SubscriptionModel.findById(subId).lean();
      expect(subAfter?.status).toBe('CANCELLED');
      expect(subAfter?.entitlementExpiresAt?.getTime()).toBeLessThanOrEqual(Date.now());
      expect(subAfter?.currentPeriodEnd?.getTime()).toBeLessThanOrEqual(Date.now());

      const entRes = await request(app)
        .get('/api/v1/subscriptions/me/entitlements')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(entRes.status).toBe(200);
      expect(entRes.body.data.effectiveTier).toBe('FREE');
      expect(entRes.body.data.hasActiveSubscriptionOrTrial).toBe(false);

      const leadsDenied = await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(leadsDenied.status).toBe(402);
      expect(leadsDenied.body.code).toBe('SUBSCRIPTION_ENTITLEMENT_REQUIRED');

      const analyticsDenied = await request(app)
        .get('/api/v1/sponsorships/analytics/creator')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(analyticsDenied.status).toBe(402);

      // History + Audit + Single idempotent revocation notification
      expect(
        await SubscriptionStatusHistoryModel.countDocuments({
          subscriptionId: subId,
          fromStatus: 'ACTIVE',
          toStatus: 'CANCELLED',
          actorType: 'ADMIN',
        }),
      ).toBe(1);
      const auditDoc = await AdminAuditLogModel.findOne({
        action: 'ADMIN_SUBSCRIPTION_REFUND_APPROVE',
        targetId: refundMongoId,
      }).lean();
      expect(auditDoc?.metadata?.entitlementRevoked).toBe(true);
      expect(auditDoc?.metadata?.subscriptionStatusTo).toBe('CANCELLED');
      expect(
        await NotificationModel.countDocuments({
          recipientId: userId,
          type: 'SUBSCRIPTION_CANCELLED',
        }),
      ).toBe(1);
    });

    it('DEF-SUB-01-2: webhook full refund matches admin behavior and duplicate webhook skips transitions and notifications', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken, subId, paymentDoc } = await createActivePaidSubscriber('d1_wh');
      const nowSec = Math.floor(Date.now() / 1000);
      const refundId = `rfnd_d1_wh_${RUN_TAG}`;
      const evt1 = `evt_d1_wh1_${RUN_TAG}`;
      const evt2 = `evt_d1_wh2_${RUN_TAG}`;
      trackWebhookEvent(evt1);
      trackWebhookEvent(evt2);

      const raw = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: refundId,
              payment_id: paymentDoc.providerPaymentId,
              amount: 14900,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      const sig = signWebhook(raw);

      const wh1 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', sig)
        .set('X-Razorpay-Event-Id', evt1)
        .send(raw);
      expect(wh1.status).toBe(200);
      expect(wh1.body.data.status).toBe('PROCESSED');

      expect((await SubscriptionPaymentModel.findById(paymentDoc._id).lean())?.status).toBe('REFUNDED');
      expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('CANCELLED');
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);

      const historyCountAfter1 = await SubscriptionStatusHistoryModel.countDocuments({
        subscriptionId: subId,
      });
      const notifCountAfter1 = await NotificationModel.countDocuments({ recipientId: userId });

      // Duplicate webhook delivery with distinct eventId MUST NOT repeat transitions or notifications
      const wh2 = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', sig)
        .set('X-Razorpay-Event-Id', evt2)
        .send(raw);
      expect(wh2.status).toBe(200);
      expect(wh2.body.data.status).toBe('IGNORED_DUPLICATE');

      expect(
        await SubscriptionStatusHistoryModel.countDocuments({ subscriptionId: subId }),
      ).toBe(historyCountAfter1);
      expect(await NotificationModel.countDocuments({ recipientId: userId })).toBe(notifCountAfter1);
      expect(
        await NotificationModel.countDocuments({
          recipientId: userId,
          type: 'SUBSCRIPTION_CANCELLED',
        }),
      ).toBe(1);
    });

    it('DEF-SUB-01-3: partial refund preserves ACTIVE access and billing dates, while remaining second partial refund completes full revocation', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { accessToken, subId, paymentDoc } = await createActivePaidSubscriber('d1_partial');
      const subBefore = await SubscriptionModel.findById(subId).lean();
      const origPeriodEnd = subBefore?.currentPeriodEnd?.toISOString();
      const origNextBilling = subBefore?.nextBillingAt?.toISOString();

      const nowSec = Math.floor(Date.now() / 1000);
      const evt1 = `evt_d1_p1_${RUN_TAG}`;
      const evt2 = `evt_d1_p2_${RUN_TAG}`;
      trackWebhookEvent(evt1);
      trackWebhookEvent(evt2);

      // Step 1: Partial refund (7000 paise) -> PARTIALLY_REFUNDED, access stays ACTIVE, billing dates intact
      const raw1 = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: `rfnd_d1_p1_${RUN_TAG}`,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(raw1))
        .set('X-Razorpay-Event-Id', evt1)
        .send(raw1)
        .expect(200);

      const payAfterP1 = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(payAfterP1?.status).toBe('PARTIALLY_REFUNDED');
      expect(payAfterP1?.refundedAmountPaise).toBe(7000);

      const subAfterP1 = await SubscriptionModel.findById(subId).lean();
      expect(subAfterP1?.status).toBe('ACTIVE');
      expect(subAfterP1?.currentPeriodEnd?.toISOString()).toBe(origPeriodEnd);
      expect(subAfterP1?.nextBillingAt?.toISOString()).toBe(origNextBilling);

      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      // Step 2: Second partial refund (7900 paise -> cumulative 14900) triggers full revocation
      const raw2 = JSON.stringify({
        event: 'refund.processed',
        created_at: nowSec + 5,
        payload: {
          refund: {
            entity: {
              id: `rfnd_d1_p2_${RUN_TAG}`,
              payment_id: paymentDoc.providerPaymentId,
              amount: 7900,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(raw2))
        .set('X-Razorpay-Event-Id', evt2)
        .send(raw2)
        .expect(200);

      const payAfterP2 = await SubscriptionPaymentModel.findById(paymentDoc._id).lean();
      expect(payAfterP2?.status).toBe('REFUNDED');
      expect(payAfterP2?.refundedAmountPaise).toBe(14900);
      expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('CANCELLED');
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);
    });

    it('DEF-SUB-01-4: full refund after cycle-end cancellation (CANCEL_PENDING) ends remaining access consistently', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();
      const { adminToken } = await getVerifiedSuperAdminToken();

      const { accessToken, subId, paymentDoc } = await createActivePaidSubscriber('d1_cancelpend');

      await request(app)
        .post(`/api/v1/subscriptions/${subId}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ cancelAtCycleEnd: true, reason: 'Cancel before refund test', confirmCancellation: true })
        .expect(200);

      expect((await SubscriptionModel.findById(subId).lean())?.status).toBe('CANCEL_PENDING');
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const refReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ reason: 'Refund requested while CANCEL_PENDING' })
        .expect(201);
      trackedRefundIds.push(new mongoose.Types.ObjectId(refReq.body.data.id as string));
      trackedRefundIdStrings.add(refReq.body.data.id as string);

      await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${refReq.body.data.id as string}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Full refund during cancel-pending window' })
        .expect(200);

      const finalSub = await SubscriptionModel.findById(subId).lean();
      expect(finalSub?.status).toBe('CANCELLED');
      expect(finalSub?.cancelAtCycleEnd).toBe(true);
      expect(finalSub?.entitlementExpiresAt?.getTime()).toBeLessThanOrEqual(Date.now());
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(402);
    });

    it('DEF-SUB-01-5: full refund isolates target user and does not affect another active user', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();
      const { adminToken } = await getVerifiedSuperAdminToken();

      const target = await createActivePaidSubscriber('d1_iso_target');
      const bystander = await createActivePaidSubscriber('d1_iso_bystander');

      const refReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${target.paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${target.accessToken}`)
        .send({ reason: 'Isolation verification refund' })
        .expect(201);
      trackedRefundIds.push(new mongoose.Types.ObjectId(refReq.body.data.id as string));
      trackedRefundIdStrings.add(refReq.body.data.id as string);

      await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${refReq.body.data.id as string}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Target-only refund' })
        .expect(200);

      expect((await SubscriptionModel.findById(target.subId).lean())?.status).toBe('CANCELLED');
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${target.accessToken}`)
        .expect(402);

      // Bystander remains completely unaffected
      const bystanderSub = await SubscriptionModel.findById(bystander.subId).lean();
      expect(bystanderSub?.status).toBe('ACTIVE');
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${bystander.accessToken}`)
        .expect(200);
    });

    it('DEF-SUB-01-6: full refund never reactivates CANCELLED, EXPIRED, or SUSPENDED subscriptions', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      for (const closedStatus of ['CANCELLED', 'EXPIRED', 'SUSPENDED'] as const) {
        const subscriber = await createActivePaidSubscriber(`d1_closed_${closedStatus.toLowerCase()}`);
        await SubscriptionModel.updateOne(
          { _id: subscriber.subId },
          {
            $set: {
              status: closedStatus,
              entitlementExpiresAt: new Date(Date.now() - 60_000),
            },
          },
        );

        const nowSec = Math.floor(Date.now() / 1000);
        const evtId = `evt_d1_closed_${closedStatus}_${RUN_TAG}`;
        trackWebhookEvent(evtId);
        const raw = JSON.stringify({
          event: 'refund.processed',
          created_at: nowSec,
          payload: {
            refund: {
              entity: {
                id: `rfnd_d1_closed_${closedStatus}_${RUN_TAG}`,
                payment_id: subscriber.paymentDoc.providerPaymentId,
                amount: 14900,
                currency: 'INR',
                status: 'processed',
              },
            },
          },
        });
        await request(app)
          .post('/api/v1/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('X-Razorpay-Signature', signWebhook(raw))
          .set('X-Razorpay-Event-Id', evtId)
          .send(raw)
          .expect(200);

        const subAfter = await SubscriptionModel.findById(subscriber.subId).lean();
        expect(subAfter?.status).toBe(closedStatus);
        expect((await SubscriptionPaymentModel.findById(subscriber.paymentDoc._id).lean())?.status).toBe(
          'REFUNDED',
        );
        await request(app)
          .get('/api/v1/leads')
          .set('Authorization', `Bearer ${subscriber.accessToken}`)
          .expect(402);
      }
    });
  });

  describe.sequential('DEF-SUB-02 Regression: Subscription Reactivation Gateway Synchronization', () => {
    async function createCancelPendingSub(label: string, mode: 'PAID' | 'TRIALING' = 'PAID') {
      assertSafeDatabaseAndEmailProvider();
      const { userId, accessToken } = await registerSyntheticUser(label);
      if (mode === 'PAID') {
        await SubscriptionTrialModel.updateOne(
          { userId },
          { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
        );
      }

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      const providerPaymentId = `pay_d2_${label}_${RUN_TAG}`;
      mockGateway.nextFetchSubStatus = mode === 'PAID' ? 'active' : 'authenticated';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = mode === 'PAID' ? 14900 : 100;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: providerPaymentId,
          razorpaySignature: signCheckout(providerPaymentId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        })
        .expect(200);

      await request(app)
        .post(`/api/v1/subscriptions/${subId}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          cancelAtCycleEnd: true,
          reason: 'Schedule cycle-end cancel for DEF-SUB-02 check',
          confirmCancellation: true,
        })
        .expect(200);

      return { userId, accessToken, subId, rzpSubId };
    }

    it('DEF-SUB-02-1: refuses to reactivate CANCEL_PENDING when Razorpay subscription is cancelled, keeps paid period active, and logs history', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken, subId, rzpSubId } = await createCancelPendingSub('d2_gw_cancelled');
      const fetchBefore = mockGateway.fetchSubscriptionCalls.length;

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/reactivate`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('RECHECKOUT_REQUIRED');
      expect(mockGateway.fetchSubscriptionCalls.slice(fetchBefore)).toContain(rzpSubId);

      const subDoc = await SubscriptionModel.findById(subId).lean();
      expect(subDoc?.status).toBe('CANCEL_PENDING');
      expect(subDoc?.cancelAtCycleEnd).toBe(true);
      expect(subDoc?.cancelledAt).toBeDefined();
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const historyEntry = await SubscriptionStatusHistoryModel.findOne({
        subscriptionId: subId,
        userId,
        fromStatus: 'CANCEL_PENDING',
        toStatus: 'CANCEL_PENDING',
      }).lean();
      expect(historyEntry).toBeDefined();
      expect(historyEntry?.metadata?.gatewayStatus).toBe('cancelled');
    });

    it('DEF-SUB-02-2: refuses reactivation when gateway status is ended/completed/paused or providerSubscriptionId is missing', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { accessToken, subId, rzpSubId } = await createCancelPendingSub('d2_gw_ended');
      // Gateway says active, but ended_at is populated -> cannot renew
      mockGateway.cancelledSubIds.delete(rzpSubId);
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.endedSubIds.add(rzpSubId);

      const endedRes = await request(app)
        .post(`/api/v1/subscriptions/${subId}/reactivate`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(endedRes.status).toBe(400);
      expect(endedRes.body.code).toBe('RECHECKOUT_REQUIRED');

      // Gateway reports paused/completed
      mockGateway.endedSubIds.delete(rzpSubId);
      for (const nonRenewable of ['completed', 'paused', 'halted', 'expired']) {
        mockGateway.nextFetchSubStatus = nonRenewable;
        const r = await request(app)
          .post(`/api/v1/subscriptions/${subId}/reactivate`)
          .set('Authorization', `Bearer ${accessToken}`);
        expect(r.status).toBe(400);
        expect(r.body.code).toBe('RECHECKOUT_REQUIRED');
      }

      // Missing providerSubscriptionId also fails closed with RECHECKOUT_REQUIRED
      await SubscriptionModel.updateOne(
        { _id: subId },
        { $unset: { providerSubscriptionId: 1 } },
      );
      const noProviderRes = await request(app)
        .post(`/api/v1/subscriptions/${subId}/reactivate`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(noProviderRes.status).toBe(400);
      expect(noProviderRes.body.code).toBe('RECHECKOUT_REQUIRED');
    });

    it('DEF-SUB-02-3: restores ACTIVE when gateway confirms subscription is genuinely active (no ended_at)', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { accessToken, subId, rzpSubId } = await createCancelPendingSub('d2_gw_active');
      mockGateway.cancelledSubIds.delete(rzpSubId);
      mockGateway.endedSubIds.delete(rzpSubId);
      mockGateway.nextFetchSubStatus = 'active';

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/reactivate`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ACTIVE');
      expect(res.body.data.cancelAtCycleEnd).toBe(false);
      expect(res.body.data.cancelledAt).toBeUndefined();
      expect(res.body.data.hasActiveEntitlement).toBe(true);

      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });

    it('DEF-SUB-02-4: restores TRIALING when gateway confirms deferred mandate is still authenticated', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { accessToken, subId, rzpSubId } = await createCancelPendingSub('d2_gw_trial', 'TRIALING');
      mockGateway.cancelledSubIds.delete(rzpSubId);
      mockGateway.endedSubIds.delete(rzpSubId);
      mockGateway.nextFetchSubStatus = 'authenticated';

      const res = await request(app)
        .post(`/api/v1/subscriptions/${subId}/reactivate`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('TRIALING');
      expect(res.body.data.cancelAtCycleEnd).toBe(false);
      expect(res.body.data.firstPaymentAt).toBeUndefined();
    });

    it('DEF-SUB-02-5: fails closed without modifying DB when gateway fetchSubscription throws', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { accessToken, subId } = await createCancelPendingSub('d2_gw_error');
      mockGateway.throwOnFetchSubscription = true;

      try {
        const res = await request(app)
          .post(`/api/v1/subscriptions/${subId}/reactivate`)
          .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(500);
      } finally {
        mockGateway.throwOnFetchSubscription = false;
      }

      const untouchedSub = await SubscriptionModel.findById(subId).lean();
      expect(untouchedSub?.status).toBe('CANCEL_PENDING');
      expect(untouchedSub?.cancelAtCycleEnd).toBe(true);
    });
  });

  describe.sequential('DEF-SUB-05 to DEF-SUB-09 Regressions: Deletion, Checkout Concurrency, Sweep, Token Revocation & Refund Guards', () => {
    async function createPaidSubHelper(label: string) {
      assertSafeDatabaseAndEmailProvider();
      const { userId, accessToken } = await registerSyntheticUser(label);
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      const createRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        })
        .expect(201);
      const subId = createRes.body.data.subscription.id as string;
      const rzpSubId = createRes.body.data.razorpaySubscriptionId as string;
      trackSubscription(subId, rzpSubId);

      const payId = `pay_${label}_${RUN_TAG}`;
      mockGateway.nextFetchSubStatus = 'active';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 14900;
      mockGateway.nextFetchPaymentCurrency = 'INR';
      await request(app)
        .post(`/api/v1/subscriptions/${subId}/checkout/verify`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          razorpayPaymentId: payId,
          razorpaySignature: signCheckout(payId, rzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        })
        .expect(200);

      const paymentDoc = await SubscriptionPaymentModel.findOne({ providerPaymentId: payId }).lean();
      expect(paymentDoc).toBeDefined();
      return { userId, accessToken, subId, rzpSubId, paymentDoc: paymentDoc! };
    }

    it('DEF-SUB-05-1: account deletion cancels active recurring sub/mandate, handles already-cancelled/missing-provider/multiple subs, fails safely on gateway outage, and supports idempotent retry', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      // Case A: Gateway failure aborts deletion without false cancellation claim; retry succeeds once gateway recovers
      const failingUser = await createPaidSubHelper('d5_fail_retry');
      mockGateway.throwOnCancelSubscription = true;
      const callsBeforeFail = mockGateway.cancelSubscriptionCalls.length;

      try {
        const failRes = await request(app)
          .post('/api/v1/users/me/delete-account')
          .set('Authorization', `Bearer ${failingUser.accessToken}`)
          .send({ reason: 'Should fail on gateway outage' });
        expect(failRes.status).toBe(502);
        expect(failRes.body.code).toBe('SUBSCRIPTION_CANCELLATION_FAILED');
      } finally {
        mockGateway.throwOnCancelSubscription = false;
      }

      expect(mockGateway.cancelSubscriptionCalls).toHaveLength(callsBeforeFail + 1);
      expect((await SubscriptionModel.findById(failingUser.subId).lean())?.status).toBe('ACTIVE');
      expect((await UserModel.findById(failingUser.userId).lean())?.status).toBe('ACTIVE');

      // Retry deletion -> succeeds cleanly
      const retryDel = await request(app)
        .post('/api/v1/users/me/delete-account')
        .set('Authorization', `Bearer ${failingUser.accessToken}`)
        .send({ reason: 'Retry deletion after recovery' });
      expect(retryDel.status).toBe(200);
      expect(retryDel.body.data.requested).toBe(true);
      expect((await SubscriptionModel.findById(failingUser.subId).lean())?.status).toBe('CANCELLED');
      expect((await SubscriptionMandateModel.findOne({ subscriptionId: failingUser.subId }).lean())?.status).toBe('CANCELLED');
      expect((await UserModel.findById(failingUser.userId).lean())?.status).toBe('BLOCKED');

      // Idempotent service retry does NOT invoke gateway cancel again
      const callsBeforeIdem = mockGateway.cancelSubscriptionCalls.length;
      const idemResult = await privacyService.requestAccountDeletion(failingUser.userId, 'Idempotent retry');
      expect(idemResult.requested).toBe(true);
      expect(mockGateway.cancelSubscriptionCalls).toHaveLength(callsBeforeIdem);

      // Case B: Multiple subscriptions (already CANCELLED + missing providerSubscriptionId + ACTIVE second plan)
      const multiUser = await createPaidSubHelper('d5_multi');
      const planDoc = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
      const alreadyCancelledSub = await SubscriptionModel.create({
        userId: multiUser.userId,
        planId: planDoc!._id,
        planCode: 'PREMIUM_MONTHLY',
        planName: 'VYONEX Premium',
        planTier: 'PREMIUM',
        amountPaise: 14900,
        currency: 'INR',
        status: 'CANCELLED',
        provider: 'RAZORPAY',
        providerSubscriptionId: `sub_d5_old_${RUN_TAG}`,
        cancelAtCycleEnd: true,
      });
      const missingProviderSub = await SubscriptionModel.create({
        userId: multiUser.userId,
        planId: new mongoose.Types.ObjectId(),
        planCode: 'PREMIUM_YEARLY',
        planName: 'VYONEX Premium Annual',
        planTier: 'PREMIUM',
        amountPaise: 149000,
        currency: 'INR',
        status: 'AUTHENTICATION_PENDING',
        provider: 'RAZORPAY',
        cancelAtCycleEnd: false,
      });
      trackSubscription(alreadyCancelledSub._id as mongoose.Types.ObjectId, `sub_d5_old_${RUN_TAG}`);
      trackSubscription(missingProviderSub._id as mongoose.Types.ObjectId);

      const callsBeforeMulti = mockGateway.cancelSubscriptionCalls.length;
      await request(app)
        .post('/api/v1/users/me/delete-account')
        .set('Authorization', `Bearer ${multiUser.accessToken}`)
        .send({ reason: 'Multi-sub deletion' })
        .expect(200);

      // Only the open subscription WITH providerSubscriptionId called gateway cancel
      const newCancelCalls = mockGateway.cancelSubscriptionCalls.slice(callsBeforeMulti);
      expect(newCancelCalls).toHaveLength(1);
      expect(newCancelCalls[0].subscriptionId).toBe(multiUser.rzpSubId);
      expect((await SubscriptionModel.findById(multiUser.subId).lean())?.status).toBe('CANCELLED');
      expect((await SubscriptionModel.findById(missingProviderSub._id).lean())?.status).toBe('CANCELLED');
    });

    it('DEF-SUB-06-1: blocks PAST_DUE/PAYMENT_FAILED/PAUSED checkouts, reuses AUTHENTICATION_PENDING checkout, prevents concurrent duplicates, and allows post-terminal checkout', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      const { userId, accessToken } = await registerSyntheticUser('d6_concurrent');
      await SubscriptionTrialModel.updateOne(
        { userId },
        { $set: { expiresAt: new Date(Date.now() - 3600_000) } },
      );

      // 1. Concurrent checkout requests (5 parallel POST /create) -> at most 1 Razorpay create call & 1 SubscriptionModel doc
      const callsBeforeRace = mockGateway.createSubscriptionCalls.length;
      const raceResponses = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post('/api/v1/subscriptions/create')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({
              planCode: 'PREMIUM_MONTHLY',
              preferredPaymentMethod: 'UPI_AUTOPAY',
              consentAccepted: true,
            }),
        ),
      );

      expect(mockGateway.createSubscriptionCalls.length - callsBeforeRace).toBe(1);
      expect(await SubscriptionModel.countDocuments({ userId })).toBe(1);
      const createdRow = await SubscriptionModel.findOne({ userId }).lean();
      expect(createdRow).toBeDefined();
      trackSubscription(createdRow!._id as mongoose.Types.ObjectId, createdRow!.providerSubscriptionId);

      const okRaceResponses = raceResponses.filter((r) => r.status === 201);
      const conflictRaceResponses = raceResponses.filter((r) => r.status === 409);
      expect(okRaceResponses.length).toBeGreaterThanOrEqual(1);
      expect(okRaceResponses.length + conflictRaceResponses.length).toBe(5);

      // 2. AUTHENTICATION_PENDING reuses existing valid checkout cleanly
      await SubscriptionModel.updateOne(
        { _id: createdRow!._id },
        { $set: { status: 'AUTHENTICATION_PENDING' } },
      );
      const reuseRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'CARD_RECURRING',
          consentAccepted: true,
        });
      expect(reuseRes.status).toBe(201);
      expect(reuseRes.body.data.subscription.id).toBe(createdRow!._id.toString());
      expect(reuseRes.body.data.razorpaySubscriptionId).toBe(createdRow!.providerSubscriptionId);

      // 3. PAST_DUE / PAYMENT_FAILED / PAUSED return 409 SUBSCRIPTION_RECOVERY_REQUIRED
      for (const blockedStatus of ['PAST_DUE', 'PAYMENT_FAILED', 'PAUSED'] as const) {
        await SubscriptionModel.updateOne(
          { _id: createdRow!._id },
          { $set: { status: blockedStatus } },
        );
        const blockedRes = await request(app)
          .post('/api/v1/subscriptions/create')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            planCode: 'PREMIUM_MONTHLY',
            preferredPaymentMethod: 'UPI_AUTOPAY',
            consentAccepted: true,
          });
        expect(blockedRes.status).toBe(409);
        expect(blockedRes.body.code).toBe('SUBSCRIPTION_RECOVERY_REQUIRED');
      }

      // 4. Legitimate new checkout allowed after terminal CANCELLED / EXPIRED states
      await SubscriptionModel.updateOne(
        { _id: createdRow!._id },
        { $set: { status: 'CANCELLED' } },
      );
      const postCancelRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        });
      expect(postCancelRes.status).toBe(201);
      const secondSubId = postCancelRes.body.data.subscription.id as string;
      expect(secondSubId).not.toBe(createdRow!._id.toString());
      trackSubscription(secondSubId, postCancelRes.body.data.razorpaySubscriptionId as string);

      await SubscriptionModel.updateOne({ _id: secondSubId }, { $set: { status: 'EXPIRED' } });
      const postExpiredRes = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          planCode: 'PREMIUM_MONTHLY',
          preferredPaymentMethod: 'UPI_AUTOPAY',
          consentAccepted: true,
        });
      expect(postExpiredRes.status).toBe(201);
      trackSubscription(
        postExpiredRes.body.data.subscription.id as string,
        postExpiredRes.body.data.razorpaySubscriptionId as string,
      );
    });

    it('DEF-SUB-07-1: prevents GET trial recreation, rejects ineligible startEligibleTrialForUser, and executes idempotent lifecycle sweep', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      // 1. Deleted trial is NOT recreated on GET /me or /me/entitlements, nor for users with prior subs / blocked users
      const blockedTrialUser = await registerSyntheticUser('d7_blocked');
      await SubscriptionTrialModel.deleteOne({ userId: blockedTrialUser.userId });
      await request(app)
        .get('/api/v1/subscriptions/me')
        .set('Authorization', `Bearer ${blockedTrialUser.accessToken}`)
        .expect(200);
      await request(app)
        .get('/api/v1/subscriptions/me/entitlements')
        .set('Authorization', `Bearer ${blockedTrialUser.accessToken}`)
        .expect(200);
      expect(await SubscriptionTrialModel.countDocuments({ userId: blockedTrialUser.userId })).toBe(0);

      await UserModel.updateOne({ _id: blockedTrialUser.userId }, { $set: { status: 'BLOCKED' } });
      const blockedAttempt = await subscriptionService.startEligibleTrialForUser(blockedTrialUser.userId);
      expect(blockedAttempt.status).toBe('NOT_STARTED');
      expect(blockedAttempt.isEligible).toBe(false);
      expect(await SubscriptionTrialModel.countDocuments({ userId: blockedTrialUser.userId })).toBe(0);

      // 2. Lifecycle sweep transitions: warn soon trial, expire overdue trial, finalize CANCEL_PENDING, expire grace period; leaves ACTIVE intact
      const warnUser = await registerSyntheticUser('d7_warn');
      await SubscriptionTrialModel.updateOne(
        { userId: warnUser.userId },
        { $set: { expiresAt: new Date(Date.now() + 24 * 3600_000) } },
      );

      const expTrialUser = await registerSyntheticUser('d7_exptrial');
      await SubscriptionTrialModel.updateOne(
        { userId: expTrialUser.userId },
        { $set: { expiresAt: new Date(Date.now() - 60_000) } },
      );

      const cancelSubUser = await createPaidSubHelper('d7_cancel');
      await SubscriptionModel.updateOne(
        { _id: cancelSubUser.subId },
        { $set: { status: 'CANCEL_PENDING', entitlementExpiresAt: new Date(Date.now() - 60_000) } },
      );

      const graceSubUser = await createPaidSubHelper('d7_grace');
      await SubscriptionModel.updateOne(
        { _id: graceSubUser.subId },
        { $set: { status: 'PAST_DUE', gracePeriodEndsAt: new Date(Date.now() - 60_000) } },
      );

      const healthyUser = await createPaidSubHelper('d7_healthy');

      const existingLease = await WorkerLeaseModel.findOne({ leaseKey: 'subscription_lifecycle_sweep' }).lean();
      const existingHb = await WorkerHeartbeatModel.findOne({ workerKey: 'subscription_lifecycle_worker' }).lean();

      try {
        const leaseAcquired = await acquireDistributedLease(
          'subscription_lifecycle_sweep',
          60_000,
          `tc2_worker_${RUN_TAG}`,
        );
        expect(leaseAcquired).toBe(true);

        const firstSweep = await runSubscriptionLifecycleSweep();
        expect(firstSweep.trialsWarned).toBeGreaterThanOrEqual(1);
        expect(firstSweep.trialsExpired).toBeGreaterThanOrEqual(1);
        expect(firstSweep.cancelPendingFinalized).toBeGreaterThanOrEqual(1);
        expect(firstSweep.gracePeriodsExpired).toBeGreaterThanOrEqual(1);

        await recordWorkerHeartbeat({
          workerKey: 'subscription_lifecycle_worker',
          status: 'RUNNING',
          incrementProcessed: 4,
          metadata: firstSweep,
        });

        expect((await SubscriptionTrialModel.findOne({ userId: warnUser.userId }).lean())?.status).toBe('ACTIVE');
        expect((await SubscriptionTrialModel.findOne({ userId: expTrialUser.userId }).lean())?.status).toBe('EXPIRED');
        expect((await SubscriptionModel.findById(cancelSubUser.subId).lean())?.status).toBe('CANCELLED');
        expect((await SubscriptionModel.findById(graceSubUser.subId).lean())?.status).toBe('EXPIRED');
        // Healthy ACTIVE subscriber untouched
        expect((await SubscriptionModel.findById(healthyUser.subId).lean())?.status).toBe('ACTIVE');

        // Repeated execution is idempotent
        const secondSweep = await runSubscriptionLifecycleSweep();
        expect(secondSweep).toEqual({
          trialsWarned: 0,
          trialsExpired: 0,
          cancelPendingFinalized: 0,
          gracePeriodsExpired: 0,
        });
      } finally {
        await releaseDistributedLease('subscription_lifecycle_sweep', `tc2_worker_${RUN_TAG}`);
        if (existingLease) {
          await WorkerLeaseModel.replaceOne({ _id: existingLease._id }, existingLease, { upsert: true });
        } else {
          await WorkerLeaseModel.deleteOne({ leaseKey: 'subscription_lifecycle_sweep' });
        }
        if (existingHb) {
          await WorkerHeartbeatModel.replaceOne({ _id: existingHb._id }, existingHb, { upsert: true });
        } else {
          await WorkerHeartbeatModel.deleteOne({ workerKey: 'subscription_lifecycle_worker' });
        }
      }
    });

    it('DEF-SUB-08-1: token.cancelled stops ACTIVE auto-renewal, preserves paid period until expiry, expires TRIALING immediately, and enforces signature/stale/ownership/duplicate checks', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();

      // 1. Paid subscription -> CANCEL_PENDING preserving paid period until currentPeriodEnd, then 402 after expiry
      const paid = await createPaidSubHelper('d8_paid');
      const mandatePaid = await SubscriptionMandateModel.findOne({ subscriptionId: paid.subId }).lean();
      expect(mandatePaid?.providerTokenId).toBeTruthy();

      const nowSec = Math.floor(Date.now() / 1000);
      const tokEvt1 = `evt_d8_paid1_${RUN_TAG}`;
      const tokEvtDup = `evt_d8_paid_dup_${RUN_TAG}`;
      trackWebhookEvent(tokEvt1);

      const tokPayload = JSON.stringify({
        event: 'token.cancelled',
        created_at: nowSec + 10,
        payload: {
          subscription: { entity: { id: paid.rzpSubId } },
          token: { entity: { id: mandatePaid!.providerTokenId, status: 'cancelled' } },
        },
      });

      // Invalid signature rejected 400
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', 'invalid_tok_sig')
        .set('X-Razorpay-Event-Id', tokEvtDup)
        .send(tokPayload)
        .expect(400);

      // Valid webhook processed
      const tokRes = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(tokPayload))
        .set('X-Razorpay-Event-Id', tokEvt1)
        .send(tokPayload);
      expect(tokRes.status).toBe(200);
      expect(tokRes.body.data.status).toBe('PROCESSED');

      // Duplicate delivery -> IGNORED_DUPLICATE
      const dupTokRes = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(tokPayload))
        .set('X-Razorpay-Event-Id', tokEvt1)
        .send(tokPayload);
      expect(dupTokRes.status).toBe(200);
      expect(dupTokRes.body.data.status).toBe('IGNORED_DUPLICATE');

      const subPaidAfter = await SubscriptionModel.findById(paid.subId).lean();
      expect(subPaidAfter?.mandateStatus).toBe('REVOKED');
      expect(subPaidAfter?.status).toBe('CANCEL_PENDING');
      expect(subPaidAfter?.cancelAtCycleEnd).toBe(true);
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${paid.accessToken}`)
        .expect(200);

      // Once paid period passes -> 402
      await SubscriptionModel.updateOne(
        { _id: paid.subId },
        { $set: { currentPeriodEnd: new Date(Date.now() - 60_000), entitlementExpiresAt: new Date(Date.now() - 60_000) } },
      );
      await request(app)
        .get('/api/v1/leads')
        .set('Authorization', `Bearer ${paid.accessToken}`)
        .expect(402);

      // 2. Stale/out-of-order token.cancelled ignored AND mismatched token ownership ignored
      const staleSub = await createPaidSubHelper('d8_stale');
      const staleMandate = await SubscriptionMandateModel.findOne({ subscriptionId: staleSub.subId }).lean();
      await SubscriptionModel.updateOne(
        { _id: staleSub.subId },
        { $set: { lastWebhookEventAt: new Date((nowSec + 100) * 1000) } },
      );
      const staleEvtId = `evt_d8_stale_${RUN_TAG}`;
      trackWebhookEvent(staleEvtId);
      const staleRaw = JSON.stringify({
        event: 'token.cancelled',
        created_at: nowSec + 50,
        payload: {
          subscription: { entity: { id: staleSub.rzpSubId } },
          token: { entity: { id: staleMandate!.providerTokenId, status: 'cancelled' } },
        },
      });
      const staleWh = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(staleRaw))
        .set('X-Razorpay-Event-Id', staleEvtId)
        .send(staleRaw);
      expect(staleWh.status).toBe(200);
      expect(staleWh.body.data.status).toBe('IGNORED_STALE');
      expect((await SubscriptionModel.findById(staleSub.subId).lean())?.status).toBe('ACTIVE');

      // Mismatched token (paid's token sent against staleSub) leaves staleSub ACTIVE
      const mismatchEvtId = `evt_d8_mismatch_${RUN_TAG}`;
      trackWebhookEvent(mismatchEvtId);
      const mismatchRaw = JSON.stringify({
        event: 'token.cancelled',
        created_at: nowSec + 200,
        payload: {
          subscription: { entity: { id: staleSub.rzpSubId } },
          token: { entity: { id: mandatePaid!.providerTokenId, status: 'cancelled' } },
        },
      });
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(mismatchRaw))
        .set('X-Razorpay-Event-Id', mismatchEvtId)
        .send(mismatchRaw)
        .expect(200);
      expect((await SubscriptionModel.findById(staleSub.subId).lean())?.status).toBe('ACTIVE');
      expect((await SubscriptionModel.findById(staleSub.subId).lean())?.mandateStatus).toBe('ACTIVE');

      // 3. Unpaid / TRIALING subscription without future paid currentPeriodEnd -> CANCELLED immediately
      const trialing = await registerSyntheticUser('d8_trialing');
      const triCreate = await request(app)
        .post('/api/v1/subscriptions/create')
        .set('Authorization', `Bearer ${trialing.accessToken}`)
        .send({ planCode: 'PREMIUM_MONTHLY', preferredPaymentMethod: 'UPI_AUTOPAY', consentAccepted: true })
        .expect(201);
      const triSubId = triCreate.body.data.subscription.id as string;
      const triRzpSubId = triCreate.body.data.razorpaySubscriptionId as string;
      trackSubscription(triSubId, triRzpSubId);
      mockGateway.nextFetchSubStatus = 'authenticated';
      mockGateway.nextFetchPaymentStatus = 'captured';
      mockGateway.nextFetchPaymentAmount = 100;
      const triAuthPayId = `pay_d8_tri_${RUN_TAG}`;
      await request(app)
        .post(`/api/v1/subscriptions/${triSubId}/checkout/verify`)
        .set('Authorization', `Bearer ${trialing.accessToken}`)
        .send({
          razorpayPaymentId: triAuthPayId,
          razorpaySignature: signCheckout(triAuthPayId, triRzpSubId),
          paymentMethodCategory: 'UPI_AUTOPAY',
        })
        .expect(200);
      const triTokEvt = `evt_d8_tri_${RUN_TAG}`;
      trackWebhookEvent(triTokEvt);
      const triTokRaw = JSON.stringify({
        event: 'token.cancelled',
        created_at: nowSec + 300,
        payload: { subscription: { entity: { id: triRzpSubId } } },
      });
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(triTokRaw))
        .set('X-Razorpay-Event-Id', triTokEvt)
        .send(triTokRaw)
        .expect(200);
      expect((await SubscriptionModel.findById(triSubId).lean())?.status).toBe('CANCELLED');
    });

    it('DEF-SUB-09-1: protects ₹1 authorization charges from refunds, supports PARTIALLY_REFUNDED remainder requests, and returns 409 ALREADY_REFUNDED', async () => {
      assertSafeDatabaseAndEmailProvider();
      mockGateway.resetPerCase();
      const { adminToken } = await getVerifiedSuperAdminToken();

      const user = await createPaidSubHelper('d9_refunds');

      // 1. Authorization charge (₹1 / 100 paise) rejected for both user refund-request and admin processRefund
      const authPay = await SubscriptionPaymentModel.create({
        internalPaymentRef: `VX-PAY-D9AUTH-${RUN_TAG}`,
        userId: user.userId,
        subscriptionId: user.subId,
        providerPaymentId: `pay_d9_auth_${RUN_TAG}`,
        providerSubscriptionId: user.rzpSubId,
        amountPaise: 100,
        refundedAmountPaise: 0,
        currency: 'INR',
        status: 'CAPTURED',
        paymentMethodCategory: 'UPI_AUTOPAY',
        transactionDate: new Date(),
        isAuthorizationCharge: true,
      });
      trackedPaymentIds.push(authPay._id as mongoose.Types.ObjectId);

      const userAuthReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${authPay._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ reason: 'Cannot refund mandate auth ₹1 charge' });
      expect(userAuthReq.status).toBe(400);
      expect(userAuthReq.body.code).toBe('AUTH_CHARGE_NOT_REFUNDABLE');

      // Even if a legacy refund doc somehow existed on an auth charge, admin processRefund blocks it too
      const legacyAuthRefund = await SubscriptionRefundModel.create({
        userId: user.userId,
        subscriptionId: user.subId,
        paymentId: authPay._id,
        amountPaise: 100,
        currency: 'INR',
        reason: 'Legacy auth charge refund guard check',
        status: 'REQUESTED',
      });
      trackedRefundIds.push(legacyAuthRefund._id as mongoose.Types.ObjectId);
      trackedRefundIdStrings.add(legacyAuthRefund._id.toString());

      const adminAuthProc = await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${legacyAuthRefund._id.toString()}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Attempt auth refund' });
      expect(adminAuthProc.status).toBe(400);
      expect(adminAuthProc.body.code).toBe('AUTH_CHARGE_NOT_REFUNDABLE');

      // 2. Partially refunded captured payment (7000 already refunded -> 7900 remaining refundable) succeeds cleanly
      const evtPart = `evt_d9_part_${RUN_TAG}`;
      trackWebhookEvent(evtPart);
      const rawPart = JSON.stringify({
        event: 'refund.processed',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          refund: {
            entity: {
              id: `rfnd_d9_part_${RUN_TAG}`,
              payment_id: user.paymentDoc.providerPaymentId,
              amount: 7000,
              currency: 'INR',
              status: 'processed',
            },
          },
        },
      });
      await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signWebhook(rawPart))
        .set('X-Razorpay-Event-Id', evtPart)
        .send(rawPart)
        .expect(200);

      const remReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${user.paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ reason: 'Refund remaining ₹79 balance' });
      expect(remReq.status).toBe(201);
      expect(remReq.body.data.amountPaise).toBe(7900);
      const remRefundId = remReq.body.data.id as string;
      trackedRefundIds.push(new mongoose.Types.ObjectId(remRefundId));
      trackedRefundIdStrings.add(remRefundId);

      // Duplicate open request while REQUESTED -> 409 REFUND_EXISTS
      const dupOpenReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${user.paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ reason: 'Duplicate while open' });
      expect(dupOpenReq.status).toBe(409);
      expect(dupOpenReq.body.code).toBe('REFUND_EXISTS');

      // Admin approves remaining 7900 paise -> REFUNDED (14900 total)
      const approveRem = await request(app)
        .post(`/api/v1/admin/subscriptions/refunds/${remRefundId}/process`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE', adminNotes: 'Approved remaining balance' });
      expect(approveRem.status).toBe(200);
      expect(approveRem.body.data.status).toBe('PROCESSED');

      // 3. Fully refunded payment -> 409 ALREADY_REFUNDED
      const fullAfterReq = await request(app)
        .post(`/api/v1/subscriptions/payments/${user.paymentDoc._id.toString()}/refund-request`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ reason: 'Request after already refunded' });
      expect(fullAfterReq.status).toBe(409);
      expect(fullAfterReq.body.code).toBe('ALREADY_REFUNDED');
    });
  });
});
