import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { createApp } from '../src/app';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import { EmailDispatchLogModel } from '../src/common/email/emailDispatchLog.model';
import { EmailDeliveryResult, IEmailProvider, SendEmailPayload } from '../src/common/email/email.types';
import {
  getActiveEmailProvider,
  setEmailProviderOverride,
} from '../src/common/email/email.service';
import { logger } from '../src/config/logger';
import { RefreshTokenModel } from '../src/modules/auth/refreshToken.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ProfileModel } from '../src/modules/profiles/profile.model';
import { RewardWalletModel } from '../src/modules/rewards/models/rewardWalletLedger.model';
import { roleService } from '../src/modules/roles/role.service';
import { SubscriptionEntitlementModel } from '../src/modules/subscriptions/models/planAndConfig.model';
import { SubscriptionTrialModel } from '../src/modules/subscriptions/models/subscriptionCore.model';
import { UserModel } from '../src/modules/users/user.model';
import { setupAtlasTestEnvironment, teardownAtlasTestEnvironment } from './test-db';

const RUN_TAG = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const CLEAN_TAG = RUN_TAG.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase();

class CaptureNoopEmailProvider extends NoopEmailProvider {
  public readonly sent: Array<{ toEmail: string; textContent?: string }> = [];

  override async sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult> {
    this.sent.push({ toEmail: payload.to.email, textContent: payload.textContent });
    return super.sendEmail(payload);
  }
}

function sha256Email(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

describe('Stage 13 Phase A: Auth Query Reduction & Password Reset Non-Blocking (Isolated vyonex_test)', () => {
  const captureNoop = new CaptureNoopEmailProvider();
  const trackedUserIds: mongoose.Types.ObjectId[] = [];
  const trackedEmailHashes = new Set<string>();
  let app: ReturnType<typeof createApp>;

  function assertIsolatedGuards(): void {
    if (mongoose.connection.name !== 'vyonex_test') {
      throw new Error(`SAFETY ABORT: Expected vyonex_test, got ${mongoose.connection.name}`);
    }
    if (getActiveEmailProvider().providerName !== 'noop') {
      throw new Error(
        `SAFETY ABORT: Expected noop email provider, got ${getActiveEmailProvider().providerName}`,
      );
    }
  }

  function trackUser(id: string | mongoose.Types.ObjectId, email: string): void {
    const objId = typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
    if (!trackedUserIds.some((u) => u.equals(objId))) {
      trackedUserIds.push(objId);
    }
    trackedEmailHashes.add(sha256Email(email));
  }

  beforeAll(async () => {
    await setupAtlasTestEnvironment();
    setEmailProviderOverride(captureNoop);
    assertIsolatedGuards();
    app = createApp();
  });

  afterEach(() => {
    setEmailProviderOverride(captureNoop);
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    setEmailProviderOverride(captureNoop);
    assertIsolatedGuards();

    if (trackedUserIds.length > 0) {
      await Promise.all([
        NotificationModel.deleteMany({ recipientId: { $in: trackedUserIds } }),
        SubscriptionEntitlementModel.deleteMany({ userId: { $in: trackedUserIds } }),
        SubscriptionTrialModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RewardWalletModel.deleteMany({ userId: { $in: trackedUserIds } }),
        RefreshTokenModel.deleteMany({ userId: { $in: trackedUserIds } }),
        ProfileModel.deleteMany({ userId: { $in: trackedUserIds } }),
        UserModel.deleteMany({ _id: { $in: trackedUserIds } }),
      ]);
    }
    if (trackedEmailHashes.size > 0) {
      await EmailDispatchLogModel.deleteMany({
        recipientHash: { $in: Array.from(trackedEmailHashes) },
      });
    }
    await teardownAtlasTestEnvironment();
  });

  it('NEW-02: login skips ensureDefaultRolesAndPermissions (0 bootstrap writes) while preserving RBAC permissions', async () => {
    assertIsolatedGuards();
    const email = `s13pa.login.${CLEAN_TAG}@vyonex.test.local`;
    const password = 'Stage13!Login9';

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Stage13 Login User',
        email,
        password,
        phoneNumber: `+9196${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        preferredLanguage: 'Tamil',
        roles: [ACCOUNT_ROLES.FREELANCER, ACCOUNT_ROLES.CONTENT_CREATOR],
      });
    expect(regRes.status).toBe(201);
    trackUser(regRes.body.data.user.id, email);

    const roleSeedSpy = vi.spyOn(roleService, 'ensureDefaultRolesAndPermissions');
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    expect(loginRes.status).toBe(200);
    expect(roleSeedSpy).not.toHaveBeenCalled();

    const accessToken = loginRes.body.data.tokens.accessToken as string;
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.permissions.length).toBeGreaterThan(0);
    expect(meRes.body.data.permissions).not.toContain('admin:dashboard:view');
  });

  it('NEW-02: forgot-password remains non-blocking on slow/failing email providers while preserving hashing, Noop determinism, and zero enumeration', async () => {
    assertIsolatedGuards();
    const email = `s13pa.reset.${CLEAN_TAG}@vyonex.test.local`;
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Stage13 Reset User',
        email,
        password: 'Stage13!Reset9',
        phoneNumber: `+9195${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        roles: [ACCOUNT_ROLES.FREELANCER],
      });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.data.user.id as string;
    trackUser(userId, email);

    // 1. Slow external provider (>3s) does not block HTTP forgot-password past ~1.5s race cap
    const slowNoopProvider: IEmailProvider = {
      providerName: 'noop',
      async sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult> {
        captureNoop.sent.push({ toEmail: payload.to.email, textContent: payload.textContent });
        await new Promise((r) => setTimeout(r, 2500));
        return { delivered: false, provider: 'noop', skipped: true, reason: 'SIMULATED_SLOW' };
      },
    };
    setEmailProviderOverride(slowNoopProvider);

    const startMs = Date.now();
    const slowResetRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    const elapsedMs = Date.now() - startMs;

    expect(slowResetRes.status).toBe(200);
    expect(slowResetRes.body.data.accepted).toBe(true);
    expect(elapsedMs).toBeLessThan(2300);

    // Unknown email returns identical shape & does not expose account existence
    const unknownEmail = `s13pa.unknown.${CLEAN_TAG}@vyonex.test.local`;
    trackedEmailHashes.add(sha256Email(unknownEmail));
    const unknownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: unknownEmail });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data).toEqual({ accepted: true });

    // Token hash persisted in DB & works for actual password reset
    const rawPreview = slowResetRes.body.data.resetTokenPreview as string;
    expect(rawPreview).toBeTruthy();
    const dbUser = await UserModel.findById(userId)
      .select('+passwordResetTokenHash +passwordResetExpiresAt')
      .lean();
    expect(dbUser?.passwordResetTokenHash).toBe(
      crypto.createHash('sha256').update(rawPreview).digest('hex'),
    );

    const resetDone = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: rawPreview, newPassword: 'Stage13!NewPass9' });
    expect(resetDone.status).toBe(200);

    // 2. Failing email provider logs masked recipient cleanly without leaking raw token or crashing response
    const errorSpy = vi.spyOn(logger, 'error');
    const failingNoopProvider: IEmailProvider = {
      providerName: 'noop',
      async sendEmail(): Promise<EmailDeliveryResult> {
        throw new Error('Simulated Brevo 504 timeout');
      },
    };
    setEmailProviderOverride(failingNoopProvider);

    const failResetRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(failResetRes.status).toBe(200);
    const secondPreview = failResetRes.body.data.resetTokenPreview as string;
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(secondPreview);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(email);
  });
});
