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
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectCommissionAgreementModel } from '../src/modules/projects/models/projectCommissionAgreement.model';
import { ProjectCommissionConfigModel } from '../src/modules/projects/models/projectCommissionConfig.model';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { ProjectMilestoneModel } from '../src/modules/projects/models/projectMilestone.model';
import { ProjectPaymentRefundModel } from '../src/modules/projects/models/projectPaymentRefund.model';
import { ProjectPaymentTransactionModel } from '../src/modules/projects/models/projectPaymentTransaction.model';
import { ProjectPaymentWebhookEventModel } from '../src/modules/projects/models/projectPaymentWebhookEvent.model';
import { projectPaymentService } from '../src/modules/projects/services/projectPayment.service';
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
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_KEY_ID = 'rzp_test_s14f_001';
const TEST_KEY_SECRET = 'rzp_test_secret_s14f_min_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_whsec_s14f_2026_test';
const TEST_PLAN_ID = 'plan_s14f_monthly_149';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('s14f.') && lower.endsWith('@vyonex.test.local');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

function signOrderCheckout(orderId: string, paymentId: string): string {
  return crypto.createHmac('sha256', TEST_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
}

class Stage14fTestGateway implements IRazorpayGateway {
  public orderCounter = 0;
  public orders = new Map<string, { id: string; amount: number; currency: string; status: string }>();
  public payments = new Map<
    string,
    { id: string; order_id?: string; amount: number; currency: string; status: string }
  >();

  resetPerCase(): void {
    this.orders.clear();
    this.payments.clear();
  }

  async createCustomer(params: {
    name: string;
    email: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    return {
      id: `cust_s14f_${Date.now()}`,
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
    this.orderCounter += 1;
    const id = `order_s14f_${RUN_TAG}_${this.orderCounter}`;
    const order = {
      id,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
    this.orders.set(id, order);
    return order;
  }

  async fetchOrder(orderId: string) {
    return (
      this.orders.get(orderId) ?? {
        id: orderId,
        amount: 100_000,
        currency: 'INR',
        status: 'paid',
      }
    );
  }

  async createSubscription(params: { planId: string; customerId: string }) {
    return {
      id: `sub_s14f_${Date.now()}`,
      plan_id: params.planId,
      customer_id: params.customerId,
      status: 'created',
    };
  }

  async fetchSubscription(subscriptionId: string) {
    return { id: subscriptionId, plan_id: TEST_PLAN_ID, status: 'active' };
  }

  async fetchPayment(paymentId: string) {
    return (
      this.payments.get(paymentId) ?? {
        id: paymentId,
        amount: 100_000,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      }
    );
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
      id: `rfnd_s14f_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

describe.sequential('Stage 14F + 14G: Project Milestone Webhooks & Cross-System Financial Audit (Isolated vyonex_test)', () => {
  const app = createApp();
  const gateway = new Stage14fTestGateway();

  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedProjectIds: mongoose.Types.ObjectId[] = [];
  const trackedSubIds: mongoose.Types.ObjectId[] = [];
  const trackedProviderSubIds = new Set<string>();
  const trackedOrderIds = new Set<string>();
  const trackedPayIds = new Set<string>();
  const trackedWebhookEventIds = new Set<string>();

  const ENV_KEYS = [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'RAZORPAY_PLAN_ID_MONTHLY',
    'RAZORPAY_MODE',
  ] as const;
  const savedEnv: Record<string, string | undefined> = {};

  let preConfigDoc: Record<string, unknown> | null = null;
  let prePlanDocs: Array<Record<string, unknown>> = [];
  let preEntDocs: Array<Record<string, unknown>> = [];
  let preProjCommConfig: Record<string, unknown> | null = null;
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

  async function registerSyntheticUser(label: string) {
    assertSafeDbAndEmail();
    const email = `s14f.${label}.${RUN_TAG}@vyonex.test.local`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: `Stage14F ${label}`,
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

  async function seedProjectMilestoneTx(params: {
    label: string;
    amountRupees?: number;
  }) {
    const owner = await registerSyntheticUser(`${params.label}_owner`);
    const dev = await registerSyntheticUser(`${params.label}_dev`);
    const amountRupees = params.amountRupees ?? 1000;
    const grossPaise = amountRupees * 100;

    const project = await ProjectModel.create({
      ownerId: new mongoose.Types.ObjectId(owner.userId),
      title: `S14F Project ${params.label}`,
      shortDescription: 'Stage 14F project payment test fixture.',
      detailedDescription: 'Isolated synthetic project milestone fixture for Stage 14F verification.',
      category: 'Technology & Software',
      expectedDuration: '4 weeks',
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
      commissionRequiredForAcceptance: true,
    });
    trackedProjectIds.push(project._id);

    await ProjectCollaboratorModel.create({
      projectId: project._id,
      userId: new mongoose.Types.ObjectId(dev.userId),
      role: 'DEVELOPER',
      addedBy: new mongoose.Types.ObjectId(owner.userId),
      canManageTasks: true,
      canApproveMilestones: false,
      canManageSettings: false,
    });

    const agreement = await ProjectCommissionAgreementModel.create({
      projectId: project._id,
      projectOwnerId: new mongoose.Types.ObjectId(owner.userId),
      participatingUserIds: [new mongoose.Types.ObjectId(dev.userId)],
      agreementVersion: 1,
      commissionRatePercent: 5,
      commissionRateBps: 500,
      termsSnapshot: 'Standard 5% VYONEX project commission disclosure.',
      acceptingUserId: new mongoose.Types.ObjectId(owner.userId),
      status: 'ACTIVE',
    });

    const milestone = await ProjectMilestoneModel.create({
      projectId: project._id,
      title: `Milestone ${params.label}`,
      amount: amountRupees,
      currency: 'INR',
      assignedMemberId: new mongoose.Types.ObjectId(dev.userId),
      status: 'APPROVED',
      approvedAt: new Date(),
    });

    const initRes = await request(app)
      .post(`/api/v1/projects/${project._id.toString()}/milestones/${milestone._id.toString()}/payments/initiate`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ idempotencyKey: `idem_s14f_${params.label}_${RUN_TAG}` });
    expect(initRes.status).toBe(201);

    const txId = initRes.body.data.transaction.id as string;
    const orderId = initRes.body.data.providerOrderId as string;
    trackedOrderIds.add(orderId);

    return {
      owner,
      dev,
      project,
      agreement,
      milestone,
      txId,
      orderId,
      grossPaise,
    };
  }

  async function sendSignedWebhook(payload: Record<string, unknown>, customEventId?: string) {
    eventSeq += 1;
    const eventId = customEventId ?? `evt_s14f_${RUN_TAG}_${eventSeq}`;
    trackedWebhookEventIds.add(eventId);
    const rawBody = JSON.stringify(payload);
    return request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', signWebhook(rawBody))
      .set('x-razorpay-event-id', eventId)
      .set('content-type', 'application/json')
      .send(rawBody);
  }

  async function restoreSharedConfigs(): Promise<void> {
    if (preConfigDoc) {
      await SubscriptionPlatformConfigModel.replaceOne(
        { _id: preConfigDoc._id },
        preConfigDoc,
        { upsert: true },
      );
    } else {
      await SubscriptionPlatformConfigModel.deleteOne({ singletonKey: 'GLOBAL' });
    }

    if (preProjCommConfig) {
      await ProjectCommissionConfigModel.replaceOne(
        { _id: preProjCommConfig._id },
        preProjCommConfig,
        { upsert: true },
      );
    } else {
      await ProjectCommissionConfigModel.deleteMany({ configKey: 'GLOBAL' });
    }

    const prePlanIds = prePlanDocs.map((d) => d._id);
    if (prePlanIds.length > 0) {
      await SubscriptionPlanModel.deleteMany({ _id: { $nin: prePlanIds } });
      for (const d of prePlanDocs) {
        await SubscriptionPlanModel.replaceOne({ _id: d._id }, d, { upsert: true });
      }
    }

    const preEntIds = preEntDocs.map((d) => d._id);
    if (preEntIds.length > 0) {
      await SubscriptionEntitlementModel.deleteMany({ _id: { $nin: preEntIds } });
      for (const d of preEntDocs) {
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
      trackedSubIds.push(s._id);
      if (s.providerSubscriptionId) trackedProviderSubIds.add(s.providerSubscriptionId);
    }

    if (
      trackedWebhookEventIds.size > 0 ||
      trackedOrderIds.size > 0 ||
      trackedPayIds.size > 0
    ) {
      await ProjectPaymentWebhookEventModel.deleteMany({
        $or: [
          { eventId: { $in: Array.from(trackedWebhookEventIds) } },
          { providerOrderId: { $in: Array.from(trackedOrderIds) } },
          { providerPaymentId: { $in: Array.from(trackedPayIds) } },
        ],
      });
    }

    if (trackedWebhookEventIds.size > 0 || trackedProviderSubIds.size > 0) {
      await SubscriptionWebhookEventModel.deleteMany({
        $or: [
          { eventId: { $in: Array.from(trackedWebhookEventIds) } },
          { providerSubscriptionId: { $in: Array.from(trackedProviderSubIds) } },
        ],
      });
    }

    if (trackedProjectIds.length > 0) {
      await Promise.all([
        ProjectCommissionLedgerModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectPaymentRefundModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectPaymentTransactionModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectMilestoneModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectCommissionAgreementModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectCollaboratorModel.deleteMany({ projectId: { $in: trackedProjectIds } }),
        ProjectModel.deleteMany({ _id: { $in: trackedProjectIds } }),
      ]);
    }

    if (trackedUserIds.length > 0) {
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
        AdminAuditLogModel.deleteMany({ actorId: { $in: trackedUserIds } }),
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

      preConfigDoc = (await SubscriptionPlatformConfigModel.findOne({
        singletonKey: 'GLOBAL',
      }).lean()) as Record<string, unknown> | null;
      prePlanDocs = (await SubscriptionPlanModel.find().lean()) as Array<Record<string, unknown>>;
      preEntDocs = (await SubscriptionEntitlementModel.find().lean()) as Array<
        Record<string, unknown>
      >;
      preProjCommConfig = (await ProjectCommissionConfigModel.findOne({
        configKey: 'GLOBAL',
      }).lean()) as Record<string, unknown> | null;

      initialUserCount = await UserModel.countDocuments();
      initialRoleCount = await RoleModel.countDocuments();
      initialPermissionCount = await PermissionModel.countDocuments();

      await Promise.all([UserModel.createIndexes(), SubscriptionModel.createIndexes()]);
      await subscriptionService.ensureDefaultPlansAndConfig();
      await entitlementService.ensureDefaultEntitlements();

      const monthlyPlan = await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' }).lean();
      if (!monthlyPlan) throw new Error('PREMIUM_MONTHLY missing');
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
      await restoreSharedConfigs();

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

  it('Scenarios 1-5 & 16-17: payment.captured, order.paid, duplicates, sync+webhook idempotency, order/payment mismatch & ownership checks', async () => {
    // 1 & 3. Valid payment.captured + duplicate event ID & second order.paid do not double-credit
    const fx1 = await seedProjectMilestoneTx({ label: 'cap1', amountRupees: 1000 });
    const pay1 = `pay_s14f_cap1_${RUN_TAG}`;
    trackedPayIds.add(pay1);

    const dupEvtId = `evt_s14f_cap_dup_${RUN_TAG}`;
    const capPayload = {
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: pay1,
            order_id: fx1.orderId,
            amount: fx1.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const r1 = await sendSignedWebhook(capPayload, dupEvtId);
    expect(r1.status).toBe(200);
    expect(r1.body.data.status).toBe('PROCESSED');

    const r1Dup = await sendSignedWebhook(capPayload, dupEvtId);
    expect(r1Dup.status).toBe(200);
    expect(r1Dup.body.data.status).toBe('IGNORED_DUPLICATE');

    // Follow-up order.paid with different eventId -> still 1 charge ledger entry & exact 5% commission (5000 paise)
    const r1Ord = await sendSignedWebhook({
      event: 'order.paid',
      created_at: Math.floor(Date.now() / 1000) + 5,
      payload: {
        order: {
          entity: {
            id: fx1.orderId,
            amount: fx1.grossPaise,
            amount_paid: fx1.grossPaise,
            currency: 'INR',
            status: 'paid',
          },
        },
        payment: {
          entity: {
            id: pay1,
            order_id: fx1.orderId,
            amount: fx1.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    expect(r1Ord.status).toBe(200);

    const tx1 = await ProjectPaymentTransactionModel.findById(fx1.txId).lean();
    expect(tx1?.status).toBe('VERIFIED');
    expect(tx1?.commissionAmountPaise).toBe(5000);
    expect(tx1?.netOwnerAmountPaise).toBe(95_000);
    expect(
      await ProjectCommissionLedgerModel.countDocuments({
        paymentTransactionId: fx1.txId,
        entryType: 'COMMISSION_CHARGE',
      }),
    ).toBe(1);

    // 2 & 16. Sync checkout verify first, followed by order.paid webhook -> no double-credit
    const fx2 = await seedProjectMilestoneTx({ label: 'ord2', amountRupees: 2000 });
    const pay2 = `pay_s14f_ord2_${RUN_TAG}`;
    trackedPayIds.add(pay2);
    gateway.payments.set(pay2, {
      id: pay2,
      order_id: fx2.orderId,
      amount: fx2.grossPaise,
      currency: 'INR',
      status: 'captured',
    });

    const verRes = await request(app)
      .post(`/api/v1/projects/${fx2.project._id.toString()}/milestones/${fx2.milestone._id.toString()}/payments/verify`)
      .set('Authorization', `Bearer ${fx2.owner.accessToken}`)
      .send({
        paymentTransactionId: fx2.txId,
        razorpayOrderId: fx2.orderId,
        razorpayPaymentId: pay2,
        razorpaySignature: signOrderCheckout(fx2.orderId, pay2),
      });
    expect(verRes.status).toBe(200);

    const ordPaidAfterSync = await sendSignedWebhook({
      event: 'order.paid',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        order: {
          entity: {
            id: fx2.orderId,
            amount: fx2.grossPaise,
            amount_paid: fx2.grossPaise,
            currency: 'INR',
            status: 'paid',
          },
        },
        payment: {
          entity: {
            id: pay2,
            order_id: fx2.orderId,
            amount: fx2.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    expect(ordPaidAfterSync.status).toBe(200);
    expect(
      await ProjectCommissionLedgerModel.countDocuments({
        paymentTransactionId: fx2.txId,
        entryType: 'COMMISSION_CHARGE',
      }),
    ).toBe(1);

    // 4 & 5. Order/payment mismatch & invalid project ownership notes rejected cleanly without mutating INITIATED/PROCESSING tx
    const fx3 = await seedProjectMilestoneTx({ label: 'bad3', amountRupees: 1500 });
    const pay3 = `pay_s14f_bad3_${RUN_TAG}`;
    const orderMismatchRes = await sendSignedWebhook({
      event: 'order.paid',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        order: {
          entity: {
            id: fx3.orderId,
            amount_paid: fx3.grossPaise,
            currency: 'INR',
            status: 'paid',
          },
        },
        payment: {
          entity: {
            id: pay3,
            order_id: `order_mismatched_${RUN_TAG}`,
            amount: fx3.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    expect(orderMismatchRes.status).toBe(400);
    expect((await ProjectPaymentTransactionModel.findById(fx3.txId).lean())?.status).toBe('PROCESSING');

    const projOwnerMismatchRes = await sendSignedWebhook({
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: pay3,
            order_id: fx3.orderId,
            amount: fx3.grossPaise,
            currency: 'INR',
            status: 'captured',
            notes: { projectId: new mongoose.Types.ObjectId().toString() },
          },
        },
      },
    });
    expect(projOwnerMismatchRes.status).toBe(400);
    expect((await ProjectPaymentTransactionModel.findById(fx3.txId).lean())?.status).toBe('PROCESSING');
  });

  it('Scenarios 6-11 & 15 & 17: refund.failed, refund.processed idempotency, dispute.created/lost, ownership checks & stale ordering', async () => {
    const fx = await seedProjectMilestoneTx({ label: 'ref_disp', amountRupees: 1000 });
    const payId = `pay_s14f_rd_${RUN_TAG}`;
    trackedPayIds.add(payId);

    const t0 = Math.floor(Date.now() / 1000);
    await sendSignedWebhook({
      event: 'payment.captured',
      created_at: t0,
      payload: {
        payment: {
          entity: {
            id: payId,
            order_id: fx.orderId,
            amount: fx.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });

    // 15a. Stale payment.failed after payment.captured ignored without downgrading VERIFIED
    const staleFailRes = await sendSignedWebhook({
      event: 'payment.failed',
      created_at: t0 - 120,
      payload: {
        payment: {
          entity: {
            id: payId,
            order_id: fx.orderId,
            amount: fx.grossPaise,
            error_description: 'Late failure',
          },
        },
      },
    });
    expect(staleFailRes.status).toBe(200);
    expect(staleFailRes.body.data.status).toBe('IGNORED_STALE');
    expect((await ProjectPaymentTransactionModel.findById(fx.txId).lean())?.status).toBe('VERIFIED');

    // Request partial refund of ₹400 (40000 paise) -> tx moves to REFUND_PENDING
    const reqRef = await projectPaymentService.requestRefund({
      projectId: fx.project._id.toString(),
      milestoneId: fx.milestone._id.toString(),
      requesterUserId: fx.owner.userId,
      paymentTransactionId: fx.txId,
      refundAmountPaise: 40_000,
      reason: 'Scope reduced cleanly',
      idempotencyKey: `idem_ref_fail_${RUN_TAG}`,
    });

    // 6 & 7. refund.failed updates refund to FAILED, restores VERIFIED state, and duplicates are idempotent
    const rfndFailId = `rfnd_fail_${RUN_TAG}`;
    const refFailEvt = `evt_ref_fail_${RUN_TAG}`;
    const failPayload = {
      event: 'refund.failed',
      created_at: t0 + 10,
      payload: {
        refund: {
          entity: {
            id: rfndFailId,
            payment_id: payId,
            amount: 40_000,
            status: 'failed',
            failure_reason: 'Issuer bank rejected refund window',
          },
        },
      },
    };
    const rf1 = await sendSignedWebhook(failPayload, refFailEvt);
    expect(rf1.status).toBe(200);
    expect(rf1.body.data.status).toBe('PROCESSED');

    const dbRefFail = await ProjectPaymentRefundModel.findById(reqRef.id).lean();
    expect(dbRefFail?.status).toBe('FAILED');
    expect(dbRefFail?.failureReason).toContain('Issuer bank rejected refund window');
    expect((await ProjectPaymentTransactionModel.findById(fx.txId).lean())?.status).toBe('VERIFIED');
    expect((await ProjectMilestoneModel.findById(fx.milestone._id).lean())?.paymentTrackingStatus).toBe(
      'VERIFIED',
    );

    const notifsAfterFail1 = await NotificationModel.countDocuments({
      entityType: 'MILESTONE',
      entityId: fx.milestone._id.toString(),
      idempotencyKey: { $regex: `^proj-ref-fail:${rfndFailId}:` },
    });
    expect(notifsAfterFail1).toBeGreaterThanOrEqual(1);

    // Duplicate refund.failed with SAME eventId and DIFFERENT eventId
    const rfDup = await sendSignedWebhook(failPayload, refFailEvt);
    expect(rfDup.body.data.status).toBe('IGNORED_DUPLICATE');
    await sendSignedWebhook(failPayload);
    expect(
      await NotificationModel.countDocuments({
        entityType: 'MILESTONE',
        entityId: fx.milestone._id.toString(),
        idempotencyKey: { $regex: `^proj-ref-fail:${rfndFailId}:` },
      }),
    ).toBe(notifsAfterFail1);

    // Successful partial refund of ₹400 via webhook (duplicate processed with new eventId cannot double-count)
    const rfndOkId = `rfnd_ok_${RUN_TAG}`;
    await sendSignedWebhook({
      event: 'refund.processed',
      created_at: t0 + 20,
      payload: {
        refund: {
          entity: { id: rfndOkId, payment_id: payId, amount: 40_000, currency: 'INR', status: 'processed' },
        },
      },
    });
    await sendSignedWebhook({
      event: 'refund.processed',
      created_at: t0 + 25,
      payload: {
        refund: {
          entity: { id: rfndOkId, payment_id: payId, amount: 40_000, currency: 'INR', status: 'processed' },
        },
      },
    });

    // Out-of-order refund.failed targeting already COMPLETED rfndOkId must NOT mark COMPLETED refund FAILED
    const lateRefFail = await sendSignedWebhook({
      event: 'refund.failed',
      created_at: t0 + 30,
      payload: {
        refund: {
          entity: { id: rfndOkId, payment_id: payId, amount: 40_000, status: 'failed' },
        },
      },
    });
    expect(lateRefFail.body.data.status).toBe('IGNORED_STALE');
    const txAfterPart = await ProjectPaymentTransactionModel.findById(fx.txId).lean();
    expect(txAfterPart?.status).toBe('PARTIALLY_REFUNDED');
    expect(txAfterPart?.refundedAmountPaise).toBe(40_000);

    // 8 & 10. payment.dispute.created sets DISPUTED without premature financial reversal; duplicates skipped
    const dispId = `disp_s14f_${RUN_TAG}`;
    const dispEvt = `evt_disp_cr_${RUN_TAG}`;
    const dispCreatedPayload = {
      event: 'payment.dispute.created',
      created_at: t0 + 40,
      payload: {
        dispute: {
          entity: {
            id: dispId,
            payment_id: payId,
            amount: 60_000,
            status: 'open',
            reason_description: 'Customer unrecognized charge enquiry',
          },
        },
      },
    };
    await sendSignedWebhook(dispCreatedPayload, dispEvt);
    await sendSignedWebhook(dispCreatedPayload, dispEvt);
    await sendSignedWebhook(dispCreatedPayload);

    const txDisputed = await ProjectPaymentTransactionModel.findById(fx.txId).lean();
    expect(txDisputed?.status).toBe('DISPUTED');
    expect(txDisputed?.disputeRecords).toHaveLength(1);
    expect(txDisputed?.disputeRecords?.[0].status).toBe('CREATED');
    expect(
      await ProjectCommissionLedgerModel.countDocuments({
        paymentTransactionId: fx.txId,
        entryType: 'DISPUTE_REVERSAL',
      }),
    ).toBe(0);

    // 11. Dispute event with mismatched payment_id targeting another order/tx rejected
    const fxOther = await seedProjectMilestoneTx({ label: 'disp_other', amountRupees: 500 });
    const dispMismatch = await sendSignedWebhook({
      event: 'payment.dispute.created',
      created_at: t0 + 45,
      payload: {
        order: { entity: { id: fxOther.orderId } },
        dispute: {
          entity: {
            id: `disp_mismatch_${RUN_TAG}`,
            payment_id: payId,
            amount: 10_000,
            status: 'open',
          },
        },
      },
    });
    expect(dispMismatch.status).toBe(409);

    // 9 & 17. payment.dispute.lost reverses remaining balance once cleanly; duplicate & stale dispute.created do not double-reverse
    const dispLostPayload = {
      event: 'payment.dispute.lost',
      created_at: t0 + 60,
      payload: {
        dispute: {
          entity: {
            id: dispId,
            payment_id: payId,
            amount: 60_000,
            status: 'lost',
            reason_description: 'Chargeback lost after evidence review',
          },
        },
      },
    };
    await sendSignedWebhook(dispLostPayload);
    await sendSignedWebhook(dispLostPayload);
    // Out-of-order dispute.created after dispute.lost stays IGNORED_STALE
    const lateDispCr = await sendSignedWebhook(dispCreatedPayload);
    expect(lateDispCr.body.data.status).toBe('IGNORED_STALE');

    const txReversed = await ProjectPaymentTransactionModel.findById(fx.txId).lean();
    expect(txReversed?.status).toBe('REVERSED');
    expect(txReversed?.disputeRecords?.[0].status).toBe('LOST');
    expect((await ProjectMilestoneModel.findById(fx.milestone._id).lean())?.paymentTrackingStatus).toBe(
      'REVERSED',
    );
    expect(
      await ProjectCommissionLedgerModel.countDocuments({
        paymentTransactionId: fx.txId,
        entryType: 'DISPUTE_REVERSAL',
      }),
    ).toBe(1);

    // Total reversals (partial refund 40,000 + dispute lost 60,000) equal exact original gross 100,000 & 5,000 commission
    const reversals = await ProjectCommissionLedgerModel.find({
      paymentTransactionId: fx.txId,
      entryType: { $ne: 'COMMISSION_CHARGE' },
    }).lean();
    const totalRevGross = reversals.reduce((s, r) => s + Math.abs(r.grossEligibleAmountPaise), 0);
    const totalRevComm = reversals.reduce((s, r) => s + Math.abs(r.commissionAmountPaise), 0);
    expect(totalRevGross).toBe(100_000);
    expect(totalRevComm).toBe(5_000);
  });

  it('Scenarios 12-14 & Stage 14G Cross-System Isolation: webhook signatures, subscription vs project isolation, and cross-system refund separation', async () => {
    // 14. Missing & invalid signatures rejected cleanly
    const noSig = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(noSig.status).toBe(400);

    const badSig = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'bad_hmac_sig')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(badSig.status).toBe(400);

    // Set up both a paid project milestone AND an active user subscription
    const fx = await seedProjectMilestoneTx({ label: 'iso', amountRupees: 1000 });
    const projPayId = `pay_s14f_iso_proj_${RUN_TAG}`;
    trackedPayIds.add(projPayId);

    const subCustId = `cust_s14g_iso_${RUN_TAG}`;
    const subProviderId = `sub_s14g_iso_${RUN_TAG}`;
    const subPayId = `pay_s14g_iso_sub_${RUN_TAG}`;
    trackedProviderSubIds.add(subProviderId);

    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(fx.owner.userId) },
      { $set: { razorpayCustomerId: subCustId } },
    );
    const subDoc = await SubscriptionModel.create({
      userId: new mongoose.Types.ObjectId(fx.owner.userId),
      planId: monthlyPlanId,
      planCode: 'PREMIUM_MONTHLY',
      planName: 'FIC VYONEX Pro Monthly',
      planTier: 'PREMIUM',
      amountPaise: 14900,
      currency: 'INR',
      status: 'ACTIVE',
      provider: 'RAZORPAY',
      providerCustomerId: subCustId,
      providerSubscriptionId: subProviderId,
      mandateStatus: 'ACTIVE',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 25 * 86400_000),
      entitlementExpiresAt: new Date(Date.now() + 25 * 86400_000),
    });
    const subPayDoc = await SubscriptionPaymentModel.create({
      internalPaymentRef: `PAY_S14G_ISO_${RUN_TAG}`,
      subscriptionId: subDoc._id,
      userId: new mongoose.Types.ObjectId(fx.owner.userId),
      amountPaise: 14900,
      currency: 'INR',
      status: 'CAPTURED',
      paymentMethodCategory: 'UPI_AUTOPAY',
      providerPaymentId: subPayId,
      providerSubscriptionId: subProviderId,
      transactionDate: new Date(),
    });
    subDoc.lastSuccessfulPaymentId = subPayDoc._id;
    await subDoc.save();

    // 12 & 13. Project capture does NOT mutate subscription; subscription refund does NOT mutate project tx
    await sendSignedWebhook({
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: projPayId,
            order_id: fx.orderId,
            amount: fx.grossPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    expect(
      await SubscriptionWebhookEventModel.countDocuments({ providerPaymentId: projPayId }),
    ).toBe(0);

    await sendSignedWebhook({
      event: 'refund.processed',
      created_at: Math.floor(Date.now() / 1000) + 10,
      payload: {
        refund: {
          entity: {
            id: `rfnd_sub_iso_${RUN_TAG}`,
            payment_id: subPayId,
            amount: 14900,
            currency: 'INR',
            status: 'processed',
          },
        },
      },
    });

    // Subscription revoked by full refund; project transaction & milestone remain VERIFIED / PAID untouched!
    expect((await SubscriptionModel.findById(subDoc._id).lean())?.status).toBe('CANCELLED');
    expect((await ProjectPaymentTransactionModel.findById(fx.txId).lean())?.status).toBe('VERIFIED');
    expect((await ProjectPaymentTransactionModel.findById(fx.txId).lean())?.refundedAmountPaise).toBe(0);
    expect((await ProjectMilestoneModel.findById(fx.milestone._id).lean())?.paymentTrackingStatus).toBe(
      'VERIFIED',
    );
    expect(
      await ProjectPaymentWebhookEventModel.countDocuments({ providerPaymentId: subPayId }),
    ).toBe(0);

    // Conversely, project refund does NOT alter subscription state
    const sub2 = await registerSyntheticUser('sub2_iso');
    const sub2Doc = await SubscriptionModel.create({
      userId: new mongoose.Types.ObjectId(sub2.userId),
      planId: monthlyPlanId,
      planCode: 'PREMIUM_MONTHLY',
      planName: 'FIC VYONEX Pro Monthly',
      planTier: 'PREMIUM',
      amountPaise: 14900,
      currency: 'INR',
      status: 'ACTIVE',
      provider: 'RAZORPAY',
      providerCustomerId: `cust_s14g_sub2_${RUN_TAG}`,
      providerSubscriptionId: `sub_s14g_sub2_${RUN_TAG}`,
      mandateStatus: 'ACTIVE',
      currentPeriodEnd: new Date(Date.now() + 25 * 86400_000),
      entitlementExpiresAt: new Date(Date.now() + 25 * 86400_000),
    });
    await sendSignedWebhook({
      event: 'refund.processed',
      created_at: Math.floor(Date.now() / 1000) + 20,
      payload: {
        refund: {
          entity: {
            id: `rfnd_proj_iso_${RUN_TAG}`,
            payment_id: projPayId,
            amount: 50_000,
            currency: 'INR',
            status: 'processed',
          },
        },
      },
    });
    expect((await ProjectPaymentTransactionModel.findById(fx.txId).lean())?.status).toBe(
      'PARTIALLY_REFUNDED',
    );
    expect((await SubscriptionModel.findById(sub2Doc._id).lean())?.status).toBe('ACTIVE');
  });
});
