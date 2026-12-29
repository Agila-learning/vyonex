import crypto from 'crypto';
import mongoose from 'mongoose';
import { AppError } from '../errors/AppError';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { BrevoEmailProvider, maskEmailForLogs, NoopEmailProvider } from './brevoEmailProvider';
import { EmailDispatchLogModel } from './emailDispatchLog.model';
import { EmailDeliveryResult, IEmailProvider, SendEmailPayload } from './email.types';

const noopProvider = new NoopEmailProvider();
const brevoProvider = new BrevoEmailProvider();

let customProviderOverride: IEmailProvider | null = null;

export function setEmailProviderOverride(provider: IEmailProvider | null): void {
  customProviderOverride = provider;
}

export function getActiveEmailProvider(): IEmailProvider {
  if (customProviderOverride) return customProviderOverride;
  const env = getEnv();
  return env.BREVO_API_KEY?.trim() ? brevoProvider : noopProvider;
}

function hashRecipient(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const emailService = {
  async sendTransactionalEmail(
    payload: SendEmailPayload & { templateType: string },
  ): Promise<EmailDeliveryResult> {
    const provider = getActiveEmailProvider();
    const dbConnected = mongoose.connection.readyState === 1;

    if (dbConnected && payload.idempotencyKey) {
      const existingSent = await EmailDispatchLogModel.findOne({
        idempotencyKey: payload.idempotencyKey,
        status: 'SENT',
      }).lean();
      if (existingSent) {
        return {
          delivered: true,
          provider: existingSent.provider,
          messageId: existingSent.messageId,
          skipped: true,
          reason: 'IDEMPOTENT_DEDUPED',
        };
      }
    }

    try {
      const result = await provider.sendEmail(payload);

      if (dbConnected) {
        await EmailDispatchLogModel.create({
          ...(result.delivered && payload.idempotencyKey
            ? { idempotencyKey: payload.idempotencyKey }
            : {}),
          recipientHash: hashRecipient(payload.to.email),
          templateType: payload.templateType,
          status: result.delivered ? 'SENT' : 'SKIPPED',
          provider: result.provider,
          messageId: result.messageId,
        }).catch(() => {});
      }

      return result;
    } catch (err) {
      const errorCode = err instanceof AppError ? err.code : 'EMAIL_SEND_ERROR';
      logger.error('Transactional email delivery failed', {
        templateType: payload.templateType,
        recipient: maskEmailForLogs(payload.to.email),
        provider: provider.providerName,
        errorCode,
      });

      if (dbConnected) {
        await EmailDispatchLogModel.create({
          recipientHash: hashRecipient(payload.to.email),
          templateType: payload.templateType,
          status: 'FAILED',
          provider: provider.providerName,
          errorCode,
        }).catch(() => {});
      }

      throw err;
    }
  },

  async sendVerificationEmail(params: {
    toEmail: string;
    fullName: string;
    verificationToken: string;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.fullName.trim() || 'Business Member');
    const env = getEnv();
    const origin = env.CLIENT_ORIGINS_LIST[0] || env.PUBLIC_BASE_URL;
    const deepLinkUrl = `vyonex://verify-email?token=${encodeURIComponent(params.verificationToken)}`;

    return this.sendTransactionalEmail({
      templateType: 'AUTH_EMAIL_VERIFICATION',
      to: { email: params.toEmail, name: params.fullName },
      subject: 'Verify your FIC VYONEX account email',
      tags: ['auth', 'verification'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:560px">
        <h2 style="color:#14213D">Welcome to FIC VYONEX, ${safeName}</h2>
        <p>Tap the verification link below on your device within 24 hours, or paste the verification token into the FIC VYONEX app:</p>
        <p style="margin:16px 0"><a href="${escapeHtml(deepLinkUrl)}" style="display:inline-block;padding:12px 20px;background:#356DF3;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700">Verify Email in FIC VYONEX</a></p>
        <p style="padding:12px;background:#F5F7FC;border:1px solid #E5EAF3;border-radius:8px;font-family:monospace;word-break:break-all">${escapeHtml(params.verificationToken)}</p>
        <p style="font-size:12px;color:#64748B">Deep link: ${escapeHtml(deepLinkUrl)}</p>
        <p style="font-size:12px;color:#64748B">Origin: ${escapeHtml(origin)} &bull; If you did not register on FIC VYONEX, ignore this message.</p>
      </div>`,
      textContent: `Welcome to FIC VYONEX, ${params.fullName}. Open ${deepLinkUrl} or paste token ${params.verificationToken} in the FIC VYONEX app within 24 hours to verify your email.`,
    });
  },

  async sendPasswordResetEmail(params: {
    toEmail: string;
    fullName: string;
    resetToken: string;
    timeoutMs?: number;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.fullName.trim() || 'Member');
    return this.sendTransactionalEmail({
      templateType: 'AUTH_PASSWORD_RESET',
      to: { email: params.toEmail, name: params.fullName },
      subject: 'Reset your FIC VYONEX password',
      tags: ['auth', 'password-reset'],
      timeoutMs: params.timeoutMs ?? 5000,
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:560px">
        <h2 style="color:#14213D">Password Reset Request</h2>
        <p>Hello ${safeName}, submit this single-use token inside the FIC VYONEX reset password screen within 1 hour:</p>
        <p style="padding:12px;background:#F5F7FC;border:1px solid #E5EAF3;border-radius:8px;font-family:monospace;word-break:break-all">${escapeHtml(params.resetToken)}</p>
        <p style="font-size:12px;color:#64748B">If you did not request a password reset, you can safely ignore this email.</p>
      </div>`,
      textContent: `Reset your FIC VYONEX password within 1 hour using single-use token: ${params.resetToken}`,
    });
  },

  async sendSecurityAlertEmail(params: {
    toEmail: string;
    fullName: string;
    eventTitle: string;
    eventSummary: string;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    return this.sendTransactionalEmail({
      templateType: 'SECURITY_ALERT',
      to: { email: params.toEmail, name: params.fullName },
      subject: `FIC VYONEX Security Notice: ${params.eventTitle}`,
      tags: ['security'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:560px">
        <h2 style="color:#14213D">${escapeHtml(params.eventTitle)}</h2>
        <p>${escapeHtml(params.eventSummary)}</p>
      </div>`,
      textContent: `${params.eventTitle}: ${params.eventSummary}`,
    });
  },
};
