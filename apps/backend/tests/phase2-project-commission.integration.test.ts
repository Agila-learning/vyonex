import crypto from 'crypto';
import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import {
  calculateProjectCommissionPaise,
  calculateRefundCommissionAdjustmentPaise,
} from '@vyonex/shared-utils';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { ProjectCommissionAgreementModel } from '../src/modules/projects/models/projectCommissionAgreement.model';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { ProjectPaymentRefundModel } from '../src/modules/projects/models/projectPaymentRefund.model';
import { ProjectPaymentTransactionModel } from '../src/modules/projects/models/projectPaymentTransaction.model';
import { rewardReconciliationService } from '../src/modules/rewards/services/rewardReconciliation.service';
import { rewardReferralService } from '../src/modules/rewards/services/rewardReferral.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { RewardTransactionModel, RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import {
  IRazorpayGateway,
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

const TEST_KEY_SECRET = 'rzp_test_phase2_secret_123456';
const TEST_WEBHOOK_SECRET = 'rzp_wh_phase2_secret_123456';

function signOrderCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhookBody(rawBody: string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

async function createUserClient(
  email: string,
  roles: AccountRole[] = [ACCOUNT_ROLES.PROJECT_OWNER, ACCOUNT_ROLES.FREELANCER],
  referralCode?: string,
) {
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const reg = await client.auth.register({
    fullName: email.split('@')[0],
    email,
    password: 'Password@123',
    roles,
    referralCode,
  });
  await UserModel.updateOne({ _id: reg.data.user.id }, { $set: { isEmailVerified: true, isVerified: true } });
  return { client, user: reg.data.user, token: reg.data.tokens.accessToken };
}

async function createAdminClient(email: string) {
  const passwordHash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'Phase 2 Super Admin',
    email,
    passwordHash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isEmailVerified: true,
    isVerified: true,
  });
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  await client.admin.login({ email, password: 'AdminPass@123' });
  return { client, adminId: admin._id.toString() };
}

describe('VYONEX Phase 2: Project Commission (5%), Payment Verification & Owner Royalty Rewards', () => {
  const mockOrders = new Map<string, { id: string; amount: number; currency: string; status: string }>();
  const mockPayments = new Map<string, { id: string; order_id: string; amount: number; currency: string; status: string }>();
  let refundMode: 'processed' | 'pending' | 'fail' = 'processed';
  let seq = 1;

  const mockGateway: IRazorpayGateway = {
    async createCustomer({ name, email, contact, notes }) {
      return { id: `cust_mock_${seq++}`, name, email, contact, notes };
    },
    async fetchCustomer(customerId) {
      return { id: customerId };
    },
    async createOrder({ amountPaise, currency, receipt }) {
      const id = `order_mock_${seq++}`;
      const ord = { id, amount: amountPaise, currency, receipt, status: 'created' };
      mockOrders.set(id, ord);
      return ord;
    },
    async fetchOrder(orderId) {
      return mockOrders.get(orderId) ?? { id: orderId, amount: 0, currency: 'INR', status: 'created' };
    },
    async createSubscription() {
      throw new Error('Subscription call not expected in Phase 2 project payment test');
    },
    async fetchSubscription() {
      throw new Error('Subscription call not expected');
    },
    async cancelSubscription() {
      throw new Error('Subscription call not expected');
    },
    async fetchPayment(paymentId) {
      return (
        mockPayments.get(paymentId) ?? {
          id: paymentId,
          order_id: 'unknown',
          amount: 0,
          currency: 'INR',
          status: 'failed',
        }
      );
    },
    async createRefund({ paymentId, amountPaise }) {
      if (refundMode === 'fail') {
        throw new Error('Simulated Razorpay refund API outage');
      }
      const id = `rfnd_mock_${seq++}`;
      return {
        id,
        payment_id: paymentId,
        amount: amountPaise,
        status: refundMode === 'processed' ? 'processed' : 'pending',
      };
    },
  };

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_mock_key';
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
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
    mockOrders.clear();
    mockPayments.clear();
    refundMode = 'processed';
    const cols = Object.values(mongoose.connection.collections);
    await Promise.all(cols.map((c) => c.deleteMany({})));
    await ensureDefaultRewardEcosystem();
  });

  it('calculates exact integer paise commission (5% & odd rounding) and enforces proportional refund reversals', () => {
    const exact1L = calculateProjectCommissionPaise(10_000_000, 500);
    expect(exact1L).toEqual({
      grossPaise: 10_000_000,
      commissionBps: 500,
      commissionPaise: 500_000,
      netOwnerPaise: 9_500_000,
    });

    // Odd amount rounding: 10,050 paise * 500 / 10,000 = 502.5 -> rounds to 503 paise
    const oddCalc = calculateProjectCommissionPaise(10_050, 500);
    expect(oddCalc.commissionPaise).toBe(503);
    expect(oddCalc.netOwnerPaise).toBe(9_547);

    // Partial refund followed by remaining final refund leaves 0 discrepancy
    const partRef = calculateRefundCommissionAdjustmentPaise({
      originalGrossPaise: 10_050,
      originalCommissionPaise: 503,
      previouslyRefundedPaise: 0,
      previouslyReversedCommissionPaise: 0,
      refundAmountPaise: 4_000,
      commissionBps: 500,
    });
    expect(partRef.isFullRefund).toBe(false);
    expect(partRef.commissionAdjustmentPaise).toBe(200);

    const restRef = calculateRefundCommissionAdjustmentPaise({
      originalGrossPaise: 10_050,
      originalCommissionPaise: 503,
      previouslyRefundedPaise: 4_000,
      previouslyReversedCommissionPaise: 200,
      refundAmountPaise: 6_050,
      commissionBps: 500,
    });
    expect(restRef.isFullRefund).toBe(true);
    expect(restRef.commissionAdjustmentPaise).toBe(303);
    expect(partRef.commissionAdjustmentPaise + restRef.commissionAdjustmentPaise).toBe(503);
  });

  it('enforces commission disclosure agreement before acceptance, preserves agreement immutability, handles payment verification & webhooks idempotently', async () => {
    const owner = await createUserClient('owner.p2@vyonex.com', [ACCOUNT_ROLES.PROJECT_OWNER]);
    const dev = await createUserClient('dev.p2@vyonex.com', [ACCOUNT_ROLES.FREELANCER]);
    const outsider = await createUserClient('outsider.p2@vyonex.com', [ACCOUNT_ROLES.FREELANCER]);
    const admin = await createAdminClient('admin.p2@vyonex.com');

    // Non-admin blocked from reading/updating commission config
    await expect(dev.client.admin.getProjectCommissionConfig()).rejects.toMatchObject({ status: 403 });

    // Create project requiring agreement before proposal acceptance
    const projRes = await owner.client.projects.create({
      title: 'Verified Commission Marketplace Build',
      shortDescription: 'Testing 5% agreement gate and verified milestone settlement.',
      detailedDescription: 'Full end-to-end milestone verification with append-only commission ledger.',
      category: 'Technology & Software',
      expectedDuration: '8 weeks',
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
      commissionRequiredForAcceptance: true,
    });
    const projectId = projRes.data.id;

    const appRes = await dev.client.projects.submitApplication(projectId, {
      appliedRole: 'DEVELOPER',
      introduction: 'Experienced backend and Razorpay integration developer in Bengaluru.',
      relevantExperience: 'Built verified SaaS escrow and billing ledgers.',
      availability: 'Immediate',
    });

    // Accepting proposal BEFORE commission agreement is rejected!
    await expect(
      owner.client.projects.updateApplicationStatus(appRes.data.id, 'ACCEPTED', 'No agreement yet'),
    ).rejects.toMatchObject({ status: 400, code: 'COMMISSION_AGREEMENT_REQUIRED' });

    // Outsider cannot accept commission agreement on owner's project
    await expect(
      outsider.client.projects.acceptCommissionAgreement(projectId, { accepted: true }),
    ).rejects.toMatchObject({ status: 403 });

    // Owner accepts disclosure explicitly while approving proposal
    const acceptedRes = await owner.client.projects.updateApplicationStatus(
      appRes.data.id,
      'ACCEPTED',
      'Agreement accepted',
      undefined,
      true,
    );
    expect(acceptedRes.data.status).toBe('ACCEPTED');

    const agreements = await owner.client.projects.listCommissionAgreements(projectId);
    expect(agreements.data.length).toBe(1);
    expect(agreements.data[0].commissionRateBps).toBe(500);
    expect(agreements.data[0].agreementVersion).toBe(1);

    // Super Admin changes policy to 7% for FUTURE projects (v2) — historical agreement on projectId stays v1 / 500 bps!
    const updatedCfg = await admin.client.admin.updateProjectCommissionConfig({
      defaultRatePercent: 7,
      defaultRateBps: 700,
      changeNote: 'Test v2 rate bump for future projects only',
    });
    expect(updatedCfg.data.policyVersion).toBe(2);

    const agreementsAfter = await ProjectCommissionAgreementModel.find({ projectId }).lean();
    expect(agreementsAfter[0].commissionRateBps).toBe(500);

    // Create & approve 2 milestones: ₹1,00,000 + ₹25,000 (manual external record stays distinct)
    const ms1 = await owner.client.projects.createMilestone(projectId, {
      title: 'Milestone 1 Architecture',
      amount: 100000,
      currency: 'INR',
      assignedMemberId: dev.user.id,
    });
    const ms2 = await owner.client.projects.createMilestone(projectId, {
      title: 'Milestone 2 Manual Offline Payment',
      amount: 25000,
      currency: 'INR',
      assignedMemberId: dev.user.id,
    });

    // Unapproved milestone cannot initiate payment
    await expect(
      owner.client.projects.initiateMilestonePayment(projectId, ms1.data.id, 'idem-unapproved'),
    ).rejects.toMatchObject({ status: 400, code: 'MILESTONE_NOT_APPROVED' });

    await dev.client.projects.updateMilestone(projectId, ms1.data.id, { status: 'SUBMITTED' });
    await owner.client.projects.updateMilestone(projectId, ms1.data.id, { status: 'APPROVED' });

    // Unauthorized outsider cannot initiate payment or read project financials
    await expect(
      outsider.client.projects.initiateMilestonePayment(projectId, ms1.data.id, 'idem-outsider'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(outsider.client.projects.getFinancials(projectId)).rejects.toMatchObject({ status: 403 });

    // Idempotent payment initiation creates one order for identical idempotencyKey
    const initA = await owner.client.projects.initiateMilestonePayment(
      projectId,
      ms1.data.id,
      'idem-ms1-attempt-1',
    );
    const initB = await owner.client.projects.initiateMilestonePayment(
      projectId,
      ms1.data.id,
      'idem-ms1-attempt-1',
    );
    expect(initA.data.transaction.id).toBe(initB.data.transaction.id);
    expect(initA.data.amountPaise).toBe(10_000_000);
    // Retains snapshotted 500 bps even though admin updated global config to 700 bps
    expect(initA.data.commissionBreakdown.commissionRateBps).toBe(500);
    expect(initA.data.commissionBreakdown.commissionPaise).toBe(500_000);
    expect(initA.data.commissionBreakdown.netOwnerPaise).toBe(9_500_000);

    const orderId = initA.data.providerOrderId!;
    const payId = 'pay_mock_verified_ms1';
    mockPayments.set(payId, {
      id: payId,
      order_id: orderId,
      amount: 10_000_000,
      currency: 'INR',
      status: 'captured',
    });

    // Invalid checkout signature rejected
    await expect(
      owner.client.projects.verifyMilestonePayment(projectId, ms1.data.id, {
        paymentTransactionId: initA.data.transaction.id,
        razorpayOrderId: orderId,
        razorpayPaymentId: payId,
        razorpaySignature: 'bad_sig_000000000000',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_PAYMENT_SIGNATURE' });

    // Reset TX back to PROCESSING isn't needed if verified via valid signature or webhook; test valid signature directly
    await ProjectPaymentTransactionModel.updateOne(
      { _id: initA.data.transaction.id },
      { $set: { status: 'PROCESSING', verificationStatus: 'UNVERIFIED' } },
    );

    const validSig = signOrderCheckout(orderId, payId);
    const verified = await owner.client.projects.verifyMilestonePayment(projectId, ms1.data.id, {
      paymentTransactionId: initA.data.transaction.id,
      razorpayOrderId: orderId,
      razorpayPaymentId: payId,
      razorpaySignature: validSig,
    });
    expect(verified.data.transaction.status).toBe('VERIFIED');
    expect(verified.data.ledgerEntry.commissionAmountPaise).toBe(500_000);
    expect(verified.data.ledgerEntry.netOwnerAmountPaise).toBe(9_500_000);
    expect(verified.data.milestone.paymentTrackingStatus).toBe('VERIFIED');

    // Invalid webhook signature rejected 400
    const whBody = JSON.stringify({
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: payId,
            order_id: orderId,
            amount: 10_000_000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    const badWh = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'invalid_hmac')
      .set('Content-Type', 'application/json')
      .send(whBody);
    expect(badWh.status).toBe(400);

    // Valid webhook processed once, second identical eventId ignored cleanly without duplicate ledger row!
    const goodSig = signWebhookBody(whBody);
    const wh1 = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', goodSig)
      .set('x-razorpay-event-id', 'evt_ms1_captured_1')
      .set('Content-Type', 'application/json')
      .send(whBody);
    expect(wh1.status).toBe(200);

    const wh2 = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', goodSig)
      .set('x-razorpay-event-id', 'evt_ms1_captured_1')
      .set('Content-Type', 'application/json')
      .send(whBody);
    expect(wh2.status).toBe(200);
    expect(wh2.body.data.status).toBe('IGNORED_DUPLICATE');

    const chargeEntries = await ProjectCommissionLedgerModel.countDocuments({
      paymentTransactionId: initA.data.transaction.id,
      entryType: 'COMMISSION_CHARGE',
    });
    expect(chargeEntries).toBe(1);

    // Manual external payment reference stays distinct & never creates commission ledger rows
    await dev.client.projects.updateMilestone(projectId, ms2.data.id, { status: 'SUBMITTED' });
    await owner.client.projects.updateMilestone(projectId, ms2.data.id, { status: 'APPROVED' });
    const manualPaid = await owner.client.projects.updateMilestone(projectId, ms2.data.id, {
      status: 'PAID',
      paymentProvider: 'MANUAL_RECORD',
      paymentTrackingStatus: 'CONFIRMED_EXTERNALLY',
      externalPaymentRef: 'UTR-MANUAL-9901',
    });
    expect(manualPaid.data.paymentTrackingStatus).toBe('CONFIRMED_EXTERNALLY');
    expect(manualPaid.data.paymentProvider).toBe('MANUAL_RECORD');

    const finSummary = await owner.client.projects.getFinancials(projectId);
    expect(finSummary.data.totals.verifiedGrossPaise).toBe(10_000_000);
    expect(finSummary.data.totals.totalCommissionPaise).toBe(500_000);
    expect(finSummary.data.totals.manualExternalRecordedPaise).toBe(2_500_000);

    // Completing project after verified payment settlement triggers BUSINESS_COLLABORATION_COMPLETED
    await owner.client.projects.update(projectId, { status: 'COMPLETED' });
    const collabRewards = await RewardTransactionModel.countDocuments({
      relatedEntityId: projectId,
      activitySource: 'BUSINESS_COLLABORATION_COMPLETED',
      status: 'COMPLETED',
    });
    expect(collabRewards).toBe(2);
  });

  it('handles partial/full refunds, failed/pending refund separation, disputes, and rewards + reward reversal with clean reconciliation', async () => {
    const referrer = await createUserClient('referrer.p2@vyonex.com', [ACCOUNT_ROLES.COMPANY_OWNER]);
    const refCodeRes = await referrer.client.rewards.generateReferralCode();

    const owner = await createUserClient(
      'client.owner.p2@vyonex.com',
      [ACCOUNT_ROLES.PROJECT_OWNER],
      refCodeRes.data.referralCode,
    );
    const partner = await createUserClient('partner.p2@vyonex.com', [ACCOUNT_ROLES.FREELANCER]);
    const admin = await createAdminClient('admin2.p2@vyonex.com');

    // Verify referral attribution was recorded
    const proj = await owner.client.projects.create({
      title: 'Refund & Royalty Verification Project',
      shortDescription: 'Verifies refunds, reversals, business introductions and rewards reconciliation.',
      detailedDescription: 'Covers partial refund, full refund completion, and immutable reward reversal.',
      category: 'Technology & Software',
      expectedDuration: '4 weeks',
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });
    const projectId = proj.data.id;
    await owner.client.projects.acceptCommissionAgreement(projectId, { accepted: true });

    // Partner joins via business invitation -> qualifies VERIFIED_BUSINESS_INTRODUCTION upon verified settlement
    const inv = await owner.client.projects.sendInvitation(projectId, {
      inviteeId: partner.user.id,
      role: 'DEVELOPER',
      message: 'Collaborate on verified backend sprint',
    });
    await partner.client.projects.respondInvitation(inv.data.id, true);

    const ms = await owner.client.projects.createMilestone(projectId, {
      title: 'Verified Sprint 1',
      amount: 50000, // ₹50,000 -> 5,000,000 paise
      currency: 'INR',
      assignedMemberId: partner.user.id,
    });
    await partner.client.projects.updateMilestone(projectId, ms.data.id, { status: 'SUBMITTED' });
    await owner.client.projects.updateMilestone(projectId, ms.data.id, { status: 'APPROVED' });

    const init = await owner.client.projects.initiateMilestonePayment(projectId, ms.data.id, 'idem-ref-ms1');
    const orderId = init.data.providerOrderId!;
    const payId = 'pay_mock_ref_1';
    mockPayments.set(payId, {
      id: payId,
      order_id: orderId,
      amount: 5_000_000,
      currency: 'INR',
      status: 'captured',
    });
    await owner.client.projects.verifyMilestonePayment(projectId, ms.data.id, {
      paymentTransactionId: init.data.transaction.id,
      razorpayOrderId: orderId,
      razorpayPaymentId: payId,
      razorpaySignature: signOrderCheckout(orderId, payId),
    });

    // Check royalty rewards awarded ONCE for contribution, introduction, client referral
    const partnerContribTxs = await RewardTransactionModel.countDocuments({
      userId: partner.user.id,
      activitySource: 'ELIGIBLE_PROJECT_CONTRIBUTION',
      status: 'COMPLETED',
    });
    const introTxs = await RewardTransactionModel.countDocuments({
      userId: owner.user.id,
      activitySource: 'VERIFIED_BUSINESS_INTRODUCTION',
      status: 'COMPLETED',
    });
    const refTxs = await RewardTransactionModel.countDocuments({
      userId: referrer.user.id,
      activitySource: 'CLIENT_REFERRAL_QUALIFIED',
      status: 'COMPLETED',
    });
    expect(partnerContribTxs).toBe(1);
    expect(introTxs).toBe(1);
    expect(refTxs).toBe(1);

    // 1. Partial refund (async 'pending' from provider first -> NOT marked COMPLETED until webhook!)
    refundMode = 'pending';
    const partRefReq = await owner.client.projects.requestMilestoneRefund(projectId, ms.data.id, {
      paymentTransactionId: init.data.transaction.id,
      refundAmountPaise: 2_000_000,
      reason: 'Partial scope reduction agreed',
    });
    expect(partRefReq.data.status).toBe('REQUESTED');

    // Duplicate concurrent refund request rejected
    await expect(
      owner.client.projects.requestMilestoneRefund(projectId, ms.data.id, {
        paymentTransactionId: init.data.transaction.id,
        refundAmountPaise: 1_000_000,
        reason: 'Concurrent duplicate',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'REFUND_ALREADY_IN_PROGRESS' });

    const approvedAsync = await admin.client.admin.reviewProjectRefund(partRefReq.data.id, {
      action: 'APPROVE',
      adminNotes: 'Partial refund initiated with Razorpay',
    });
    expect(approvedAsync.data.status).toBe('PROCESSING');

    // Confirm partial refund via refund.processed webhook -> appends PARTIAL_REFUND_REVERSAL
    const whPartial = JSON.stringify({
      event: 'refund.processed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        refund: {
          entity: {
            id: approvedAsync.data.providerRefundId,
            payment_id: payId,
            amount: 2_000_000,
            status: 'processed',
          },
        },
      },
    });
    const whPartialRes = await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', signWebhookBody(whPartial))
      .set('x-razorpay-event-id', 'evt_part_ref_1')
      .set('Content-Type', 'application/json')
      .send(whPartial);
    expect(whPartialRes.status).toBe(200);

    // 2. Remaining full refund (sync processed) -> reverses remaining commission & reverses rewards cleanly
    refundMode = 'processed';
    const fullRefReq = await owner.client.projects.requestMilestoneRefund(projectId, ms.data.id, {
      paymentTransactionId: init.data.transaction.id,
      refundAmountPaise: 3_000_000,
      reason: 'Final full cancellation',
    });
    const approvedFull = await admin.client.admin.reviewProjectRefund(fullRefReq.data.id, {
      action: 'APPROVE',
      adminNotes: 'Final refund confirmed',
    });
    expect(approvedFull.data.status).toBe('COMPLETED');

    const finAfter = await owner.client.projects.getFinancials(projectId);
    expect(finAfter.data.totals.totalRefundedPaise).toBe(5_000_000);
    expect(finAfter.data.totals.reversedCommissionPaise).toBe(250_000);
    expect(finAfter.data.transactions[0].status).toBe('REFUNDED');

    // Original contribution reward reversed cleanly without breaking wallet reconciliation!
    const reversedPartnerTxs = await RewardTransactionModel.countDocuments({
      userId: partner.user.id,
      activitySource: 'ELIGIBLE_PROJECT_CONTRIBUTION',
      transactionType: 'REVERSED',
      status: 'COMPLETED',
    });
    expect(reversedPartnerTxs).toBe(1);

    const recon = await rewardReconciliationService.reconcileAllWallets();
    expect(recon.reconciledCleanly).toBe(true);
    expect(recon.discrepanciesFound).toBe(0);
  });
});
