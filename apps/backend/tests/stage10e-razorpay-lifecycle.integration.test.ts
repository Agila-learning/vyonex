import crypto from 'crypto';
import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import {
  SubscriptionPaymentModel,
  SubscriptionWebhookEventModel,
} from '../src/modules/subscriptions/models/billingAndEvents.model';
import { SubscriptionPlanModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import {
  SubscriptionModel,
  SubscriptionTrialModel,
} from '../src/modules/subscriptions/models/subscriptionCore.model';
import { IRazorpayGateway, setRazorpayGatewayAdapter } from '../src/modules/subscriptions/razorpayClient';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const TEST_KEY_SECRET = 'rzp_test_stage10e_secret';
const TEST_WEBHOOK_SECRET = 'whsec_test_stage10e_secret';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

function signSubscription(paymentId: string, subId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${paymentId}|${subId}`)
    .digest('hex');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

const s10eCustomers = new Map<string, { id: string; name?: string; email?: string; contact?: string; notes?: Record<string, string | number> }>();
const s10eSubCustomers = new Map<string, string>();

const mockGateway: IRazorpayGateway = {
  async createCustomer(params) {
    const id = `cust_s10e_${Date.now()}_${s10eCustomers.size + 1}`;
    const c = { id, name: params.name, email: params.email, contact: params.contact, notes: params.notes };
    s10eCustomers.set(id, c);
    return c;
  },
  async fetchCustomer(customerId) {
    return s10eCustomers.get(customerId) ?? { id: customerId };
  },
  async createOrder(params) {
    return {
      id: `order_s10e_${Date.now()}`,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
  },
  async fetchOrder(orderId) {
    return { id: orderId, amount: 14900, currency: 'INR', status: 'paid' };
  },
  async createSubscription(params) {
    const id = `sub_s10e_${Date.now()}`;
    s10eSubCustomers.set(id, params.customerId);
    return {
      id,
      plan_id: params.planId,
      status: 'created',
      short_url: 'https://rzp.io/i/mock-stage10e-sub',
      charge_at: Math.floor(Date.now() / 1000) + 86400,
      customer_id: params.customerId,
    };
  },
  async fetchSubscription(subscriptionId) {
    const now = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: 'plan_test_s10e_149',
      status: 'active',
      current_start: now,
      current_end: now + 30 * 86400,
      customer_id: s10eSubCustomers.get(subscriptionId),
    };
  },
  async fetchPayment(paymentId) {
    return {
      id: paymentId,
      amount: 14900,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      vpa: 'founder@okaxis',
    };
  },
  async cancelSubscription(subscriptionId) {
    return {
      id: subscriptionId,
      plan_id: 'plan_test_s10e_149',
      status: 'cancelled',
      ended_at: Math.floor(Date.now() / 1000),
    };
  },
  async createRefund(params) {
    return {
      id: `rfnd_s10e_${Date.now()}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  },
};

async function createAuthedUser(email: string) {
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const reg = await client.auth.register({
    fullName: email.split('@')[0],
    email,
    password: 'Password@123',
    roles: [ACCOUNT_ROLES.PROJECT_OWNER],
  });
  return { client, user: reg.data.user };
}

async function createAuthedAdmin(email: string) {
  const hash = await bcrypt.hash('AdminPass@123', 10);
  await UserModel.create({
    fullName: 'Stage 10E Super Admin',
    email,
    passwordHash: hash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isVerified: true,
    isEmailVerified: true,
    onboardingCompleted: true,
  });
  const adminClient = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  await adminClient.admin.login({ email, password: 'AdminPass@123' });
  return { adminClient };
}

describe('VYONEX Stage 10E: Razorpay ₹149/mo Lifecycle, Webhooks, Failures, Cancellations & Refunds (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_stage10e_pub';
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_PLAN_ID_MONTHLY = 'plan_test_s10e_149';
    resetEnvCache();
    setRazorpayGatewayAdapter(mockGateway);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverUrl = `http://127.0.0.1:${addr.port}`;
          serverApiUrl = `${serverUrl}/api/v1`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    setRazorpayGatewayAdapter(null);
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    const collections = Object.values(mongoose.connection.collections);
    for (const col of collections) {
      await col.deleteMany({});
    }
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultTranslationConfig();
    await ensureDefaultRewardEcosystem();
  });

  it('requires real configured plan ID (never invents a fake plan ID when unset)', async () => {
    const prevPlan = process.env.RAZORPAY_PLAN_ID_MONTHLY;
    delete process.env.RAZORPAY_PLAN_ID_MONTHLY;
    resetEnvCache();
    await SubscriptionPlanModel.updateMany({}, { $unset: { razorpayPlanId: 1 } });

    const { client } = await createAuthedUser('s10e.noplan@vyonex.com');
    await expect(
      client.subscriptions.createSubscription({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ status: 503 });

    process.env.RAZORPAY_PLAN_ID_MONTHLY = prevPlan;
    resetEnvCache();
  });

  it('executes full ₹149/mo lifecycle: invalid signatures, activation, duplicate webhooks, renewal, payment failure, cancellation, refund & 402 gating', async () => {
    const { client, user } = await createAuthedUser('s10e.member@vyonex.com');
    const { adminClient } = await createAuthedAdmin('s10e.admin@vyonex.com');

    // Expire trial first so entitlement comes strictly from paid subscription
    const past = new Date(Date.now() - 48 * 3600_000);
    await SubscriptionTrialModel.updateMany(
      { userId: user.id },
      { $set: { status: 'EXPIRED', trialEndedAt: past, endsAt: past } },
    );
    await expect(client.leads.listLeads()).rejects.toMatchObject({ status: 402 });

    // Create ₹149 monthly subscription
    const created = await client.subscriptions.createSubscription({
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      consentAccepted: true,
    });
    expect(created.data.subscription.amountPaise).toBe(14900);

    // Invalid checkout signature rejected
    await expect(
      client.subscriptions.verifyCheckout(created.data.subscription.id, {
        razorpayPaymentId: 'pay_s10e_bad',
        razorpaySignature: 'deadbeef0000',
        paymentMethodCategory: 'UPI_AUTOPAY',
      }),
    ).rejects.toMatchObject({ status: 400 });

    // Valid checkout signature activates entitlement
    const validSig = signSubscription('pay_s10e_1', created.data.razorpaySubscriptionId);
    const verified = await client.subscriptions.verifyCheckout(created.data.subscription.id, {
      razorpayPaymentId: 'pay_s10e_1',
      razorpaySignature: validSig,
      paymentMethodCategory: 'UPI_AUTOPAY',
    });
    expect(verified.data.hasActiveEntitlement).toBe(true);
    await expect(client.leads.listLeads()).resolves.toMatchObject({ success: true });

    // Invalid webhook signature rejected
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'bad_sig')
      .set('x-razorpay-event-id', 'evt_s10e_bad')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ event: 'subscription.charged', payload: {} }))
      .expect(400);

    // Renewal webhook charged + duplicate delivery idempotent
    const renewBody = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: created.data.razorpaySubscriptionId } },
        payment: {
          entity: {
            id: 'pay_s10e_renew_1',
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const renewSig = signWebhook(renewBody);
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', renewSig)
      .set('x-razorpay-event-id', 'evt_s10e_renew_1')
      .set('Content-Type', 'application/json')
      .send(renewBody)
      .expect(200);
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', renewSig)
      .set('x-razorpay-event-id', 'evt_s10e_renew_1')
      .set('Content-Type', 'application/json')
      .send(renewBody)
      .expect(200);

    expect(
      await SubscriptionWebhookEventModel.countDocuments({ eventId: 'evt_s10e_renew_1' }),
    ).toBe(1);
    expect(await SubscriptionPaymentModel.countDocuments({ userId: user.id })).toBe(2);

    // Payment failed webhook triggers failure state & notifications cleanly
    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        subscription: { entity: { id: created.data.razorpaySubscriptionId } },
        payment: {
          entity: {
            id: 'pay_s10e_fail_1',
            amount: 14900,
            currency: 'INR',
            status: 'failed',
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'UPI mandate insufficient balance',
          },
        },
      },
    });
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', signWebhook(failBody))
      .set('x-razorpay-event-id', 'evt_s10e_fail_1')
      .set('Content-Type', 'application/json')
      .send(failBody)
      .expect(200);

    const subAfterFail = await SubscriptionModel.findById(created.data.subscription.id);
    expect(['PAYMENT_FAILED', 'PAST_DUE']).toContain(subAfterFail?.status);

    // Request & admin-process refund
    const payments = await client.subscriptions.listMyPayments();
    const paidRow = payments.data.find((p) => p.status === 'CAPTURED' || p.status === 'SUCCEEDED')!;
    const refReq = await client.subscriptions.requestRefund(
      paidRow.id,
      'Duplicate staging test refund check',
    );
    const refDone = await adminClient.admin.processAdminSubscriptionRefund(
      refReq.data.id,
      'APPROVE',
      'Verified staging refund',
    );
    expect(refDone.data.status).toBe('PROCESSED');

    // Cycle-end cancellation keeps access until period end, then expired period blocks with 402
    const cancelled = await client.subscriptions.cancelSubscription(created.data.subscription.id, {
      cancelAtCycleEnd: true,
      reason: 'Testing cycle-end cancellation',
      confirmCancellation: true,
    });
    expect(cancelled.data.status).toBe('CANCEL_PENDING');
    await SubscriptionModel.updateOne(
      { _id: created.data.subscription.id },
      { $set: { currentPeriodEnd: past, entitlementExpiresAt: past } },
    );
    await expect(client.leads.listLeads()).rejects.toMatchObject({ status: 402 });
  });
});
