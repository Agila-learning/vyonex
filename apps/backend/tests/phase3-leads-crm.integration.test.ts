import crypto from 'crypto';
import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES, AccountRole } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { BusinessLeadModel } from '../src/modules/leads/models/businessLead.model';
import { BusinessTeamMemberModel } from '../src/modules/leads/models/businessTeamMember.model';
import { LeadActivityModel } from '../src/modules/leads/models/leadActivity.model';
import { LeadAssignmentModel } from '../src/modules/leads/models/leadAssignment.model';
import { LeadEnquirySettingModel } from '../src/modules/leads/models/leadEnquirySetting.model';
import { LeadReportModel } from '../src/modules/leads/models/leadReport.model';
import { LeadStatusHistoryModel } from '../src/modules/leads/models/leadStatusHistory.model';
import { leadService } from '../src/modules/leads/services/lead.service';
import { ConversationModel } from '../src/modules/messaging/models/conversation.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { notificationService } from '../src/modules/notifications/notification.service';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectCommissionLedgerModel } from '../src/modules/projects/models/projectCommissionLedger.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { RewardTransactionModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionModel, SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverApiUrl = '';

async function createUserClient(
  email: string,
  roles: AccountRole[] = [ACCOUNT_ROLES.COMPANY_OWNER],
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
  });
  await UserModel.updateOne(
    { _id: reg.data.user.id },
    { $set: { isEmailVerified: true, isVerified: true, businessName: `${email.split('@')[0]} Pvt Ltd` } },
  );
  return { client, user: reg.data.user };
}

async function createSuperAdminClient(email: string) {
  const hash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'Lead Governance Admin',
    email,
    passwordHash: hash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    isEmailVerified: true,
    isVerified: true,
    onboardingCompleted: true,
  });

  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 30000,
  });
  await client.admin.login({ email, password: 'AdminPass@123' });
  return { client, admin };
}

async function expireUserTrialAndSubscription(userId: string) {
  const past = new Date(Date.now() - 48 * 60 * 60 * 1000);
  await SubscriptionTrialModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', trialEndedAt: past, endsAt: past } },
  );
  await SubscriptionModel.updateMany(
    { userId },
    { $set: { status: 'EXPIRED', currentPeriodEnd: past } },
  );
}

describe('VYONEX Phase 3: Client Acquisition, Lead Management & Business CRM Integration Tests (vyonex_test)', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    await subscriptionService.ensureDefaultPlansAndConfig();
    await entitlementService.ensureDefaultEntitlements();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server!.address();
    if (!addr || typeof addr === 'string') throw new Error('Server address missing');
    serverApiUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  }, 60000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await teardownAtlasTestEnvironment();
  });

  beforeEach(async () => {
    await Promise.all([
      BusinessLeadModel.deleteMany({}),
      LeadActivityModel.deleteMany({}),
      LeadStatusHistoryModel.deleteMany({}),
      LeadAssignmentModel.deleteMany({}),
      LeadEnquirySettingModel.deleteMany({}),
      BusinessTeamMemberModel.deleteMany({}),
      LeadReportModel.deleteMany({}),
      AdminAuditLogModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      ConversationModel.deleteMany({}),
      VideoModel.deleteMany({}),
      ProjectModel.deleteMany({}),
      ProjectCommissionLedgerModel.deleteMany({}),
      RewardTransactionModel.deleteMany({}),
      SubscriptionTrialModel.deleteMany({}),
      SubscriptionModel.deleteMany({}),
      ProfileModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);
  });

  it('supports public enquiries from profile, video, product & project even when business subscription is expired, while enforcing guest token & anti-spam rules', async () => {
    const biz = await createUserClient('biz-owner@vyonex.test');
    const customer = await createUserClient('buyer-user@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);

    // Expire business owner's subscription BEFORE visitor submits enquiries
    await expireUserTrialAndSubscription(biz.user.id);

    // 1. Business CRM routes MUST be blocked with 402 while subscription expired
    const blockedRes = await biz.client.leads.listLeads().catch((err) => err);
    expect(blockedRes.status).toBe(402);

    // 2. Public guest enquiry on Business Profile MUST STILL SUCCEED (201)
    const guestClient = new VyonexApiClient({ baseUrl: serverApiUrl, timeoutMs: 30000 });
    const guestEnq = await guestClient.leads.submitEnquiry({
      businessUserId: biz.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Aarav Traders',
      customerPhone: '+919876543210',
      customerEmail: 'aarav@traders.in',
      location: { country: 'India', state: 'Tamil Nadu', city: 'Chennai', pinCode: '600001' },
      productOrService: 'Cloud Accounting Suite',
      requirementDescription: 'Need multi-branch GST invoicing setup for 15 retail outlets in Tamil Nadu.',
      preferredContactMethod: 'PHONE',
    });

    expect(guestEnq.data.referenceNumber).toMatch(/^VX-ENQ-[A-F0-9]{8}$/);
    expect(guestEnq.data.isGuestSubmission).toBe(true);
    expect(guestEnq.data.guestLookupToken).toBeTruthy();

    // Verify ONLY hashed lookup token stored in MongoDB
    const rawDoc = await BusinessLeadModel.findById(guestEnq.data.id).select('+guestLookupTokenHash').lean();
    expect(rawDoc?.guestLookupTokenHash).toBeTruthy();
    expect(rawDoc?.guestLookupTokenHash).not.toBe(guestEnq.data.guestLookupToken);
    expect(rawDoc?.guestLookupTokenHash).toBe(
      crypto.createHash('sha256').update(guestEnq.data.guestLookupToken!).digest('hex'),
    );

    // 3. Guest lookup MUST fail by reference number alone or wrong token
    const noTokenErr = await guestClient.leads
      .getEnquiryByReference(guestEnq.data.referenceNumber)
      .catch((e) => e);
    expect(noTokenErr.status).toBe(403);

    const badTokenErr = await guestClient.leads
      .getEnquiryByReference(guestEnq.data.referenceNumber, 'invalid_token_1234')
      .catch((e) => e);
    expect(badTokenErr.status).toBe(403);

    // Correct token returns strictly projected CustomerEnquiryItem
    const verifiedGuestLookup = await guestClient.leads.getEnquiryByReference(
      guestEnq.data.referenceNumber,
      guestEnq.data.guestLookupToken,
    );
    expect(verifiedGuestLookup.data.referenceNumber).toBe(guestEnq.data.referenceNumber);
    expect((verifiedGuestLookup.data as unknown as Record<string, unknown>).internalNotes).toBeUndefined();

    // 4. Video enquiry respects enquiriesEnabled flag & links sourceEntityId
    const videoActive = await VideoModel.create({
      creatorId: biz.user.id,
      title: 'Solar Pump Manufacturing Showcase',
      description: 'Solar water pumps for agriculture',
      category: 'Manufacturing',
      enquiriesEnabled: true,
      status: 'PUBLISHED',
    });
    const videoDisabled = await VideoModel.create({
      creatorId: biz.user.id,
      title: 'Internal Keynote Only',
      description: 'Keynote session',
      category: 'Manufacturing',
      enquiriesEnabled: false,
      status: 'PUBLISHED',
    });

    const videoEnq = await customer.client.leads.submitEnquiry({
      businessUserId: biz.user.id,
      source: 'BUSINESS_VIDEO',
      sourceEntityId: videoActive._id.toString(),
      customerName: 'Kavya Infra',
      customerPhone: '9845012345',
      location: { country: 'India', state: 'Karnataka', city: 'Bengaluru', pinCode: '560001' },
      requirementDescription: 'Looking for 50 units of 5HP solar agricultural pumps.',
      preferredContactMethod: 'VYONEX_CHAT',
    });
    expect(videoEnq.data.source).toBe('BUSINESS_VIDEO');
    expect(videoEnq.data.sourceLabel).toContain('Solar Pump');

    const disabledErr = await customer.client.leads
      .submitEnquiry({
        businessUserId: biz.user.id,
        source: 'BUSINESS_VIDEO',
        sourceEntityId: videoDisabled._id.toString(),
        customerName: 'Kavya Infra',
        customerPhone: '9845012345',
        location: { country: 'India' },
        requirementDescription: 'Trying to enquire on a disabled video.',
      })
      .catch((e) => e);
    expect(disabledErr.status).toBe(400);

    // 5. Validation rejects invalid Indian phone or PIN
    const badPhoneRes = await request(serverApiUrl)
      .post('/leads/enquiries')
      .send({
        businessUserId: biz.user.id,
        source: 'DIRECT_ENQUIRY',
        customerName: 'Bad Phone User',
        customerPhone: '12345',
        location: { country: 'India', pinCode: '110001' },
        requirementDescription: 'Testing invalid Indian phone rejection rule.',
      });
    expect(badPhoneRes.status).toBe(400);

    // 6. Configurable duplicate detection flags repeat within window & 429 daily cap
    const repeatVideoEnq = await customer.client.leads.submitEnquiry({
      businessUserId: biz.user.id,
      source: 'BUSINESS_VIDEO',
      sourceEntityId: videoActive._id.toString(),
      customerName: 'Kavya Infra',
      customerPhone: '+919845012345',
      location: { country: 'India', state: 'Karnataka' },
      requirementDescription: 'Follow-up video enquiry from the same phone number.',
    });
    const repeatDoc = await BusinessLeadModel.findById(repeatVideoEnq.data.id).lean();
    expect(repeatDoc?.isDuplicateFlagged).toBe(true);
    expect(repeatDoc?.duplicateOfLeadId?.toString()).toBe(videoEnq.data.id);

    // Authenticated sender can track via getMyEnquiries
    const myEnquiries = await customer.client.leads.getMyEnquiries();
    expect(myEnquiries.data.items.length).toBeGreaterThanOrEqual(2);
    expect(
      myEnquiries.data.items.every(
        (item) => (item as unknown as Record<string, unknown>).internalNotes === undefined,
      ),
    ).toBe(true);

    // Audit A.7: Expired owner still has billing, account, policies & privacy export access
    const expiredSubMe = await biz.client.subscriptions.getMySubscription();
    expect(expiredSubMe.data.subscription).toBeNull();
    const expiredProfileMe = await biz.client.users.getMyProfile();
    expect(expiredProfileMe.data.id).toBe(biz.user.id);
    const bizTokens = await biz.client.getTokens();
    const exportRes = await request(serverApiUrl)
      .get('/users/me/export')
      .set('Authorization', `Bearer ${bizTokens!.accessToken}`);
    expect(exportRes.status).toBe(200);
    const policiesRes = await request(serverApiUrl).get('/users/policies');
    expect(policiesRes.status).toBe(200);

    // Audit B.7 & B.8: Daily per-sender anti-spam limit (429) & non-leaking errors
    await LeadEnquirySettingModel.updateOne(
      { businessUserId: biz.user.id },
      { $set: { maxEnquiriesPerSenderPerDay: 1 } },
    );
    const spamLimitRes = await request(serverApiUrl)
      .post('/leads/enquiries')
      .send({
        businessUserId: biz.user.id,
        source: 'BUSINESS_PROFILE',
        customerName: 'Aarav Traders',
        customerPhone: '+919876543210',
        location: { country: 'India' },
        requirementDescription: 'Exceeding daily enquiry limit for anti-spam test.',
      });
    expect(spamLimitRes.status).toBe(429);
    expect(JSON.stringify(spamLimitRes.body)).not.toContain('+919876543210');
    expect(JSON.stringify(spamLimitRes.body)).not.toContain('aarav@traders.in');

    // Audit D.1 & D.2: Public profile & video feed expose zero private lead contact details
    const publicProf = await customer.client.profiles.getByIdOrUsername(biz.user.id);
    expect(JSON.stringify(publicProf.data)).not.toContain('+919876543210');
    expect(JSON.stringify(publicProf.data)).not.toContain('aarav@traders.in');
    const publicFeed = await customer.client.videos.getFeed({ tab: 'for_you' });
    expect(JSON.stringify(publicFeed.data)).not.toContain('+919876543210');
    expect(JSON.stringify(publicFeed.data)).not.toContain('aarav@traders.in');
  }, 45000);

  it('enforces team member scoping, immediate revocation, cross-business isolation, follow-ups, conversion without Phase 2 commission, lead chat, analytics, and audited admin reveals', async () => {
    const owner = await createUserClient('owner-crm@vyonex.test');
    const otherBiz = await createUserClient('rival-biz@vyonex.test');
    const salesRep = await createUserClient('sales-rep@vyonex.test', [ACCOUNT_ROLES.FREELANCER]);
    const customer = await createUserClient('client-buyer@vyonex.test', [ACCOUNT_ROLES.PROJECT_OWNER]);

    // Give customer and owner active trial via fresh registration (7-day trial starts at register,
    // plus let's verify active access works seamlessly)
    const project = await ProjectModel.create({
      ownerId: owner.user.id,
      title: 'Warehouse Automation ERP',
      shortDescription: 'Warehouse ERP implementation',
      detailedDescription: 'Full end-to-end warehouse automation project.',
      category: 'Technology & Software',
      expectedDuration: '3 months',
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });

    // Submit 2 enquiries for owner (1 project marketplace, 1 product service)
    const lead1Res = await customer.client.leads.submitEnquiry({
      businessUserId: owner.user.id,
      source: 'PROJECT_MARKETPLACE',
      sourceEntityId: project._id.toString(),
      customerName: 'Rohan Industries',
      customerPhone: '+919820011223',
      customerEmail: 'rohan@industries.in',
      location: { country: 'India', state: 'Maharashtra', city: 'Pune', pinCode: '411001' },
      productOrService: 'Warehouse WMS Module',
      enquiryCategory: 'Information Technology',
      requirementDescription: 'Requesting quotation for custom barcode & GST inventory integration.',
      preferredContactMethod: 'VYONEX_CHAT',
    });

    const lead2Res = await customer.client.leads.submitEnquiry({
      businessUserId: owner.user.id,
      source: 'PRODUCT_SERVICE',
      customerName: 'Meera Logistics',
      customerPhone: '+919911223344',
      location: { country: 'India', state: 'Gujarat', city: 'Ahmedabad', pinCode: '380001' },
      productOrService: 'Fleet Telemetry',
      enquiryCategory: 'Logistics and Transportation',
      requirementDescription: 'Need fleet GPS + temperature alert dashboard for 40 cold-chain trucks.',
      preferredContactMethod: 'PHONE',
    });

    // Two-way Cross-business isolation check (Business B <-> Business A)
    const crossErr = await otherBiz.client.leads.getLeadById(lead1Res.data.id).catch((e) => e);
    expect(crossErr.status).toBe(403);
    const otherBizLead = await customer.client.leads.submitEnquiry({
      businessUserId: otherBiz.user.id,
      source: 'BUSINESS_PROFILE',
      customerName: 'Zara Textiles',
      customerPhone: '+919700112233',
      location: { country: 'India', state: 'Tamil Nadu', city: 'Coimbatore' },
      requirementDescription: 'Inquiry exclusively belonging to Business B.',
    });
    const reverseCrossErr = await owner.client.leads.getLeadById(otherBizLead.data.id).catch((e) => e);
    expect(reverseCrossErr.status).toBe(403);

    // Owner updates internal notes, estimated value & reply on Lead 1
    await owner.client.leads.updateLead(lead1Res.data.id, {
      estimatedDealValuePaise: 25000000, // ₹2,50,000
      internalNotes: 'CONFIDENTIAL MARGIN: 32% internal discount floor',
      customerVisibleResponse: 'Thank you Rohan Industries, sharing initial proposal by 5 PM.',
    });

    // Customer tracking MUST see customerVisibleResponse and NEVER see internalNotes or deal values
    const customerList = await customer.client.leads.getMyEnquiries();
    const trackedLead1 = customerList.data.items.find((i) => i.id === lead1Res.data.id);
    expect(trackedLead1?.customerVisibleResponse).toContain('initial proposal');
    expect((trackedLead1 as unknown as Record<string, unknown>).internalNotes).toBeUndefined();
    expect((trackedLead1 as unknown as Record<string, unknown>).estimatedDealValuePaise).toBeUndefined();

    // Add salesRep as team member scoped ONLY to assigned leads (canViewAllLeads: false)
    await owner.client.leads.addTeamMember({
      memberUserId: salesRep.user.id,
      memberRoleTitle: 'Regional Sales Rep',
      canViewAllLeads: false,
      canEditAssignedLeads: true,
      canAssignLeads: false,
      canViewAnalytics: false,
    });

    // Before assignment, salesRep CANNOT see Lead 1 or Lead 2
    const unAssignedErr = await salesRep.client.leads.getLeadById(lead1Res.data.id).catch((e) => e);
    expect(unAssignedErr.status).toBe(403);

    // Assign Lead 1 to salesRep
    await owner.client.leads.assignLead(lead1Res.data.id, {
      assignedToUserId: salesRep.user.id,
      note: 'High-priority Maharashtra deal',
    });

    const repList = await salesRep.client.leads.listLeads({ businessUserId: owner.user.id });
    expect(repList.data.items.some((l) => l.id === lead1Res.data.id)).toBe(true);
    expect(repList.data.items.some((l) => l.id === lead2Res.data.id)).toBe(false);

    // salesRep schedules a follow-up in the past so overdue reminder fires cleanly once
    const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const actRes = await salesRep.client.leads.addActivity(lead1Res.data.id, {
      activityType: 'PHONE_CALL',
      description: 'Confirm warehouse barcode scanner specs',
      scheduledAt: pastIso,
      isCompleted: false,
    });
    expect(actRes.data.id).toBeTruthy();

    // Audit F.4: Simulate failed notification dispatch -> logged & recoverable on retry
    const notifySpy = vi
      .spyOn(notificationService, 'notify')
      .mockRejectedValueOnce(new Error('Simulated transient notification failure'));
    const failedPassCount = await leadService.dispatchDueFollowUpReminders();
    expect(failedPassCount).toBe(0);
    notifySpy.mockRestore();

    const firstReminderCount = await leadService.dispatchDueFollowUpReminders();
    const secondReminderCount = await leadService.dispatchDueFollowUpReminders();
    expect(firstReminderCount).toBeGreaterThanOrEqual(1);
    expect(secondReminderCount).toBe(0); // Idempotent: never duplicates

    // Complete follow-up
    await salesRep.client.leads.updateFollowUp(lead1Res.data.id, actRes.data.id, {
      isCompleted: true,
      outcome: 'Specs finalized over call',
    });

    // Audit C.6: salesRep opens lead chat while active, then MUST immediately lose chat access upon revocation
    const repConvRes = await salesRep.client.leads.openLeadChat(lead1Res.data.id);
    expect(repConvRes.data.leadId).toBe(lead1Res.data.id);
    const repConvBeforeRevoke = await salesRep.client.messages.getConversation(repConvRes.data.id);
    expect(repConvBeforeRevoke.data.id).toBe(repConvRes.data.id);

    // Revoke salesRep immediately -> MUST block subsequent lead read AND lead chat!
    await owner.client.leads.revokeTeamMember(salesRep.user.id);
    const afterRevokeErr = await salesRep.client.leads.getLeadById(lead1Res.data.id).catch((e) => e);
    expect(afterRevokeErr.status).toBe(403);
    const revokedChatErr = await salesRep.client.messages.getConversation(repConvRes.data.id).catch((e) => e);
    expect(revokedChatErr.status).toBe(403);
    const revokedInbox = await salesRep.client.messages.listConversations();
    expect(revokedInbox.data.items.some((c) => c.id === repConvRes.data.id)).toBe(false);

    // Open VYONEX chat from Lead 1 as Business Owner -> links Conversation with leadId
    const convRes = await owner.client.leads.openLeadChat(lead1Res.data.id);
    expect(convRes.data.leadId).toBe(lead1Res.data.id);

    // Status progression & Conversion
    await owner.client.leads.updateLeadStatus(lead1Res.data.id, { status: 'CONTACTED' });
    await owner.client.leads.updateLeadStatus(lead1Res.data.id, { status: 'QUALIFIED' });
    const converted = await owner.client.leads.convertLead(lead1Res.data.id, {
      actualConvertedValuePaise: 22000000, // ₹2,20,000
      customerVisibleResponse: 'Deal confirmed! Onboarding scheduled.',
      note: 'Signed annual contract',
    });
    expect(converted.data.status).toBe('CONVERTED');
    expect(converted.data.actualConvertedValuePaise).toBe(22000000);

    // Verify CRM conversion created ZERO Phase 2 commissions or Phase 6C reward transactions!
    expect(await ProjectCommissionLedgerModel.countDocuments()).toBe(0);
    expect(await RewardTransactionModel.countDocuments()).toBe(0);

    // Owner analytics check
    const analytics = await owner.client.leads.getAnalyticsOverview('30d');
    expect(analytics.data.overview.totalLeads).toBe(2);
    expect(analytics.data.overview.convertedLeads).toBe(1);
    expect(analytics.data.revenue.convertedDealValuePaise).toBe(22000000);
    expect(analytics.data.conversionRatePercent).toBe(50);

    // Owner reports Lead 2 as spam -> Super Admin reviews & inspects masked contact
    await owner.client.leads.reportLead(lead2Res.data.id, {
      reason: 'Suspicious spam number',
      details: 'Repeated automated calls',
    });

    const superAdmin = await createSuperAdminClient('superadmin-crm@vyonex.test');
    const adminLeads = await superAdmin.client.admin.listAdminLeads({ page: 1, limit: 10 });
    const adminLead1 = adminLeads.data.items.find((i) => i.id === lead1Res.data.id);
    expect(adminLead1?.maskedPhone).not.toBe('+919820011223');
    expect(adminLead1?.maskedPhone).toContain('******1223');
    expect(adminLead1?.maskedEmail).toBe('r***@industries.in');

    // Reveal contact requires valid reason and records audit log
    const shortReasonErr = await superAdmin.client.admin
      .revealAdminLeadContact(lead1Res.data.id, 'no')
      .catch((e) => e);
    expect(shortReasonErr.status).toBe(400);

    const revealed = await superAdmin.client.admin.revealAdminLeadContact(
      lead1Res.data.id,
      'Verifying compliance complaint for lead VX-ENQ',
    );
    expect(revealed.data.customerPhone).toBe('+919820011223');

    const auditEntry = await AdminAuditLogModel.findOne({
      action: 'ADMIN_LEAD_CONTACT_REVEAL',
      targetId: lead1Res.data.id,
    }).lean();
    expect(auditEntry).toBeTruthy();

    // Resolve spam report -> marks lead2 SPAM
    const adminReports = await superAdmin.client.admin.listLeadReports('OPEN');
    expect(adminReports.data.items.length).toBeGreaterThanOrEqual(1);
    await superAdmin.client.admin.resolveLeadReport(adminReports.data.items[0].id, {
      status: 'ACTION_TAKEN',
      resolutionNotes: 'Confirmed spam enquiry',
      markLeadAsSpam: true,
    });
    const lead2After = await BusinessLeadModel.findById(lead2Res.data.id).lean();
    expect(lead2After?.status).toBe('SPAM');

    // Audit A.5 / C.5: Re-add salesRep, expire owner subscription -> rep MUST get 402
    await owner.client.leads.addTeamMember({
      memberUserId: salesRep.user.id,
      canViewAllLeads: true,
      canEditAssignedLeads: true,
      canAssignLeads: false,
      canViewAnalytics: true,
    });
    await expireUserTrialAndSubscription(owner.user.id);
    const expiredOwnerTeamErr = await salesRep.client.leads
      .listLeads({ businessUserId: owner.user.id })
      .catch((e) => e);
    expect(expiredOwnerTeamErr.status).toBe(402);
  }, 60000);
});
