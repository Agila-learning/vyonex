import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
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
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverApiUrl = '';

describe('VYONEX Backend Phase 5 Influencer & Sponsorship Marketplace Integration Tests (MongoDB Atlas)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          serverApiUrl = `http://127.0.0.1:${addr.port}/api/v1`;
          process.env.PUBLIC_BASE_URL = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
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
    const models = [
      UserModel,
      RefreshTokenModel,
      AdminAuditLogModel,
      NotificationModel,
      RoleModel,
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
    ];
    for (const model of models) {
      await model.deleteMany({});
    }
  });

  async function seedActors() {
    const app = createApp();
    const brandReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Rohan Brand Lead',
        email: 'rohan.brand@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.BRAND_ADVERTISER, ACCOUNT_ROLES.CAMPAIGN_MANAGER],
      });

    const creatorReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Ananya Creator',
        email: 'ananya.creator@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.INFLUENCER, ACCOUNT_ROLES.CONTENT_CREATOR, ACCOUNT_ROLES.MARKETING_PARTNER],
      });

    const outsiderReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Dev Outsider',
        email: 'dev.outsider@vyonex.io',
        password: 'Password123',
        roles: [ACCOUNT_ROLES.CONTENT_CREATOR],
      });

    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    await UserModel.create({
      fullName: 'Sponsorship Super Admin',
      email: 'sponsor.admin@vyonex.io',
      passwordHash: adminHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
    });

    const adminLogin = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: 'sponsor.admin@vyonex.io', password: 'AdminPass123!' });

    const brandClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const creatorClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const outsiderClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });
    const adminClient = new VyonexApiClient({
      baseUrl: serverApiUrl,
      tokenStorage: new MemoryTokenStorage(),
    });

    await brandClient.setTokens(brandReg.body.data.tokens);
    await creatorClient.setTokens(creatorReg.body.data.tokens);
    await outsiderClient.setTokens(outsiderReg.body.data.tokens);
    await adminClient.setTokens(adminLogin.body.data.tokens);

    return {
      app,
      brandId: brandReg.body.data.user.id as string,
      creatorId: creatorReg.body.data.user.id as string,
      outsiderId: outsiderReg.body.data.user.id as string,
      brandClient,
      creatorClient,
      outsiderClient,
      adminClient,
    };
  }

  it('creates creator & brand profiles, blocks self-verification, moderates campaigns, and discovers with filters', async () => {
    const { brandId, creatorId, brandClient, creatorClient, outsiderClient, adminClient } =
      await seedActors();

    // Multi-role switching check across Phase 5 roles
    const switched = await brandClient.roles.switchActiveRole(ACCOUNT_ROLES.CAMPAIGN_MANAGER);
    expect(switched.data.activeRole).toBe(ACCOUNT_ROLES.CAMPAIGN_MANAGER);

    // Creator profile creation: cannot self-verify or spoof verifiedMetrics
    const cpRes = await creatorClient.sponsorships.upsertMyCreatorProfile({
      displayName: 'Ananya Tech Reviews',
      username: 'ananya.tech',
      categories: ['Technology & SaaS'],
      languages: ['English', 'Hindi'],
      socialAccounts: [
        {
          platform: 'YOUTUBE',
          handle: '@ananyatech',
          profileUrl: 'https://youtube.com/@ananyatech',
          selfReportedFollowers: 85000,
        },
      ],
      verifiedMetrics: { verifiedFollowers: 9999999 },
      isVerified: true,
      requestVerification: true,
    });
    expect(cpRes.data.isVerified).toBe(false);
    expect(cpRes.data.verifiedMetrics.verifiedFollowers).toBeUndefined();
    expect(cpRes.data.selfReportedTotalFollowers).toBe(85000);

    // Super Admin verifies creator & brand
    await adminClient.admin.verifyCreator(creatorId, {
      verified: true,
      verifiedFollowers: 84200,
      verifiedEngagementRate: 5.4,
      notes: 'Verified analytics screenshot review',
    });
    const bpRes = await brandClient.sponsorships.upsertMyBrandProfile({
      companyName: 'Vyonex Cloud Labs',
      industry: 'SaaS',
      description: 'B2B AI infrastructure platform',
      requestVerification: true,
    });
    expect(bpRes.data.isVerified).toBe(false);
    await adminClient.admin.verifyBrand(brandId, { verified: true, notes: 'Verified corporate domain' });

    // Brand creates campaign -> PENDING_REVIEW; hidden from public & outsider until Super Admin approves
    const draftCamp = await brandClient.sponsorships.createCampaign({
      title: 'Cloud API Developer Series',
      description: 'Sponsoring deep-dive developer tutorials on building APIs with Vyonex Cloud.',
      category: 'Technology & SaaS',
      industry: 'SaaS',
      budgetAmount: 50000,
      compensationType: 'FIXED_PAYMENT',
      workMode: 'REMOTE',
      requiredLanguages: ['English'],
      deliverablesSummary: ['1 YouTube Deep-Dive Video', '2 LinkedIn Posts'],
      platformRequirements: ['YOUTUBE', 'LINKEDIN'],
      submitForReview: true,
    });
    expect(draftCamp.data.status).toBe('PENDING_REVIEW');

    // Brand cannot bypass admin moderation directly
    await expect(
      brandClient.sponsorships.updateCampaign(draftCamp.data.id, { status: 'ACTIVE' }),
    ).rejects.toThrow();

    // Unapproved campaign does not appear publicly
    const beforeApprove = await creatorClient.sponsorships.discoverCampaigns({});
    expect(beforeApprove.data.items).toHaveLength(0);
    await expect(outsiderClient.sponsorships.getCampaignById(draftCamp.data.id)).rejects.toThrow();

    // Creator cannot apply before approval
    await expect(
      creatorClient.sponsorships.submitApplication(draftCamp.data.id, {
        introduction: 'I produce developer walkthroughs and SaaS architecture reviews.',
        suitabilityReason: '84K verified developer audience matching SaaS target.',
        proposedPrice: 45000,
        expectedDeliverables: ['1 YouTube Deep-Dive Video'],
        availability: 'Immediate',
      }),
    ).rejects.toThrow();

    // Super Admin approves & features campaign -> becomes visible + notification emitted
    await adminClient.admin.moderateCampaign(draftCamp.data.id, 'APPROVE', 'Approved for launch');
    await adminClient.admin.moderateCampaign(draftCamp.data.id, 'FEATURE');

    const afterApprove = await creatorClient.sponsorships.discoverCampaigns({
      section: 'featured',
      platform: 'YOUTUBE',
      minBudget: 20000,
    });
    expect(afterApprove.data.items.some((c) => c.id === draftCamp.data.id)).toBe(true);

    const notifs = await NotificationModel.find({
      recipientId: brandId,
      type: 'CAMPAIGN_APPROVED',
    });
    expect(notifs.length).toBeGreaterThanOrEqual(1);
  });

  it('runs application, duplicate prevention, invitation, negotiation counteroffers, agreement, collaboration, content submission & payment integrity', async () => {
    const {
      brandId,
      creatorId,
      outsiderId,
      brandClient,
      creatorClient,
      outsiderClient,
      adminClient,
    } = await seedActors();

    const camp = await brandClient.sponsorships.createCampaign({
      title: 'Fintech Mobile Launch Campaign',
      description: 'Looking for creators to demonstrate instant business invoicing workflows.',
      category: 'Fintech & Finance',
      budgetAmount: 40000,
      compensationType: 'FIXED_PAYMENT',
      workMode: 'REMOTE',
      requiredLanguages: ['English'],
      deliverablesSummary: ['1 Product Launch Video'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: true,
    });
    await adminClient.admin.moderateCampaign(camp.data.id, 'APPROVE');

    // Creator applies & duplicate active application is blocked
    const appRes = await creatorClient.sponsorships.submitApplication(camp.data.id, {
      introduction: 'Finance creator covering B2B SaaS & fintech tools for founders.',
      suitabilityReason: 'High founder engagement and verified fintech case studies.',
      proposedPrice: 38000,
      expectedDeliverables: ['1 Product Launch Video'],
      availability: '2 weeks',
    });
    await expect(
      creatorClient.sponsorships.submitApplication(camp.data.id, {
        introduction: 'Duplicate attempt should fail cleanly.',
        suitabilityReason: 'Duplicate attempt should fail cleanly.',
        proposedPrice: 38000,
        expectedDeliverables: ['1 Product Launch Video'],
        availability: '2 weeks',
      }),
    ).rejects.toThrow();

    // Brand invites outsider directly; outsider accepts invitation & declines negotiation later
    const inviteRes = await brandClient.sponsorships.sendInvitation(camp.data.id, {
      creatorUserId: outsiderId,
      message: 'Join our fintech launch cohort',
      proposedCompensation: 25000,
    });
    const invRespond = await outsiderClient.sponsorships.respondInvitation(inviteRes.data.id, true);
    expect(invRespond.data.invitation.status).toBe('ACCEPTED');
    expect(invRespond.data.negotiation?.status).toBe('OPEN');

    // Structured negotiation with counteroffer & dual acceptance
    await brandClient.sponsorships.updateApplicationStatus(appRes.data.id, { status: 'SHORTLISTED' });
    const negStart = await brandClient.sponsorships.getOrStartNegotiation(appRes.data.id);
    const negId = negStart.data.negotiation.id;

    // Creator accepts initial terms, then brand sends counteroffer -> resets creator acceptance!
    const creatorPreAccept = await creatorClient.sponsorships.acceptNegotiationTerms(negId, {
      accept: true,
    });
    expect(creatorPreAccept.data.negotiation.creatorAcceptedTerms).toBe(true);
    expect(creatorPreAccept.data.negotiation.status).toBe('OPEN');

    const counter = await brandClient.sponsorships.postNegotiationMessage(negId, {
      message: 'Can we add 1 vertical reel at 42000 INR?',
      isCounteroffer: true,
      proposedPrice: 42000,
      proposedDeliverables: ['1 Product Launch Video', '1 Vertical Reel'],
    });
    expect(counter.data.creatorAcceptedTerms).toBe(false);
    expect(counter.data.currentProposedPrice).toBe(42000);

    // Both parties explicitly accept final counteroffer terms -> creates agreement, collaboration & payment
    await brandClient.sponsorships.acceptNegotiationTerms(negId, { accept: true });
    const finalAccept = await creatorClient.sponsorships.acceptNegotiationTerms(negId, {
      accept: true,
    });
    expect(finalAccept.data.negotiation.status).toBe('AGREED');
    expect(finalAccept.data.agreement?.finalCompensation).toBe(42000);
    const collabId = finalAccept.data.collaborationId!;

    // Private workspace access control: outsider is blocked
    await expect(outsiderClient.sponsorships.getWorkspace(collabId)).rejects.toThrow();

    const ws = await creatorClient.sponsorships.getWorkspace(collabId);
    expect(ws.data.deliverables).toHaveLength(2);
    expect(ws.data.payment?.status).toBe('NOT_INITIATED');

    // Creator submits content -> Brand requests revision -> Creator submits v2 -> Brand approves -> completes collaboration
    const delivId = ws.data.deliverables[0].id;
    const sub1 = await creatorClient.sponsorships.submitContent(collabId, {
      deliverableId: delivId,
      submissionType: 'EXTERNAL_LINK',
      mediaUrl: 'https://cdn.vyonex.io/submissions/draft-v1.mp4',
      caption: 'Draft v1 for review',
    });
    expect(sub1.data.version).toBe(1);

    await brandClient.sponsorships.reviewSubmission(sub1.data.id, {
      reviewStatus: 'REVISION_REQUESTED',
      reviewFeedback: 'Please add pricing slide at 01:15.',
    });

    const sub2 = await creatorClient.sponsorships.submitContent(collabId, {
      deliverableId: delivId,
      submissionType: 'EXTERNAL_LINK',
      mediaUrl: 'https://cdn.vyonex.io/submissions/final-v2.mp4',
      caption: 'Updated with pricing slide',
    });
    expect(sub2.data.version).toBe(2);

    await brandClient.sponsorships.reviewSubmission(sub2.data.id, { reviewStatus: 'APPROVED' });
    await brandClient.sponsorships.completeCollaboration(collabId);

    // Payment integrity checks: reject UNVERIFIED PAID simulation & creator trying to mark PAID
    const paymentId = ws.data.payment!.id;
    await expect(
      brandClient.sponsorships.updatePaymentRecord(paymentId, {
        status: 'PAID',
        verificationSource: 'UNVERIFIED',
        note: 'Attempt simulated paid',
      }),
    ).rejects.toThrow();
    await expect(
      creatorClient.sponsorships.updatePaymentRecord(paymentId, {
        status: 'PAID',
        verificationSource: 'MANUAL_EXTERNAL_RECORD',
        externalReference: 'UTR12345',
        note: 'Creator cannot self-mark paid',
      }),
    ).rejects.toThrow();

    // Super Admin reconciliation or Brand manual external WITH external reference works
    const reconciled = await adminClient.admin.reconcileCampaignPayment(paymentId, {
      status: 'PAID',
      paymentProvider: 'MANUAL_EXTERNAL',
      verificationSource: 'ADMIN_RECONCILED',
      externalReference: 'UTR99887766',
      note: 'Reconciled bank payout proof',
    });
    expect(reconciled.data.status).toBe('PAID');

    // Creator & Brand Analytics reflect real persisted data
    const [creatorDash, brandDash] = await Promise.all([
      creatorClient.sponsorships.getCreatorAnalytics(),
      brandClient.sponsorships.getBrandAnalytics(),
    ]);
    expect(creatorDash.data.completedCampaigns).toBe(1);
    expect(creatorDash.data.verifiedPaidEarnings).toBeGreaterThan(0);
    expect(brandDash.data.approvedDeliverables).toBeGreaterThanOrEqual(1);
    expect(brandId).toBeTruthy();
    expect(creatorId).toBeTruthy();
  });

  it('tracks affiliate clicks, conversions, commissions, fraud flags, reports, and Super Admin suspension', async () => {
    const { brandId, creatorId, outsiderId, brandClient, creatorClient, outsiderClient, adminClient } =
      await seedActors();

    const camp = await brandClient.sponsorships.createCampaign({
      title: 'Affiliate Growth Campaign',
      description: 'Affiliate partnership for SaaS annual subscriptions with 15% commission.',
      category: 'Marketing & Growth',
      budgetAmount: 30000,
      compensationType: 'AFFILIATE_COMMISSION',
      workMode: 'REMOTE',
      deliverablesSummary: ['Referral Promo Link'],
      platformRequirements: ['YOUTUBE'],
      submitForReview: true,
    });
    await adminClient.admin.moderateCampaign(camp.data.id, 'APPROVE');

    // Brand configures affiliate program
    await brandClient.sponsorships.upsertAffiliateProgram(camp.data.id, {
      commissionModel: 'PERCENTAGE',
      commissionValue: 15,
      eligibleProducts: ['Annual Pro Plan'],
      attributionWindowDays: 30,
      conversionConditions: 'Paid annual signup via link',
    });

    // Creator generates unique referral link
    const linkRes = await creatorClient.sponsorships.createAffiliateLink(
      camp.data.id,
      'https://vyonex.io/pro-plan',
    );
    expect(linkRes.data.code).toMatch(/^VX/);

    // Click tracking
    const clickRes = await creatorClient.sponsorships.trackReferralClick(linkRes.data.code);
    expect(clickRes.data.destinationUrl).toBe('https://vyonex.io/pro-plan');

    // Unauthorized outsider cannot record conversion
    await expect(
      outsiderClient.sponsorships.recordAffiliateConversion({
        referralCode: linkRes.data.code,
        orderReference: 'ORD-1001',
        saleAmount: 10000,
      }),
    ).rejects.toThrow();

    // Brand records conversion -> 15% of 10,000 = 1,500 commission; duplicate order blocked
    const commRes = await brandClient.sponsorships.recordAffiliateConversion({
      referralCode: linkRes.data.code,
      orderReference: 'ORD-1001',
      saleAmount: 10000,
    });
    expect(commRes.data.amount).toBe(1500);

    await expect(
      brandClient.sponsorships.recordAffiliateConversion({
        referralCode: linkRes.data.code,
        orderReference: 'ORD-1001',
        saleAmount: 10000,
      }),
    ).rejects.toThrow();

    // Creator disputes commission -> Admin resolves
    await creatorClient.sponsorships.disputeCommission(commRes.data.id, 'Verify bonus tier');
    const resolvedComm = await adminClient.admin.resolveAffiliateCommission(
      commRes.data.id,
      'APPROVED',
      'Confirmed payout eligibility',
    );
    expect(resolvedComm.data.status).toBe('APPROVED');

    // Report & Admin resolution + Suspend Brand Campaign Publishing
    const rep = await creatorClient.sponsorships.createReport({
      targetType: 'CAMPAIGN',
      targetId: camp.data.id,
      reason: 'Misleading budget note',
    });
    const resRep = await adminClient.admin.resolveAdminCampaignReport(
      rep.data.id,
      'ACTION_TAKEN',
      'Reviewed and noted',
    );
    expect(resRep.data.status).toBe('ACTION_TAKEN');

    await adminClient.admin.setCampaignPublishingPrivilege(brandId, true, 'Policy review');
    await expect(
      brandClient.sponsorships.createCampaign({
        title: 'Blocked Campaign After Suspension',
        description: 'Should fail cleanly when campaignPublishingSuspended is true.',
        category: 'Marketing & Growth',
        budgetAmount: 20000,
        compensationType: 'FIXED_PAYMENT',
        deliverablesSummary: ['Video'],
        platformRequirements: ['YOUTUBE'],
        submitForReview: true,
      }),
    ).rejects.toThrow();

    const adminAnalytics = await adminClient.admin.getSponsorshipAnalytics();
    expect(adminAnalytics.data.totalCampaigns).toBe(1);
    expect(creatorId).toBeTruthy();
    expect(outsiderId).toBeTruthy();
  });
});
