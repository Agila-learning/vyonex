import crypto from 'crypto';
import http from 'http';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { RoleModel } from '../src/modules/roles/role.model';
import { roleService } from '../src/modules/roles/role.service';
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
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const TEST_KEY_ID = 'rzp_test_vyonex_001';
const TEST_KEY_SECRET = 'rzp_test_secret_vyonex_minimum_24_chars';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_secret_vyonex_2026';
const TEST_PLAN_ID = 'plan_vyonex_monthly_149';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

function signCheckout(paymentId: string, subscriptionId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
}

function signWebhook(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

class DeterministicRazorpayAdapter implements IRazorpayGateway {
  public subCounter = 0;
  public custCounter = 0;
  public refundCounter = 0;
  public customers = new Map<string, { id: string; name?: string; email?: string; contact?: string; notes?: Record<string, string | number> }>();
  public subCustomerMap = new Map<string, string>();
  public nextFetchSubStatus = 'authenticated';
  public nextFetchPaymentStatus = 'captured';
  public nextPaymentMethod = 'upi';
  public failCancelCall = false;

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    failExisting?: boolean;
    notes: Record<string, string>;
  }) {
    this.custCounter += 1;
    const id = `cust_test_${this.custCounter}`;
    const c = { id, name: params.name, email: params.email, contact: params.contact, notes: params.notes };
    this.customers.set(id, c);
    return c;
  }

  async fetchCustomer(customerId: string) {
    return this.customers.get(customerId) ?? { id: customerId };
  }

  async createOrder(params: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }) {
    return {
      id: `order_test_${Date.now()}`,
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
    const id = `sub_test_${this.subCounter}`;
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
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: this.nextFetchSubStatus,
      current_start: nowSec,
      current_end: nowSec + 30 * 86400,
      charge_at: nowSec + 30 * 86400,
      customer_id: this.subCustomerMap.get(subscriptionId),
    };
  }

  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: 14900,
      currency: 'INR',
      status: this.nextFetchPaymentStatus,
      method: this.nextPaymentMethod,
      vpa: 'founder@okicici',
      token_id: 'tok_upi_001',
    };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean) {
    if (this.failCancelCall) {
      throw new Error('Razorpay cancel unavailable');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      id: subscriptionId,
      plan_id: TEST_PLAN_ID,
      status: 'cancelled',
      current_end: nowSec + 25 * 86400,
      ended_at: cancelAtCycleEnd ? null : nowSec,
    };
  }

  async createRefund(params: { paymentId: string; amountPaise: number }) {
    this.refundCounter += 1;
    return {
      id: `rfnd_test_${this.refundCounter}`,
      payment_id: params.paymentId,
      amount: params.amountPaise,
      status: 'processed',
    };
  }
}

const mockGateway = new DeterministicRazorpayAdapter();

describe('VYONEX Phase 6A Subscription, Monetisation & Razorpay UPI AutoPay Integration Tests', () => {
  beforeAll(async () => {
    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_PLAN_ID_MONTHLY = TEST_PLAN_ID;
    process.env.RAZORPAY_MODE = 'test';

    await setupAtlasTestEnvironment();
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
          process.env.PUBLIC_BASE_URL = serverUrl;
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
    mockGateway.subCounter = 0;
    mockGateway.refundCounter = 0;
    mockGateway.nextFetchSubStatus = 'authenticated';
    mockGateway.nextFetchPaymentStatus = 'captured';
    mockGateway.nextPaymentMethod = 'upi';
    mockGateway.failCancelCall = false;

    const models = [
      UserModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      RoleModel,
      SubscriptionPlanModel,
      SubscriptionEntitlementModel,
      SubscriptionPlatformConfigModel,
      SubscriptionTrialModel,
      SubscriptionModel,
      SubscriptionMandateModel,
      SubscriptionStatusHistoryModel,
      SubscriptionPaymentModel,
      SubscriptionInvoiceModel,
      SubscriptionRefundModel,
      SubscriptionWebhookEventModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
    await roleService.ensureDefaultRolesAndPermissions();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
  });

  async function registerUserClient(email: string) {
    const tokenStorage = new MemoryTokenStorage();
    const client = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage,
    });
    const res = await client.auth.register({
      fullName: 'Founder User',
      email,
      password: 'Password@123',
      roles: [ACCOUNT_ROLES.CONTENT_CREATOR, ACCOUNT_ROLES.FREELANCER],
      preferredLanguage: 'en',
    });
    return { client, tokenStorage, user: res.data.user };
  }

  async function createAdminClient() {
    const passHash = await bcrypt.hash('Admin@12345', 10);
    await UserModel.create({
      fullName: 'Super Admin',
      email: 'superadmin@vyonex.in',
      passwordHash: passHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });
    const adminLogin = await request(serverUrl)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'superadmin@vyonex.in', password: 'Admin@12345' });
    const adminClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    await adminClient.setTokens(adminLogin.body.data.tokens);
    return adminClient;
  }

  it('1. Auto-starts a 7-day UTC trial on registration, prevents role-switch trial reuse, and lists INR 149 plan in paise', async () => {
    const { client, user } = await registerUserClient('trialuser@vyonex.in');

    const plansRes = await client.subscriptions.listPlans();
    const monthly = plansRes.data.find((p) => p.code === 'PREMIUM_MONTHLY');
    expect(monthly).toBeDefined();
    expect(monthly!.amountPaise).toBe(14900);
    expect(monthly!.currency).toBe('INR');
    expect(monthly!.trialDays).toBe(7);

    const meRes = await client.subscriptions.getMySubscription();
    expect(meRes.data.trial.status).toBe('ACTIVE');
    expect(meRes.data.trial.trialDays).toBe(7);
    expect(meRes.data.trial.remainingDays).toBeGreaterThanOrEqual(6);

    // Switch roles must NOT create another trial or reset start date
    const firstStart = meRes.data.trial.startedAt;
    await client.roles.switchActiveRole(ACCOUNT_ROLES.FREELANCER);
    const afterSwitch = await client.subscriptions.getMySubscription();
    expect(afterSwitch.data.trial.startedAt).toBe(firstStart);
    expect(await SubscriptionTrialModel.countDocuments({ userId: user.id })).toBe(1);

    // Protected entitlement feature works during trial
    const entRes = await client.subscriptions.getMyEntitlements();
    expect(entRes.data.effectiveTier).toBe('PREMIUM');
    expect(entRes.data.features.CREATOR_PRO_ANALYTICS.allowed).toBe(true);
  });

  it('2. Restricts enforced entitlement routes (HTTP 402) after trial expiration and restores on verified Razorpay UPI AutoPay checkout', async () => {
    const { client, user } = await registerUserClient('expireduser@vyonex.in');

    // Expire trial in DB
    await SubscriptionTrialModel.updateOne(
      { userId: user.id },
      { $set: { expiresAt: new Date(Date.now() - 3600 * 1000) } },
    );

    // Entitlement check denies and creator pro analytics route returns 402
    const entExpired = await client.subscriptions.getMyEntitlements();
    expect(entExpired.data.hasActiveSubscriptionOrTrial).toBe(false);
    expect(entExpired.data.effectiveTier).toBe('FREE');
    expect(entExpired.data.features.CREATOR_PRO_ANALYTICS.allowed).toBe(false);

    await expect(client.sponsorships.getCreatorAnalytics()).rejects.toMatchObject({
      status: 402,
      code: 'SUBSCRIPTION_ENTITLEMENT_REQUIRED',
    });

    // Reject checkout creation without explicit consent
    await expect(
      client.subscriptions.createSubscription({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        upiApp: 'Google Pay',
        consentAccepted: false,
      }),
    ).rejects.toBeTruthy();

    // Initiate UPI AutoPay subscription with consent
    const checkout = await client.subscriptions.createSubscription({
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      upiApp: 'Google Pay',
      consentAccepted: true,
    });
    expect(checkout.data.razorpaySubscriptionId).toBe('sub_test_1');
    expect(checkout.data.firstChargeAmountPaise).toBe(14900);
    expect(checkout.data.subscription.status).toBe('CREATED');
    expect(checkout.data.subscription.mandateStatus).toBe('PENDING_AUTHORIZATION');

    // Verify with invalid signature MUST fail (cannot spoof client callback activation)
    await expect(
      client.subscriptions.verifyCheckout(checkout.data.subscription.id, {
        razorpayPaymentId: 'pay_upi_spoof',
        razorpaySignature: 'deadbeef0000',
      }),
    ).rejects.toMatchObject({ status: 400 });

    const stillPending = await client.subscriptions.getMySubscription();
    expect(stillPending.data.subscription?.status).toBe('AUTHENTICATION_PENDING');
    expect(stillPending.data.subscription?.hasActiveEntitlement).toBe(false);

    // Verify with valid server HMAC signature against stored providerSubscriptionId
    mockGateway.nextFetchSubStatus = 'active';
    const validSig = signCheckout('pay_upi_101', 'sub_test_1');
    const verified = await client.subscriptions.verifyCheckout(checkout.data.subscription.id, {
      razorpayPaymentId: 'pay_upi_101',
      razorpaySignature: validSig,
      paymentMethodCategory: 'UPI_AUTOPAY',
      upiApp: 'Google Pay',
      upiHandleMasked: 'f***@okicici',
    });
    expect(verified.data.status).toBe('ACTIVE');
    expect(verified.data.hasActiveEntitlement).toBe(true);

    // Mandate & entitlement restored
    const mandates = await client.subscriptions.listMyMandates();
    expect(mandates.data[0].methodCategory).toBe('UPI_AUTOPAY');
    expect(mandates.data[0].status).toBe('ACTIVE');

    const analyticsAfter = await client.sponsorships.getCreatorAnalytics();
    expect(analyticsAfter.success).toBe(true);
  });

  it('3. Handles idempotent webhooks, recurring charge -> immutable payment + GST/INR PDF invoice generation, and failure grace period recovery', async () => {
    const { client, tokenStorage, user } = await registerUserClient('billinguser@vyonex.in');
    const checkout = await client.subscriptions.createSubscription({
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      upiApp: 'PhonePe',
      consentAccepted: true,
    });
    const subId = checkout.data.subscription.id;
    const rzpSubId = checkout.data.razorpaySubscriptionId;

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
            id: 'pay_recur_001',
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            vpa: 'user@ybl',
            token_id: 'tok_ybl_99',
          },
        },
      },
    });

    // Reject webhook with invalid signature
    const badRes = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'invalid_sig')
      .set('X-Razorpay-Event-Id', 'evt_bad_1')
      .send(chargePayload);
    expect(badRes.status).toBe(400);

    // Process valid webhook once
    const okRes1 = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(chargePayload))
      .set('X-Razorpay-Event-Id', 'evt_charge_001')
      .send(chargePayload);
    expect(okRes1.status).toBe(200);
    expect(okRes1.body.data.status).toBe('PROCESSED');

    // Duplicate delivery with same X-Razorpay-Event-Id must be ignored idempotently
    const okRes2 = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(chargePayload))
      .set('X-Razorpay-Event-Id', 'evt_charge_001')
      .send(chargePayload);
    expect(okRes2.status).toBe(200);
    expect(okRes2.body.data.status).toBe('IGNORED_DUPLICATE');

    // Payment & Invoice created exactly once (no duplicate invoices)
    const payments = await client.subscriptions.listMyPayments();
    expect(payments.data).toHaveLength(1);
    expect(payments.data[0].amountPaise).toBe(14900);
    expect(payments.data[0].status).toBe('CAPTURED');

    const invoices = await client.subscriptions.listMyInvoices();
    expect(invoices.data).toHaveLength(1);
    expect(invoices.data[0].totalAmountPaise).toBe(14900);
    expect(invoices.data[0].invoiceNumber).toMatch(/^VX-INV-/);

    // Download binary PDF invoice & verify %PDF header
    const tokens = await tokenStorage.getTokens();
    const pdfRes = await request(serverUrl)
      .get(`/api/v1/subscriptions/invoices/${invoices.data[0].id}/pdf`)
      .set('Authorization', `Bearer ${tokens!.accessToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).slice(0, 4).toString()).toBe('%PDF');

    // Payment failed -> PAST_DUE with grace period
    const failPayload = JSON.stringify({
      event: 'payment.failed',
      created_at: nowSec + 10,
      payload: {
        subscription: { entity: { id: rzpSubId, status: 'pending' } },
        payment: {
          entity: {
            id: 'pay_fail_002',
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
    const failRes = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(failPayload))
      .set('X-Razorpay-Event-Id', 'evt_fail_002')
      .send(failPayload);
    expect(failRes.status).toBe(200);

    const afterFail = await client.subscriptions.getMySubscription();
    expect(afterFail.data.subscription?.status).toBe('PAST_DUE');
    expect(afterFail.data.subscription?.gracePeriodEndsAt).toBeDefined();

    // Out-of-order stale event (older timestamp trying to revert) is ignored
    const stalePayload = JSON.stringify({
      event: 'subscription.paused',
      created_at: nowSec - 60,
      payload: { subscription: { entity: { id: rzpSubId, status: 'paused' } } },
    });
    const staleRes = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(stalePayload))
      .set('X-Razorpay-Event-Id', 'evt_stale_003')
      .send(stalePayload);
    expect(staleRes.body.data.status).toBe('IGNORED_STALE');

    // Notifications recorded and deduplicated for user
    const notifCount = await NotificationModel.countDocuments({ recipientId: user.id });
    expect(notifCount).toBeGreaterThanOrEqual(2);

    // Retry failed payment guidance endpoint works
    const failedPayment = (await client.subscriptions.listMyPayments()).data.find(
      (p) => p.status === 'FAILED',
    );
    expect(failedPayment).toBeDefined();
    const retryRes = await client.subscriptions.retryPayment(failedPayment!.id);
    expect(retryRes.data.retryGuidance).toBeTruthy();

    // Cancel at cycle end preserves entitlement until entitlementExpiresAt
    const cancelRes = await client.subscriptions.cancelSubscription(subId, {
      cancelAtCycleEnd: true,
      reason: 'Switching business cycle',
      confirmCancellation: true,
    });
    expect(cancelRes.data.status).toBe('CANCEL_PENDING');
    expect(cancelRes.data.cancelAtCycleEnd).toBe(true);
    expect(cancelRes.data.hasActiveEntitlement).toBe(true);
  });

  it('4. Supports refund request -> Super Admin Razorpay refund processing, RBAC protection, entitlement overrides, and accurate financial analytics', async () => {
    const { client } = await registerUserClient('refunduser@vyonex.in');
    const adminClient = await createAdminClient();

    // Create & verify paid subscription
    const checkout = await client.subscriptions.createSubscription({
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'CARD_RECURRING',
      consentAccepted: true,
    });
    mockGateway.nextFetchSubStatus = 'active';
    mockGateway.nextPaymentMethod = 'card';
    await client.subscriptions.verifyCheckout(checkout.data.subscription.id, {
      razorpayPaymentId: 'pay_card_777',
      razorpaySignature: signCheckout('pay_card_777', checkout.data.razorpaySubscriptionId),
      paymentMethodCategory: 'CARD_RECURRING',
    });

    const pay = (await client.subscriptions.listMyPayments()).data[0];
    expect(pay).toBeDefined();

    // User submits refund request
    const refundReq = await client.subscriptions.requestRefund(
      pay.id,
      'Accidental duplicate charge review',
    );
    expect(refundReq.data.status).toBe('REQUESTED');

    // Ordinary user CANNOT call Super Admin refund or analytics endpoints
    await expect(
      client.admin.processAdminSubscriptionRefund(refundReq.data.id, 'APPROVE', 'Hack attempt'),
    ).rejects.toMatchObject({ status: 403 });

    // Super Admin approves refund -> triggers Razorpay refund without mutating original amountPaise
    const processed = await adminClient.admin.processAdminSubscriptionRefund(
      refundReq.data.id,
      'APPROVE',
      'Verified duplicate debit',
    );
    expect(processed.data.status).toBe('PROCESSED');
    expect(processed.data.providerRefundId).toBe('rfnd_test_1');

    const ledgerPay = await SubscriptionPaymentModel.findById(pay.id).lean();
    expect(ledgerPay?.amountPaise).toBe(14900);
    expect(ledgerPay?.refundedAmountPaise).toBe(14900);
    expect(ledgerPay?.status).toBe('REFUNDED');

    // Admin analytics report exact integer paise totals
    const analytics = await adminClient.admin.getSubscriptionAnalytics();
    expect(analytics.data.totalCollectedRevenuePaise).toBe(14900);
    expect(analytics.data.totalRefundedPaise).toBe(14900);
    expect(analytics.data.activeSubscribers).toBe(1);

    // Admin CSV export returns valid header & data
    const csvRes = await adminClient.admin.exportSubscriptionReport();
    expect(csvRes.data.csv).toContain(
      'InternalRef,UserId,SubscriptionId,ProviderPaymentId,AmountPaise',
    );
    expect(csvRes.data.csv).toContain('pay_card_777');
  });
});
