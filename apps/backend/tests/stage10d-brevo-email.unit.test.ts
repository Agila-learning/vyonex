import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrevoEmailProvider, NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import {
  emailService,
  getActiveEmailProvider,
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { resetEnvCache } from '../src/config/env';
import { logger } from '../src/config/logger';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

describe('VYONEX Stage 10D: Brevo Transactional Email Provider & Security Tests (Mocked)', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.BREVO_API_KEY = 'xkeysib-mocked-brevo-rest-api-key-value';
    process.env.EMAIL_FROM_ADDRESS = 'noreply@vyonex.com';
    process.env.EMAIL_FROM_NAME = 'VYONEX Staging';
    resetEnvCache();
    setEmailProviderOverride(null);
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    global.fetch = ORIGINAL_FETCH;
    setEmailProviderOverride(null);
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('dispatches verification/reset email cleanly via Brevo v3 REST API without leaking API key or raw token in logs', async () => {
    const infoSpy = vi.spyOn(logger, 'info');
    const errorSpy = vi.spyOn(logger, 'error');
    const capturedHeaders: Record<string, string>[] = [];

    global.fetch = vi.fn(async (_url, init) => {
      capturedHeaders.push((init?.headers ?? {}) as Record<string, string>);
      return new Response(JSON.stringify({ messageId: '<msg_stage10d_1@brevo.com>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const provider = getActiveEmailProvider();
    expect(provider).toBeInstanceOf(BrevoEmailProvider);

    const res = await emailService.sendPasswordResetEmail({
      toEmail: 'founder@company.in',
      fullName: 'Founder User',
      resetToken: 'SECRET_RESET_TOKEN_RAW_XYZ',
      idempotencyKey: 'reset-founder-1',
    });

    expect(res.delivered).toBe(true);
    expect(res.provider).toBe('brevo');
    expect(res.messageId).toBe('<msg_stage10d_1@brevo.com>');
    expect(capturedHeaders[0]['api-key']).toBe('xkeysib-mocked-brevo-rest-api-key-value');
    expect(capturedHeaders[0]['X-Idempotency-Key']).toBeUndefined(); // top-level header inside JSON body

    const loggedText = JSON.stringify([infoSpy.mock.calls, errorSpy.mock.calls]);
    expect(loggedText).not.toContain('xkeysib-mocked-brevo-rest-api-key-value');
    expect(loggedText).not.toContain('SECRET_RESET_TOKEN_RAW_XYZ');
  });

  it('retries transient 503/429 errors and succeeds on retry, while failing fast on 401/400 without claiming delivered', async () => {
    let attempts = 0;
    global.fetch = vi.fn(async () => {
      attempts += 1;
      if (attempts < 2) {
        return new Response(JSON.stringify({ message: 'Transient rate limit' }), { status: 429 });
      }
      return new Response(JSON.stringify({ messageId: '<retry_ok@brevo.com>' }), { status: 201 });
    }) as unknown as typeof fetch;

    const okOnRetry = await emailService.sendVerificationEmail({
      toEmail: 'user@vyonex.com',
      fullName: 'Retry User',
      verificationToken: 'VERIFY_RAW_123',
    });
    expect(attempts).toBe(2);
    expect(okOnRetry.delivered).toBe(true);

    let badAttempts = 0;
    global.fetch = vi.fn(async () => {
      badAttempts += 1;
      return new Response(JSON.stringify({ message: 'Unauthorized key' }), { status: 401 });
    }) as unknown as typeof fetch;

    await expect(
      emailService.sendPasswordResetEmail({
        toEmail: 'user@vyonex.com',
        fullName: 'Bad Key User',
        resetToken: 'RAW_TOK_999',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_PROVIDER_REJECTED' });
    expect(badAttempts).toBe(1);
  });

  it('handles request timeouts cleanly without false success reporting', async () => {
    global.fetch = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;

    const provider = new BrevoEmailProvider();
    await expect(
      provider.sendEmail({
        to: { email: 'timeout@vyonex.com' },
        subject: 'Timeout Check',
        htmlContent: '<p>Test</p>',
        timeoutMs: 25,
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_TIMEOUT', statusCode: 504 });
  });

  it('rejects SMTP xsmtpsib-* keys on REST provider, validates sender address, and falls back to Noop when unconfigured', async () => {
    delete process.env.BREVO_API_KEY;
    resetEnvCache();
    const noop = getActiveEmailProvider();
    expect(noop).toBeInstanceOf(NoopEmailProvider);
    const skipped = await noop.sendEmail({
      to: { email: 'dev@vyonex.com' },
      subject: 'Dev Skip',
      htmlContent: '<p>Hi</p>',
    });
    expect(skipped.delivered).toBe(false);
    expect(skipped.skipped).toBe(true);

    process.env.BREVO_API_KEY = 'xsmtpsib-wrong-key-type';
    resetEnvCache();
    await expect(
      emailService.sendPasswordResetEmail({
        toEmail: 'dev@vyonex.com',
        fullName: 'Mismatch User',
        resetToken: 'TOK_1',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_CONFIG_INVALID' });

    process.env.BREVO_API_KEY = 'xkeysib-valid-key';
    delete process.env.EMAIL_FROM_ADDRESS;
    resetEnvCache();
    await expect(
      emailService.sendPasswordResetEmail({
        toEmail: 'dev@vyonex.com',
        fullName: 'No Sender User',
        resetToken: 'TOK_2',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_CONFIG_INVALID' });
  });
});
