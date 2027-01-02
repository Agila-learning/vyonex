import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { USER_ASSIGNABLE_ROLES } from '@vyonex/shared-types';
import { resolveUserNotificationRoute } from '../../user-mobile/src/lib/notificationRouting';
import {
  createScratchCampaignSchema,
  createStoryHighlightSchema,
  createStorySchema,
  grantScratchCardSchema,
  moderateStorySchema,
  registerSchema,
  verifyEmailOtpSchema,
} from '@vyonex/validation';
import { assertRoleSpecificEvidenceRequirements } from '../src/modules/roleVerifications/roleVerification.service';

describe('Stage 16 Unit Tests — OTP, Role Evidence, Stories & Scratch Cards', () => {
  it('validates optional sendEmailOtp on registerSchema and 6-digit verifyEmailOtpSchema', () => {
    const reg = registerSchema.safeParse({
      fullName: 'Test Founder',
      email: 'founder@vyonex.test.local',
      password: 'Password@123',
      sendEmailOtp: true,
    });
    expect(reg.success).toBe(true);
    if (reg.success) {
      expect(reg.data.sendEmailOtp).toBe(true);
    }

    expect(verifyEmailOtpSchema.safeParse({ otp: '123456' }).success).toBe(true);
    expect(verifyEmailOtpSchema.safeParse({ otp: '12345' }).success).toBe(false);
    expect(verifyEmailOtpSchema.safeParse({ otp: 'abcdef' }).success).toBe(false);
  });

  it('enforces role-specific verification evidence across all 10 user-assignable roles', () => {
    for (const role of USER_ASSIGNABLE_ROLES) {
      expect(() =>
        assertRoleSpecificEvidenceRequirements(
          role,
          {
            accountRole: role,
            evidenceType: 'BUSINESS_REGISTRATION',
            summary: 'Verification request without evidence',
            organizationOrHandle: '',
            evidenceReferences: [],
            submitForReview: true,
          },
          [],
        ),
      ).toThrow();
    }

    // Valid influencer submission (handle + external URL)
    expect(() =>
      assertRoleSpecificEvidenceRequirements(
        'INFLUENCER',
        {
          accountRole: 'INFLUENCER',
          evidenceType: 'PUBLIC_CREATOR_CHANNEL',
          summary: 'Instagram @ficcreator (145k followers) and YouTube tech channel',
          organizationOrHandle: '@ficcreator',
          evidenceReferences: [
            { label: 'Instagram Channel', externalUrl: 'https://instagram.com/ficcreator' },
          ],
          submitForReview: true,
        },
        [{ label: 'Instagram Channel', externalUrl: 'https://instagram.com/ficcreator' }],
      ),
    ).not.toThrow();

    // Valid company owner submission (organization + uploaded document)
    expect(() =>
      assertRoleSpecificEvidenceRequirements(
        'COMPANY_OWNER',
        {
          accountRole: 'COMPANY_OWNER',
          evidenceType: 'BUSINESS_REGISTRATION',
          summary: 'Registered Indian Private Limited SaaS firm operating in Chennai',
          organizationOrHandle: 'Forge India Connect Pvt Ltd',
          evidenceReferences: [
            { label: 'GST Certificate', storageKey: 'verifications/123/gst.pdf' },
          ],
          submitForReview: true,
        },
        [{ label: 'GST Certificate', storageKey: 'verifications/123/gst.pdf' }],
      ),
    ).not.toThrow();
  });

  it('validates Story creation, highlight, and admin moderation schemas', () => {
    const validStory = createStorySchema.safeParse({
      mediaType: 'IMAGE',
      mediaUrl: 'https://cdn.example.com/story.jpg',
      caption: 'Launching our Q2 workspace update',
      linkUrl: 'www.forgeindiaconnect.com',
      privacy: 'PUBLIC',
    });
    expect(validStory.success).toBe(true);
    if (validStory.success) {
      expect(validStory.data.linkUrl).toBe('https://www.forgeindiaconnect.com');
    }

    expect(
      createStorySchema.safeParse({
        mediaType: 'IMAGE',
        linkUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);

    expect(
      createStoryHighlightSchema.safeParse({
        title: 'Launches',
        storyIds: ['65f000000000000000000001'],
      }).success,
    ).toBe(true);

    expect(
      createStoryHighlightSchema.safeParse({
        title: 'Launches',
        storyIds: [],
      }).success,
    ).toBe(false);

    expect(
      moderateStorySchema.safeParse({
        status: 'HIDDEN_BY_ADMIN',
        reason: 'Violates community policy',
      }).success,
    ).toBe(true);
  });

  it('validates Scratch Card campaign & grant schemas', () => {
    const validCampaign = createScratchCampaignSchema.safeParse({
      title: 'Diwali Founder Bonus',
      description: 'Weighted scratch card rewards for verified business creators',
      triggerType: 'MANUAL_PROMO',
      perUserMaxCards: 2,
      prizes: [
        {
          prizeId: 'pts_100',
          label: '100 Bonus Points',
          prizeType: 'POINTS',
          pointsAmount: 100,
          weight: 60,
          totalStock: 100,
        },
        {
          prizeId: 'luck',
          label: 'Better Luck Next Time',
          prizeType: 'BETTER_LUCK',
          pointsAmount: 0,
          weight: 40,
          totalStock: 5000,
        },
      ],
    });
    expect(validCampaign.success).toBe(true);

    expect(
      grantScratchCardSchema.safeParse({
        userId: '65f000000000000000000001',
        campaignId: '65f000000000000000000002',
        grantedReason: 'Q2 Creator Milestone',
      }).success,
    ).toBe(true);

    expect(
      grantScratchCardSchema.safeParse({
        userId: 'invalid-id',
        campaignId: '65f000000000000000000002',
      }).success,
    ).toBe(false);
  });

  it('Stage 16.9 FIX 3: routes SCRATCH_CARD notifications to RewardsHub with card focus ID', () => {
    expect(
      resolveUserNotificationRoute({
        type: 'SCRATCH_CARD_UNLOCKED',
        entityType: 'SCRATCH_CARD',
        entityId: '65f000000000000000000099',
      }),
    ).toEqual({
      screen: 'RewardsHub',
      params: { focusScratchCardId: '65f000000000000000000099' },
    });

    expect(
      resolveUserNotificationRoute({
        type: 'REWARD_LEVEL_UPGRADED',
        entityType: 'REWARD',
      }),
    ).toEqual({ screen: 'RewardsHub' });
  });

  it('Stage 16.9 FIX 7: DiscoverScreen enforces monotonic search sequencing and wired report workflow', () => {
    const discoverSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/DiscoverScreen.tsx'),
      'utf8',
    );
    expect(discoverSrc).toContain('searchSeqRef');
    expect(discoverSrc).toContain('if (reqSeq !== searchSeqRef.current) return');
    expect(discoverSrc).toContain('userApi.reports.create');
    expect(discoverSrc).not.toContain('onReportVideo={() => {}}');
  });
});
