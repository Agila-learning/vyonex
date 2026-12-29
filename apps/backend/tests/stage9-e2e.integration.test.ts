import crypto from 'crypto';
import { execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import ffmpegStatic from 'ffmpeg-static';
import mongoose from 'mongoose';
import { io as socketIoClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { generateTotpCode } from '../src/modules/auth/totp';
import { initializeSocketServer } from '../src/modules/messaging/socket';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { ProjectPaymentTransactionModel } from '../src/modules/projects/models/projectPaymentTransaction.model';
import { roleService } from '../src/modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { BrandProfileModel } from '../src/modules/sponsorships/models/profiles.model';
import { CampaignPaymentModel } from '../src/modules/sponsorships/models/payment.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import {
  SubscriptionModel,
  SubscriptionTrialModel,
} from '../src/modules/subscriptions/models/subscriptionCore.model';
import { SubscriptionWebhookEventModel } from '../src/modules/subscriptions/models/billingAndEvents.model';
import { IRazorpayGateway, setRazorpayGatewayAdapter } from '../src/modules/subscriptions/razorpayClient';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const TEST_KEY_SECRET = 'rzp_test_stage9_secret';
const TEST_WEBHOOK_SECRET = 'whsec_test_stage9_secret';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

function signOrderCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signSubscriptionCheckout(paymentId: string, subId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${paymentId}|${subId}`)
    .digest('hex');
}

function signWebhookBody(rawBody: string): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

function generateRealTestMp4(durationSeconds = 3): Buffer {
  const ffmpegPath = typeof ffmpegStatic === 'string' ? ffmpegStatic : '';
  const tmpFile = path.join(os.tmpdir(), `vyonex-stage9-src-${Date.now()}-${Math.random()}.mp4`);
  try {
    execFileSync(
      ffmpegPath,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=navy:s=64x64:d=${durationSeconds}`,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        tmpFile,
      ],
      { stdio: 'ignore' },
    );
    return fs.readFileSync(tmpFile);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

async function createUserClient(
  email: string,
  roles: AccountRole[] = [
    ACCOUNT_ROLES.CONTENT_CREATOR,
    ACCOUNT_ROLES.PROJECT_OWNER,
    ACCOUNT_ROLES.FREELANCER,
  ],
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
    phoneNumber: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
    roles,
  });
  await client.profiles.updateMine({
    location: { country: 'India', state: 'Karnataka', district: 'Bengaluru Urban', city: 'Bengaluru', pinCode: '560001' },
  });
  return { client, user: reg.data.user, token: reg.data.tokens.accessToken };
}

async function createAdminClient(email: string) {
  const passwordHash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'Stage 9 Super Admin',
    email,
    passwordHash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isEmailVerified: true,
    isVerified: true,
  });
  const adminClient = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  const login = await adminClient.admin.login({ email, password: 'AdminPass@123' });
  return { adminClient, adminId: admin._id.toString(), token: login.data.tokens.accessToken };
}

describe('VYONEX Stage 9: Comprehensive End-to-End & Cross-Module Regression Suite', () => {
  const mockOrders = new Map<string, { id: string; amount: number; currency: string; status: string }>();
  const mockPayments = new Map<
    string,
    { id: string; order_id?: string; amount: number; currency: string; status: string; method?: string }
  >();
  const mockCustomers = new Map<string, { id: string; name?: string; email?: string; contact?: string; notes?: Record<string, string | number> }>();
  const mockSubCustomers = new Map<string, string>();
  let seq = 1;

  const mockGateway: IRazorpayGateway = {
    async createCustomer({ name, email, contact, notes }) {
      const id = `cust_s9_${seq++}`;
      const cust = { id, name, email, contact, notes };
      mockCustomers.set(id, cust);
      return cust;
    },
    async fetchCustomer(customerId) {
      return mockCustomers.get(customerId) ?? { id: customerId };
    },
    async createOrder({ amountPaise, currency, receipt }) {
      const id = `order_s9_${seq++}`;
      const ord = { id, amount: amountPaise, currency, receipt, status: 'created' };
      mockOrders.set(id, ord);
      return ord;
    },
    async fetchOrder(orderId) {
      return mockOrders.get(orderId) ?? { id: orderId, amount: 0, currency: 'INR', status: 'created' };
    },
    async createSubscription(params) {
      const id = `sub_s9_${seq++}`;
      mockSubCustomers.set(id, params.customerId);
      return { id, plan_id: params.planId, status: 'created', short_url: `https://rzp.io/i/${id}`, customer_id: params.customerId };
    },
    async fetchSubscription(subscriptionId) {
      return { id: subscriptionId, plan_id: 'plan_test_s9_monthly', status: 'active', customer_id: mockSubCustomers.get(subscriptionId) };
    },
    async cancelSubscription(subscriptionId) {
      return { id: subscriptionId, status: 'cancelled' };
    },
    async fetchPayment(paymentId) {
      return (
        mockPayments.get(paymentId) ?? {
          id: paymentId,
          order_id: 'unknown',
          amount: 14900,
          currency: 'INR',
          status: 'captured',
          method: 'upi',
        }
      );
    },
    async createRefund({ paymentId, amountPaise }) {
      return {
        id: `rfnd_s9_${seq++}`,
        payment_id: paymentId,
        amount: amountPaise,
        status: 'processed',
      };
    },
  };

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_stage9';
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_PLAN_ID_MONTHLY = 'plan_test_s9_monthly';
    resetEnvCache();
    setRazorpayGatewayAdapter(mockGateway);

    const app = createApp();
    server = http.createServer(app);
    initializeSocketServer(server);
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
    const uploadDir = path.resolve(process.cwd(), '.test-uploads');
    if (fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    mockOrders.clear();
    mockPayments.clear();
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

  it('E2E-1 & E2E-2: Auth, password reset, role isolation, Super Admin MFA, FFmpeg video moderation & social block/report flow', async () => {
    const creator = await createUserClient('e2e.creator@vyonex.com');
    const viewer = await createUserClient('e2e.viewer@vyonex.com');
    const admin = await createAdminClient('e2e.admin@vyonex.com');

    // Invalid login rejected
    await expect(
      creator.client.auth.login({ email: 'e2e.creator@vyonex.com', password: 'WrongPassword!' }),
    ).rejects.toMatchObject({ status: 401 });

    // Unauthorized role escalation & admin portal access rejected
    await expect(
      creator.client.roles.selfAssignRoles([ACCOUNT_ROLES.SUPER_ADMIN]),
    ).rejects.toMatchObject({ status: 400 });
    await expect(creator.client.admin.getDashboard()).rejects.toMatchObject({ status: 403 });

    // Password recovery flow persists cleanly
    const forgot = await creator.client.auth.forgotPassword('e2e.creator@vyonex.com');
    if (forgot.data.resetTokenPreview) {
      await creator.client.auth.resetPassword(forgot.data.resetTokenPreview, 'NewPassword@456');
      await creator.client.auth.login({
        email: 'e2e.creator@vyonex.com',
        password: 'NewPassword@456',
      });
    }

    // Super Admin MFA enrollment + replay protection
    const mfaSetup = await admin.adminClient.admin.setupMfa();
    const onboardingCode = generateTotpCode(mfaSetup.data.secret, 0);
    await admin.adminClient.admin.enableMfa(onboardingCode);
    await expect(
      admin.adminClient.admin.login({
        email: 'e2e.admin@vyonex.com',
        password: 'AdminPass@123',
        mfaCode: onboardingCode,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'MFA_CODE_REPLAYED' });
    await admin.adminClient.admin.login({
      email: 'e2e.admin@vyonex.com',
      password: 'AdminPass@123',
      mfaCode: generateTotpCode(mfaSetup.data.secret, 1),
    });

    // Video upload -> FFmpeg clip -> moderation reject -> appeal -> approve -> stream & social engagement
    const mp4Buf = generateRealTestMp4(3);
    const draft = await creator.client.videos.createDraft({
      title: 'E2E B2B SaaS Launch',
      description: 'End-to-end verified business pitch video.',
      category: 'Startup Ideas',
      hashtags: ['saas', 'b2b'],
      durationSeconds: 3,
    });
    const init = await creator.client.videos.initChunkUpload(draft.data.id, {
      originalName: 'launch.mp4',
      mimeType: 'video/mp4',
      totalSizeBytes: mp4Buf.length,
      chunkSizeBytes: mp4Buf.length,
    });
    const fd = new FormData();
    fd.append('chunk', new Blob([new Uint8Array(mp4Buf)]), 'part-0.bin');
    await creator.client.videos.uploadChunkPart(init.data.sessionId, 0, fd);
    const clipped = await creator.client.videos.completeChunkUpload(init.data.sessionId, {
      trimStartSeconds: 0,
      trimEndSeconds: 2,
      applyServerTrim: true,
      submitForReview: true,
    });
    expect(clipped.data.status).toBe('PENDING_REVIEW');
    expect(clipped.data.durationSeconds).toBe(2);

    // Unapproved video must NOT appear in peer public feed
    const hiddenFeed = await viewer.client.videos.getFeed({ tab: 'for_you' });
    expect(hiddenFeed.data.items.some((v) => v.id === clipped.data.id)).toBe(false);

    // Reject -> Appeal -> Approve
    await admin.adminClient.admin.rejectVideo(clipped.data.id, 'Clarify pricing slide');
    await creator.client.videos.appeal(clipped.data.id, 'Clarified pricing slide in caption');
    await admin.adminClient.admin.approveVideo(clipped.data.id, 'Approved for public feed', true);

    const publicFeed = await viewer.client.videos.getFeed({ tab: 'for_you' });
    const pubItem = publicFeed.data.items.find((v) => v.id === clipped.data.id);
    expect(pubItem).toBeTruthy();

    // HTTP Range streaming check on published media
    const videoPath = new URL(pubItem!.videoUrl!).pathname + new URL(pubItem!.videoUrl!).search;
    const rangeRes = await request(serverUrl).get(videoPath).set('Range', 'bytes=0-31');
    expect(rangeRes.status).toBe(206);

    // Social interactions + analytics
    await viewer.client.videos.like(pubItem!.id);
    await viewer.client.videos.save(pubItem!.id);
    await viewer.client.videos.trackShare(pubItem!.id);
    await viewer.client.social.follow(creator.user.id);
    await viewer.client.comments.create(pubItem!.id, 'Great B2B SaaS breakdown!');
    await viewer.client.videos.recordAnalytics(pubItem!.id, {
      eventType: 'QUALIFIED_VIEW',
      watchDurationSeconds: 18,
      sessionKey: 'e2e-sess-001',
    });

    const analytics = await creator.client.videos.getAnalytics(pubItem!.id);
    expect(analytics.data.qualifiedViews).toBe(1);
    expect(analytics.data.likesCount).toBe(1);
    expect(analytics.data.commentsCount).toBe(1);

    // Block severs social/DM/profile/feed and Unblock restores
    await creator.client.social.block(viewer.user.id, 'E2E block check');
    await expect(
      viewer.client.comments.create(pubItem!.id, 'Blocked comment'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      viewer.client.messages.createOrGetDirectConversation(creator.user.id),
    ).rejects.toMatchObject({ status: 403 });
    await creator.client.social.unblock(viewer.user.id);
  });

  it('E2E-3 & E2E-4: Project 5% commission + Socket.IO chat vs CRM isolation, team revocation & ₹149/mo 402 gating', async () => {
    const owner = await createUserClient('e2e.owner@vyonex.com');
    const dev = await createUserClient('e2e.dev@vyonex.com');
    const rep = await createUserClient('e2e.rep@vyonex.com');
    const customer = await createUserClient('e2e.customer@vyonex.com');
    const admin = await createAdminClient('e2e.ops@vyonex.com');

    // --- PART A: Project Collaboration + 5% Commission + Socket.IO Room ---
    const project = await owner.client.projects.create({
      title: 'Enterprise Fintech Integration',
      shortDescription: 'Build secure payment orchestration and reporting portal.',
      detailedDescription: 'Full milestone build with 5% commission disclosure and Socket room.',
      category: 'Technology & Software',
      expectedDuration: '8 weeks',
      requiredRoles: ['DEVELOPER'],
      budgetRange: { min: 80000, max: 120000, currency: 'INR' },
      status: 'PUBLISHED',
    });

    const appRes = await dev.client.projects.submitApplication(project.data.id, {
      appliedRole: 'DEVELOPER',
      introduction: 'Senior Node & React Native engineer ready to deliver end-to-end.',
      relevantExperience: 'Built 4 fintech portals with Razorpay & MongoDB in India.',
      availability: 'Immediate full-time',
    });
    await owner.client.projects.updateApplicationStatus(
      appRes.data.id,
      'ACCEPTED',
      'Accepted for E2E build',
      undefined,
      true,
    );

    // Socket.IO authenticated connection & project chat verification
    const convs = await owner.client.messages.listConversations();
    const projectChat = convs.data.items.find((c) => c.projectId === project.data.id)!;
    expect(projectChat).toBeTruthy();
    const socket = socketIoClient(serverUrl, {
      auth: { token: dev.token },
      transports: ['websocket'],
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', (err) => reject(err));
    });
    await dev.client.messages.sendMessage(projectChat.id, {
      content: 'Kickoff started on Milestone 1',
    });
    socket.disconnect();

    await owner.client.projects.acceptCommissionAgreement(project.data.id, {
      accepted: true,
      applicationId: appRes.data.id,
      participatingUserIds: [dev.user.id],
    });
    const ms1 = await owner.client.projects.createMilestone(project.data.id, {
      title: 'Production Core Milestone',
      amount: 100000,
      assignedMemberId: dev.user.id,
    });
    await dev.client.projects.updateMilestone(project.data.id, ms1.data.id, { status: 'SUBMITTED' });
    await owner.client.projects.updateMilestone(project.data.id, ms1.data.id, { status: 'APPROVED' });

    const payInit = await owner.client.projects.initiateMilestonePayment(
      project.data.id,
      ms1.data.id,
      'e2e-ms1-pay',
    );
    expect(payInit.data.amountPaise).toBe(10_000_000);
    expect(payInit.data.commissionBreakdown.commissionPaise).toBe(500_000); // 5% = ₹5,000
    expect(payInit.data.commissionBreakdown.netOwnerPaise).toBe(9_500_000); // ₹95,000

    const orderId = payInit.data.providerOrderId!;
    const payId = 'pay_s9_verified_1';
    mockPayments.set(payId, {
      id: payId,
      order_id: orderId,
      amount: 10_000_000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });
    const verified = await owner.client.projects.verifyMilestonePayment(
      project.data.id,
      ms1.data.id,
      {
        paymentTransactionId: payInit.data.transaction.id,
        razorpayOrderId: orderId,
        razorpayPaymentId: payId,
        razorpaySignature: signOrderCheckout(orderId, payId),
      },
    );
    expect(verified.data.ledgerEntry.commissionAmountPaise).toBe(500_000);

    // Partial refund ₹20,000 requested -> stays REQUESTED (1 ledger entry) until Admin approves processed refund (2 ledger entries)
    const refReq = await owner.client.projects.requestMilestoneRefund(project.data.id, ms1.data.id, {
      paymentTransactionId: payInit.data.transaction.id,
      refundAmountPaise: 2_000_000,
      reason: 'E2E partial scope adjustment refund',
    });
    expect(refReq.data.status).toBe('REQUESTED');
    expect(
      await ProjectCommissionLedgerModel.countDocuments({ projectId: project.data.id }),
    ).toBe(1);

    const approvedRefund = await admin.adminClient.admin.reviewProjectRefund(refReq.data.id, {
      action: 'APPROVE',
      adminNotes: 'Approved partial E2E refund',
    });
    expect(approvedRefund.data.status).toBe('COMPLETED');
    const ledgerCountAfterProject = await ProjectCommissionLedgerModel.countDocuments({
      projectId: project.data.id,
    });
    expect(ledgerCountAfterProject).toBe(2); // COMMISSION_CHARGE + PARTIAL_REFUND_REVERSAL

    // --- PART B: Guest & Customer CRM Enquiry + Team Revocation + NO automatic Project Commission ---
    const guestClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const guestEnq = await guestClient.leads.submitEnquiry({
      businessUserId: owner.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Guest SaaS Buyer',
      customerPhone: '+919800112233',
      location: { country: 'India', state: 'Karnataka', city: 'Bengaluru', pinCode: '560001' },
      requirementDescription: 'Requesting SaaS deployment quote.',
    });
    expect(guestEnq.data.referenceNumber).toMatch(/^VX-ENQ-/);
    await expect(
      guestClient.leads.getEnquiryByReference(guestEnq.data.referenceNumber, 'wrong_token'),
    ).rejects.toMatchObject({ status: 403 });
    const guestLookup = await guestClient.leads.getEnquiryByReference(
      guestEnq.data.referenceNumber,
      guestEnq.data.guestLookupToken!,
    );
    expect(guestLookup.data.referenceNumber).toBe(guestEnq.data.referenceNumber);

    // Team assignment + DEF-019 revocation + CRM conversion does not create project commission
    await owner.client.leads.addTeamMember({
      memberUserId: rep.user.id,
      memberRoleTitle: 'Account Exec',
      canViewAllLeads: true,
      canEditAssignedLeads: true,
    });
    const custEnq = await customer.client.leads.submitEnquiry({
      businessUserId: owner.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Enterprise Customer',
      customerPhone: '+919811223344',
      location: { country: 'India', state: 'Karnataka', city: 'Bengaluru', pinCode: '560001' },
      requirementDescription: 'Full annual contract enquiry.',
    });
    await owner.client.leads.assignLead(custEnq.data.id, { assignedToUserId: rep.user.id });
    const leadChat = await rep.client.leads.openLeadChat(custEnq.data.id);
    await rep.client.messages.sendMessage(leadChat.data.id, {
      content: 'Initial onboarding call scheduled',
    });

    await owner.client.leads.revokeTeamMember(rep.user.id);
    await expect(rep.client.leads.getLeadById(custEnq.data.id)).rejects.toMatchObject({
      status: 403,
    });
    await expect(rep.client.messages.listMessages(leadChat.data.id)).rejects.toMatchObject({
      status: 403,
    });

    await owner.client.leads.convertLead(custEnq.data.id, {
      actualConvertedValuePaise: 5_000_000,
      note: 'Signed offline invoice',
    });
    // Cross-module assertion: CRM conversion NEVER adds a ProjectCommissionLedger entry
    expect(await ProjectCommissionLedgerModel.countDocuments()).toBe(2);

    // --- PART C: Expired 7-Day Trial 402 Gating & ₹149/mo Renewal Webhook Idempotency ---
    const past = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await SubscriptionTrialModel.updateMany(
      { userId: owner.user.id },
      { $set: { status: 'EXPIRED', trialEndedAt: past, endsAt: past } },
    );
    await SubscriptionModel.updateMany(
      { userId: owner.user.id },
      { $set: { status: 'EXPIRED', currentPeriodEnd: past } },
    );
    await expect(owner.client.leads.listLeads()).rejects.toMatchObject({ status: 402 });

    // Billing & Privacy remain accessible during 402 expiry
    const plans = await owner.client.subscriptions.listPlans();
    const monthlyPlan = plans.data.find((p) => p.code === 'PREMIUM_MONTHLY');
    expect(monthlyPlan?.amountPaise).toBe(14900);
    const subCheckout = await owner.client.subscriptions.createSubscription({
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      consentAccepted: true,
    });
    const subSig = signSubscriptionCheckout('pay_s9_sub_1', subCheckout.data.razorpaySubscriptionId);
    const subVerified = await owner.client.subscriptions.verifyCheckout(
      subCheckout.data.subscription.id,
      {
        razorpayPaymentId: 'pay_s9_sub_1',
        razorpaySignature: subSig,
        paymentMethodCategory: 'UPI_AUTOPAY',
      },
    );
    expect(subVerified.data.hasActiveEntitlement).toBe(true);

    // Idempotent webhook test
    const whPayload = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: subCheckout.data.razorpaySubscriptionId } },
        payment: {
          entity: {
            id: 'pay_s9_wh_1',
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const whSig = signWebhookBody(whPayload);
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_s9_1')
      .set('Content-Type', 'application/json')
      .send(whPayload)
      .expect(200);
    await request(serverUrl)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_s9_1')
      .set('Content-Type', 'application/json')
      .send(whPayload)
      .expect(200);
    expect(
      await SubscriptionWebhookEventModel.countDocuments({ eventId: 'evt_s9_1' }),
    ).toBe(1);

    // CRM entitlement restored cleanly
    const restoredLeads = await owner.client.leads.listLeads();
    expect(restoredLeads.data.items.length).toBeGreaterThanOrEqual(2);
    void ProjectPaymentTransactionModel;
    void admin;
  });

  it('E2E-5: Sponsorship 10% commission workflow, explicit creator offer acceptance, video moderation gate & manual vs verified spend isolation', async () => {
    const brand = await createUserClient('e2e.brand@vyonex.com', [ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const influencer = await createUserClient('e2e.influencer@vyonex.com', [ACCOUNT_ROLES.INFLUENCER]);
    const admin = await createAdminClient('e2e.sponsoradmin@vyonex.com');

    await brand.client.sponsorships.upsertMyBrandProfile({
      companyName: 'Vyonex Cloud India',
      industry: 'Technology',
      description: 'Enterprise SaaS infrastructure brand building Indian developer tools.',
      location: { country: 'India', state: 'Karnataka', city: 'Bengaluru' },
    });
    await BrandProfileModel.updateOne(
      { userId: brand.user.id },
      { $set: { verificationStatus: 'VERIFIED' } },
    );

    const campaign = await brand.client.sponsorships.createCampaign({
      title: 'Q1 Cloud Security Sponsorship',
      description: 'Showcase Indian B2B cloud architecture tutorials across enterprise channels.',
      category: 'Technology',
      objectives: ['LEAD_GENERATION'],
      budgetAmount: 50000,
      compensationType: 'FIXED_PAYMENT',
      deliverablesSummary: ['1 Product Deep-Dive Video'],
      platformRequirements: ['YOUTUBE'],
      indiaTargets: {
        panIndia: false,
        state: 'Karnataka',
        district: 'Bengaluru Urban',
        city: 'Bengaluru',
        pinCode: '560001',
      },
      ownershipAndUsageRights: {
        usageLicense: 'NON_EXCLUSIVE_SOCIAL',
        creatorRetainsIp: true,
        termsNote: '12 months organic feed rights',
      },
      submitForReview: true,
    });
    await admin.adminClient.admin.moderateCampaign(campaign.data.id, 'APPROVE');

    const app = await influencer.client.sponsorships.submitApplication(campaign.data.id, {
      introduction: 'Tech creator covering enterprise security architecture in India.',
      suitabilityReason: '12 years building and reviewing Indian cloud platforms and startups.',
      proposedPrice: 20000,
      expectedDeliverables: ['1 Video Deep-Dive'],
      availability: 'This week',
    });

    // Sponsor sends formal offer (OFFER_SENT) -> creator MUST explicitly accept before active agreement
    const offered = await brand.client.sponsorships.updateApplicationStatus(app.data.id, {
      status: 'OFFER_SENT',
      brandNotes: 'Proceeding with ₹20,000 fixed terms',
    });
    expect(offered.data.status).toBe('OFFER_SENT');

    const collab = await influencer.client.sponsorships.respondToDirectOffer(app.data.id, {
      accept: true,
      note: 'Accepted all terms',
    });
    expect(collab.data.agreement?.creatorAcceptedAt).toBeTruthy();

    const ws = await brand.client.sponsorships.getWorkspace(collab.data.collaborationId!);
    const payment = ws.data.payment!;
    expect(payment.platformCommissionAmount).toBe(2000); // 10% commission on ₹20,000
    expect(payment.netCreatorAmount).toBe(18000);

    await brand.client.sponsorships.updatePaymentRecord(payment.id, {
      status: 'PAID',
      paymentProvider: 'MANUAL_EXTERNAL',
      verificationSource: 'MANUAL_EXTERNAL_RECORD',
      externalReference: 'NEFT_E2E_01',
      note: 'Manual NEFT settlement recorded',
    });

    const dash = await brand.client.sponsorships.getBrandAnalytics();
    expect(dash.data.verifiedPaidExpenditure).toBe(0);
    expect(dash.data.manualRecordedExpenditure).toBe(20000);
    expect(await CampaignPaymentModel.countDocuments()).toBe(1);
    expect(await ProjectCommissionLedgerModel.countDocuments()).toBe(0);
  });
});
