import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { getEnv } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { BusinessLeadModel } from '../src/modules/leads/models/businessLead.model';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { ConversationMemberModel } from '../src/modules/messaging/models/conversationMember.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { RewardTransactionModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import { RoleModel } from '../src/modules/roles/role.model';
import {
  AffiliateClickModel,
  AffiliateCommissionModel,
  AffiliateConversionModel,
  AffiliateLinkModel,
  AffiliateProgramModel,
} from '../src/modules/sponsorships/models/affiliate.model';
import {
  CampaignAgreementModel,
  CampaignApplicationModel,
  CampaignInvitationModel,
  CampaignNegotiationModel,
} from '../src/modules/sponsorships/models/applicationNegotiation.model';
import {
  CampaignReportModel,
  SponsorshipCampaignModel,
  SponsorshipPlatformConfigModel,
} from '../src/modules/sponsorships/models/campaign.model';
import {
  CampaignCollaborationModel,
  CampaignDeliverableModel,
  CampaignSubmissionModel,
} from '../src/modules/sponsorships/models/collaboration.model';
import { CampaignPaymentModel } from '../src/modules/sponsorships/models/payment.model';
import { BrandProfileModel, CreatorProfileModel } from '../src/modules/sponsorships/models/profiles.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionModel, SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverApiUrl = '';
const uploadedStorageKeys: string[] = [];

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const SPOOFED_PE_BINARY = Buffer.from('MZ\x90\x00\x03\x00\x00\x00SPOOFED_EXECUTABLE', 'binary');

function toRelativeAppPath(urlOrPath: string): string {
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    const parsed = new URL(urlOrPath);
    return `${parsed.pathname}${parsed.search}`;
  }
  return urlOrPath;
}

async function createUserClient(email: string, roles: AccountRole[]) {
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
  });
  await UserModel.updateOne(
    { _id: reg.data.user.id },
    {
      $set: {
        isEmailVerified: true,
        businessName: `${email.split('@')[0]} Pvt Ltd`,
      },
    },
  );
  const tokens = await client.getTokens();
  return {
    client,
    user: reg.data.user,
    accessToken: tokens!.accessToken,
  };
}

async function createSuperAdminClient(email: string) {
  const hash = await bcrypt.hash('AdminPass@123', 10);
  await UserModel.create({
    fullName: 'Stage 5 Governance Admin',
    email,
    passwordHash: hash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isVerified: true,
    isEmailVerified: true,
    onboardingCompleted: true,
    preferredLanguage: 'English',
    authProviders: ['EMAIL'],
  });
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  await client.admin.login({ email, password: 'AdminPass@123' });
  const tokens = await client.getTokens();
  return { client, accessToken: tokens!.accessToken };
}

async function expireUserSubscription(userId: string) {
  const past = new Date(Date.now() - 72 * 60 * 60 * 1000);
  await SubscriptionTrialModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', trialEndedAt: past, endsAt: past, expiresAt: past } },
  );
  await SubscriptionModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', currentPeriodEnd: past, entitlementExpiresAt: past } },
  );
}

describe('VYONEX Stage 5: Sponsorship, Influencer Marketing & Business Promotion Integration Tests (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultRewardEcosystem();

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverApiUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        }
        resolve();
      });
    });
  }, 60000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    const uploadDir = getEnv().LOCAL_STORAGE_DIR;
    for (const key of uploadedStorageKeys.splice(0)) {
      await fs.promises.unlink(path.resolve(uploadDir, key)).catch(() => undefined);
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    const models = [
      UserModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      RoleModel,
      BusinessLeadModel,
      ConversationModel,
      ConversationMemberModel,
      ProjectCommissionLedgerModel,
      RewardTransactionModel,
      CreatorProfileModel,
      BrandProfileModel,
      SponsorshipCampaignModel,
      CampaignApplicationModel,
      CampaignInvitationModel,
      CampaignNegotiationModel,
      CampaignAgreementModel,
      CampaignCollaborationModel,
      CampaignDeliverableModel,
      CampaignSubmissionModel,
      CampaignPaymentModel,
      AffiliateProgramModel,
      AffiliateLinkModel,
      AffiliateClickModel,
      AffiliateConversionModel,
      AffiliateCommissionModel,
      CampaignReportModel,
      SponsorshipPlatformConfigModel,
      VideoModel,
      SubscriptionTrialModel,
      SubscriptionModel,
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();
    await ensureDefaultRewardEcosystem();
  });

  it('DEF-S5-01 & DEF-S5-05: enforces budget/brand-verification checks on updateCampaign, pause/resume/close transitions, and India State/District/PIN discovery', async () => {
    const brandA = await createUserClient('s5-branda@vyonex.test', [ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const creator = await createUserClient('s5-creator1@vyonex.test', [ACCOUNT_ROLES.CONTENT_CREATOR]);
    const admin = await createSuperAdminClient('s5-admin1@vyonex.test');

    await brandA.client.sponsorships.upsertMyBrandProfile({
      companyName: 'Chennai SaaS Works',
      industry: 'SaaS',
      requestVerification: true,
    });

    // Save draft below min budget (500 < 1000 default)
    const draft = await brandA.client.sponsorships.createCampaign({
      title: 'Chennai FinTech Rollout',
      description: 'Targeted Tamil Nadu product walkthrough for MSME retail stores.',
      category: 'Fintech & Finance',
      budgetAmount: 500,
      compensationType: 'FIXED_PAYMENT',
      objectives: ['LEAD_GENERATION', 'PRODUCT_LAUNCH'],
      promotedProductOrService: 'MSME GST Billing Terminal',
      indiaTargets: {
        panIndia: false,
        state: 'Tamil Nadu',
        district: 'Chennai',
        city: 'Chennai',
        pinCode: '600001',
      },
      ownershipAndUsageRights: {
        usageLicense: 'EXCLUSIVE_CAMPAIGN_WINDOW',
        exclusivityDays: 30,
        allowPaidBoosting: true,
        creatorRetainsIp: true,
      },
      deliverablesSummary: ['1 Product Launch Video'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: false,
    });
    expect(draft.data.status).toBe('DRAFT');

    // DEF-S5-01: Trying to transition DRAFT -> PENDING_REVIEW with budget < minCampaignBudgetInr MUST fail
    const lowBudgetSubmit = await brandA.client.sponsorships
      .updateCampaign(draft.data.id, { status: 'PENDING_REVIEW' })
      .catch((e) => e);
    expect(lowBudgetSubmit.status).toBe(400);

    // Enable brand verification gate; raising budget alone must still fail until admin verifies brand
    await admin.client.admin.updateSponsorshipConfig({ requireBrandVerificationToPublish: true });
    const unverifiedErr = await brandA.client.sponsorships
      .updateCampaign(draft.data.id, { budgetAmount: 15000, status: 'PENDING_REVIEW' })
      .catch((e) => e);
    expect(unverifiedErr.status).toBe(403);

    // Admin verifies brand -> updateCampaign(PENDING_REVIEW) succeeds -> Admin approves
    await admin.client.admin.verifyBrand(brandA.user.id, { verified: true });
    const submitted = await brandA.client.sponsorships.updateCampaign(draft.data.id, {
      budgetAmount: 15000,
      status: 'PENDING_REVIEW',
    });
    expect(submitted.data.status).toBe('PENDING_REVIEW');
    await admin.client.admin.moderateCampaign(draft.data.id, 'APPROVE', 'Verified Tamil Nadu brief');

    // India targeting discovery filter matches Tamil Nadu / 600001 and excludes mismatched state
    const tnMatch = await creator.client.sponsorships.discoverCampaigns({ location: 'Tamil Nadu' });
    expect(tnMatch.data.items.some((c) => c.id === draft.data.id)).toBe(true);
    const pinMatch = await creator.client.sponsorships.discoverCampaigns({ location: '600001' });
    expect(pinMatch.data.items.some((c) => c.id === draft.data.id)).toBe(true);
    const otherState = await creator.client.sponsorships.discoverCampaigns({ location: 'Kerala' });
    expect(otherState.data.items.some((c) => c.id === draft.data.id)).toBe(false);

    // Pause hides from public active discovery; invalid backward transition DRAFT blocked; Resume & Close work
    const paused = await brandA.client.sponsorships.pauseCampaign(draft.data.id, 'Temporarily pausing intake');
    expect(paused.data.status).toBe('PAUSED');
    const whilePaused = await creator.client.sponsorships.discoverCampaigns({});
    expect(whilePaused.data.items.some((c) => c.id === draft.data.id)).toBe(false);

    const invalidRevert = await brandA.client.sponsorships
      .updateCampaign(draft.data.id, { status: 'DRAFT' })
      .catch((e) => e);
    expect(invalidRevert.status).toBe(400);

    const resumed = await brandA.client.sponsorships.resumeCampaign(draft.data.id);
    expect(resumed.data.status).toBe('ACTIVE');

    const closed = await brandA.client.sponsorships.closeCampaign(draft.data.id, 'Cohort full');
    expect(closed.data.status).toBe('COMPLETED');
    const editClosed = await brandA.client.sponsorships
      .updateCampaign(draft.data.id, { title: 'Should fail on closed campaign' })
      .catch((e) => e);
    expect(editClosed.status).toBe(400);
  }, 45000);

  it('DEF-S5-02, DEF-S5-03 & DEF-S5-05: validates magic-byte uploads, enforces explicit creator agreement acceptance, video moderation gate, and admin submission moderation', async () => {
    const brand = await createUserClient('s5-offer-brand@vyonex.test', [ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const creator = await createUserClient('s5-offer-creator@vyonex.test', [ACCOUNT_ROLES.CONTENT_CREATOR]);
    const outsider = await createUserClient('s5-offer-outsider@vyonex.test', [ACCOUNT_ROLES.CONTENT_CREATOR]);
    const admin = await createSuperAdminClient('s5-admin2@vyonex.test');

    const camp = await brand.client.sponsorships.createCampaign({
      title: 'B2B Cloud Video Series',
      description: 'Producing detailed developer product walkthroughs with moderation compliance.',
      category: 'Technology & SaaS',
      budgetAmount: 50000,
      compensationType: 'FIXED_PAYMENT',
      deliverablesSummary: ['1 VYONEX Launch Video'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: true,
    });
    await admin.client.admin.moderateCampaign(camp.data.id, 'APPROVE');

    // DEF-S5-02: Spoofed MZ binary disguised as PDF rejected (400); real PDF succeeds (201)
    const spoofedCampAttach = await request(server!)
      .post(`/api/v1/sponsorships/campaigns/${camp.data.id}/attachments`)
      .set('Authorization', `Bearer ${brand.accessToken}`)
      .attach('file', SPOOFED_PE_BINARY, { filename: 'brief.pdf', contentType: 'application/pdf' });
    expect(spoofedCampAttach.status).toBe(400);

    const validCampAttach = await request(server!)
      .post(`/api/v1/sponsorships/campaigns/${camp.data.id}/attachments`)
      .set('Authorization', `Bearer ${brand.accessToken}`)
      .attach('file', VALID_PDF_BUFFER, { filename: 'brand-brief.pdf', contentType: 'application/pdf' });
    expect(validCampAttach.status).toBe(201);
    const briefKey = new URL(validCampAttach.body.data.url).pathname.replace(/^\/api\/v1\/media\//, '');
    uploadedStorageKeys.push(briefKey);

    // Creator applies
    const appRes = await creator.client.sponsorships.submitApplication(camp.data.id, {
      introduction: 'Senior SaaS video educator covering cloud architecture.',
      suitabilityReason: 'Verified B2B engineering audience in India.',
      proposedPrice: 40000,
      expectedDeliverables: ['1 VYONEX Launch Video'],
      availability: 'Immediate',
    });

    // DEF-S5-03: Brand CANNOT force ACCEPTED directly without creator acceptance
    const forcedAcceptErr = await brand.client.sponsorships
      .updateApplicationStatus(appRes.data.id, { status: 'ACCEPTED' })
      .catch((e) => e);
    expect(forcedAcceptErr.status).toBe(400);

    // Brand extends formal offer (OFFER_SENT) -> agreement created awaiting creator acceptance
    const offerSent = await brand.client.sponsorships.updateApplicationStatus(appRes.data.id, {
      status: 'OFFER_SENT',
      brandNotes: 'Proceeding with ₹40,000 fixed terms',
    });
    expect(offerSent.data.status).toBe('OFFER_SENT');

    const pendingAgreement = await CampaignAgreementModel.findOne({ campaignId: camp.data.id }).lean();
    expect(pendingAgreement?.brandAcceptedAt).toBeTruthy();
    expect(pendingAgreement?.creatorAcceptedAt).toBeUndefined();

    // Outsider cannot accept creator's offer
    await expect(
      outsider.client.sponsorships.respondToDirectOffer(appRes.data.id, { accept: true }),
    ).rejects.toThrow();

    // Creator explicitly accepts final agreement -> stores creatorAcceptedAt & version, creates workspace
    const acceptedOffer = await creator.client.sponsorships.respondToDirectOffer(appRes.data.id, {
      accept: true,
      note: 'Accepted all deliverables and usage license',
    });
    expect(acceptedOffer.data.application.status).toBe('ACCEPTED');
    expect(acceptedOffer.data.agreement?.creatorAcceptedAt).toBeTruthy();
    expect(acceptedOffer.data.agreement?.agreementVersion).toBe(1);
    const collabId = acceptedOffer.data.collaborationId!;

    // DEF-S5-02 on collaboration media + private download authorization
    const spoofedCollab = await request(server!)
      .post(`/api/v1/sponsorships/collaborations/${collabId}/media`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .attach('file', SPOOFED_PE_BINARY, { filename: 'deliverable.png', contentType: 'image/png' });
    expect(spoofedCollab.status).toBe(400);

    const validCollabImg = await request(server!)
      .post(`/api/v1/sponsorships/collaborations/${collabId}/media`)
      .set('Authorization', `Bearer ${creator.accessToken}`)
      .attach('file', VALID_PNG_BUFFER, { filename: 'thumbnail-preview.png', contentType: 'image/png' });
    expect(validCollabImg.status).toBe(201);
    uploadedStorageKeys.push(validCollabImg.body.data.key);

    // Creator creates linked unapproved VYONEX video & submits deliverable
    const pendingVideo = await VideoModel.create({
      creatorId: creator.user.id,
      title: 'Sponsored Cloud Launch Demo',
      description: 'Video awaiting Super Admin video moderation review.',
      category: 'Technology',
      originalLanguage: 'English',
      status: 'PENDING_REVIEW',
      storageProvider: 'local',
    });

    const ws = await creator.client.sponsorships.getWorkspace(collabId);
    const sub = await creator.client.sponsorships.submitContent(collabId, {
      deliverableId: ws.data.deliverables[0].id,
      submissionType: 'VIDEO',
      mediaUrl: validCollabImg.body.data.url,
      linkedVideoId: pendingVideo._id.toString(),
      caption: 'Submitted demo linked to pending video',
    });
    expect(sub.data.linkedVideoStatus).toBe('PENDING_REVIEW');

    // Verify private deliverable media download blocks outsider (403) & anonymous (401/403), allows brand (200)
    const subRelPath = toRelativeAppPath(validCollabImg.body.data.url);
    const anonSub = await request(server!).get(subRelPath);
    expect([401, 403]).toContain(anonSub.status);
    const outsiderSub = await request(server!)
      .get(subRelPath)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderSub.status).toBe(403);
    const brandSub = await request(server!)
      .get(subRelPath)
      .set('Authorization', `Bearer ${brand.accessToken}`);
    expect(brandSub.status).toBe(200);

    // Brand rejection requires >= 5 chars feedback; then Brand approves deliverable
    await expect(
      brand.client.sponsorships.reviewSubmission(sub.data.id, {
        reviewStatus: 'REJECTED',
        reviewFeedback: 'no',
      }),
    ).rejects.toThrow();

    await brand.client.sponsorships.reviewSubmission(sub.data.id, {
      reviewStatus: 'APPROVED',
      reviewFeedback: 'Brand approved content framing',
    });

    // DEF-S5-05: Sponsor approval MUST NOT bypass Super Admin video moderation before platform publication
    const bypassedPub = await creator.client.sponsorships
      .publishSubmissionToPlatform(sub.data.id)
      .catch((e) => e);
    expect(bypassedPub.status).toBe(403);

    // Once Super Admin video moderation approves VideoModel, publishSubmissionToPlatform succeeds
    await VideoModel.updateOne({ _id: pendingVideo._id }, { $set: { status: 'APPROVED', publishedAt: new Date() } });
    const published = await creator.client.sponsorships.publishSubmissionToPlatform(sub.data.id);
    expect(published.data.publishedToPlatformAt).toBeTruthy();

    // Super Admin submission moderation & audit logging + non-admin 403 check
    await expect(
      brand.client.admin.listAdminSubmissions(1, 20),
    ).rejects.toThrow();

    const adminSubs = await admin.client.admin.listAdminSubmissions(1, 20);
    expect(adminSubs.data.items.some((s) => s.id === sub.data.id)).toBe(true);
    const modRes = await admin.client.admin.moderateSubmission(sub.data.id, {
      adminModerationStatus: 'APPROVED',
      adminNotes: 'Disclosure compliant and video moderation passed',
    });
    expect(modRes.data.adminModerationStatus).toBe('APPROVED');
    const modLog = await AdminAuditLogModel.findOne({
      action: 'ADMIN_CAMPAIGN_SUBMISSION_MODERATED',
      targetId: sub.data.id,
    }).lean();
    expect(modLog).toBeTruthy();
  }, 45000);

  it('DEF-S5-04, DEF-S5-06 & Financial/CRM/Rewards/Subscription isolation: enforces 10% vs 5% separation, verified vs manual spend, per-campaign ROI, refunds, cross-business chat block, and expired trial 402', async () => {
    const brandA = await createUserClient('s5-fin-branda@vyonex.test', [ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const brandB = await createUserClient('s5-fin-brandb@vyonex.test', [ACCOUNT_ROLES.BRAND_ADVERTISER]);
    const creator = await createUserClient('s5-fin-creator@vyonex.test', [ACCOUNT_ROLES.INFLUENCER]);
    const customer = await createUserClient('s5-fin-buyer@vyonex.test', [ACCOUNT_ROLES.PROJECT_OWNER]);
    const admin = await createSuperAdminClient('s5-admin3@vyonex.test');

    const promotedVideo = await VideoModel.create({
      creatorId: creator.user.id,
      title: 'Enterprise ERP Case Study',
      description: 'Approved sponsorship promo video generating business enquiries.',
      category: 'Technology',
      originalLanguage: 'English',
      status: 'APPROVED',
      impressionsCount: 800,
      viewsCount: 300,
      likesCount: 40,
      commentsCount: 5,
      sharesCount: 5,
      savesCount: 10,
      storageProvider: 'local',
      publishedAt: new Date(),
    });

    const camp = await brandA.client.sponsorships.createCampaign({
      title: 'Enterprise ERP Lead Gen Campaign',
      description: 'Drive qualified B2B enquiries across Maharashtra for manufacturing ERP.',
      category: 'B2B Services',
      budgetAmount: 20000,
      compensationType: 'FIXED_PAYMENT',
      promotedVideoId: promotedVideo._id.toString(),
      deliverablesSummary: ['1 Case Study Video'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: true,
    });
    await admin.client.admin.moderateCampaign(camp.data.id, 'APPROVE');

    // Offer & Accept -> collaboration + 10% commission payment ledger
    const appRes = await creator.client.sponsorships.submitApplication(camp.data.id, {
      introduction: 'B2B manufacturing technology creator.',
      suitabilityReason: 'Decision-maker audience in Pune & Mumbai.',
      proposedPrice: 20000,
      expectedDeliverables: ['1 Case Study Video'],
      availability: 'Immediate',
    });
    await brandA.client.sponsorships.updateApplicationStatus(appRes.data.id, { status: 'OFFER_SENT' });
    const accepted = await creator.client.sponsorships.respondToDirectOffer(appRes.data.id, { accept: true });
    const collabId = accepted.data.collaborationId!;

    const ws = await brandA.client.sponsorships.getWorkspace(collabId);
    const payment = ws.data.payment!;
    expect(payment.agreedAmount).toBe(20000);
    expect(payment.agreedAmountPaise).toBe(2000000);
    // 10% default sponsorship commission (NOT Phase 2 5% project commission)
    expect(payment.platformCommissionAmount).toBe(2000);
    expect(payment.platformCommissionPaise).toBe(200000);
    expect(payment.netCreatorAmountPaise).toBe(1800000);
    expect(await ProjectCommissionLedgerModel.countDocuments()).toBe(0);

    // Contextual campaign collaboration chat: participants allowed, Brand B blocked (403)
    const chatRes = await brandA.client.sponsorships.openCollaborationChat(collabId);
    expect(chatRes.data.campaignContext?.campaignId).toBe(camp.data.id);
    await expect(brandB.client.sponsorships.openCollaborationChat(collabId)).rejects.toThrow();

    // Two-way cross-business isolation on analytics & payments
    const crossAnalyticsErr = await brandB.client.sponsorships
      .getCampaignAnalytics(camp.data.id)
      .catch((e) => e);
    expect(crossAnalyticsErr.status).toBe(403);
    await expect(brandB.client.sponsorships.listCampaignApplications(camp.data.id)).rejects.toThrow();

    // Brand A records MANUAL_EXTERNAL_RECORD -> DEF-S5-04: verifiedPaidExpenditure MUST STAY 0!
    await brandA.client.sponsorships.updatePaymentRecord(payment.id, {
      status: 'PAID',
      paymentProvider: 'MANUAL_EXTERNAL',
      verificationSource: 'MANUAL_EXTERNAL_RECORD',
      externalReference: 'NEFT77889900',
      note: 'Offline NEFT transfer sent to creator',
    });

    const brandAggBeforeAdmin = await brandA.client.sponsorships.getBrandAnalytics();
    expect(brandAggBeforeAdmin.data.verifiedPaidExpenditure).toBe(0);
    expect(brandAggBeforeAdmin.data.manualRecordedExpenditure).toBe(20000);

    // Affiliate clicks (1 valid + 1 suspicious excluded) + Phase 3 CRM CAMPAIGN leads
    await brandA.client.sponsorships.upsertAffiliateProgram(camp.data.id, {
      commissionModel: 'PERCENTAGE',
      commissionValue: 10,
      eligibleProducts: ['ERP Suite'],
      attributionWindowDays: 30,
      conversionConditions: 'Converted annual ERP contract',
    });
    const affLink = await creator.client.sponsorships.createAffiliateLink(
      camp.data.id,
      'https://vyonex.io/erp',
    );
    await AffiliateClickModel.create([
      {
        linkId: affLink.data.id,
        programId: affLink.data.programId,
        campaignId: camp.data.id,
        creatorUserId: creator.user.id,
        visitorHash: 'valid_visitor_1',
        isUniqueVisitor: true,
        suspiciousFlag: false,
      },
      {
        linkId: affLink.data.id,
        programId: affLink.data.programId,
        campaignId: camp.data.id,
        creatorUserId: creator.user.id,
        visitorHash: 'bot_visitor_2',
        isUniqueVisitor: true,
        suspiciousFlag: true,
      },
    ]);

    const enq1 = await customer.client.leads.submitEnquiry({
      businessUserId: brandA.user.id,
      source: 'CAMPAIGN',
      sourceEntityId: camp.data.id,
      customerName: 'Pune Auto Components',
      customerPhone: '+919822001122',
      location: { country: 'India', state: 'Maharashtra', city: 'Pune', pinCode: '411001' },
      productOrService: 'ERP Suite',
      requirementDescription: 'Requesting ERP onboarding proposal for 2 manufacturing plants.',
    });
    await brandA.client.leads.convertLead(enq1.data.id, {
      actualConvertedValuePaise: 5000000, // ₹50,000 verified CRM conversion
      note: 'Signed ERP subscription',
    });

    // DEF-S5-06: Per-campaign analytics aggregates video impressions/views, valid CTR, CRM leads, ROI separately
    const campStats = await brandA.client.sponsorships.getCampaignAnalytics(camp.data.id);
    expect(campStats.data.impressionsCount).toBe(800);
    expect(campStats.data.qualifiedViewsCount).toBe(300);
    expect(campStats.data.engagementCount).toBe(60);
    expect(campStats.data.affiliateUniqueClicks).toBe(1);
    expect(campStats.data.affiliateSuspiciousClicksExcluded).toBe(1);
    expect(campStats.data.enquiriesGenerated).toBe(1);
    expect(campStats.data.leadConversions).toBe(1);
    expect(campStats.data.convertedRevenueInr).toBe(50000);
    expect(campStats.data.verifiedSpendInr).toBe(0);
    expect(campStats.data.manualRecordedSpendInr).toBe(20000);
    expect(campStats.data.verifiedRoiPercent).toBeNull();
    expect(campStats.data.estimatedAttributedRoiPercent).toBe(150);

    // Reward idempotency: completing collaboration twice creates only 1 SPONSORSHIP_CAMPAIGN_COMPLETED reward tx
    await brandA.client.sponsorships.completeCollaboration(collabId);
    await brandA.client.sponsorships.completeCollaboration(collabId);
    const rewardTxCount = await RewardTransactionModel.countDocuments({
      userId: creator.user.id,
      activitySource: 'SPONSORSHIP_CAMPAIGN_COMPLETED',
    });
    expect(rewardTxCount).toBe(1);

    // Refund request -> Super Admin settles REFUNDED proportionally & leaves ProjectCommissionLedger untouched
    const refundReq = await brandA.client.sponsorships.requestPaymentRefund(payment.id, {
      refundAmountInr: 10000,
      reason: 'Agreed partial cancellation refund',
    });
    expect(refundReq.data.status).toBe('DISPUTED');

    const refunded = await admin.client.admin.reconcileCampaignRefund(payment.id, {
      status: 'REFUNDED',
      refundedAmount: 10000,
      refundReason: 'Partial refund reconciled',
      note: 'Admin settled partial 50% refund',
    });
    expect(refunded.data.status).toBe('REFUNDED');
    expect(refunded.data.refundedAmount).toBe(10000);
    expect(refunded.data.platformCommissionAmount).toBe(1000); // Proportionally adjusted from 2000 -> 1000
    expect(await ProjectCommissionLedgerModel.countDocuments()).toBe(0);

    // Requirement G: Expired sponsor MUST get 402 on protected campaign management/analytics routes
    await expireUserSubscription(brandA.user.id);
    const expiredCreateErr = await brandA.client.sponsorships
      .createCampaign({
        title: 'Blocked Expired Sponsor Campaign',
        description: 'Should be rejected with 402 when sponsor membership expired.',
        category: 'B2B Services',
        budgetAmount: 5000,
        compensationType: 'FIXED_PAYMENT',
        deliverablesSummary: ['1 Post'],
        platformRequirements: ['LINKEDIN'],
      })
      .catch((e) => e);
    expect(expiredCreateErr.status).toBe(402);

    const expiredAnalyticsErr = await brandA.client.sponsorships
      .getCampaignAnalytics(camp.data.id)
      .catch((e) => e);
    expect(expiredAnalyticsErr.status).toBe(402);

    // Billing & discovery remain accessible when expired
    const subMe = await brandA.client.subscriptions.getMySubscription();
    expect(subMe.data.subscription).toBeNull();
    const publicDiscovery = await brandA.client.sponsorships.discoverCampaigns({});
    expect(Array.isArray(publicDiscovery.data.items)).toBe(true);
  }, 90000);
});
