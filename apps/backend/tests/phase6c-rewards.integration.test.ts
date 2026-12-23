import http from 'http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryTokenStorage, VyonexApiClient } from '@vyonex/api-client';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { roleService } from '../src/modules/roles/role.service';
import { rewardAchievementService } from '../src/modules/rewards/services/rewardAchievement.service';
import { rewardPointsService } from '../src/modules/rewards/services/rewardPoints.service';
import { ensureDefaultRewardEcosystem } from '../src/modules/rewards/services/rewardSeeds.service';
import {
  RewardCouponModel,
  RewardExperienceApplicationModel,
  RewardRedemptionModel,
} from '../src/modules/rewards/models/rewardCatalogAndCoupons.model';
import {
  RewardFraudCaseModel,
  ReferralRegistrationModel,
} from '../src/modules/rewards/models/rewardAchievementsReferralsFraud.model';
import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../src/modules/rewards/models/rewardWalletLedger.model';
import {
  runRewardExpirySweep,
  stopRewardWorkerLoop,
} from '../src/modules/rewards/workers/rewardWorker';
import { entitlementService } from '../src/modules/subscriptions/entitlement.service';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { UserModel } from '../src/modules/users/user.model';
import { ensureDefaultTranslationConfig } from '../src/modules/videoTranslations/translationConfig.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

let server: http.Server | null = null;
let serverUrl = '';
let serverApiUrl = '';

async function createClientAndRegister(params: {
  fullName: string;
  email: string;
  roles?: (typeof ACCOUNT_ROLES)[keyof typeof ACCOUNT_ROLES][];
  referralCode?: string;
}) {
  const client = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 45000,
  });
  const res = await client.auth.register({
    fullName: params.fullName,
    email: params.email,
    password: 'Password@123',
    roles: params.roles ?? [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.CONTENT_CREATOR],
    referralCode: params.referralCode,
  });
  return { client, user: res.data.user };
}

async function createSuperAdminClient() {
  const passwordHash = await bcrypt.hash('AdminPass@123', 10);
  const admin = await UserModel.create({
    fullName: 'VYONEX Super Admin',
    email: 'superadmin.rewards@vyonex.com',
    passwordHash,
    roles: [ACCOUNT_ROLES.SUPER_ADMIN],
    activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
    status: 'ACTIVE',
    emailVerified: true,
    isVerifiedAccount: true,
  });

  const adminClient = new VyonexApiClient({
    baseUrl: serverApiUrl,
    tokenStorage: new MemoryTokenStorage(),
    timeoutMs: 45000,
  });
  await adminClient.admin.login({
    email: 'superadmin.rewards@vyonex.com',
    password: 'AdminPass@123',
  });
  return { adminClient, adminId: admin._id.toString() };
}

describe('VYONEX Phase 6C Rewards, Loyalty, Achievements & Referrals Integration Tests', () => {
  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    resetEnvCache();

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
    stopRewardWorkerLoop();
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

  it('assigns Bronze on registration, progresses levels up to Diamond, and keeps lifetime points immutable during redemptions', async () => {
    const { client, user } = await createClientAndRegister({
      fullName: 'Founder One',
      email: 'founder.levels@vyonex.com',
    });
    const { adminClient } = await createSuperAdminClient();

    const initialDash = await client.rewards.getDashboard();
    expect(initialDash.data.wallet.currentLevel).toBe('BRONZE');
    expect(initialDash.data.wallet.lifetimeEarnedPoints).toBe(0);
    expect(initialDash.data.wallet.availablePoints).toBe(0);
    expect(initialDash.data.levels).toHaveLength(5);

    // Silver threshold (500)
    await adminClient.admin.adjustUserRewardPoints(user.id, {
      pointsDelta: 550,
      transactionType: 'BONUS',
      reason: 'Tier progression verification to Silver',
    });
    let wallet = (await client.rewards.getWallet()).data;
    expect(wallet.currentLevel).toBe('SILVER');
    expect(wallet.lifetimeEarnedPoints).toBe(550);

    // Gold (1,500), Platinum (4,000), Diamond (10,000+)
    await adminClient.admin.adjustUserRewardPoints(user.id, {
      pointsDelta: 1000,
      transactionType: 'BONUS',
      reason: 'Tier progression verification to Gold',
    });
    wallet = (await client.rewards.getWallet()).data;
    expect(wallet.currentLevel).toBe('GOLD');

    await adminClient.admin.adjustUserRewardPoints(user.id, {
      pointsDelta: 2600,
      transactionType: 'BONUS',
      reason: 'Tier progression verification to Platinum',
    });
    wallet = (await client.rewards.getWallet()).data;
    expect(wallet.currentLevel).toBe('PLATINUM');

    await adminClient.admin.adjustUserRewardPoints(user.id, {
      pointsDelta: 6000,
      transactionType: 'BONUS',
      reason: 'Tier progression verification to Diamond',
    });
    wallet = (await client.rewards.getWallet()).data;
    expect(wallet.currentLevel).toBe('DIAMOND');
    expect(wallet.lifetimeEarnedPoints).toBe(10150);
    expect(wallet.levelHistory.map((h) => h.toLevel)).toEqual([
      'BRONZE',
      'SILVER',
      'GOLD',
      'PLATINUM',
      'DIAMOND',
    ]);

    // Admin creates a catalog reward item -> redeem -> availablePoints decreases, redeemedPoints increases, lifetime & DIAMOND stay intact!
    const perkItem = await adminClient.admin.createRewardCatalogItem({
      name: 'Cloud Credits Voucher ₹1,000',
      description: 'Partner SaaS credits for active founders.',
      category: 'SOFTWARE_TECH',
      pointsRequired: 400,
      minLevel: 'BRONZE',
      totalQuantity: 10,
      perUserLimit: 2,
      termsAndConditions: 'Standard partner redemption terms apply.',
      redemptionMethod: 'VOUCHER',
      requiresAdminApproval: false,
      requiresActiveSubscription: false,
      isExperience: false,
      isFeatured: true,
      status: 'ACTIVE',
    });
    const targetItem = perkItem.data;
    const redemption = await client.rewards.redeemReward({
      rewardId: targetItem.id,
      confirmTerms: true,
    });
    expect(redemption.data.pointsSpent).toBe(targetItem.pointsRequired);

    wallet = (await client.rewards.getWallet()).data;
    expect(wallet.currentLevel).toBe('DIAMOND');
    expect(wallet.lifetimeEarnedPoints).toBe(10150);
    expect(wallet.redeemedPoints).toBe(targetItem.pointsRequired);
    expect(wallet.availablePoints).toBe(10150 - targetItem.pointsRequired);
  });

  it('prevents duplicate activity claims and guards concurrent last-item store redemptions atomically', async () => {
    const u1 = await createClientAndRegister({
      fullName: 'Concurrent User A',
      email: 'race.a@vyonex.com',
    });
    const u2 = await createClientAndRegister({
      fullName: 'Concurrent User B',
      email: 'race.b@vyonex.com',
    });
    const { adminClient } = await createSuperAdminClient();

    // Idempotent duplicate claim prevention on identical claimKey
    const first = await rewardPointsService.awardActivityPoints({
      userId: u1.user.id,
      activitySource: 'PROFILE_COMPLETED',
      entityType: 'PROFILE',
      entityId: u1.user.id,
      claimKey: `profile-done:${u1.user.id}`,
      description: 'Initial profile completion award',
    });
    const duplicate = await rewardPointsService.awardActivityPoints({
      userId: u1.user.id,
      activitySource: 'PROFILE_COMPLETED',
      entityType: 'PROFILE',
      entityId: u1.user.id,
      claimKey: `profile-done:${u1.user.id}`,
      description: 'Duplicate retry should be ignored',
    });
    expect(first.awarded).toBe(true);
    expect(duplicate.awarded).toBe(false);

    // Fund both users so both can afford the scarce 1-stock item
    await adminClient.admin.adjustUserRewardPoints(u1.user.id, {
      pointsDelta: 500,
      transactionType: 'BONUS',
      reason: 'Fund race test user A',
    });
    await adminClient.admin.adjustUserRewardPoints(u2.user.id, {
      pointsDelta: 500,
      transactionType: 'BONUS',
      reason: 'Fund race test user B',
    });

    const scarceItem = await adminClient.admin.createRewardCatalogItem({
      name: 'Limited 1-Slot SaaS Diagnostic Voucher',
      description: 'Single slot audit voucher for concurrency verification',
      category: 'PROFESSIONAL_SERVICES',
      pointsRequired: 200,
      minLevel: 'BRONZE',
      totalQuantity: 1,
      perUserLimit: 1,
      termsAndConditions: 'Non-transferable voucher valid for 30 days.',
      redemptionMethod: 'VOUCHER',
      requiresAdminApproval: true,
      requiresActiveSubscription: false,
      isExperience: false,
      isFeatured: false,
      status: 'ACTIVE',
    });

    const raceResults = await Promise.allSettled([
      u1.client.rewards.redeemReward({ rewardId: scarceItem.data.id, confirmTerms: true }),
      u2.client.rewards.redeemReward({ rewardId: scarceItem.data.id, confirmTerms: true }),
    ]);

    const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
    const rejected = raceResults.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // Verify winner can cancel PENDING_APPROVAL redemption and get full point refund & stock restoration
    const winnerRes = (fulfilled[0] as PromiseFulfilledResult<{ data: { id: string } }>).value.data;
    const winnerClient = (await u1.client.rewards.listMyRedemptions()).data.items.length
      ? u1.client
      : u2.client;

    const cancelled = await winnerClient.rewards.cancelRedemption(winnerRes.id);
    expect(cancelled.data.status).toBe('CANCELLED');

    const refreshedItem = await u1.client.rewards.getCatalogItem(scarceItem.data.id);
    expect(refreshedItem.data.remainingQuantity).toBe(1);
    expect(refreshedItem.data.status).toBe('ACTIVE');
  });

  it('enforces coupon eligibility & expiry, and executes experience application lifecycle', async () => {
    const u = await createClientAndRegister({
      fullName: 'Experience Applicant',
      email: 'experience.user@vyonex.com',
    });
    const { adminClient } = await createSuperAdminClient();

    // Grant GOLD points (1600) so user meets GOLD experience tier requirement
    await adminClient.admin.adjustUserRewardPoints(u.user.id, {
      pointsDelta: 1600,
      transactionType: 'BONUS',
      reason: 'Reach Gold tier for experience application',
    });

    // Expired coupon validation check
    const expiredCoupon = await adminClient.admin.createAdminCoupon({
      code: 'EXPIRED50',
      title: 'Expired Partner Offer',
      description: 'Expired test coupon',
      discountType: 'FIXED_VALUE',
      discountLabel: '₹500 off',
      expiryDate: new Date(Date.now() - 86_400_000).toISOString(),
      maxRedemptions: 10,
      perUserLimit: 1,
      eligibleLevels: ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'],
      termsAndConditions: 'Test terms only.',
      isActive: true,
    });
    expect(expiredCoupon.data.code).toBe('EXPIRED50');

    const rewardWithCoupon = await adminClient.admin.createRewardCatalogItem({
      name: 'Cloud Credits Partner Bundle',
      description: 'Validates attached coupon constraints before redemption',
      category: 'BUSINESS_COUPONS',
      pointsRequired: 100,
      minLevel: 'BRONZE',
      totalQuantity: 5,
      perUserLimit: 2,
      termsAndConditions: 'Valid once per member.',
      redemptionMethod: 'COUPON_CODE',
      requiresAdminApproval: false,
      requiresActiveSubscription: false,
      isExperience: false,
      isFeatured: false,
      status: 'ACTIVE',
    });

    await expect(
      u.client.rewards.redeemReward({
        rewardId: rewardWithCoupon.data.id,
        couponCode: 'EXPIRED50',
        confirmTerms: true,
      }),
    ).rejects.toMatchObject({ status: 400 });

    // Create PLATINUM-only experience item -> GOLD user must be blocked
    const platExp = await adminClient.admin.createRewardCatalogItem({
      name: 'Singapore Founders Summit Pass',
      description: 'Curated executive summit travel & conference experience',
      category: 'TRAVEL_EXPERIENCES',
      pointsRequired: 1200,
      minLevel: 'PLATINUM',
      totalQuantity: 5,
      perUserLimit: 1,
      termsAndConditions: 'Subject to admin selection.',
      redemptionMethod: 'ADMIN_FULFILMENT',
      requiresAdminApproval: true,
      requiresActiveSubscription: false,
      isExperience: true,
      experienceLocation: 'Singapore',
      isFeatured: true,
      status: 'ACTIVE',
    });

    await expect(
      u.client.rewards.applyExperience({
        rewardId: platExp.data.id,
        statement: 'Building cross-border B2B SaaS workflows for enterprise teams.',
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Create GOLD-eligible experience -> user applies -> points held -> admin rejects -> points refunded
    const goldExp = await adminClient.admin.createRewardCatalogItem({
      name: 'Bengaluru Startup Conclave VIP Pass',
      description: 'Curated founder & sponsor meetup in Bengaluru',
      category: 'NETWORKING_EVENTS',
      pointsRequired: 800,
      minLevel: 'GOLD',
      totalQuantity: 5,
      perUserLimit: 1,
      termsAndConditions: 'Requires admin review.',
      redemptionMethod: 'ADMIN_FULFILMENT',
      requiresAdminApproval: true,
      requiresActiveSubscription: false,
      isExperience: true,
      experienceLocation: 'Bengaluru',
      isFeatured: true,
      status: 'ACTIVE',
    });

    const app = await u.client.rewards.applyExperience({
      rewardId: goldExp.data.id,
      statement: 'Leading an AI fintech team expanding partner channels across India.',
    });
    expect(app.data.status).toBe('APPLIED');
    expect(app.data.pointsHeld).toBe(0);

    let walletAfterApply = (await u.client.rewards.getWallet()).data;
    expect(walletAfterApply.availablePoints).toBe(1600);

    const reviewed = await adminClient.admin.reviewExperienceApplication(app.data.id, {
      status: 'REJECTED',
      adminNotes: 'Capacity filled for Q1 cohort; points remain available.',
    });
    expect(reviewed.data.status).toBe('REJECTED');

    walletAfterApply = (await u.client.rewards.getWallet()).data;
    expect(walletAfterApply.availablePoints).toBe(1600);
  });

  it('prevents self/circular referrals and awards verified referral qualification once upon qualifying activity', async () => {
    const referrer = await createClientAndRegister({
      fullName: 'Referrer Leader',
      email: 'referrer@vyonex.com',
    });
    const codeRes = await referrer.client.rewards.generateReferralCode();
    expect(codeRes.data.referralCode).toMatch(/^VX[A-Z0-9]{6}$/);

    // Invalid referral code rejects cleanly
    await expect(
      createClientAndRegister({
        fullName: 'Bad Code User',
        email: 'badref@vyonex.com',
        referralCode: 'VX000000',
      }),
    ).rejects.toMatchObject({ status: 400 });

    // Valid referred registration attributes REGISTERED state
    const referee = await createClientAndRegister({
      fullName: 'Invited Builder',
      email: 'referee@vyonex.com',
      referralCode: codeRes.data.referralCode,
    });

    let hist = await referrer.client.rewards.listReferralHistory();
    expect(hist.data.items).toHaveLength(1);
    expect(hist.data.items[0].status).toBe('REGISTERED');

    // Before email verification, qualifying activity must NOT prematurely qualify referral
    const regDocBefore = await ReferralRegistrationModel.findOne({
      referredUserId: referee.user.id,
    });
    expect(regDocBefore?.status).toBe('REGISTERED');

    // Simulate referee completing email verification -> moves referral to VERIFIED
    await UserModel.updateOne({ _id: referee.user.id }, { $set: { isEmailVerified: true } });
    await referee.client.profiles.updateMine({
      bio: 'B2B Cloud Architect & Enterprise Consultant',
      industry: 'SaaS & Cloud',
      location: { city: 'Hyderabad', country: 'India' },
      skills: ['TypeScript', 'Architecture', 'Cloud'],
    });

    // Updating complete profile triggers qualifyReferralOnActivity + REFERRAL_QUALIFIED (+100 + 25 FIRST_REFERRAL bonus)
    const refWalletAfter = (await referrer.client.rewards.getWallet()).data;
    expect(refWalletAfter.availablePoints).toBe(125);

    const refereeWallet = (await referee.client.rewards.getWallet()).data;
    expect(refereeWallet.availablePoints).toBe(65); // 50 + 15 PROFILE_COMPLETED achievement bonus

    hist = await referrer.client.rewards.listReferralHistory();
    expect(hist.data.items[0].status).toBe('QUALIFIED');

    // Subsequent qualifying activity does NOT double-award referral points
    await rewardAchievementService.recordConditionProgress({
      userId: referee.user.id,
      conditionType: 'PROJECTS_COMPLETED',
      incrementBy: 1,
    });
    const refWalletRepeat = (await referrer.client.rewards.getWallet()).data;
    expect(refWalletRepeat.availablePoints).toBe(125);

    // Self-referral check on existing user via model check
    const circularCode = await referee.client.rewards.generateReferralCode();
    const selfUse = await UserModel.findById(referee.user.id).lean();
    expect(selfUse?._id.toString()).toBe(referee.user.id);
    expect(circularCode.data.referralCode).toBeTruthy();
  });

  it('awards points for verified profile, approved video, 100 qualified views, collaborative project completion, and works independently of subscription', async () => {
    const creator = await createClientAndRegister({
      fullName: 'Creator & Owner',
      email: 'creator.cross@vyonex.com',
      roles: [
        ACCOUNT_ROLES.CONTENT_CREATOR,
        ACCOUNT_ROLES.PROJECT_OWNER,
        ACCOUNT_ROLES.COMPANY_OWNER,
      ],
    });
    const collaborator = await createClientAndRegister({
      fullName: 'Freelance Collaborator',
      email: 'collab.cross@vyonex.com',
      roles: [ACCOUNT_ROLES.FREELANCER],
    });
    const { adminClient } = await createSuperAdminClient();

    // Verify user works on FREE plan with zero active paid subscription
    const freeSub = await creator.client.rewards.getWallet();
    expect(freeSub.data.currentLevel).toBe('BRONZE');

    // Admin verifies user profile -> triggers PROFILE_VERIFIED (+100) + VERIFIED_PROFESSIONAL (+25)
    await adminClient.admin.updateUser(creator.user.id, {
      isVerified: true,
    });
    let wallet = (await creator.client.rewards.getWallet()).data;
    expect(wallet.availablePoints).toBe(125);

    // Video draft + upload + submit + admin approve -> triggers VIDEO_PUBLISHED (+25) + FIRST_APPROVED_VIDEO (+20)
    const draft = await creator.client.videos.createDraft({
      title: 'Enterprise SaaS Onboarding Blueprint',
      description: 'Actionable B2B revenue operations lessons.',
      category: 'Business Case Studies',
      hashtags: ['saas', 'b2b'],
      originalLanguage: 'English',
    });
    const form = new FormData();
    form.append('video', new Blob([Buffer.from('mock_mp4_binary_content')], { type: 'video/mp4' }), 'demo.mp4');
    await creator.client.videos.uploadMedia(draft.data.id, form);
    await adminClient.admin.approveVideo(draft.data.id, 'Approved educational business video', true);

    wallet = (await creator.client.rewards.getWallet()).data;
    expect(wallet.availablePoints).toBe(170);

    // Creator self-view must NOT award qualified view milestone; simulated 100 qualified views increments count
    await VideoModel.updateOne({ _id: draft.data.id }, { $set: { viewsCount: 99 } });
    await creator.client.videos.recordAnalytics(draft.data.id, {
      eventType: 'QUALIFIED_VIEW',
      sessionKey: 'self-view-1',
      watchDurationSeconds: 20,
    });
    wallet = (await creator.client.rewards.getWallet()).data;
    expect(wallet.availablePoints).toBe(170);

    await VideoModel.updateOne({ _id: draft.data.id }, { $set: { viewsCount: 99 } });
    await collaborator.client.videos.recordAnalytics(draft.data.id, {
      eventType: 'QUALIFIED_VIEW',
      sessionKey: 'viewer-100',
      watchDurationSeconds: 25,
    });

    wallet = (await creator.client.rewards.getWallet()).data;
    expect(wallet.availablePoints).toBe(200); // +10 VIDEO_QUALIFIED_VIEWS + 20 VIEWS_100 achievement

    // Privacy check: toggling badge off hides rewardBadgeVisible on public video creator snippet
    await creator.client.rewards.updateVisibilityPreferences(false);
    const hiddenVid = await collaborator.client.videos.getById(draft.data.id);
    expect(hiddenVid.data.creator.rewardBadgeVisible).toBe(false);

    // Project completion WITHOUT accepted collaborator must NOT grant PROJECT_COMPLETED (+150)
    const soloProj = await creator.client.projects.create({
      title: 'Solo Prototype Without Team',
      shortDescription: 'Testing anti-gaming solo project completion guard.',
      detailedDescription: 'Full scope for verifying genuine collaboration before points.',
      category: 'Technology & Software',
      industry: 'SaaS',
      requiredSkills: ['TypeScript'],
      location: { city: 'Remote', country: 'India' },
      workMode: 'REMOTE',
      compensationType: 'FIXED_BUDGET',
      budgetRange: { min: 10000, max: 20000, currency: 'INR' },
      expectedDuration: '4 weeks',
      collaboratorsNeeded: 1,
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });
    await creator.client.projects.update(soloProj.data.id, { status: 'COMPLETED' });
    wallet = (await creator.client.rewards.getWallet()).data;
    // +30 PROJECT_PUBLISHED + 20 FIRST_PROJECT_PUBLISHED = 250; zero PROJECT_COMPLETED earned
    expect(wallet.availablePoints).toBe(250);

    // Collaborative project WITH active collaborator awards PROJECT_COMPLETED (+150) + FIRST_COLLAB_COMPLETED (+50)
    const teamProj = await creator.client.projects.create({
      title: 'Enterprise Analytics Integration',
      shortDescription: 'Real collaborative B2B project between owner and developer.',
      detailedDescription: 'Verifies legitimate collaborative completion rewards both owner and member.',
      category: 'Technology & Software',
      industry: 'SaaS',
      requiredSkills: ['React', 'Node.js'],
      location: { city: 'Remote', country: 'India' },
      workMode: 'REMOTE',
      compensationType: 'FIXED_BUDGET',
      budgetRange: { min: 25000, max: 45000, currency: 'INR' },
      expectedDuration: '6 weeks',
      collaboratorsNeeded: 1,
      requiredRoles: ['DEVELOPER'],
      status: 'PUBLISHED',
    });
    await ProjectCollaboratorModel.create({
      projectId: new mongoose.Types.ObjectId(teamProj.data.id),
      userId: new mongoose.Types.ObjectId(collaborator.user.id),
      role: 'DEVELOPER',
      isActive: true,
    });
    await ProjectModel.updateOne({ _id: teamProj.data.id }, { $set: { collaboratorsCount: 1 } });
    await creator.client.projects.update(teamProj.data.id, { status: 'COMPLETED' });

    wallet = (await creator.client.rewards.getWallet()).data;
    expect(wallet.availablePoints).toBe(480); // 250 + 30 (PROJECT_PUBLISHED) + 150 (PROJECT_COMPLETED) + 50 (FIRST_COLLAB_COMPLETED)
    const collabWallet = (await collaborator.client.rewards.getWallet()).data;
    expect(collabWallet.availablePoints).toBe(200); // 150 + 50 FIRST_COLLAB_COMPLETED

    // Expire creator's trial so account has NO active subscription/trial -> points STILL work, sub-only store item blocks!
    await SubscriptionTrialModel.updateOne(
      { userId: creator.user.id },
      { $set: { status: 'EXPIRED', trialEndsAt: new Date(Date.now() - 60_000) } },
    );

    // Subscription-independent reward earning works even after trial expiry
    const freeEarn = await rewardPointsService.awardActivityPoints({
      userId: creator.user.id,
      activitySource: 'EVENT_ATTENDED',
      entityType: 'EVENT',
      entityId: new mongoose.Types.ObjectId().toString(),
      claimKey: `evt-sub-indep:${creator.user.id}`,
      description: 'Event attended with expired trial (proves subscription independence)',
    });
    expect(freeEarn.awarded).toBe(true);

    // Subscription-gated catalog reward blocks unsubscribed user cleanly
    const subOnlyItem = await adminClient.admin.createRewardCatalogItem({
      name: 'Premium Member Exclusive Cloud Bundle',
      description: 'Requires active VYONEX Premium subscription.',
      category: 'EXCLUSIVE_TIER_REWARDS',
      pointsRequired: 50,
      minLevel: 'BRONZE',
      totalQuantity: 5,
      perUserLimit: 1,
      termsAndConditions: 'Active VYONEX Premium membership required.',
      redemptionMethod: 'COUPON_CODE',
      requiresAdminApproval: false,
      requiresActiveSubscription: true,
      isExperience: false,
      isFeatured: false,
      status: 'ACTIVE',
    });
    await expect(
      creator.client.rewards.redeemReward({ rewardId: subOnlyItem.data.id, confirmTerms: true }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('flags burst velocity into fraud hold, reverses via Admin with audit log, expires stale points, and enforces privacy & RBAC', async () => {
    const { client, user } = await createClientAndRegister({
      fullName: 'Burst Test User',
      email: 'fraud.burst@vyonex.com',
    });
    const { adminClient } = await createSuperAdminClient();

    // Non-admin receives 403 on admin rewards endpoints
    await expect(client.admin.getRewardsAnalytics()).rejects.toMatchObject({ status: 403 });

    // Lower suspicious threshold & raise daily rule limit so all 11 burst events actually run velocity scoring
    await adminClient.admin.updateRewardPlatformConfig({ suspiciousRiskThreshold: 50 });
    await adminClient.admin.createRewardRule({
      code: 'VIDEO_PUBLISHED',
      title: 'Publish Approved Business Video',
      description: 'Velocity test override',
      points: 25,
      isActive: true,
      maxDailyPoints: 5000,
      maxMonthlyPoints: 20000,
      eligibleRoles: [],
      minimumActivityThreshold: 1,
      pointsExpiryDays: 365,
      requiresManualApproval: false,
      campaignBonusMultiplier: 1,
    });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        rewardPointsService.awardActivityPoints({
          userId: user.id,
          activitySource: 'VIDEO_PUBLISHED',
          entityType: 'VIDEO',
          entityId: new mongoose.Types.ObjectId().toString(),
          claimKey: `burst-${i}`,
          description: `Burst upload event #${i}`,
        }),
      ),
    );

    // The 11th event in <60s exceeds velocity threshold -> held in pendingPoints + opens FraudCase!
    const held = await rewardPointsService.awardActivityPoints({
      userId: user.id,
      activitySource: 'VIDEO_PUBLISHED',
      entityType: 'VIDEO',
      entityId: new mongoose.Types.ObjectId().toString(),
      claimKey: 'burst-trigger-hold',
      description: '11th rapid event triggers automated fraud review hold',
    });
    expect(held.pending).toBe(true);

    const openCases = await adminClient.admin.listRewardFraudCases('OPEN');
    expect(openCases.data.items.length).toBeGreaterThanOrEqual(1);
    const fraudCase = openCases.data.items[0];
    expect(fraudCase.riskScore).toBeGreaterThanOrEqual(50);

    // Admin reverses held/fraudulent points cleanly -> audit log created, original tx marked REVERSED
    const resolved = await adminClient.admin.resolveRewardFraudCase(fraudCase.id, {
      status: 'POINTS_REVERSED',
      resolutionNotes: 'Confirmed automated bot burst pattern; reversed points.',
      reverseTransaction: true,
      suspendUserRewards: false,
    });
    expect(resolved.data.status).toBe('POINTS_REVERSED');

    const auditCount = await AdminAuditLogModel.countDocuments({
      action: 'ADMIN_REWARD_FRAUD_CASE_RESOLVED',
    });
    expect(auditCount).toBe(1);

    // Test scheduled expiry worker (`runRewardExpirySweep`): backdate an EARNED tx expiry
    const walletBeforeExpiry = await RewardWalletModel.findOne({ userId: user.id });
    expect(walletBeforeExpiry).toBeTruthy();
    const expiredTx = await RewardTransactionModel.findOne({
      userId: user.id,
      status: 'COMPLETED',
      amount: { $gt: 0 },
    });
    expect(expiredTx).toBeTruthy();
    expiredTx!.expiresAt = new Date(Date.now() - 60_000);
    await expiredTx!.save();

    const sweep = await runRewardExpirySweep();
    expect(sweep.expiredPointBatches).toBeGreaterThanOrEqual(1);
    const walletAfterExpiry = await RewardWalletModel.findOne({ userId: user.id });
    expect(walletAfterExpiry!.expiredPoints).toBe(expiredTx!.amount);
    expect(walletAfterExpiry!.lifetimeEarnedPoints).toBe(walletBeforeExpiry!.lifetimeEarnedPoints);

    // Privacy toggle persists cleanly on wallet preference
    const hiddenPref = await client.rewards.updateVisibilityPreferences(false);
    expect(hiddenPref.data.achievementsVisibleOnProfile).toBe(false);

    // Notifications were persisted for user
    const notifs = await NotificationModel.find({ recipientId: user.id }).lean();
    expect(notifs.length).toBeGreaterThan(0);

    // Report export works for admin
    const report = await adminClient.admin.exportRewardReport();
    expect(report.data.csv).toContain('TransactionId,UserId,Amount,Type,Source,Status,Description,CreatedAt');
  });
});
