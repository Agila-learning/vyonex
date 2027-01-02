import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import {
  getActiveEmailProvider,
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { encryptMfaSecret, generateBase32Secret, generateTotpCode } from '../src/modules/auth/totp';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { ProjectApplicationModel } from '../src/modules/projects/models/projectApplication.model';
import { ProjectCollaboratorModel } from '../src/modules/projects/models/projectCollaborator.model';
import { ProjectModel } from '../src/modules/projects/models/project.model';
import { RoleVerificationModel } from '../src/modules/roleVerifications/roleVerification.model';
import { BrandProfileModel } from '../src/modules/sponsorships/models/profiles.model';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

describe('Stage 13 Phase D: Per-Role Verification Lifecycle, Evidence Privacy & Compatibility (Isolated vyonex_test)', () => {
  const app = createApp();
  const createdUserIds: string[] = [];
  const createdVerificationIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdStorageFiles: string[] = [];

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`Safety abort: expected vyonex_test, got "${mongoose.connection.name}"`);
    }
    setEmailProviderOverride(new NoopEmailProvider());
    expect(getActiveEmailProvider().providerName).toBe('noop');
  }, 60000);

  afterAll(async () => {
    if (mongoose.connection.name !== 'vyonex_test') return;
    for (const relKey of createdStorageFiles) {
      const fullPath = path.resolve(process.cwd(), '.test-uploads', relKey);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }
    if (createdProjectIds.length > 0) {
      await ProjectApplicationModel.deleteMany({ projectId: { $in: createdProjectIds } });
      await ProjectCollaboratorModel.deleteMany({ projectId: { $in: createdProjectIds } });
      await ProjectModel.deleteMany({ _id: { $in: createdProjectIds } });
    }
    if (createdVerificationIds.length > 0) {
      await RoleVerificationModel.deleteMany({ _id: { $in: createdVerificationIds } });
    }
    if (createdUserIds.length > 0) {
      await BrandProfileModel.deleteMany({ userId: { $in: createdUserIds } });
      await ProfileModel.deleteMany({ userId: { $in: createdUserIds } });
      await NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } });
      await SubscriptionEntitlementModel.deleteMany({ userId: { $in: createdUserIds } });
      await SubscriptionTrialModel.deleteMany({ userId: { $in: createdUserIds } });
      await AdminAuditLogModel.deleteMany({ actorId: { $in: createdUserIds } });
      await RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    setEmailProviderOverride(null);
    await teardownAtlasTestEnvironment();
  });

  it('validates multi-role isolation, evidence privacy, duplicate guard, resubmission/renewal, self-review block, RBAC & project/email/entitlement independence', async () => {
    const uniq = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const pwHash = await bcrypt.hash('PhaseD@12345', 10);
    const adminMfaSecret = generateBase32Secret();
    const reviewerMfaSecret = generateBase32Secret();

    // Admin A (authorized reviewer) & Admin B (holds SUPER_ADMIN + FREELANCER to test self-review block)
    const [adminReviewer, selfReviewAdmin, memberMultiRole, otherUser] = await Promise.all([
      UserModel.create({
        fullName: `PhaseD Reviewer ${uniq}`,
        email: `phased-reviewer-${uniq}@vyonex.test.local`,
        passwordHash: pwHash,
        roles: ['SUPER_ADMIN'],
        activeRole: 'SUPER_ADMIN',
        status: 'ACTIVE',
        isVerified: true,
        isEmailVerified: true,
        onboardingCompleted: true,
        adminMfaEnabled: true,
        adminMfaSecretEncrypted: encryptMfaSecret(adminMfaSecret),
        location: { country: 'India', state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pinCode: '600001' },
      }),
      UserModel.create({
        fullName: `PhaseD AdminSelf ${uniq}`,
        email: `phased-adminself-${uniq}@vyonex.test.local`,
        passwordHash: pwHash,
        roles: ['SUPER_ADMIN', 'FREELANCER'],
        activeRole: 'SUPER_ADMIN',
        status: 'ACTIVE',
        isVerified: true,
        isEmailVerified: true,
        onboardingCompleted: true,
        adminMfaEnabled: true,
        adminMfaSecretEncrypted: encryptMfaSecret(reviewerMfaSecret),
        location: { country: 'India', state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', pinCode: '600002' },
      }),
      UserModel.create({
        fullName: `PhaseD MultiRole User ${uniq}`,
        email: `phased-multi-${uniq}@vyonex.test.local`,
        passwordHash: pwHash,
        roles: ['COMPANY_OWNER', 'FREELANCER', 'SPONSOR', 'INFLUENCER'],
        activeRole: 'FREELANCER',
        status: 'ACTIVE',
        isVerified: false,
        identityVerificationStatus: 'UNVERIFIED',
        isEmailVerified: true,
        onboardingCompleted: true,
        location: { country: 'India', state: 'Karnataka', district: 'Bengaluru Urban', city: 'Bengaluru', pinCode: '560001' },
      }),
      UserModel.create({
        fullName: `PhaseD OtherUser ${uniq}`,
        email: `phased-other-${uniq}@vyonex.test.local`,
        passwordHash: pwHash,
        roles: ['PROJECT_OWNER'],
        activeRole: 'PROJECT_OWNER',
        status: 'ACTIVE',
        isVerified: false,
        isEmailVerified: false,
        onboardingCompleted: true,
        location: { country: 'India', state: 'Maharashtra', district: 'Mumbai City', city: 'Mumbai', pinCode: '400001' },
      }),
    ]);

    createdUserIds.push(
      adminReviewer._id.toString(),
      selfReviewAdmin._id.toString(),
      memberMultiRole._id.toString(),
      otherUser._id.toString(),
    );

    const [reviewerLogin, selfAdminUserLogin, selfAdminScopeLogin, multiLogin, otherLogin] =
      await Promise.all([
        request(app)
          .post('/api/v1/admin/auth/login')
          .send({
            email: adminReviewer.email,
            password: 'PhaseD@12345',
            mfaCode: generateTotpCode(adminMfaSecret),
          }),
        request(app)
          .post('/api/v1/auth/login')
          .send({ email: selfReviewAdmin.email, password: 'PhaseD@12345' }),
        request(app)
          .post('/api/v1/admin/auth/login')
          .send({
            email: selfReviewAdmin.email,
            password: 'PhaseD@12345',
            mfaCode: generateTotpCode(reviewerMfaSecret),
          }),
        request(app)
          .post('/api/v1/auth/login')
          .send({ email: memberMultiRole.email, password: 'PhaseD@12345' }),
        request(app)
          .post('/api/v1/auth/login')
          .send({ email: otherUser.email, password: 'PhaseD@12345' }),
      ]);

    const reviewerToken = reviewerLogin.body.data.tokens.accessToken as string;
    const selfAdminUserToken = selfAdminUserLogin.body.data.tokens.accessToken as string;
    const selfAdminScopeToken = selfAdminScopeLogin.body.data.tokens.accessToken as string;
    const multiToken = multiLogin.body.data.tokens.accessToken as string;
    const otherToken = otherLogin.body.data.tokens.accessToken as string;

    // 1. SUPER_ADMIN cannot be self-assigned or submitted for role verification
    const superAssignRes = await request(app)
      .post('/api/v1/roles/self-assign')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({ roles: ['FREELANCER', 'SUPER_ADMIN'] });
    expect(superAssignRes.status).toBe(400);

    const superRoleVerRes = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        accountRole: 'SUPER_ADMIN',
        evidenceType: 'BUSINESS_REGISTRATION',
        summary: 'Attempt to verify SUPER_ADMIN via user endpoint',
        evidenceReferences: [{ externalUrl: 'https://example.com' }],
      });
    expect(superRoleVerRes.status).toBe(400);

    // 2. Upload private evidence PNG via secure multer endpoint + confirm storage isolation
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const uploadRes = await request(app)
      .post('/api/v1/role-verifications/evidence/upload')
      .set('Authorization', `Bearer ${multiToken}`)
      .attach('file', pngBytes, { filename: 'portfolio-proof.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);
    const uploadedKey = uploadRes.body.data.storageKey as string;
    expect(uploadedKey.startsWith('role-verifications/')).toBe(true);
    createdStorageFiles.push(uploadedKey);

    // 3. Submit verification for FREELANCER role ONLY
    const submitFreelancer = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'PORTFOLIO_SAMPLE',
        summary: 'Full-stack TypeScript & React Native architecture portfolio samples.',
        organizationOrHandle: '@multirole_dev',
        evidenceReferences: [
          {
            id: uploadRes.body.data.id,
            fileName: uploadRes.body.data.fileName,
            mimeType: uploadRes.body.data.mimeType,
            sizeBytes: uploadRes.body.data.sizeBytes,
            storageKey: uploadedKey,
          },
          { externalUrl: 'https://github.com/example-portfolio' },
        ],
        submitForReview: true,
      });
    expect(submitFreelancer.status).toBe(200);
    expect(submitFreelancer.body.data.verificationStatus).toBe('SUBMITTED');
    const freelancerVerId = submitFreelancer.body.data.id as string;
    createdVerificationIds.push(freelancerVerId);

    // 4. Duplicate active submission must fail (409)
    const dupSubmitRes = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'PORTFOLIO_SAMPLE',
        summary: 'Duplicate submission while pending review.',
        evidenceReferences: [{ externalUrl: 'https://github.com/dup' }],
        submitForReview: true,
      });
    expect(dupSubmitRes.status).toBe(409);
    expect(dupSubmitRes.body.code).toBe('DUPLICATE_ACTIVE_SUBMISSION');

    // 5. Evidence ownership privacy: other ordinary user & unauthenticated caller receive uniform 404 (no existence oracle)
    const unauthMedia = await request(app).get(`/api/v1/media/${uploadedKey}`);
    expect(unauthMedia.status).toBe(404);

    const otherMedia = await request(app)
      .get(`/api/v1/media/${uploadedKey}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherMedia.status).toBe(404);

    const otherLinks = await request(app)
      .post(`/api/v1/role-verifications/${freelancerVerId}/evidence-links`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherLinks.status).toBe(403);

    // Owner CAN get signed link & download
    const ownerLinks = await request(app)
      .post(`/api/v1/role-verifications/${freelancerVerId}/evidence-links`)
      .set('Authorization', `Bearer ${multiToken}`);
    expect(ownerLinks.status).toBe(200);
    expect(ownerLinks.body.data.length).toBe(2);

    // 6. Non-admin CANNOT approve/reject role verifications (403)
    const nonAdminReview = await request(app)
      .post(`/api/v1/admin/role-verifications/${freelancerVerId}/review`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ action: 'APPROVE' });
    expect(nonAdminReview.status).toBe(403);

    // 7. Admin CANNOT review their OWN submission (SELF_REVIEW_BLOCKED 403)
    const selfSubRes = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${selfAdminUserToken}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'PORTFOLIO_SAMPLE',
        summary: 'Admin own freelancer application to verify self-review lock.',
        evidenceReferences: [{ externalUrl: 'https://example.com/self-portfolio' }],
        submitForReview: true,
      });
    expect(selfSubRes.status).toBe(200);
    createdVerificationIds.push(selfSubRes.body.data.id as string);

    const selfApproveAttempt = await request(app)
      .post(`/api/v1/admin/role-verifications/${selfSubRes.body.data.id}/review`)
      .set('Authorization', `Bearer ${selfAdminScopeToken}`)
      .send({ action: 'APPROVE' });
    expect(selfApproveAttempt.status).toBe(403);
    expect(selfApproveAttempt.body.code).toBe('SELF_REVIEW_BLOCKED');

    // 8. Admin moves FREELANCER to UNDER_REVIEW -> REJECTS with reason -> User RESUBMITS -> Admin APPROVES
    const underRevRes = await request(app)
      .post(`/api/v1/admin/role-verifications/${freelancerVerId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ action: 'MARK_UNDER_REVIEW' });
    expect(underRevRes.status).toBe(200);
    expect(underRevRes.body.data.verificationStatus).toBe('UNDER_REVIEW');

    const rejectRes = await request(app)
      .post(`/api/v1/admin/role-verifications/${freelancerVerId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ action: 'REJECT', reason: 'Please add live production client links.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.verificationStatus).toBe('REJECTED');
    expect(rejectRes.body.data.rejectionReason).toContain('live production client links');

    const resubmitRes = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'CLIENT_CREDENTIAL',
        summary: 'Updated with verified production deployment links and testimonial.',
        evidenceReferences: [{ externalUrl: 'https://example.com/client-case-study' }],
        submitForReview: true,
      });
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.data.verificationStatus).toBe('SUBMITTED');
    expect(resubmitRes.body.data.verificationVersion).toBe(2);

    const approveRes = await request(app)
      .post(`/api/v1/admin/role-verifications/${freelancerVerId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ action: 'APPROVE' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.verificationStatus).toBe('VERIFIED');
    expect(approveRes.body.data.reviewerEmail).toBe(adminReviewer.email);
    expect(approveRes.body.data.expiryDate).toBeTruthy();
    expect(approveRes.body.data.history.length).toBeGreaterThanOrEqual(4);

    // Confirm audit trail & admin evidence access log were created
    const auditEntry = await AdminAuditLogModel.findOne({
      actorId: adminReviewer._id,
      action: 'ADMIN_ROLE_VERIFICATION_REVIEWED',
      targetId: freelancerVerId,
    }).lean();
    expect(auditEntry).toBeTruthy();

    // 9. Verifying FREELANCER does NOT verify SPONSOR, COMPANY_OWNER, or INFLUENCER!
    const myVerRes = await request(app)
      .get('/api/v1/role-verifications/me')
      .set('Authorization', `Bearer ${multiToken}`);
    expect(myVerRes.status).toBe(200);
    const verifiedRoles = (myVerRes.body.data.records as Array<{ accountRole: string; verificationStatus: string }>)
      .filter((r) => r.verificationStatus === 'VERIFIED')
      .map((r) => r.accountRole);
    expect(verifiedRoles).toEqual(['FREELANCER']);

    const profileRes = await request(app)
      .get(`/api/v1/users/${memberMultiRole._id.toString()}/profile`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.roleVerifications).toEqual([
      expect.objectContaining({ accountRole: 'FREELANCER', verificationStatus: 'VERIFIED' }),
    ]);

    // 10. Expired verification auto-transitions cleanly & can be renewed (version 3)
    await RoleVerificationModel.updateOne(
      { _id: freelancerVerId },
      { $set: { expiryDate: new Date(Date.now() - 60_000) } },
    );
    const expiredRead = await request(app)
      .get('/api/v1/role-verifications/me')
      .set('Authorization', `Bearer ${multiToken}`);
    expect(expiredRead.status).toBe(200);
    expect(expiredRead.body.data.records[0].verificationStatus).toBe('EXPIRED');

    const renewRes = await request(app)
      .post('/api/v1/role-verifications')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        accountRole: 'FREELANCER',
        evidenceType: 'CLIENT_CREDENTIAL',
        summary: 'Renewing annual freelancer verification with recent work.',
        evidenceReferences: [{ externalUrl: 'https://example.com/renewed-work' }],
        submitForReview: true,
      });
    expect(renewRes.status).toBe(200);
    expect(renewRes.body.data.verificationStatus).toBe('SUBMITTED');
    expect(renewRes.body.data.verificationVersion).toBe(3);

    // 11. Project Participation Independence + Email Verification / Sponsorship / Subscription Unaffected
    const createProjRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${otherToken}`) // Unverified user (email also false) creates project
      .send({
        title: `Open Collaboration ${uniq}`,
        shortDescription: 'Testing independent project participation roles',
        detailedDescription: 'Unverified accounts retain ordinary project browsing and collaboration access.',
        category: 'IT Projects',
        expectedDuration: '2 weeks',
        requiredRoles: ['DEVELOPER', 'DESIGNER'],
        status: 'PUBLISHED',
      });
    expect(createProjRes.status).toBe(201);
    const projId = createProjRes.body.data.id as string;
    createdProjectIds.push(projId);

    const applyProjRes = await request(app)
      .post(`/api/v1/projects/${projId}/applications`)
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        appliedRole: 'DEVELOPER',
        introduction: 'Applying using project participation role independent of account verification.',
        relevantExperience: '5 years building enterprise web and mobile TypeScript systems.',
        availability: 'Immediate full-time',
      });
    expect(applyProjRes.status).toBe(201);
    expect(applyProjRes.body.data.appliedRole).toBe('DEVELOPER');
    expect(applyProjRes.body.data.status).toBe('SUBMITTED');

    // Subscription & entitlement checks remain unaffected by role verification state
    const [subMeRes, entRes] = await Promise.all([
      request(app)
        .get('/api/v1/subscriptions/me')
        .set('Authorization', `Bearer ${multiToken}`),
      request(app)
        .get('/api/v1/subscriptions/me/entitlements')
        .set('Authorization', `Bearer ${multiToken}`),
    ]);
    expect(subMeRes.status).toBe(200);
    expect(subMeRes.body.data).toHaveProperty('trial');
    expect(entRes.status).toBe(200);
    expect(entRes.body.data).toHaveProperty('features');

    // Sponsorship & email verification isolation checks
    const otherProfile = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherProfile.status).toBe(200);
    expect(otherProfile.body.data.isEmailVerified).toBe(false);
    expect(otherProfile.body.data.identityVerificationStatus).toBe('UNVERIFIED');

    const brandUpsertRes = await request(app)
      .put('/api/v1/sponsorships/brands/me')
      .set('Authorization', `Bearer ${multiToken}`)
      .send({
        companyName: `PhaseD Brand ${uniq}`,
        industry: 'Technology',
      });
    expect(brandUpsertRes.status).toBe(200);
    expect(brandUpsertRes.body.data.isVerified).toBe(false);
  });
});
