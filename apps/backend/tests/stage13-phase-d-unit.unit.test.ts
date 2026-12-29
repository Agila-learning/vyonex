import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ROLES,
  PROJECT_PARTICIPATION_ROLES,
  ROLE_VERIFICATION_POLICIES,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import {
  adminReviewRoleVerificationSchema,
  submitRoleVerificationSchema,
} from '@vyonex/validation';
import { RoleVerificationModel } from '../src/modules/roleVerifications/roleVerification.model';
import { resolveAdminNotificationRoute } from '../../admin-mobile/src/lib/notificationRouting';

describe('Stage 13 Phase D: Role Verification Model, Policy Matrix & Governance Separation (Unit)', () => {
  it('defines tailored policies without mandatory government IDs across all 10 user-assignable roles', () => {
    expect(USER_ASSIGNABLE_ROLES).not.toContain(ACCOUNT_ROLES.SUPER_ADMIN);
    expect(Object.keys(ROLE_VERIFICATION_POLICIES).sort()).toEqual([...USER_ASSIGNABLE_ROLES].sort());

    for (const role of USER_ASSIGNABLE_ROLES) {
      const policy = ROLE_VERIFICATION_POLICIES[role];
      expect(policy.govtIdRequired).toBe(false);
      expect(policy.acceptedEvidenceTypes.length).toBeGreaterThan(0);
      expect(policy.validityDays).toBeGreaterThanOrEqual(180);
    }

    // Distinct roles accept tailored evidence types rather than identical rules
    expect(ROLE_VERIFICATION_POLICIES.FREELANCER.acceptedEvidenceTypes).toContain('PORTFOLIO_SAMPLE');
    expect(ROLE_VERIFICATION_POLICIES.FREELANCER.acceptedEvidenceTypes).not.toContain('BUSINESS_REGISTRATION');
    expect(ROLE_VERIFICATION_POLICIES.INFLUENCER.acceptedEvidenceTypes).toContain('PUBLIC_CREATOR_CHANNEL');
    expect(ROLE_VERIFICATION_POLICIES.SPONSOR.acceptedEvidenceTypes).toContain('SPONSORSHIP_CAPABILITY');
  });

  it('rejects SUPER_ADMIN in verification submission validation and enforces rejection reasons', () => {
    const superAdminAttempt = submitRoleVerificationSchema.safeParse({
      accountRole: 'SUPER_ADMIN',
      evidenceType: 'BUSINESS_REGISTRATION',
      summary: 'Attempt to self-verify Super Admin role',
      evidenceReferences: [{ externalUrl: 'https://example.com' }],
    });
    expect(superAdminAttempt.success).toBe(false);

    const rejectWithoutReason = adminReviewRoleVerificationSchema.safeParse({
      action: 'REJECT',
      reason: 'no',
    });
    expect(rejectWithoutReason.success).toBe(false);

    const rejectWithReason = adminReviewRoleVerificationSchema.safeParse({
      action: 'REJECT',
      reason: 'Evidence URL does not confirm organization ownership.',
    });
    expect(rejectWithReason.success).toBe(true);
  });

  it('declares unique (userId, accountRole) and status/expiry indexes on RoleVerificationModel', () => {
    const indexes = RoleVerificationModel.schema.indexes();
    const hasUniquePerRole = indexes.some(
      ([fields, opts]) =>
        fields.userId === 1 && fields.accountRole === 1 && Boolean(opts?.unique),
    );
    expect(hasUniquePerRole).toBe(true);
    expect(
      indexes.some(
        ([fields]) => fields.verificationStatus === 1 && fields.accountRole === 1,
      ),
    ).toBe(true);
    expect(
      indexes.some(([fields]) => fields.verificationStatus === 1 && fields.expiryDate === 1),
    ).toBe(true);
  });

  it('keeps PROJECT_PARTICIPATION_ROLES intact and removes universal verified tick from Profile UI', () => {
    expect(PROJECT_PARTICIPATION_ROLES).toEqual([
      'PROJECT_OWNER',
      'BUSINESS_PARTNER',
      'FREELANCER',
      'DEVELOPER',
      'DESIGNER',
      'INVESTOR',
      'SPONSOR',
      'CONSULTANT',
      'MARKETING_PARTNER',
      'CONTENT_CREATOR',
    ]);

    const profileSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/ProfileScreen.tsx'),
      'utf8',
    );
    expect(profileSrc).toContain('Manage Role Verifications');
    expect(profileSrc).not.toContain('verified={user.isVerified}');

    const publicProfileSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/PublicProfileScreen.tsx'),
      'utf8',
    );
    expect(publicProfileSrc).not.toContain('verified={profile.isVerified}');
    expect(publicProfileSrc).toContain('Verified ${getRoleLabel(rv.accountRole)}');

    expect(resolveAdminNotificationRoute({ entityType: 'ROLE_VERIFICATION' })).toEqual({
      tab: 'Users',
    });
  });
});
