import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getActiveEmailProvider } from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { generateTotpCode } from '../src/modules/auth/totp';
import { UserBlockModel } from '../src/modules/interactions/userBlock.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { MessageModel } from '../src/modules/messaging/models/message.model';
import { MessageReactionModel } from '../src/modules/messaging/models/messageReaction.model';
import { MessageReadReceiptModel } from '../src/modules/messaging/models/messageReadReceipt.model';
import { MessageReportModel } from '../src/modules/messaging/models/messageReport.model';
import { UserPresenceModel } from '../src/modules/messaging/models/userPresence.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { ProjectApplicationModel } from '../src/modules/projects/models/projectApplication.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectCommissionAgreementModel } from '../src/modules/projects/models/projectCommissionAgreement.model';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { ProjectMilestoneModel } from '../src/modules/projects/models/projectMilestone.model';
import { ProjectPaymentTransactionModel } from '../src/modules/projects/models/projectPaymentTransaction.model';
import { ProjectSavedItemModel } from '../src/modules/projects/models/projectSavedItem.model';
import { ProjectTaskModel } from '../src/modules/projects/models/projectTask.model';
import { ProjectUpdateModel } from '../src/modules/projects/models/projectUpdate.model';
import { RewardEventClaimModel, RewardTransactionModel, RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { PermissionModel } from '../src/modules/roles/permission.model';
import { RoleModel } from '../src/modules/roles/role.model';
import {
  CampaignAgreementModel,
  CampaignApplicationModel,
  CampaignNegotiationModel,
} from '../src/modules/sponsorships/models/applicationNegotiation.model';
import { SponsorshipCampaignModel } from '../src/modules/sponsorships/models/campaign.model';
import {
  CampaignCollaborationModel,
  CampaignDeliverableModel,
} from '../src/modules/sponsorships/models/collaboration.model';
import { CampaignPaymentModel } from '../src/modules/sponsorships/models/payment.model';
import { BrandProfileModel, CreatorProfileModel } from '../src/modules/sponsorships/models/profiles.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import {
  IRazorpayGateway,
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').toLowerCase();
const TEST_RZP_SECRET = 'rzp_test_secret_stage11_proj_key_24c';

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function isSyntheticEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return lower.startsWith('st11b.') && lower.endsWith('@vyonex.test.local');
}

function signOrderCheckout(orderId: string, paymentId: string, secret = TEST_RZP_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

class MockProjectRazorpayGateway implements IRazorpayGateway {
  public orderSeq = 0;

  async createCustomer() {
    throw new Error('Unexpected createCustomer call in Stage 11 Suite B');
  }
  async fetchCustomer() {
    throw new Error('Unexpected fetchCustomer call in Stage 11 Suite B');
  }

  async createOrder(params: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }) {
    this.orderSeq += 1;
    return {
      id: `order_st11_${CLEAN_TAG}_${this.orderSeq}`,
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      status: 'created',
    };
  }

  async fetchOrder(orderId: string) {
    return { id: orderId, amount: 1000000, currency: 'INR', status: 'paid' };
  }

  async createSubscription() {
    throw new Error('Unexpected createSubscription call in Stage 11 Suite B');
  }
  async fetchSubscription() {
    throw new Error('Unexpected fetchSubscription call in Stage 11 Suite B');
  }
  async fetchPayment(paymentId: string) {
    return {
      id: paymentId,
      amount: 1000000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    };
  }
  async cancelSubscription() {
    throw new Error('Unexpected cancelSubscription call in Stage 11 Suite B');
  }
  async createRefund() {
    throw new Error('Unexpected createRefund call in Stage 11 Suite B');
  }
}

describe('Stage 11 Suite B: Projects, Messaging, Notifications, Sponsorships, Admin Governance & Cross-Module Controls (Isolated vyonex_test)', () => {
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedUserIdStrings = new Set<string>();
  const trackedEmailHashes = new Set<string>();
  const trackedProjectIds: mongoose.Types.ObjectId[] = [];
  const trackedConversationIds: mongoose.Types.ObjectId[] = [];
  const trackedMessageIds: mongoose.Types.ObjectId[] = [];
  const trackedCampaignIds: mongoose.Types.ObjectId[] = [];

  let initialRoleCount = 0;
  let initialPermissionCount = 0;
  let initialUserCount = 0;
  let initialProjectCount = 0;
  let initialCampaignCount = 0;

  let prevKeyId: string | undefined;
  let prevKeySecret: string | undefined;
  let adminSeq = 0;

  function assertSafeEnv(): void {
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

  async function createAuthenticatedAdmin(app: ReturnType<typeof createApp>) {
    adminSeq += 1;
    const adminEmail = `st11b.admin.${adminSeq}.${RUN_TAG}@vyonex.test.local`;
    const password = `St11bAdmin!${CLEAN_TAG.slice(-4)}`;
    const adminDoc = await UserModel.create({
      fullName: 'Stage11 SuiteB Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash(password, 10),
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });
    const adminObjId = trackUser(adminDoc._id, adminEmail);

    const bootLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: adminEmail, password });
    expect(bootLogin.status).toBe(200);
    const bootToken = bootLogin.body.data.tokens.accessToken as string;

    const setupRes = await request(app)
      .post('/api/v1/admin/auth/mfa/setup')
      .set('Authorization', `Bearer ${bootToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;

    const enableRes = await request(app)
      .post('/api/v1/admin/auth/mfa/enable')
      .set('Authorization', `Bearer ${bootToken}`)
      .send({ code: generateTotpCode(secret, 0) });
    expect(enableRes.status).toBe(200);

    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: adminEmail, password, mfaCode: generateTotpCode(secret, 1) });
    expect(loginRes.status).toBe(200);

    return {
      adminId: adminObjId.toString(),
      adminObjId,
      adminToken: loginRes.body.data.tokens.accessToken as string,
      secret,
      password,
      adminEmail,
    };
  }

  async function cleanupTrackedRecords(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    assertSafeEnv();

    if (trackedUserIds.length > 0) {
      const users = await UserModel.find({ _id: { $in: trackedUserIds } })
        .select('_id email')
        .lean();
      for (const u of users) {
        if (!isSyntheticEmail(u.email)) {
          throw new Error(`Refusing deletion of non-synthetic user ${u._id.toString()}`);
        }
      }
    }

    if (trackedCampaignIds.length > 0) {
      await CampaignDeliverableModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await CampaignPaymentModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await CampaignCollaborationModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await CampaignAgreementModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await CampaignNegotiationModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await CampaignApplicationModel.deleteMany({ campaignId: { $in: trackedCampaignIds } });
      await SponsorshipCampaignModel.deleteMany({ _id: { $in: trackedCampaignIds } });
    }

    if (trackedMessageIds.length > 0) {
      await MessageReactionModel.deleteMany({ messageId: { $in: trackedMessageIds } });
      await MessageReportModel.deleteMany({ messageId: { $in: trackedMessageIds } });
      await MessageModel.deleteMany({ _id: { $in: trackedMessageIds } });
    }

    if (trackedConversationIds.length > 0) {
      await MessageModel.deleteMany({ conversationId: { $in: trackedConversationIds } });
      await MessageReadReceiptModel.deleteMany({ conversationId: { $in: trackedConversationIds } });
      await ConversationMemberModel.deleteMany({ conversationId: { $in: trackedConversationIds } });
      await ConversationModel.deleteMany({ _id: { $in: trackedConversationIds } });
    }

    if (trackedProjectIds.length > 0) {
      await ProjectCommissionLedgerModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectPaymentTransactionModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectCommissionAgreementModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectSavedItemModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectUpdateModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectMilestoneModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectTaskModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectApplicationModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectCollaboratorModel.deleteMany({ projectId: { $in: trackedProjectIds } });
      await ProjectModel.deleteMany({ _id: { $in: trackedProjectIds } });
    }

    if (trackedUserIds.length > 0) {
      const idStrs = Array.from(trackedUserIdStrings);
      const projStrs = trackedProjectIds.map((p) => p.toString());
      const campStrs = trackedCampaignIds.map((c) => c.toString());
      await BrandProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
      await CreatorProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserPresenceModel.deleteMany({ userId: { $in: trackedUserIds } });
      await UserBlockModel.deleteMany({
        $or: [{ blockerId: { $in: trackedUserIds } }, { blockedId: { $in: trackedUserIds } }],
      });
      await NotificationModel.deleteMany({
        $or: [{ recipientId: { $in: trackedUserIds } }, { actorId: { $in: trackedUserIds } }],
      });
      await RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardEventClaimModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardTransactionModel.deleteMany({ userId: { $in: trackedUserIds } });
      await RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } });
      await ProfileModel.deleteMany({ userId: { $in: trackedUserIds } });
      await AdminAuditLogModel.deleteMany({
        $or: [
          { actorId: { $in: trackedUserIds } },
          { targetId: { $in: [...idStrs, ...projStrs, ...campStrs] } },
        ],
      });
      await UserModel.deleteMany({ _id: { $in: trackedUserIds } });
    }

    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
  }

  beforeAll(async () => {
    prevKeyId = process.env.RAZORPAY_KEY_ID;
    prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_stage11_proj';
    process.env.RAZORPAY_KEY_SECRET = TEST_RZP_SECRET;
    resetEnvCache();

    await setupAtlasTestEnvironment();
    assertSafeEnv();

    initialRoleCount = await RoleModel.countDocuments();
    initialPermissionCount = await PermissionModel.countDocuments();
    initialUserCount = await UserModel.countDocuments();
    initialProjectCount = await ProjectModel.countDocuments();
    initialCampaignCount = await SponsorshipCampaignModel.countDocuments();
  });

  afterAll(async () => {
    setRazorpayGatewayAdapter(null);
    if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = prevKeyId;
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
    resetEnvCache();

    try {
      await cleanupTrackedRecords();

      if (mongoose.connection.readyState === 1) {
        if (trackedUserIds.length > 0) {
          expect(await UserModel.countDocuments({ _id: { $in: trackedUserIds } })).toBe(0);
          expect(await RefreshTokenModel.countDocuments({ userId: { $in: trackedUserIds } })).toBe(0);
        }
        if (trackedProjectIds.length > 0) {
          expect(await ProjectModel.countDocuments({ _id: { $in: trackedProjectIds } })).toBe(0);
        }
        if (trackedCampaignIds.length > 0) {
          expect(
            await SponsorshipCampaignModel.countDocuments({ _id: { $in: trackedCampaignIds } }),
          ).toBe(0);
        }
        expect(await RoleModel.countDocuments()).toBe(initialRoleCount);
        expect(await PermissionModel.countDocuments()).toBe(initialPermissionCount);
        expect(await UserModel.countDocuments()).toBe(initialUserCount);
        expect(await ProjectModel.countDocuments()).toBe(initialProjectCount);
        expect(await SponsorshipCampaignModel.countDocuments()).toBe(initialCampaignCount);
      }
    } finally {
      await teardownAtlasTestEnvironment();
    }
  });

  it('1. validates project creation RBAC, participation applications, collaboration tasks/milestones, commission disclosure & mocked Razorpay 5% milestone payout', async () => {
    assertSafeEnv();
    const mockGateway = new MockProjectRazorpayGateway();
    setRazorpayGatewayAdapter(mockGateway);

    try {
      const app = createApp();
      const ownerEmail = `st11b.powner.${RUN_TAG}@vyonex.test.local`;
      const freelancerEmail = `st11b.pfreelance.${RUN_TAG}@vyonex.test.local`;
      const outsiderEmail = `st11b.poutside.${RUN_TAG}@vyonex.test.local`;

      const [ownerReg, freeReg, outReg] = await Promise.all([
        request(app)
          .post('/api/v1/auth/register')
          .send({
            fullName: 'Stage11 Project Owner',
            email: ownerEmail,
            password: 'Password123',
            roles: [ACCOUNT_ROLES.PROJECT_OWNER],
          }),
        request(app)
          .post('/api/v1/auth/register')
          .send({
            fullName: 'Stage11 Freelancer',
            email: freelancerEmail,
            password: 'Password123',
            roles: [ACCOUNT_ROLES.FREELANCER],
          }),
        request(app)
          .post('/api/v1/auth/register')
          .send({
            fullName: 'Stage11 Outsider',
            email: outsiderEmail,
            password: 'Password123',
            roles: [ACCOUNT_ROLES.FREELANCER],
          }),
      ]);

      const ownerId = ownerReg.body.data.user.id as string;
      const ownerToken = ownerReg.body.data.tokens.accessToken as string;
      trackUser(ownerId, ownerEmail);

      const freeId = freeReg.body.data.user.id as string;
      const freeToken = freeReg.body.data.tokens.accessToken as string;
      trackUser(freeId, freelancerEmail);

      const outToken = outReg.body.data.tokens.accessToken as string;
      trackUser(outReg.body.data.user.id as string, outsiderEmail);

      const projectPayload = {
        title: `Stage11 Fintech Core ${CLEAN_TAG}`,
        shortDescription: 'Build compliant B2B invoicing microservices for SME clients.',
        detailedDescription:
          'Complete Node.js and TypeScript invoicing platform with Razorpay reconciliation and automated GST ledgers.',
        category: 'IT & Software',
        requiredSkills: ['TypeScript', 'Node.js'],
        workMode: 'REMOTE',
        budgetRange: { min: 10000, max: 25000, currency: 'INR' },
        compensationType: 'FIXED_BUDGET',
        expectedDuration: '4 weeks',
        collaboratorsNeeded: 2,
        requiredRoles: ['DEVELOPER'],
        status: 'PUBLISHED',
      };

      // FREELANCER lacks PROJECT_CREATE permission -> 403
      const deniedCreate = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${freeToken}`)
        .send(projectPayload);
      expect(deniedCreate.status).toBe(403);

      // Validation error on bad project
      const invalidCreate = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'No' });
      expect(invalidCreate.status).toBe(400);
      expect(invalidCreate.body.code).toBe('VALIDATION_ERROR');

      // Owner creates & publishes project
      const createRes = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send(projectPayload);
      expect(createRes.status).toBe(201);
      const projectId = createRes.body.data.id as string;
      trackedProjectIds.push(new mongoose.Types.ObjectId(projectId));

      // Discover lists published project
      const listRes = await request(app).get(
        `/api/v1/projects?q=${encodeURIComponent(CLEAN_TAG)}`,
      );
      expect(listRes.status).toBe(200);
      expect((listRes.body.data.items as Array<{ id: string }>).some((p) => p.id === projectId)).toBe(
        true,
      );

      // Commission disclosure & explicit agreement acceptance
      const discRes = await request(app)
        .get(`/api/v1/projects/${projectId}/commission-disclosure`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(discRes.status).toBe(200);
      expect(discRes.body.data.commissionRatePercent).toBe(5);

      const agreeRes = await request(app)
        .post(`/api/v1/projects/${projectId}/commission-agreement`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ accepted: true });
      expect(agreeRes.status).toBe(201);

      // Freelancer saves & applies
      const saveProjRes = await request(app)
        .post(`/api/v1/projects/${projectId}/save`)
        .set('Authorization', `Bearer ${freeToken}`);
      expect(saveProjRes.status).toBe(200);

      const applyRes = await request(app)
        .post(`/api/v1/projects/${projectId}/applications`)
        .set('Authorization', `Bearer ${freeToken}`)
        .send({
          appliedRole: 'DEVELOPER',
          introduction: 'Senior TypeScript engineer with fintech invoicing experience.',
          relevantExperience: 'Delivered 5+ production GST billing engines on Node.js and MongoDB.',
          availability: 'Immediate full-time availability',
        });
      expect(applyRes.status).toBe(201);
      const applicationId = applyRes.body.data.id as string;

      // Outsider blocked from workspace task creation -> 403
      const outsiderTaskRes = await request(app)
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${outToken}`)
        .send({ title: 'Unauthorized task' });
      expect(outsiderTaskRes.status).toBe(403);

      // Owner accepts application -> Freelancer becomes collaborator
      const acceptRes = await request(app)
        .patch(`/api/v1/projects/applications/${applicationId}/status`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status: 'ACCEPTED', acceptCommissionAgreement: true });
      expect(acceptRes.status).toBe(200);
      expect(acceptRes.body.data.status).toBe('ACCEPTED');

      const membersRes = await request(app)
        .get(`/api/v1/projects/${projectId}/members`)
        .set('Authorization', `Bearer ${freeToken}`);
      expect(membersRes.status).toBe(200);
      expect(
        (membersRes.body.data as Array<{ userId: string }>).some((m) => m.userId === freeId),
      ).toBe(true);

      // Task + Milestone + Approval + Mocked Razorpay 5% Commission Settlement
      const taskRes = await request(app)
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Implement invoice schema', assignedToId: freeId });
      expect(taskRes.status).toBe(201);

      const msRes = await request(app)
        .post(`/api/v1/projects/${projectId}/milestones`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          title: 'Milestone 1 Backend Delivery',
          amount: 10000,
          currency: 'INR',
          assignedMemberId: freeId,
        });
      expect(msRes.status).toBe(201);
      const milestoneId = msRes.body.data.id as string;

      // Freelancer transitions milestone PENDING -> IN_PROGRESS -> SUBMITTED; cannot self-approve (403); Owner approves
      const msInProg = await request(app)
        .patch(`/api/v1/projects/${projectId}/milestones/${milestoneId}`)
        .set('Authorization', `Bearer ${freeToken}`)
        .send({ status: 'IN_PROGRESS' });
      expect(msInProg.status).toBe(200);

      const msSubmit = await request(app)
        .patch(`/api/v1/projects/${projectId}/milestones/${milestoneId}`)
        .set('Authorization', `Bearer ${freeToken}`)
        .send({ status: 'SUBMITTED', submissionNotes: 'Invoice schema delivered' });
      expect(msSubmit.status).toBe(200);

      const freeApproveDenied = await request(app)
        .patch(`/api/v1/projects/${projectId}/milestones/${milestoneId}`)
        .set('Authorization', `Bearer ${freeToken}`)
        .send({ status: 'APPROVED' });
      expect(freeApproveDenied.status).toBe(403);

      const approveMs = await request(app)
        .patch(`/api/v1/projects/${projectId}/milestones/${milestoneId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status: 'APPROVED' });
      expect(approveMs.status).toBe(200);

      const idemKey = `ms-init-${CLEAN_TAG}`;
      const init1 = await request(app)
        .post(`/api/v1/projects/${projectId}/milestones/${milestoneId}/payments/initiate`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ idempotencyKey: idemKey });
      expect(init1.status).toBe(201);
      const txId = init1.body.data.transaction.id as string;
      const orderId = init1.body.data.providerOrderId as string;
      expect(init1.body.data.commissionBreakdown.commissionPaise).toBe(50000);
      expect(init1.body.data.commissionBreakdown.netOwnerPaise).toBe(950000);

      // Duplicate initiation with same idempotencyKey returns existing order without extra gateway calls
      const init2 = await request(app)
        .post(`/api/v1/projects/${projectId}/milestones/${milestoneId}/payments/initiate`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ idempotencyKey: idemKey });
      expect(init2.status).toBe(201);
      expect(init2.body.data.providerOrderId).toBe(orderId);
      expect(mockGateway.orderSeq).toBe(1);

      // Reject tampered signature
      const payId = `pay_st11_${CLEAN_TAG}`;
      const badVerify = await request(app)
        .post(`/api/v1/projects/${projectId}/milestones/${milestoneId}/payments/verify`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          paymentTransactionId: txId,
          razorpayOrderId: orderId,
          razorpayPaymentId: payId,
          razorpaySignature: 'tampered_invalid_signature_value',
        });
      expect(badVerify.status).toBe(400);

      // Verify valid signature -> PAID + 5% commission ledger persisted
      const validVerify = await request(app)
        .post(`/api/v1/projects/${projectId}/milestones/${milestoneId}/payments/verify`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          paymentTransactionId: txId,
          razorpayOrderId: orderId,
          razorpayPaymentId: payId,
          razorpaySignature: signOrderCheckout(orderId, payId),
        });
      expect(validVerify.status).toBe(200);
      expect(validVerify.status).toBe(200);
      expect(validVerify.body.data.milestone.status).toBe('PAID');
      expect(validVerify.body.data.ledgerEntry.commissionAmountPaise).toBe(50000);
      expect(validVerify.body.data.ledgerEntry.netOwnerAmountPaise).toBe(950000);

      const financials = await request(app)
        .get(`/api/v1/projects/${projectId}/financials`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(financials.status).toBe(200);
      expect(financials.body.data.totals.verifiedGrossPaise).toBe(1000000);
      expect(financials.body.data.totals.totalCommissionPaise).toBe(50000);
      expect(financials.body.data.totals.totalNetOwnerPaise).toBe(950000);
    } finally {
      setRazorpayGatewayAdapter(null);
    }
  });

  it('2. verifies messaging conversations, edit/pin/reaction/report controls, block restrictions, and notifications management', async () => {
    assertSafeEnv();
    const app = createApp();

    const aEmail = `st11b.msga.${RUN_TAG}@vyonex.test.local`;
    const bEmail = `st11b.msgb.${RUN_TAG}@vyonex.test.local`;
    const cEmail = `st11b.msgc.${RUN_TAG}@vyonex.test.local`;

    const [aReg, bReg, cReg] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Msg User A', email: aEmail, password: 'Password123' }),
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Msg User B', email: bEmail, password: 'Password123' }),
      request(app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'Msg Outsider C', email: cEmail, password: 'Password123' }),
    ]);

    const aId = aReg.body.data.user.id as string;
    const aToken = aReg.body.data.tokens.accessToken as string;
    trackUser(aId, aEmail);

    const bId = bReg.body.data.user.id as string;
    const bToken = bReg.body.data.tokens.accessToken as string;
    trackUser(bId, bEmail);

    const cToken = cReg.body.data.tokens.accessToken as string;
    trackUser(cReg.body.data.user.id as string, cEmail);

    const convRes = await request(app)
      .post('/api/v1/messages/conversations')
      .set('Authorization', `Bearer ${aToken}`)
      .send({ participantId: bId });
    expect([200, 201]).toContain(convRes.status);
    const convId = convRes.body.data.id as string;
    trackedConversationIds.push(new mongoose.Types.ObjectId(convId));

    // Outsider cannot read conversation
    const outsiderRead = await request(app)
      .get(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${cToken}`);
    expect(outsiderRead.status).toBe(403);

    // Empty message rejected
    const emptyMsg = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ content: '   ' });
    expect(emptyMsg.status).toBe(400);

    // Send, edit, pin, react, report, unpin
    const sendRes = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ content: 'Hello User B, let us review project milestones.' });
    expect(sendRes.status).toBe(201);
    const msgId = sendRes.body.data.id as string;
    trackedMessageIds.push(new mongoose.Types.ObjectId(msgId));

    const bEditOwnDenied = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${bToken}`)
      .send({ content: 'Unauthorized edit' });
    expect(bEditOwnDenied.status).toBe(403);

    const aEdit = await request(app)
      .patch(`/api/v1/messages/${msgId}`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ content: 'Hello User B, updated milestone agenda.' });
    expect(aEdit.status).toBe(200);
    expect(aEdit.body.data.content).toBe('Hello User B, updated milestone agenda.');

    const pinRes = await request(app)
      .post(`/api/v1/messages/${msgId}/pin`)
      .set('Authorization', `Bearer ${aToken}`);
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.data.isPinned).toBe(true);

    const reactRes = await request(app)
      .post(`/api/v1/messages/${msgId}/reactions`)
      .set('Authorization', `Bearer ${bToken}`)
      .send({ emoji: '👍' });
    expect(reactRes.status).toBe(200);

    const reportMsgRes = await request(app)
      .post(`/api/v1/messages/${msgId}/reports`)
      .set('Authorization', `Bearer ${bToken}`)
      .send({ reason: 'Synthetic Stage 11 message report test' });
    expect(reportMsgRes.status).toBe(201);

    const unpinRes = await request(app)
      .delete(`/api/v1/messages/${msgId}/pin`)
      .set('Authorization', `Bearer ${bToken}`);
    expect(unpinRes.status).toBe(200);
    expect(unpinRes.body.data.isPinned).toBe(false);

    // Block enforcement on messaging
    await request(app)
      .post(`/api/v1/users/${aId}/block`)
      .set('Authorization', `Bearer ${bToken}`);

    const blockedSend = await request(app)
      .post(`/api/v1/messages/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ content: 'Blocked DM attempt' });
    expect(blockedSend.status).toBe(403);

    await request(app)
      .delete(`/api/v1/users/${aId}/block`)
      .set('Authorization', `Bearer ${bToken}`);

    // Notifications read & preferences endpoints
    const [notifList, unreadRes, prefsRes, updPrefsRes] = await Promise.all([
      request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${bToken}`),
      request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${bToken}`),
      request(app).get('/api/v1/notifications/preferences').set('Authorization', `Bearer ${bToken}`),
      request(app)
        .patch('/api/v1/notifications/preferences')
        .set('Authorization', `Bearer ${bToken}`)
        .send({ marketingEmails: false }),
    ]);
    expect(notifList.status).toBe(200);
    expect(unreadRes.status).toBe(200);
    expect(prefsRes.status).toBe(200);
    expect(updPrefsRes.status).toBe(200);

    const markAllRes = await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${bToken}`);
    expect(markAllRes.status).toBe(200);
  });

  it('3. verifies sponsorship eligibility, entitlement gating, moderation, explicit offer acceptance (DEF-S5-03), and collaboration setup', async () => {
    assertSafeEnv();
    const app = createApp();

    const brandEmail = `st11b.brand.${RUN_TAG}@vyonex.test.local`;
    const creatorEmail = `st11b.screator.${RUN_TAG}@vyonex.test.local`;
    const freeEmail = `st11b.sfree.${RUN_TAG}@vyonex.test.local`;

    const [brandReg, creatorReg, freeReg, admin] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Stage11 Brand',
          email: brandEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.BRAND_ADVERTISER],
        }),
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Stage11 Creator',
          email: creatorEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
        }),
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Stage11 Plain Freelancer',
          email: freeEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.FREELANCER],
        }),
      createAuthenticatedAdmin(app),
    ]);

    const brandId = brandReg.body.data.user.id as string;
    const brandToken = brandReg.body.data.tokens.accessToken as string;
    const brandObjId = trackUser(brandId, brandEmail);

    const creatorId = creatorReg.body.data.user.id as string;
    const creatorToken = creatorReg.body.data.tokens.accessToken as string;
    const creatorObjId = trackUser(creatorId, creatorEmail);

    const freeToken = freeReg.body.data.tokens.accessToken as string;
    trackUser(freeReg.body.data.user.id as string, freeEmail);

    // Upsert Brand & Creator profiles
    const [brandProfRes, creatorProfRes] = await Promise.all([
      request(app)
        .put('/api/v1/sponsorships/brands/me')
        .set('Authorization', `Bearer ${brandToken}`)
        .send({ companyName: `Stage11 Brand Corp ${CLEAN_TAG}`, requestVerification: true }),
      request(app)
        .put('/api/v1/sponsorships/creators/me')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          displayName: `Stage11 Creator ${CLEAN_TAG}`,
          categories: ['Technology'],
          languages: ['English'],
        }),
    ]);
    expect(brandProfRes.status).toBe(200);
    expect(creatorProfRes.status).toBe(200);

    // FREELANCER lacks CAMPAIGN_CREATE -> 403
    const campaignPayload = {
      title: `Stage11 FinTech Launch ${CLEAN_TAG}`,
      description: 'Promote our enterprise SaaS accounting suite across Indian tech creators.',
      category: 'Technology & SaaS',
      budgetAmount: 15000,
      currency: 'INR',
      compensationType: 'FIXED_PAYMENT',
      deliverablesSummary: ['1 product demo video'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: true,
    };

    const freeCreateCamp = await request(app)
      .post('/api/v1/sponsorships/campaigns')
      .set('Authorization', `Bearer ${freeToken}`)
      .send(campaignPayload);
    expect(freeCreateCamp.status).toBe(403);

    // Verify Brand via admin
    const verifyBrandRes = await request(app)
      .patch(`/api/v1/admin/sponsorships/brands/${brandId}/verify`)
      .set('Authorization', `Bearer ${admin.adminToken}`)
      .send({ verified: true, notes: 'Verified for Stage 11 sponsorship test' });
    expect(verifyBrandRes.status).toBe(200);

    // Low budget rejected on submitForReview
    const lowBudgetRes = await request(app)
      .post('/api/v1/sponsorships/campaigns')
      .set('Authorization', `Bearer ${brandToken}`)
      .send({ ...campaignPayload, budgetAmount: 50 });
    expect(lowBudgetRes.status).toBe(400);

    // Valid campaign enters PENDING_REVIEW
    const createCampRes = await request(app)
      .post('/api/v1/sponsorships/campaigns')
      .set('Authorization', `Bearer ${brandToken}`)
      .send(campaignPayload);
    expect(createCampRes.status).toBe(201);
    const campaignId = createCampRes.body.data.id as string;
    trackedCampaignIds.push(new mongoose.Types.ObjectId(campaignId));
    expect(createCampRes.body.data.status).toBe('PENDING_REVIEW');

    // Super Admin approves -> becomes ACTIVE / APPROVED
    const modApproveRes = await request(app)
      .post(`/api/v1/admin/sponsorships/campaigns/${campaignId}/moderate`)
      .set('Authorization', `Bearer ${admin.adminToken}`)
      .send({ action: 'APPROVE', reason: 'Stage 11 compliance check passed' });
    expect(modApproveRes.status).toBe(200);
    expect(['APPROVED', 'ACTIVE']).toContain(modApproveRes.body.data.status);

    // Creator applies -> Brand sends offer -> Creator must explicitly accept before collaboration starts
    const appRes = await request(app)
      .post(`/api/v1/sponsorships/campaigns/${campaignId}/applications`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({
        introduction: 'Experienced tech educator creating practical B2B SaaS tutorials.',
        suitabilityReason: 'Audience matches Indian SME founders and startup CTOs.',
        proposedPrice: 15000,
        expectedDeliverables: ['1 product demo video'],
        availability: 'Available this month',
      });
    expect(appRes.status).toBe(201);
    const appId = appRes.body.data.id as string;

    // DEF-S5-03: Brand cannot skip directly to ACCEPTED without explicit creator acceptance
    const skipAcceptDenied = await request(app)
      .patch(`/api/v1/sponsorships/applications/${appId}/status`)
      .set('Authorization', `Bearer ${brandToken}`)
      .send({ status: 'ACCEPTED', brandNotes: 'Attempting premature acceptance' });
    expect(skipAcceptDenied.status).toBe(400);
    expect(skipAcceptDenied.body.code).toBe('CREATOR_ACCEPTANCE_REQUIRED');

    const offerRes = await request(app)
      .patch(`/api/v1/sponsorships/applications/${appId}/status`)
      .set('Authorization', `Bearer ${brandToken}`)
      .send({ status: 'OFFER_SENT', brandNotes: 'Selected for Stage 11 launch campaign' });
    expect(offerRes.status).toBe(200);
    expect(offerRes.body.data.status).toBe('OFFER_SENT');

    const acceptOfferRes = await request(app)
      .post(`/api/v1/sponsorships/applications/${appId}/accept-offer`)
      .set('Authorization', `Bearer ${creatorToken}`)
      .send({ accept: true, note: 'Accepted terms cleanly' });
    expect(acceptOfferRes.status).toBe(200);
    expect(acceptOfferRes.body.data.application.status).toBe('ACCEPTED');
    const collabId = acceptOfferRes.body.data.collaborationId as string;
    expect(collabId).toBeTruthy();

    const delivRes = await request(app)
      .post(`/api/v1/sponsorships/collaborations/${collabId}/deliverables`)
      .set('Authorization', `Bearer ${brandToken}`)
      .send({
        title: 'Demo Walkthrough Reel',
        format: 'Short Video',
        platform: 'YOUTUBE',
      });
    expect(delivRes.status).toBe(201);

    // Expired trial creator gets 402 on pro analytics; expired brand gets 402 on campaign creation
    await Promise.all([
      SubscriptionTrialModel.updateOne(
        { userId: creatorObjId },
        { $set: { status: 'EXPIRED', trialEndsAt: new Date(Date.now() - 60_000) } },
      ),
      SubscriptionTrialModel.updateOne(
        { userId: brandObjId },
        { $set: { status: 'EXPIRED', trialEndsAt: new Date(Date.now() - 60_000) } },
      ),
    ]);

    const creatorAnalytics402 = await request(app)
      .get('/api/v1/sponsorships/analytics/creator')
      .set('Authorization', `Bearer ${creatorToken}`);
    expect(creatorAnalytics402.status).toBe(402);

    const expiredBrandCamp402 = await request(app)
      .post('/api/v1/sponsorships/campaigns')
      .set('Authorization', `Bearer ${brandToken}`)
      .send(campaignPayload);
    expect(expiredBrandCamp402.status).toBe(402);
  });

  it('4. enforces Admin MFA/RBAC boundaries, audit logs, privilege suspension & cross-module account suspension', async () => {
    assertSafeEnv();
    const app = createApp();

    const targetEmail = `st11b.govtarget.${RUN_TAG}@vyonex.test.local`;
    const [targetReg, admin] = await Promise.all([
      request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Governance Target User',
          email: targetEmail,
          password: 'Password123',
          roles: [ACCOUNT_ROLES.PROJECT_OWNER],
        }),
      createAuthenticatedAdmin(app),
    ]);
    const targetId = targetReg.body.data.user.id as string;
    const targetToken = targetReg.body.data.tokens.accessToken as string;
    trackUser(targetId, targetEmail);

    // Normal user & unauthenticated blocked from /admin/dashboard
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/dashboard')
          .set('Authorization', `Bearer ${targetToken}`)
      ).status,
    ).toBe(403);

    // Admin without MFA blocked on /admin/dashboard
    const unEnrolledAdminEmail = `st11b.nomfaadmin.${RUN_TAG}@vyonex.test.local`;
    const noMfaDoc = await UserModel.create({
      fullName: 'NoMfa Admin',
      email: unEnrolledAdminEmail,
      passwordHash: await bcrypt.hash('NoMfaPass123!', 10),
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
    });
    trackUser(noMfaDoc._id, unEnrolledAdminEmail);
    const noMfaLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: unEnrolledAdminEmail, password: 'NoMfaPass123!' });
    expect(noMfaLogin.status).toBe(200);
    const noMfaDash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${noMfaLogin.body.data.tokens.accessToken as string}`);
    expect(noMfaDash.status).toBe(403);
    expect(noMfaDash.body.code).toBe('MFA_ENROLLMENT_REQUIRED');

    // Authenticated MFA admin inspects dashboard, users, audit-logs
    const [dashRes, usersRes, auditRes] = await Promise.all([
      request(app).get('/api/v1/admin/dashboard').set('Authorization', `Bearer ${admin.adminToken}`),
      request(app)
        .get(`/api/v1/admin/users?search=${encodeURIComponent(targetEmail)}`)
        .set('Authorization', `Bearer ${admin.adminToken}`),
      request(app)
        .get('/api/v1/admin/audit-logs?limit=10')
        .set('Authorization', `Bearer ${admin.adminToken}`),
    ]);
    expect(dashRes.status).toBe(200);
    expect(usersRes.status).toBe(200);
    expect((usersRes.body.data.items as Array<{ id: string }>).some((u) => u.id === targetId)).toBe(
      true,
    );
    expect(auditRes.status).toBe(200);

    // Cross-module privilege suspension blocks publishing a project immediately
    const suspProjPriv = await request(app)
      .patch(`/api/v1/admin/users/${targetId}/project-privileges`)
      .set('Authorization', `Bearer ${admin.adminToken}`)
      .send({ suspended: true, reason: 'Stage 11 project privilege test' });
    expect(suspProjPriv.status).toBe(200);

    const blockedProjCreate = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${targetToken}`)
      .send({
        title: `Suspended Project ${CLEAN_TAG}`,
        shortDescription: 'Attempt to create project while project publishing is suspended.',
        detailedDescription: 'Should be rejected immediately with 403.',
        category: 'IT & Software',
        expectedDuration: '2 weeks',
        requiredRoles: ['DEVELOPER'],
        status: 'PUBLISHED',
      });
    expect(blockedProjCreate.status).toBe(403);
    expect(blockedProjCreate.body.code).toBe('PROJECT_PUBLISHING_SUSPENDED');

    // Account suspension immediately invalidates existing token & blocks subsequent login
    const suspAccount = await request(app)
      .patch(`/api/v1/admin/users/${targetId}`)
      .set('Authorization', `Bearer ${admin.adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Stage 11 suspension enforcement' });
    expect(suspAccount.status).toBe(200);

    const restrictedCall = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${targetToken}`);
    expect(restrictedCall.status).toBe(403);
    expect(restrictedCall.body.code).toBe('ACCOUNT_RESTRICTED');

    const suspLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: targetEmail, password: 'Password123' });
    expect(suspLogin.status).toBe(403);
    expect(suspLogin.body.code).toBe('ACCOUNT_SUSPENDED');

    expect(await AdminAuditLogModel.countDocuments({ targetId })).toBeGreaterThanOrEqual(2);
  });
});
