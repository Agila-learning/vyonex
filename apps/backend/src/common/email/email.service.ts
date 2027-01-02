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
    const deepLinkUrl = `vyonex://reset-password?token=${encodeURIComponent(params.resetToken)}`;
    return this.sendTransactionalEmail({
      templateType: 'AUTH_PASSWORD_RESET',
      to: { email: params.toEmail, name: params.fullName },
      subject: 'Reset your FIC VYONEX password',
      tags: ['auth', 'password-reset'],
      timeoutMs: params.timeoutMs ?? 8000,
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:560px">
        <h2 style="color:#14213D">Password Reset Request</h2>
        <p>Hello ${safeName}, tap the button below on your device or copy this single-use reset token into the FIC VYONEX Reset Password screen within 1 hour:</p>
        <p style="margin:16px 0"><a href="${escapeHtml(deepLinkUrl)}" style="display:inline-block;padding:12px 20px;background:#356DF3;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700">Open Reset Password in FIC VYONEX</a></p>
        <p style="padding:12px;background:#F5F7FC;border:1px solid #E5EAF3;border-radius:8px;font-family:monospace;word-break:break-all">${escapeHtml(params.resetToken)}</p>
        <p style="font-size:12px;color:#64748B">Deep link: ${escapeHtml(deepLinkUrl)}</p>
        <p style="font-size:12px;color:#64748B">If you did not request a password reset, you can safely ignore this email.</p>
      </div>`,
      textContent: `Reset your FIC VYONEX password within 1 hour by opening ${deepLinkUrl} or submitting single-use token: ${params.resetToken}`,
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

  async sendWelcomeBenefitsEmail(params: {
    toEmail: string;
    fullName: string;
    roles: string[];
    trialDays?: number;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.fullName.trim() || 'Business Member');
    const trialDays = params.trialDays ?? 7;
    const roleSummary = escapeHtml(params.roles.join(', ') || 'Member');
    return this.sendTransactionalEmail({
      templateType: 'AUTH_WELCOME',
      to: { email: params.toEmail, name: params.fullName },
      subject: 'Welcome to FIC VYONEX — Your 7-Day Premium Trial & Benefits',
      tags: ['auth', 'welcome'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:580px;line-height:1.55">
        <h2 style="color:#14213D">Welcome to FIC VYONEX, ${safeName}!</h2>
        <p>Thank you for registering as <strong>${roleSummary}</strong>. Your <strong>${trialDays}-day FIC VYONEX Premium free trial</strong> is active so you can explore the full business ecosystem right away:</p>
        <ul style="padding-left:20px;color:#334155">
          <li><strong>Business Reels &amp; Stories:</strong> Share pitch videos, interactive 24-hour Stories, and curated Profile Highlights.</li>
          <li><strong>11-Language AI Dubbing &amp; Subtitles:</strong> Reach buyers and collaborators across Indian and global languages.</li>
          <li><strong>Projects, Leads CRM &amp; Sponsorships:</strong> Post or apply to verified freelance projects, brand deals, and direct business enquiries.</li>
          <li><strong>Role Verification &amp; Loyalty Rewards:</strong> Earn points, unlock Metallic tiers, enter Travel Experiences, and scratch reward cards.</li>
        </ul>
        <p style="font-size:12px;color:#64748B">Where Ideas Meet Opportunities &bull; FIC VYONEX</p>
      </div>`,
      textContent: `Welcome to FIC VYONEX, ${params.fullName}! Your ${trialDays}-day Premium trial is now active. Explore Business Reels & Stories, 11-Language AI Translation, Projects & Sponsorships, Role Verification badges, and Loyalty Rewards.`,
    });
  },

  async sendEmailOtpVerification(params: {
    toEmail: string;
    fullName: string;
    otpCode: string;
    expiresMinutes?: number;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.fullName.trim() || 'Member');
    const mins = params.expiresMinutes ?? 10;
    return this.sendTransactionalEmail({
      templateType: 'AUTH_EMAIL_OTP',
      to: { email: params.toEmail, name: params.fullName },
      subject: `${params.otpCode} is your FIC VYONEX verification code`,
      tags: ['auth', 'email-otp'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:540px">
        <h2 style="color:#14213D">Confirm Your Email with OTP</h2>
        <p>Hello ${safeName}, enter this 6-digit verification code in the FIC VYONEX app within ${mins} minutes:</p>
        <div style="margin:16px 0;padding:14px 20px;background:#F4F7FC;border:1px solid #CBD5E1;border-radius:10px;font-family:monospace;font-size:28px;font-weight:800;letter-spacing:6px;text-align:center;color:#14213D">${escapeHtml(params.otpCode)}</div>
        <p style="font-size:12px;color:#64748B">Never share this code with anyone. You may also verify anytime via Profile &rarr; Verify Email.</p>
      </div>`,
      textContent: `Your FIC VYONEX 6-digit email verification code is ${params.otpCode}. Valid for ${mins} minutes.`,
    });
  },

  async sendSubscriptionInvoiceEmail(params: {
    toEmail: string;
    customerName: string;
    invoiceNumber: string;
    planName: string;
    subtotalPaise: number;
    taxPercent: number;
    taxAmountPaise: number;
    totalAmountPaise: number;
    currency: string;
    paymentReference: string;
    issuedAt: Date;
    billingPeriodEnd?: Date;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    const fmt = (paise: number) => `${params.currency} ${(paise / 100).toFixed(2)}`;
    const nextValidText = params.billingPeriodEnd
      ? params.billingPeriodEnd.toUTCString()
      : 'Active current cycle';
    return this.sendTransactionalEmail({
      templateType: 'SUBSCRIPTION_INVOICE',
      to: { email: params.toEmail, name: params.customerName },
      subject: `FIC VYONEX Payment Receipt & Invoice ${params.invoiceNumber}`,
      tags: ['subscription', 'invoice'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:580px;line-height:1.5">
        <h2 style="color:#14213D">Payment Confirmed — Tax Invoice / Receipt</h2>
        <p>Hello ${escapeHtml(params.customerName)}, thank you for your <strong>${escapeHtml(params.planName)}</strong> payment.</p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px">
          <tr><td style="padding:6px 0;color:#64748B">Invoice Number</td><td style="text-align:right;font-weight:700">${escapeHtml(params.invoiceNumber)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B">Payment Reference</td><td style="text-align:right;font-family:monospace">${escapeHtml(params.paymentReference)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B">Issued Date</td><td style="text-align:right">${escapeHtml(params.issuedAt.toUTCString())}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B">Valid Through</td><td style="text-align:right">${escapeHtml(nextValidText)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B">Subtotal</td><td style="text-align:right">${escapeHtml(fmt(params.subtotalPaise))}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B">Tax (${params.taxPercent}%)</td><td style="text-align:right">${escapeHtml(fmt(params.taxAmountPaise))}</td></tr>
          <tr style="border-top:1px solid #E2E8F0"><td style="padding:8px 0;font-weight:800">Total Paid</td><td style="text-align:right;font-weight:800;color:#14213D">${escapeHtml(fmt(params.totalAmountPaise))}</td></tr>
        </table>
        <p style="font-size:12px;color:#64748B">You can download the official PDF invoice anytime inside FIC VYONEX &rarr; Membership &rarr; Invoices (PDF).</p>
      </div>`,
      textContent: `FIC VYONEX Invoice ${params.invoiceNumber} confirmed for ${params.planName}. Total Paid: ${fmt(params.totalAmountPaise)} (Ref: ${params.paymentReference}). Valid through: ${nextValidText}.`,
    });
  },

  async sendBillingReminderEmail(params: {
    toEmail: string;
    fullName: string;
    title: string;
    summary: string;
    idempotencyKey?: string;
  }): Promise<EmailDeliveryResult> {
    return this.sendTransactionalEmail({
      templateType: 'SUBSCRIPTION_REMINDER',
      to: { email: params.toEmail, name: params.fullName },
      subject: `FIC VYONEX Membership: ${params.title}`,
      tags: ['subscription', 'reminder'],
      idempotencyKey: params.idempotencyKey,
      htmlContent: `<div style="font-family:Inter,Arial,sans-serif;color:#172033;max-width:560px">
        <h2 style="color:#14213D">${escapeHtml(params.title)}</h2>
        <p>${escapeHtml(params.summary)}</p>
        <p style="font-size:12px;color:#64748B">Manage your plan &amp; AutoPay mandate inside the Membership Hub in FIC VYONEX.</p>
      </div>`,
      textContent: `${params.title}: ${params.summary}`,
    });
  },
};
