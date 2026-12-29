import { AppError, BadRequestError } from '../errors/AppError';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { EmailDeliveryResult, IEmailProvider, SendEmailPayload } from './email.types';

const BREVO_SMTP_EMAIL_URL = 'https://api.brevo.com/v3/smtp/email';

export function maskEmailForLogs(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  return `${local.slice(0, 2)}***@${domain}`;
}

export class NoopEmailProvider implements IEmailProvider {
  public readonly providerName = 'noop' as const;

  async sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult> {
    if (getEnv().NODE_ENV !== 'test') {
      logger.info('Email dispatch skipped (Brevo not configured)', {
        provider: this.providerName,
        recipient: maskEmailForLogs(payload.to.email),
        tags: payload.tags,
      });
    }
    return {
      delivered: false,
      provider: 'noop',
      skipped: true,
      reason: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    };
  }
}

export class BrevoEmailProvider implements IEmailProvider {
  public readonly providerName = 'brevo' as const;

  private getValidatedConfig(): {
    apiKey: string;
    senderEmail: string;
    senderName: string;
  } {
    const env = getEnv();
    const apiKey = env.BREVO_API_KEY?.trim();
    const senderEmail = env.EMAIL_FROM_ADDRESS?.trim();
    const senderName = env.EMAIL_FROM_NAME?.trim() || 'FIC VYONEX';

    if (!apiKey) {
      throw new AppError({
        message: 'BREVO_API_KEY is not configured',
        statusCode: 503,
        code: 'EMAIL_NOT_CONFIGURED',
      });
    }

    if (apiKey.startsWith('xsmtpsib-')) {
      throw new AppError({
        message:
          'Brevo REST API requires a v3 API key (xkeysib-*), not an SMTP relay key (xsmtpsib-*)',
        statusCode: 500,
        code: 'EMAIL_CONFIG_INVALID',
      });
    }

    if (!senderEmail || !senderEmail.includes('@')) {
      throw new AppError({
        message: 'EMAIL_FROM_ADDRESS must be configured with a verified sender email',
        statusCode: 500,
        code: 'EMAIL_CONFIG_INVALID',
      });
    }

    return { apiKey, senderEmail, senderName };
  }

  async sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult> {
    const recipientEmail = payload.to.email.trim();
    if (!recipientEmail || !recipientEmail.includes('@')) {
      throw new BadRequestError('Invalid recipient email address', 'INVALID_EMAIL_RECIPIENT');
    }

    const cfg = this.getValidatedConfig();
    const timeoutMs = payload.timeoutMs ?? 12_000;
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(BREVO_SMTP_EMAIL_URL, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'api-key': cfg.apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: {
              email: cfg.senderEmail,
              name: cfg.senderName,
            },
            to: [
              {
                email: recipientEmail,
                ...(payload.to.name ? { name: payload.to.name } : {}),
              },
            ],
            subject: payload.subject,
            htmlContent: payload.htmlContent,
            ...(payload.textContent ? { textContent: payload.textContent } : {}),
            ...(payload.tags?.length ? { tags: payload.tags } : {}),
            ...(payload.idempotencyKey
              ? { headers: { 'X-Idempotency-Key': payload.idempotencyKey } }
              : {}),
          }),
        });

        const rawBody = await res.text();
        let jsonBody: Record<string, unknown> = {};
        if (rawBody) {
          try {
            jsonBody = JSON.parse(rawBody) as Record<string, unknown>;
          } catch {
            jsonBody = {};
          }
        }

        if (res.ok) {
          const messageId =
            typeof jsonBody.messageId === 'string' ? jsonBody.messageId : undefined;
          return {
            delivered: true,
            provider: 'brevo',
            messageId,
          };
        }

        const providerMsg =
          typeof jsonBody.message === 'string' ? jsonBody.message : `HTTP ${res.status}`;

        // Do not retry non-transient 4xx errors except 429 rate-limit
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          throw new AppError({
            message: `Brevo email delivery rejected (${res.status}): ${providerMsg}`,
            statusCode: 502,
            code: 'EMAIL_PROVIDER_REJECTED',
          });
        }

        lastError = new AppError({
          message: `Brevo transient error (${res.status}): ${providerMsg}`,
          statusCode: 502,
          code: 'EMAIL_PROVIDER_UNAVAILABLE',
        });
      } catch (err) {
        if (
          err instanceof AppError &&
          (err.code === 'EMAIL_PROVIDER_REJECTED' || err.code === 'EMAIL_CONFIG_INVALID')
        ) {
          throw err;
        }
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'));
        lastError = isAbort
          ? new AppError({
              message: `Brevo request timed out after ${timeoutMs}ms`,
              statusCode: 504,
              code: 'EMAIL_TIMEOUT',
            })
          : err;
      } finally {
        clearTimeout(timer);
      }

      if (attempt < maxAttempts) {
        const delayMs = 150 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (lastError instanceof AppError) {
      throw lastError;
    }

    throw new AppError({
      message:
        lastError instanceof Error ? lastError.message : 'Brevo email delivery failed after retries',
      statusCode: 502,
      code: 'EMAIL_DELIVERY_FAILED',
    });
  }
}
