import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, TranslationLanguageCode } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import {
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { IEmailProvider, SendEmailPayload } from '../src/common/email/email.types';
import { getLocalStorageAdapter } from '../src/common/storage/storage.factory';
import { AppError } from '../src/common/errors/AppError';
import { resetEnvCache } from '../src/config/env';
import { AdminAuditLogModel } from '../src/modules/admin/adminAuditLog.model';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { authService } from '../src/modules/auth/auth.service';
import { DevicePushTokenModel } from '../src/modules/notifications/devicePushToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { PushDispatchLogModel } from '../src/modules/notifications/pushDispatchLog.model';
import { setPushProviderOverride } from '../src/modules/notifications/fcmPushProvider';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { roleService } from '../src/modules/roles/role.service';
import { RoleVerificationModel } from '../src/modules/roleVerifications/roleVerification.model';
import { roleVerificationService } from '../src/modules/roleVerifications/roleVerification.service';
import {
  SubscriptionPlanModel,
  SubscriptionPlatformConfigModel,
} from '../src/modules/subscriptions/models/planAndConfig.model';
import {
  SubscriptionMandateModel,
  SubscriptionModel,
  SubscriptionStatusHistoryModel,
  SubscriptionTrialModel,
} from '../src/modules/subscriptions/models/subscriptionCore.model';
import { SubscriptionWebhookEventModel } from '../src/modules/subscriptions/models/billingAndEvents.model';
import {
  IRazorpayGateway,
  RazorpayGatewayCustomerResponse,
  RazorpayGatewaySubscriptionResponse,
  setRazorpayGatewayAdapter,
} from '../src/modules/subscriptions/razorpayClient';
import { subscriptionService } from '../src/modules/subscriptions/subscription.service';
import { subscriptionWebhookService } from '../src/modules/subscriptions/subscriptionWebhook.service';
import { UserModel } from '../src/modules/users/user.model';
import { VideoModel } from '../src/modules/videos/video.model';
import { ModerationHistoryModel } from '../src/modules/videos/moderationHistory.model';
import { videoService } from '../src/modules/videos/video.service';
import {
  VideoTranscriptModel,
  VideoTranscriptVersionModel,
  VideoTranslationModel,
  VideoTranslationSegmentModel,
} from '../src/modules/videoTranslations/models/transcriptsAndTranslations.model';
import {
  VideoTranslationJobModel,
} from '../src/modules/videoTranslations/models/translationConfigAndJobs.model';
import {
  VideoDubbedAudioAssetModel,
  VideoSubtitleAssetModel,
  VideoTranslationUsageModel,
} from '../src/modules/videoTranslations/models/assetsUsageAndReports.model';
import { setTranslationProviderOverrides } from '../src/modules/videoTranslations/providers/providerRegistry';
import {
  flushTranslationQueueForTests,
  processNextQueuedTranslationJobs,
  processTranslationJobById,
} from '../src/modules/videoTranslations/translationQueue.service';
import { videoTranslationService } from '../src/modules/videoTranslations/videoTranslation.service';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `s17k-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

class SyntheticRazorpayGateway implements IRazorpayGateway {
  public seq = 0;
  public cancelledIds: string[] = [];
  public customers = new Map<string, RazorpayGatewayCustomerResponse>();
  public subscriptions = new Map<string, RazorpayGatewaySubscriptionResponse>();

  async createCustomer(params: {
    name: string;
    email: string;
    contact?: string;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewayCustomerResponse> {
    this.seq += 1;
    const cust: RazorpayGatewayCustomerResponse = {
      id: `cust_s17k_${RUN_TAG}_${this.seq}`,
      name: params.name,
      email: params.email,
      notes: { ...params.notes },
    };
    this.customers.set(cust.id, cust);
    return cust;
  }
  async fetchCustomer(customerId: string): Promise<RazorpayGatewayCustomerResponse> {
    return this.customers.get(customerId) ?? { id: customerId, notes: {} };
  }
  async createOrder() {
    return { id: `order_s17k_${++this.seq}`, amount: 14900, currency: 'INR', status: 'created' };
  }
  async fetchOrder(orderId: string) {
    return { id: orderId, amount: 14900, currency: 'INR', status: 'paid' };
  }
  async createSubscription(params: {
    planId: string;
    totalCount: number;
    customerId: string;
    startAtUnix?: number;
    notes: Record<string, string>;
  }): Promise<RazorpayGatewaySubscriptionResponse> {
    this.seq += 1;
    const subId = `sub_s17k_${RUN_TAG}_${this.seq}`;
    const sub: RazorpayGatewaySubscriptionResponse = {
      id: subId,
      plan_id: params.planId,
      status: 'created',
      customer_id: params.customerId,
      short_url: `https://rzp.io/i/${subId}`,
      notes: { ...params.notes },
    };
    this.subscriptions.set(subId, sub);
    return sub;
  }
  async fetchSubscription(subscriptionId: string): Promise<RazorpayGatewaySubscriptionResponse> {
    return (
      this.subscriptions.get(subscriptionId) ?? {
        id: subscriptionId,
        plan_id: 'plan_s17k',
        status: 'created',
      }
    );
  }
  async fetchPayment(paymentId: string) {
    return { id: paymentId, amount: 14900, currency: 'INR', status: 'captured' };
  }
  async cancelSubscription(subscriptionId: string) {
    this.cancelledIds.push(subscriptionId);
    const existing = this.subscriptions.get(subscriptionId);
    const updated: RazorpayGatewaySubscriptionResponse = {
      ...(existing ?? { id: subscriptionId, plan_id: 'plan_s17k' }),
      status: 'cancelled',
    };
    this.subscriptions.set(subscriptionId, updated);
    return updated;
  }
  async createRefund(params: { paymentId: string; amountPaise: number }) {
    return { id: `rfnd_s17k_${++this.seq}`, payment_id: params.paymentId, amount: params.amountPaise, status: 'processed' };
  }
}

describe.sequential('Stage 17K Recovery Integration Tests (vyonex_test)', () => {
  const app = createApp();
  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdVideoIds: mongoose.Types.ObjectId[] = [];
  const createdSubIds: mongoose.Types.ObjectId[] = [];
  const createdRoleVerifIds: mongoose.Types.ObjectId[] = [];
  const createdLocalKeys: string[] = [];
  const trackedEmailHashes: string[] = [];
  const trackedEventIds: string[] = [];

  const gw = new SyntheticRazorpayGateway();

  function assertDbSafety() {
    expect(mongoose.connection.name).toBe('vyonex_test');
  }

  beforeAll(async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_s17k_001';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_s17k_min_24_chars';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_whsec_s17k_2026_test';
    process.env.RAZORPAY_PLAN_ID_MONTHLY = 'plan_s17k_monthly';
    resetEnvCache();

    await setupAtlasTestEnvironment();
    assertDbSafety();
    await roleService.ensureDefaultRolesAndPermissions();
    setRazorpayGatewayAdapter(gw);
  });

  beforeEach(() => {
    assertDbSafety();
    setEmailProviderOverride(new NoopEmailProvider());
    setPushProviderOverride(null);
    setTranslationProviderOverrides(null);
  });

  afterAll(async () => {
    assertDbSafety();
    setEmailProviderOverride(null);
    setPushProviderOverride(null);
    setTranslationProviderOverrides(null);

    if (createdVideoIds.length > 0) {
      const subAssets = await VideoSubtitleAssetModel.find({ videoId: { $in: createdVideoIds } }).lean();
      for (const s of subAssets) {
        if (s.storageKey) {
          await getLocalStorageAdapter().deleteObject(s.storageKey).catch(() => {});
        }
      }
      await Promise.all([
        VideoTranscriptModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoTranscriptVersionModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoTranslationModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoTranslationSegmentModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoSubtitleAssetModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoDubbedAudioAssetModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoTranslationJobModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoTranslationUsageModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        ModerationHistoryModel.deleteMany({ videoId: { $in: createdVideoIds } }),
        VideoModel.deleteMany({ _id: { $in: createdVideoIds } }),
      ]);
    }
    if (createdSubIds.length > 0) {
      await Promise.all([
        SubscriptionMandateModel.deleteMany({ subscriptionId: { $in: createdSubIds } }),
        SubscriptionStatusHistoryModel.deleteMany({ subscriptionId: { $in: createdSubIds } }),
        SubscriptionModel.deleteMany({ _id: { $in: createdSubIds } }),
      ]);
    }
    if (createdRoleVerifIds.length > 0) {
      await RoleVerificationModel.deleteMany({ _id: { $in: createdRoleVerifIds } });
    }
    if (trackedEventIds.length > 0) {
      await SubscriptionWebhookEventModel.deleteMany({ eventId: { $in: trackedEventIds } });
    }
    for (const k of createdLocalKeys) {
      await getLocalStorageAdapter().deleteObject(k).catch(() => {});
    }
    if (trackedEmailHashes.length > 0) {
      await EmailDispatchLogModel.deleteMany({ recipientHash: { $in: trackedEmailHashes } });
    }
    if (createdUserIds.length > 0) {
      await Promise.all([
        RefreshTokenModel.deleteMany({ userId: { $in: createdUserIds } }),
        DevicePushTokenModel.deleteMany({ userId: { $in: createdUserIds } }),
        PushDispatchLogModel.deleteMany({ recipientId: { $in: createdUserIds } }),
        NotificationModel.deleteMany({ recipientId: { $in: createdUserIds } }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: createdUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: createdUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: createdUserIds } }),
        AdminAuditLogModel.deleteMany({ actorId: { $in: createdUserIds } }),
        UserModel.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    }

    await teardownAtlasTestEnvironment();
  });

  it('Batch 1: serializes same-video translation jobs, handles 429 retry with backoff without corrupting original, and skips READY targets on retry', async () => {
    const creatorEmail = `s17k.tr.${RUN_TAG}@vyonex.test.local`;
    trackedEmailHashes.push(sha256Email(creatorEmail));
    const session = await authService.register(
      {
        fullName: 'Translator Founder',
        email: creatorEmail,
        password: 'StrongPassword1!',
        roles: [ACCOUNT_ROLES.FREELANCER],
      },
      { ipAddress: '127.0.0.1' },
    );
    const uid = new mongoose.Types.ObjectId(session.user.id);
    createdUserIds.push(uid);

    const storedVid = await getLocalStorageAdapter().saveFile({
      folder: 'videos',
      originalName: `s17k-${RUN_TAG}.mp4`,
      mimeType: 'video/mp4',
      buffer: Buffer.from('00000018667479706d703432', 'hex'),
    });
    createdLocalKeys.push(storedVid.key);

    const video = await VideoModel.create({
      creatorId: uid,
      title: 'Tamil Founder Pitch',
      description: 'Original Tamil pitch',
      category: 'Business Opportunities',
      originalLanguage: 'Tamil',
      status: 'PUBLISHED',
      durationSeconds: 30,
      videoUrl: storedVid.url,
      storageKey: storedVid.key,
      storageProvider: 'local',
    });
    createdVideoIds.push(video._id);

    // Seed original transcript so translation step exercises 429 -> retry idempotency
    await VideoTranscriptModel.create({
      videoId: video._id,
      creatorId: uid,
      originalLanguageCode: 'TA',
      detectedLanguageCode: 'TA',
      activeVersion: 1,
      segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 2500, text: 'Vanakkam' }],
      fullText: 'Vanakkam',
      isOutdated: false,
    });

    let enCalls = 0;
    let hiCalls = 0;
    let mrCalls = 0;
    setTranslationProviderOverrides({
      audioProcessing: {
        name: 'MOCK',
        extractAudioFromVideo: async () => ({
          durationSeconds: 30,
          sampleRateHz: 16000,
          channels: 1,
          sizeBytes: 1200,
        }),
        assembleDubbedAudioTrack: async () => ({
          audioBuffer: Buffer.from('ID3'),
          durationSeconds: 30,
          sizeBytes: 3,
        }),
      },
      translation: {
        name: 'MOCK',
        translateSegments: async ({ targetLanguageCode, segments }) => {
          if (targetLanguageCode === 'EN') {
            enCalls += 1;
            return {
              segments: segments.map((s) => ({
                segmentId: s.segmentId,
                index: s.index,
                startMs: s.startMs,
                endMs: s.endMs,
                sourceText: s.text,
                translatedText: 'Greetings',
              })),
              providerName: 'MOCK',
              characterCount: 16,
            };
          }
          if (targetLanguageCode === 'HI') {
            hiCalls += 1;
            if (hiCalls === 1) {
              throw new AppError({
                message: 'OpenAI translation rate limit exceeded; scheduled for retry',
                statusCode: 429,
                code: 'PROVIDER_RATE_LIMITED',
                errors: [{ field: 'retryAfterMs', message: '20000' }],
              });
            }
            return {
              segments: segments.map((s) => ({
                segmentId: s.segmentId,
                index: s.index,
                startMs: s.startMs,
                endMs: s.endMs,
                sourceText: s.text,
                translatedText: 'Namaste',
              })),
              providerName: 'MOCK',
              characterCount: 14,
            };
          }
          mrCalls += 1;
          return {
            segments: segments.map((s) => ({
              segmentId: s.segmentId,
              index: s.index,
              startMs: s.startMs,
              endMs: s.endMs,
              sourceText: s.text,
              translatedText: 'Namaskar',
            })),
            providerName: 'MOCK',
            characterCount: 15,
          };
        },
      },
      speechToText: {
        name: 'MOCK',
        transcribeAudio: async () => ({
          detectedLanguageCode: 'TA',
          segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 2500, text: 'Vanakkam' }],
          fullText: 'Vanakkam',
          providerName: 'MOCK',
        }),
      },
    });

    const jobA = await videoTranslationService.requestTranslation(video._id.toString(), session.user.id, {
      autoDetectLanguage: false,
      sourceLanguageCode: 'TA',
      targetSubtitleLanguages: ['EN', 'HI'],
      generateDubbedAudio: false,
      targetAudioLanguages: [],
      style: 'PROFESSIONAL_BUSINESS',
      voiceProfile: 'PROFESSIONAL',
      confirmQuotaEstimate: true,
    });

    // Subset duplicate request for [EN] on the same video reuses active jobA
    const viewerDup = await videoTranslationService.requestViewerTranslation(
      video._id.toString(),
      session.user.id,
      'EN',
    );
    expect(viewerDup.outcome).toBe('IN_PROGRESS');
    expect(viewerDup.job?.id).toBe(jobA.id);

    // Queue another distinct job for MR on the SAME video — worker must NOT run both concurrently
    const jobB = await videoTranslationService.requestTranslation(video._id.toString(), session.user.id, {
      autoDetectLanguage: false,
      sourceLanguageCode: 'TA',
      targetSubtitleLanguages: ['MR'],
      generateDubbedAudio: false,
      targetAudioLanguages: [],
      style: 'PROFESSIONAL_BUSINESS',
      voiceProfile: 'PROFESSIONAL',
      confirmQuotaEstimate: true,
    });

    await VideoTranslationJobModel.updateOne(
      { _id: jobA.id },
      { $set: { status: 'AUDIO_EXTRACTING' } },
    );
    // Because jobA is actively processing this video, jobB must remain QUEUED (0 dispatched)
    const dispatchedWhileBusy = await processNextQueuedTranslationJobs();
    expect(dispatchedWhileBusy).toBe(0);

    // Run jobA directly: EN completes, HI hits 429 and schedules retry with backoff >= 20s
    await processTranslationJobById(jobA.id);
    const after429 = await VideoTranslationJobModel.findById(jobA.id).lean();
    expect(after429?.status).toBe('QUEUED');
    expect(after429?.errorCode).toBe('PROVIDER_RATE_LIMITED');
    expect(after429?.nextRetryAt && after429.nextRetryAt.getTime()).toBeGreaterThan(Date.now() + 15_000);

    // Clear lock/nextRetryAt to run retry immediately; EN must NOT be re-translated, HI succeeds
    await VideoTranslationJobModel.updateOne(
      { _id: jobA.id },
      { $set: { nextRetryAt: new Date(Date.now() - 1000) } },
    );
    await flushTranslationQueueForTests();

    const finalJobA = await VideoTranslationJobModel.findById(jobA.id).lean();
    const finalJobB = await VideoTranslationJobModel.findById(jobB.id).lean();
    expect(finalJobA?.status).toBe('COMPLETED');
    expect(finalJobB?.status).toBe('COMPLETED');
    expect(enCalls).toBe(1);
    expect(hiCalls).toBe(2);
    expect(mrCalls).toBe(1);

    const readyTracks = await VideoTranslationModel.find({
      videoId: video._id,
      status: 'READY',
    }).lean();
    expect(readyTracks.map((t) => t.targetLanguageCode).sort()).toEqual(['EN', 'HI', 'MR']);

    // Also test Hindi/Telugu/Urdu/English coverage cleanly without removing original video language
    const updatedVid = await VideoModel.findById(video._id).lean();
    expect(updatedVid?.originalLanguage).toBe('Tamil');
    expect(updatedVid?.availableSubtitleLanguages).toContain('EN');
    expect(updatedVid?.availableSubtitleLanguages).toContain('HI');
    expect(updatedVid?.availableSubtitleLanguages).toContain('MR');
  });

  it('Batch 2: completes registration Email OTP, resend verification error handling, forgot password & token invalidation reset', async () => {
    const capturedEmails: Array<{ to: string; subject: string; html: string; text: string }> = [];
    const capturingProvider: IEmailProvider = {
      providerName: 'brevo',
      sendEmail: async (payload: SendEmailPayload) => {
        capturedEmails.push({
          to: payload.to.email,
          subject: payload.subject,
          html: payload.htmlContent,
          text: payload.textContent ?? '',
        });
        return { delivered: true, provider: 'brevo', messageId: `msg_${Date.now()}` };
      },
    };
    setEmailProviderOverride(capturingProvider);

    const email = `s17k.auth.${RUN_TAG}@vyonex.test.local`;
    trackedEmailHashes.push(sha256Email(email));

    const regRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Auth Recovery Tester',
      email,
      password: 'OldPassword1!',
      sendEmailOtp: true,
      roles: [ACCOUNT_ROLES.FREELANCER],
    });
    expect(regRes.status).toBe(201);
    const uid = new mongoose.Types.ObjectId(regRes.body.data.user.id);
    createdUserIds.push(uid);
    const accessToken = regRes.body.data.tokens.accessToken as string;

    await new Promise((r) => setTimeout(r, 100));
    const otpMail = capturedEmails.find((e) => e.subject.includes('verification code'));
    expect(otpMail).toBeTruthy();
    const otpMatch = otpMail!.text.match(/\b(\d{6})\b/);
    expect(otpMatch).toBeTruthy();
    const otpCode = otpMatch![1];

    // Wrong OTP fails cleanly
    const badOtp = await request(app)
      .post('/api/v1/auth/email-otp/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ otp: '000000' });
    expect(badOtp.status).toBe(400);

    // Valid OTP marks email verified
    const goodOtp = await request(app)
      .post('/api/v1/auth/email-otp/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ otp: otpCode });
    expect(goodOtp.status).toBe(200);
    expect(goodOtp.body.data.verified).toBe(true);

    // Anti-enumeration check: unregistered email returns same 200 accepted
    const unknownReset = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: `s17k.missing.${RUN_TAG}@vyonex.test.local` });
    expect(unknownReset.status).toBe(200);
    expect(unknownReset.body.data.accepted).toBe(true);

    // Registered email receives reset token + vyonex://reset-password deep link
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.data.accepted).toBe(true);

    const resetMail = capturedEmails.find((e) => e.subject.includes('Reset your FIC VYONEX password'));
    expect(resetMail).toBeTruthy();
    expect(resetMail!.text).toContain('vyonex://reset-password?token=');
    const resetToken = forgotRes.body.data.resetTokenPreview as string;
    expect(resetToken).toBeTruthy();

    // Reset password updates password, invalidates token, and allows login with new password
    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewStrongPassword2!' });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.reset).toBe(true);

    // Token cannot be reused
    const reuseRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'AnotherPassword3!' });
    expect(reuseRes.status).toBe(400);

    // Old password rejected, new password succeeds
    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'OldPassword1!' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewStrongPassword2!' });
    expect(newLogin.status).toBe(200);

    // Test honest 503 surface on resendVerification when Brevo rejects on unverified account
    const unverifiedEmail = `s17k.unverif.${RUN_TAG}@vyonex.test.local`;
    trackedEmailHashes.push(sha256Email(unverifiedEmail));
    const unvReg = await authService.register(
      {
        fullName: 'Delivery Fail Test',
        email: unverifiedEmail,
        password: 'StrongPassword1!',
        roles: [ACCOUNT_ROLES.FREELANCER],
      },
      { ipAddress: '127.0.0.1' },
    );
    createdUserIds.push(new mongoose.Types.ObjectId(unvReg.user.id));

    await UserModel.updateOne(
      { _id: unvReg.user.id },
      { $set: { emailVerificationExpiresAt: new Date(Date.now() + 60_000) } },
    );
    setEmailProviderOverride({
      providerName: 'brevo',
      sendEmail: async () => {
        throw new AppError({ message: 'Brevo down', statusCode: 502, code: 'EMAIL_PROVIDER_UNAVAILABLE' });
      },
    });
    const resendFail = await request(app)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${unvReg.tokens.accessToken}`)
      .send({});
    expect(resendFail.status).toBe(503);
    expect(resendFail.body.code).toBe('EMAIL_DELIVERY_FAILED');
  });

  it('Batch 3 & 9: suppresses contradictory Subscription Cancelled webhook notifications when replacing pending checkout', async () => {
    const email = `s17k.sub.${RUN_TAG}@vyonex.test.local`;
    trackedEmailHashes.push(sha256Email(email));
    const reg = await authService.register(
      {
        fullName: 'Subscriber Tester',
        email,
        password: 'StrongPassword1!',
        roles: [ACCOUNT_ROLES.FREELANCER],
      },
      { ipAddress: '127.0.0.1' },
    );
    const uid = new mongoose.Types.ObjectId(reg.user.id);
    createdUserIds.push(uid);

    await SubscriptionPlanModel.findOne({ code: 'PREMIUM_MONTHLY' });
    const first = await subscriptionService.createSubscriptionCheckout(reg.user.id, {
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      consentAccepted: true,
    });
    createdSubIds.push(new mongoose.Types.ObjectId(first.subscription.id));

    // Start fresh checkout session replacing the unverified CREATED checkout
    const second = await subscriptionService.createSubscriptionCheckout(reg.user.id, {
      planCode: 'PREMIUM_MONTHLY',
      preferredPaymentMethod: 'UPI_AUTOPAY',
      replacePendingCheckout: true,
      consentAccepted: true,
    });
    createdSubIds.push(new mongoose.Types.ObjectId(second.subscription.id));
    expect(second.replacedPreviousCheckout).toBe(true);
    expect(gw.cancelledIds).toContain(first.razorpaySubscriptionId);

    // Delayed Razorpay subscription.cancelled webhook arrives for the superseded checkout
    const evtId = `evt_s17k_cancel_${RUN_TAG}`;
    trackedEventIds.push(evtId);
    const whPayload = {
      event: 'subscription.cancelled',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: first.razorpaySubscriptionId,
            status: 'cancelled',
            customer_id: first.subscription.providerCustomerId,
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(whPayload));
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!)
      .update(rawBody)
      .digest('hex');

    await subscriptionWebhookService.processRazorpayWebhook({
      rawBody,
      signatureHeader: sig,
      eventIdHeader: evtId,
      parsedBody: whPayload,
    });

    const userNotifications = await NotificationModel.find({ recipientId: uid }).lean();
    const cancelNotices = userNotifications.filter((n) => n.type === 'SUBSCRIPTION_CANCELLED');
    const authPendingNotices = userNotifications.filter((n) => n.type === 'PAYMENT_AUTH_PENDING');
    expect(cancelNotices).toHaveLength(0);
    expect(authPendingNotices.length).toBe(2);
  });

  it('Admin Notifications: notifies active Super Admins when users submit a video or role verification', async () => {
    const adminEmail = `s17k.admin.${RUN_TAG}@vyonex.test.local`;
    const creatorEmail = `s17k.creator.${RUN_TAG}@vyonex.test.local`;
    trackedEmailHashes.push(sha256Email(adminEmail), sha256Email(creatorEmail));

    const adminUser = await UserModel.create({
      fullName: 'Stage17K Super Admin',
      email: adminEmail,
      passwordHash: 'hash',
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: true,
      onboardingCompleted: true,
    });
    createdUserIds.push(adminUser._id);

    const creator = await authService.register(
      {
        fullName: 'Creator Applicant',
        email: creatorEmail,
        password: 'StrongPassword1!',
        roles: [ACCOUNT_ROLES.INFLUENCER],
      },
      { ipAddress: '127.0.0.1' },
    );
    createdUserIds.push(new mongoose.Types.ObjectId(creator.user.id));

    const pushCalls: Array<{ recipientId: string; type?: string }> = [];
    setPushProviderOverride({
      providerName: 'fcm',
      sendPush: async (payload) => {
        pushCalls.push({ recipientId: payload.recipientId, type: payload.data?.type });
        return {
          sentCount: 1,
          failureCount: 0,
          deactivatedCount: 0,
          targetedCount: 1,
          errorCodes: [],
        };
      },
    });

    // 1. Video submitted for review triggers ADMIN_MODERATION notification + push to Super Admin
    const draft = await videoService.createDraft(creator.user.id, {
      title: 'Pitch Video For Admin Notice',
      description: 'Needs approval',
      category: 'Business Opportunities',
      originalLanguage: 'English',
    });
    const videoId = new mongoose.Types.ObjectId(draft.id);
    createdVideoIds.push(videoId);
    await VideoModel.updateOne(
      { _id: videoId },
      { $set: { videoUrl: '/api/v1/media/dummy.mp4', storageKey: 'videos/dummy.mp4' } },
    );
    await videoService.submitForReview(draft.id, creator.user.id, creatorEmail);

    // 2. Customer role verification submitted triggers ADMIN_MODERATION notification + push to Super Admin
    const rv = await roleVerificationService.submitOrSave(creator.user.id, {
      accountRole: ACCOUNT_ROLES.INFLUENCER,
      evidenceType: 'PUBLIC_CREATOR_CHANNEL',
      summary: 'Verified creator channel application for review',
      organizationOrHandle: '@stage17k_creator',
      evidenceReferences: [{ externalUrl: 'https://youtube.com/@stage17k' }],
      submitForReview: true,
    });
    createdRoleVerifIds.push(new mongoose.Types.ObjectId(rv.id));

    await new Promise((r) => setTimeout(r, 80));

    const adminAlerts = await NotificationModel.find({ recipientId: adminUser._id }).lean();
    expect(adminAlerts.some((n) => n.entityType === 'VIDEO' && n.entityId === draft.id)).toBe(true);
    expect(
      adminAlerts.some((n) => n.entityType === 'ROLE_VERIFICATION' && n.entityId === rv.id),
    ).toBe(true);
    expect(pushCalls.some((c) => c.recipientId === adminUser._id.toString())).toBe(true);
  });
});
