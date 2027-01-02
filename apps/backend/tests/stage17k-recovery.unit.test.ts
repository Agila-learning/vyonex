import OpenAI from 'openai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../src/config/env';
import { resolveSubscriptionCancellationOutcome } from '../src/modules/subscriptions/subscriptionWebhook.service';
import {
  OpenAiTranslationProvider,
  sanitizeProviderErrorMessage,
} from '../src/modules/videoTranslations/providers/openaiProviders';
import {
  computeTranslationRetryDelayMs,
  extractRetryAfterMsFromError,
} from '../src/modules/videoTranslations/translationQueue.service';
import {
  parseResetPasswordDeepLink,
  parseVerificationDeepLink,
} from '../../user-mobile/src/lib/notificationRouting';
import { resolveAdminNotificationRoute } from '../../admin-mobile/src/lib/notificationRouting';

const ORIGINAL_ENV = { ...process.env };

describe('Stage 17K Recovery Unit Tests (Translation Backoff, Deep Links, Admin Routing & Razorpay Contradiction Guard)', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.OPENAI_API_KEY = 'sk-proj-mocked-stage17k-test-key';
    resetEnvCache();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('sanitizes provider errors without leaking API keys and preserves Retry-After metadata on 429', async () => {
    const cleaned = sanitizeProviderErrorMessage(
      'OpenAI error with Bearer abc.def.ghi and key sk-secret1234567890abcdef',
    );
    expect(cleaned).not.toContain('sk-secret1234567890abcdef');
    expect(cleaned).not.toContain('abc.def.ghi');
    expect(cleaned).toContain('[REDACTED');

    const translator = new OpenAiTranslationProvider();
    vi.spyOn(OpenAI.Chat.Completions.prototype, 'create').mockRejectedValueOnce({
      status: 429,
      headers: { 'retry-after': '42' },
      message: 'Rate limit exceeded',
    });

    try {
      await translator.translateSegments({
        sourceLanguageCode: 'TA',
        targetLanguageCode: 'EN',
        style: 'PROFESSIONAL_BUSINESS',
        segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 1000, text: 'Vanakkam' }],
      });
      throw new Error('Expected 429 error');
    } catch (err) {
      expect(extractRetryAfterMsFromError(err)).toBe(42_000);
    }
  });

  it('computes bounded exponential backoff with jitter and respects Retry-After floor', () => {
    expect(
      computeTranslationRetryDelayMs({ attempts: 1, disableJitter: true }),
    ).toBe(15_000);
    expect(
      computeTranslationRetryDelayMs({ attempts: 2, disableJitter: true }),
    ).toBe(30_000);
    expect(
      computeTranslationRetryDelayMs({ attempts: 1, retryAfterMs: 45_000, disableJitter: true }),
    ).toBe(45_000);
    expect(
      computeTranslationRetryDelayMs({ attempts: 10, retryAfterMs: 999_999, disableJitter: false }),
    ).toBeLessThanOrEqual(300_000);
  });

  it('parses verify-email and reset-password deep links safely while rejecting invalid tokens', () => {
    const validToken = 'abc123def456ghi789jkl012';
    expect(parseVerificationDeepLink(`vyonex://verify-email?token=${validToken}`)).toBe(validToken);
    expect(parseResetPasswordDeepLink(`vyonex://reset-password?token=${validToken}`)).toBe(validToken);
    expect(parseResetPasswordDeepLink(`https://app.vyonex.com/reset-password?token=${validToken}`)).toBe(
      validToken,
    );
    expect(parseResetPasswordDeepLink('vyonex://reset-password?token=short')).toBeNull();
    expect(parseVerificationDeepLink(`vyonex://reset-password?token=${validToken}`)).toBeNull();
  });

  it('routes admin notifications for VIDEO uploads and ROLE_VERIFICATION to Moderation and Users hubs', () => {
    expect(
      resolveAdminNotificationRoute({
        type: 'ADMIN_MODERATION',
        entityType: 'VIDEO',
        entityId: 'vid_123',
      }),
    ).toEqual({ tab: 'Moderation', screen: 'Approvals' });

    expect(
      resolveAdminNotificationRoute({
        type: 'ADMIN_MODERATION',
        entityType: 'ROLE_VERIFICATION',
        entityId: 'rv_123',
      }),
    ).toEqual({ tab: 'Users' });
  });

  it('treats already-CANCELLED subscription as preserveTerminal=true so late webhooks never emit duplicate/contradictory cancel notices', () => {
    const outcome = resolveSubscriptionCancellationOutcome(
      { status: 'CANCELLED', entitlementExpiresAt: new Date(Date.now() - 10_000) },
      new Date(),
    );
    expect(outcome.preserveTerminal).toBe(true);
    expect(outcome.nextStatus).toBe('CANCELLED');
  });
});
