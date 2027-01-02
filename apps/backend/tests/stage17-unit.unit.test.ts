import { afterEach, describe, expect, it } from 'vitest';
import {
  adminModeratePostOrJobSchema,
  applyJobSchema,
  createFeedPostSchema,
  createJobSchema,
  createReportSchema,
  respondConnectionRequestSchema,
  sendConnectionRequestSchema,
  updateAvailabilitySchema,
  updateProfileViewPrivacySchema,
  updateStatusNoteSchema,
} from '@vyonex/validation';
import { verifySafeMediaMagicBytes } from '../src/common/utils/fileValidation';
import { resolveUserNotificationRoute } from '../../user-mobile/src/lib/notificationRouting';

describe('Stage 17B Unit Tests — Validation, Audio Magic Bytes & Notification Routing', () => {
  const savedStrictFlag = process.env.ENFORCE_MAGIC_BYTES_IN_TEST;

  afterEach(() => {
    if (savedStrictFlag === undefined) {
      delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
    } else {
      process.env.ENFORCE_MAGIC_BYTES_IN_TEST = savedStrictFlag;
    }
  });

  it('validates connection request, status note, availability (DND/ON_LEAVE), and view privacy schemas', () => {
    expect(
      sendConnectionRequestSchema.safeParse({
        recipientId: '65a111111111111111111111',
        note: 'Interested in collaborating on fintech backend',
      }).success,
    ).toBe(true);
    expect(
      sendConnectionRequestSchema.safeParse({ recipientId: 'bad-id' }).success,
    ).toBe(false);

    expect(respondConnectionRequestSchema.safeParse({ action: 'ACCEPT' }).success).toBe(true);
    expect(updateStatusNoteSchema.safeParse({ statusMessage: 'In sprint', statusEmoji: '🚀' }).success).toBe(true);
    expect(updateAvailabilitySchema.safeParse({ availability: 'DO_NOT_DISTURB' }).success).toBe(true);
    expect(updateAvailabilitySchema.safeParse({ availability: 'ON_LEAVE' }).success).toBe(true);
    expect(updateProfileViewPrivacySchema.safeParse({ profileViewVisibility: 'ROLE_SUMMARY' }).success).toBe(true);
  });

  it('validates job creation salary bounds, application payload, dual feed post formats, and reports', () => {
    expect(
      createJobSchema.safeParse({
        companyName: 'FIC Partners',
        title: 'Senior Backend Engineer',
        description: 'Architect distributed APIs and payment pipelines for FIC VYONEX.',
        salaryMin: 150000,
        salaryMax: 100000,
      }).success,
    ).toBe(false);

    expect(
      createJobSchema.safeParse({
        companyName: 'FIC Partners',
        title: 'Senior Backend Engineer',
        description: 'Architect distributed APIs and payment pipelines for FIC VYONEX.',
        salaryMin: 100000,
        salaryMax: 200000,
      }).success,
    ).toBe(true);

    expect(
      applyJobSchema.safeParse({ resumeSizeBytes: 10 * 1024 * 1024 }).success,
    ).toBe(false);

    expect(
      createFeedPostSchema.safeParse({
        format: 'TEXT',
        content: 'Sharing our Q1 B2B creator marketplace milestones.',
      }).success,
    ).toBe(true);
    expect(
      createFeedPostSchema.safeParse({
        format: 'MEDIA',
        content: 'Missing attachments should fail',
        attachments: [],
      }).success,
    ).toBe(false);

    expect(
      createReportSchema.safeParse({
        targetType: 'JOB',
        targetId: '65a111111111111111111111',
        reason: 'Misleading job terms',
      }).success,
    ).toBe(true);
    expect(
      adminModeratePostOrJobSchema.safeParse({
        action: 'REMOVE',
        reason: 'Policy violation confirmed',
      }).success,
    ).toBe(true);
  });

  it('enforces authentic audio magic bytes for voice messages and blocks executables', () => {
    process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';

    expect(() =>
      verifySafeMediaMagicBytes(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'audio'),
    ).toThrow(/Blocked dangerous file header/);

    expect(() =>
      verifySafeMediaMagicBytes(Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]), 'audio'),
    ).toThrow(/Invalid audio binary signature/);

    // Valid MP3 ID3, OggS, M4A ftyp, and WAV headers pass
    expect(() =>
      verifySafeMediaMagicBytes(Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]), 'audio'),
    ).not.toThrow();
    expect(() =>
      verifySafeMediaMagicBytes(Buffer.from([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]), 'audio'),
    ).not.toThrow();
    expect(() =>
      verifySafeMediaMagicBytes(
        Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41]),
        'audio',
      ),
    ).not.toThrow();
  });

  it('routes Stage 17B networking, job, profile view, and post notification payloads accurately', () => {
    expect(
      resolveUserNotificationRoute({
        type: 'CONNECTION_REQUEST_RECEIVED',
        entityType: 'CONNECTION_REQUEST',
        entityId: 'req_1',
      }),
    ).toEqual({ screen: 'NetworkHub', params: { initialTab: 'requests' } });

    expect(
      resolveUserNotificationRoute({
        type: 'PROFILE_VIEWED',
        entityType: 'PROFILE_VIEW',
      }),
    ).toEqual({ screen: 'ProfileViews' });

    expect(
      resolveUserNotificationRoute({
        type: 'JOB_APPLICATION_RECEIVED',
        entityType: 'JOB',
        entityId: 'job_123',
      }),
    ).toEqual({ screen: 'JobDetails', params: { jobId: 'job_123' } });

    expect(
      resolveUserNotificationRoute({
        type: 'POST_LIKE',
        entityType: 'POST',
        entityId: 'post_99',
      }),
    ).toEqual({ screen: 'FeedPosts' });
  });
});
