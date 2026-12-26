import { describe, expect, it } from 'vitest';
import {
  createAffiliateLinkSchema,
  createProjectSchema,
  createVideoSchema,
  isSafeHttpUrl,
  loginSchema,
  updateVideoSchema,
  upsertCreatorProfileSchema,
  upsertProfessionalProfileSchema,
} from '../src';

describe('Stage 7 Shared Validation Contracts (DEF-017 & DEF-011 & MFA)', () => {
  it('DEF-017: allows valid http:// and https:// URLs and rejects unsafe schemes across profiles, projects, and sponsorships', () => {
    expect(isSafeHttpUrl('https://vyonex.in/company')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:5000/profile')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);

    const safeProfile = upsertProfessionalProfileSchema.safeParse({
      website: 'https://acmesaas.in',
      socialLinks: {
        linkedin: 'https://www.linkedin.com/company/acmesaas',
        github: 'https://github.com/acmesaas',
      },
    });
    expect(safeProfile.success).toBe(true);

    for (const unsafe of [
      'javascript:alert(document.cookie)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'vbscript:execute',
      'ftp://files.invalid/a',
    ]) {
      const badSocial = upsertProfessionalProfileSchema.safeParse({
        socialLinks: { linkedin: unsafe },
      });
      expect(badSocial.success).toBe(false);

      const badWebsite = upsertProfessionalProfileSchema.safeParse({
        website: unsafe,
      });
      expect(badWebsite.success).toBe(false);

      const badCreator = upsertCreatorProfileSchema.safeParse({
        displayName: 'Creator One',
        socialAccounts: [
          {
            platform: 'YOUTUBE',
            handle: '@creator',
            profileUrl: unsafe,
          },
        ],
      });
      expect(badCreator.success).toBe(false);

      const badAffiliate = createAffiliateLinkSchema.safeParse({
        destinationUrl: unsafe,
      });
      expect(badAffiliate.success).toBe(false);
    }

    const badProjectAtt = createProjectSchema.safeParse({
      title: 'Enterprise AI Platform',
      shortDescription: 'Build enterprise AI backend and mobile app.',
      detailedDescription: 'Detailed project scope spanning multi-tenant API and dashboards.',
      category: 'Technology & Software',
      expectedDuration: '12 weeks',
      requiredRoles: ['DEVELOPER'],
      attachments: [
        {
          name: 'spec.pdf',
          url: 'javascript:alert(1)',
          mimeType: 'application/pdf',
          sizeBytes: 1200,
        },
      ],
    });
    expect(badProjectAtt.success).toBe(false);
  });

  it('DEF-011 & MFA: validates video trim range fields and 6-digit MFA login input', () => {
    const validVideo = createVideoSchema.safeParse({
      title: 'Indian B2B SaaS Playbook',
      description: 'Practical walkthrough for enterprise acquisition in India.',
      category: 'Startup Ideas',
      durationSeconds: 120,
      trimStartSeconds: 5,
      trimEndSeconds: 95,
    });
    expect(validVideo.success).toBe(true);

    const validUpdate = updateVideoSchema.safeParse({
      trimStartSeconds: 2,
      trimEndSeconds: 60,
    });
    expect(validUpdate.success).toBe(true);

    expect(
      loginSchema.safeParse({
        email: 'superadmin@vyonex.com',
        password: 'Password@123',
        mfaCode: '123456',
      }).success,
    ).toBe(true);

    expect(
      loginSchema.safeParse({
        email: 'superadmin@vyonex.com',
        password: 'Password@123',
        mfaCode: 'abc',
      }).success,
    ).toBe(false);
  });
});
