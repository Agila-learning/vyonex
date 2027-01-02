import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import {
  ACCOUNT_ROLES,
  AccountRole,
  AuthSessionResponse,
  AuthTokens,
  TokenScope,
} from '@vyonex/shared-types';
import { isUserAssignableRole } from '@vyonex/shared-utils';
import { AdminRegisterInput, LoginInput, RegisterInput } from '@vyonex/validation';
import { emailService, getActiveEmailProvider } from '../../common/email/email.service';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../common/errors/AppError';
import {
  generateSecureRandomToken,
  hashToken,
  parseDurationToMs,
} from '../../common/utils/crypto';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { monitoringService } from '../../config/monitoring';
import { roleService } from '../roles/role.service';
import { rewardReferralService } from '../rewards/services/rewardReferral.service';
import { rewardWalletService } from '../rewards/services/rewardWallet.service';
import { notificationService } from '../notifications/notification.service';
import { subscriptionService } from '../subscriptions/subscription.service';
import { UserDocument, UserModel } from '../users/user.model';
import { toUserProfileDTO } from '../users/user.types';
import { AccessTokenPayload, RefreshTokenPayload, RequestMetadata } from './auth.types';
import { RefreshTokenModel } from './refreshToken.model';
import {
  buildOtpAuthUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateBase32Secret,
  verifyTotpCodeWithStep,
} from './totp';

const BCRYPT_ROUNDS = 12;

function signAccessToken(user: UserDocument, scope: TokenScope, sessionFamily?: string): string {
  const env = getEnv();
  const payload: AccessTokenPayload = {
    sub: user._id.toString(),
    email: user.email,
    roles: user.roles,
    scope,
    ...(sessionFamily ? { sid: sessionFamily } : {}),
    type: 'access',
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_EXPIRY as SignOptions['expiresIn'],
  });
}

function signRefreshToken(userId: string, family: string, scope: TokenScope): string {
  const env = getEnv();
  const payload: RefreshTokenPayload = {
    sub: userId,
    family,
    scope,
    jti: crypto.randomUUID(),
    type: 'refresh',
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.REFRESH_TOKEN_EXPIRY as SignOptions['expiresIn'],
  });
}

async function issueTokenPair(
  user: UserDocument,
  scope: TokenScope,
  metadata: RequestMetadata,
  existingFamily?: string,
): Promise<AuthTokens> {
  const env = getEnv();
  const family = existingFamily ?? crypto.randomUUID();
  const accessToken = signAccessToken(user, scope, family);
  const refreshToken = signRefreshToken(user._id.toString(), family, scope);
  const refreshTtlMs = parseDurationToMs(env.REFRESH_TOKEN_EXPIRY);

  await RefreshTokenModel.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    tokenFamily: family,
    scope,
    expiresAt: new Date(Date.now() + refreshTtlMs),
    ipAddress: metadata.ipAddress,
    userAgent: metadata.userAgent,
  });

  return {
    accessToken,
    refreshToken,
    expiresIn: env.ACCESS_TOKEN_EXPIRY,
  };
}

function assertAccountActive(user: UserDocument): void {
  if (user.status === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended. Contact support.', 'ACCOUNT_SUSPENDED');
  }
  if (user.status === 'BLOCKED') {
    throw new ForbiddenError('Your account has been blocked.', 'ACCOUNT_BLOCKED');
  }
}

export const authService = {
  async register(input: RegisterInput, metadata: RequestMetadata): Promise<AuthSessionResponse> {
    await roleService.ensureDefaultRolesAndPermissions();

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    if (input.phoneNumber) {
      const existingPhone = await UserModel.findOne({ phoneNumber: input.phoneNumber });
      if (existingPhone) {
        throw new ConflictError(
          'An account with this phone number already exists',
          'PHONE_ALREADY_EXISTS',
        );
      }
    }

    const requestedRoles: AccountRole[] = Array.from(new Set(input.roles ?? [ACCOUNT_ROLES.FREELANCER]));
    for (const role of requestedRoles) {
      if (!isUserAssignableRole(role) || role === ACCOUNT_ROLES.SUPER_ADMIN) {
        throw new ForbiddenError(`Role ${role} cannot be self-assigned during registration`, 'FORBIDDEN_ROLE');
      }
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const rawVerifyToken = generateSecureRandomToken(32);
    const rawEmailOtp = input.sendEmailOtp ? String(crypto.randomInt(100000, 1000000)) : undefined;
    const now = new Date();

    const user = await UserModel.create({
      fullName: input.fullName,
      email: normalizedEmail,
      phoneNumber: input.phoneNumber,
      passwordHash,
      preferredLanguage: input.preferredLanguage ?? 'English',
      roles: requestedRoles,
      activeRole: requestedRoles[0],
      status: 'ACTIVE',
      authProviders: ['EMAIL'],
      emailVerificationTokenHash: hashToken(rawVerifyToken),
      emailVerificationExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      ...(rawEmailOtp
        ? {
            emailOtpHash: hashToken(rawEmailOtp),
            emailOtpExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
            emailOtpAttempts: 0,
            emailOtpLastSentAt: now,
          }
        : {}),
      welcomeEmailSentAt: now,
      lastLoginAt: now,
    });

    await subscriptionService.startEligibleTrialForUser(user._id.toString());
    await rewardWalletService.getOrCreateWalletDoc(user._id.toString()).catch(() => {});
    if (input.referralCode) {
      await rewardReferralService.attributeReferralOnRegistration({
        referredUserId: user._id.toString(),
        referralCodeUsed: input.referralCode,
        ipAddress: metadata.ipAddress,
      });
    }

    // Dispatch verification, welcome benefits, and optional Email OTP non-blockingly
    void emailService
      .sendVerificationEmail({
        toEmail: normalizedEmail,
        fullName: user.fullName,
        verificationToken: rawVerifyToken,
        idempotencyKey: `verify-email:${user._id.toString()}`,
      })
      .catch(() => {});

    void emailService
      .sendWelcomeBenefitsEmail({
        toEmail: normalizedEmail,
        fullName: user.fullName,
        roles: requestedRoles,
        trialDays: 7,
        idempotencyKey: `welcome-email:${user._id.toString()}`,
      })
      .catch(() => {});

    if (rawEmailOtp) {
      void emailService
        .sendEmailOtpVerification({
          toEmail: normalizedEmail,
          fullName: user.fullName,
          otpCode: rawEmailOtp,
          expiresMinutes: 10,
          idempotencyKey: `email-otp-init:${user._id.toString()}`,
        })
        .catch(() => {});
    }

    const tokens = await issueTokenPair(user, 'USER', metadata);

    return {
      user: toUserProfileDTO(user),
      tokens,
      scope: 'USER',
    };
  },

  async getAdminBootstrapStatus(): Promise<{
    hasSuperAdmin: boolean;
    inviteRequired: boolean;
  }> {
    const env = getEnv();
    const adminCount = await UserModel.countDocuments({ roles: ACCOUNT_ROLES.SUPER_ADMIN });
    const hasSuperAdmin = adminCount > 0;
    const inviteRequired =
      Boolean(env.ADMIN_INVITE_CODE) || (hasSuperAdmin && env.NODE_ENV !== 'development');
    return { hasSuperAdmin, inviteRequired };
  },

  async registerAdmin(
    input: AdminRegisterInput,
    metadata: RequestMetadata,
  ): Promise<AuthSessionResponse> {
    await roleService.ensureDefaultRolesAndPermissions();
    const env = getEnv();

    const existingAdmins = await UserModel.countDocuments({ roles: ACCOUNT_ROLES.SUPER_ADMIN });
    if (env.ADMIN_INVITE_CODE) {
      const provided = input.inviteCode ?? '';
      const expectedDigest = crypto.createHash('sha256').update(env.ADMIN_INVITE_CODE).digest();
      const providedDigest = crypto.createHash('sha256').update(provided).digest();
      if (!provided || !crypto.timingSafeEqual(expectedDigest, providedDigest)) {
        monitoringService.recordAuthFailure({
          email: input.email.trim().toLowerCase(),
          ip: metadata.ipAddress,
          reason: 'INVALID_ADMIN_INVITE_CODE',
        });
        throw new ForbiddenError('A valid administrator invite code is required', 'ADMIN_INVITE_INVALID');
      }
    } else if (existingAdmins > 0 && env.NODE_ENV !== 'development') {
      throw new ForbiddenError(
        'Super Admin signup requires a configured ADMIN_INVITE_CODE outside development',
        'ADMIN_SIGNUP_LOCKED',
      );
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await UserModel.create({
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      passwordHash,
      roles: [ACCOUNT_ROLES.SUPER_ADMIN],
      activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      isVerified: true,
      isEmailVerified: env.NODE_ENV === 'development',
      onboardingCompleted: true,
      preferredLanguage: 'English',
      authProviders: ['EMAIL'],
      lastLoginAt: new Date(),
    });

    const tokens = await issueTokenPair(user, 'ADMIN', metadata);

    return {
      user: toUserProfileDTO(user),
      tokens,
      scope: 'ADMIN',
    };
  },

  async login(
    input: LoginInput,
    scope: TokenScope,
    metadata: RequestMetadata,
  ): Promise<AuthSessionResponse> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail }).select(
      '+passwordHash +adminMfaSecretEncrypted',
    );

    if (!user) {
      monitoringService.recordAuthFailure({
        email: normalizedEmail,
        ip: metadata.ipAddress,
        reason: 'USER_NOT_FOUND',
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      monitoringService.recordAuthFailure({
        email: normalizedEmail,
        ip: metadata.ipAddress,
        reason: 'BAD_PASSWORD',
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    assertAccountActive(user);

    if (scope === 'ADMIN' && !user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError(
        'Super Admin role is required to access the administrative portal',
        'ADMIN_ACCESS_REQUIRED',
      );
    }

    if (scope === 'ADMIN' && user.adminMfaEnabled && user.adminMfaSecretEncrypted) {
      const mfaCode = (input as LoginInput & { mfaCode?: string }).mfaCode;
      if (!mfaCode) {
        throw new UnauthorizedError(
          'Super Admin TOTP MFA verification code is required',
          'ADMIN_MFA_REQUIRED',
        );
      }
      const decryptedSecret = decryptMfaSecret(user.adminMfaSecretEncrypted);
      const totpMatch = verifyTotpCodeWithStep(decryptedSecret, mfaCode);
      if (!totpMatch.valid || totpMatch.step === undefined) {
        monitoringService.recordAuthFailure({
          email: normalizedEmail,
          ip: metadata.ipAddress,
          reason: 'INVALID_ADMIN_MFA',
        });
        throw new UnauthorizedError('Invalid Super Admin TOTP verification code', 'INVALID_MFA_CODE');
      }

      const claimed = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          $or: [
            { adminMfaLastUsedStep: { $exists: false } },
            { adminMfaLastUsedStep: null },
            { adminMfaLastUsedStep: { $lt: totpMatch.step } },
          ],
        },
        {
          $set: {
            adminMfaLastUsedStep: totpMatch.step,
            activeRole: ACCOUNT_ROLES.SUPER_ADMIN,
            lastLoginAt: new Date(),
          },
        },
        { new: true },
      );

      if (!claimed) {
        monitoringService.recordAuthFailure({
          email: normalizedEmail,
          ip: metadata.ipAddress,
          reason: 'TOTP_STEP_REPLAY',
        });
        throw new UnauthorizedError(
          'TOTP verification code has already been used. Wait for the next 30-second code.',
          'MFA_CODE_REPLAYED',
        );
      }
      user.adminMfaLastUsedStep = totpMatch.step;
      user.activeRole = ACCOUNT_ROLES.SUPER_ADMIN;
      user.lastLoginAt = claimed.lastLoginAt;
    } else {
      if (scope === 'ADMIN') {
        user.activeRole = ACCOUNT_ROLES.SUPER_ADMIN;
      }

      user.lastLoginAt = new Date();
      await user.save();
    }

    const tokens = await issueTokenPair(user, scope, metadata);

    return {
      user: toUserProfileDTO(user),
      tokens,
      scope,
    };
  },

  async refreshTokens(rawRefreshToken: string, metadata: RequestMetadata): Promise<AuthTokens> {
    const env = getEnv();
    let decoded: RefreshTokenPayload;

    try {
      decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (decoded.type !== 'refresh' || !decoded.sub || !decoded.family) {
      throw new UnauthorizedError('Malformed refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const incomingHash = hashToken(rawRefreshToken);
    const storedToken = await RefreshTokenModel.findOne({ tokenHash: incomingHash });

    if (!storedToken) {
      throw new UnauthorizedError('Refresh token not recognized', 'INVALID_REFRESH_TOKEN');
    }

    if (storedToken.revokedAt) {
      // Reuse of a rotated/revoked token compromises the whole token family
      await RefreshTokenModel.updateMany(
        { userId: storedToken.userId, tokenFamily: storedToken.tokenFamily, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date(), revokedReason: 'TOKEN_REUSE_DETECTED' } },
      );
      throw new UnauthorizedError(
        'Refresh token reuse detected. Please log in again.',
        'TOKEN_REUSE_DETECTED',
      );
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }

    const user = await UserModel.findById(storedToken.userId);
    if (!user) {
      throw new UnauthorizedError('User account no longer exists', 'USER_NOT_FOUND');
    }
    assertAccountActive(user);

    if (storedToken.scope === 'ADMIN' && !user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError('Admin privileges revoked', 'ADMIN_ACCESS_REQUIRED');
    }

    const newTokens = await issueTokenPair(user, storedToken.scope, metadata, storedToken.tokenFamily);
    storedToken.revokedAt = new Date();
    storedToken.revokedReason = 'ROTATED';
    storedToken.replacedByTokenHash = hashToken(newTokens.refreshToken);
    await storedToken.save();

    return newTokens;
  },

  async logout(
    userId: string,
    rawRefreshToken?: string,
    pushToken?: string,
    sessionFamily?: string,
  ): Promise<{ loggedOut: boolean }> {
    const now = new Date();
    let targetFamily = sessionFamily;
    if (rawRefreshToken) {
      const revoked = await RefreshTokenModel.findOneAndUpdate(
        { userId, tokenHash: hashToken(rawRefreshToken), revokedAt: { $exists: false } },
        { $set: { revokedAt: now, revokedReason: 'USER_LOGOUT' } },
        { new: true },
      )
        .select('tokenFamily')
        .lean();
      if (revoked?.tokenFamily) {
        targetFamily = revoked.tokenFamily;
      } else if (!targetFamily) {
        const existing = await RefreshTokenModel.findOne({
          userId,
          tokenHash: hashToken(rawRefreshToken),
        })
          .select('tokenFamily')
          .lean();
        if (existing?.tokenFamily) targetFamily = existing.tokenFamily;
      }
    }
    if (targetFamily) {
      await RefreshTokenModel.updateMany(
        { userId, tokenFamily: targetFamily, revokedAt: { $exists: false } },
        { $set: { revokedAt: now, revokedReason: 'USER_LOGOUT' } },
      );
    }
    if (pushToken && pushToken.trim()) {
      await notificationService.unregisterDeviceToken(userId, pushToken.trim()).catch(() => {});
    }
    return { loggedOut: true };
  },

  async logoutAllDevices(userId: string): Promise<{ revokedSessions: number }> {
    const [result] = await Promise.all([
      RefreshTokenModel.updateMany(
        { userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date(), revokedReason: 'LOGOUT_ALL_DEVICES' } },
      ),
      UserModel.updateOne({ _id: userId }, { $set: { tokenValidAfter: new Date() } }),
      notificationService.deactivateAllUserPushTokens(userId, 'LOGOUT_ALL_DEVICES').catch(() => {}),
    ]);
    return { revokedSessions: result.modifiedCount };
  },

  async requestPasswordReset(
    email: string,
  ): Promise<{ accepted: boolean; resetTokenPreview?: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });

    if (
      !user ||
      user.status === 'BLOCKED' ||
      user.status === 'SUSPENDED' ||
      Boolean(user.deletionRequestedAt) ||
      Boolean(user.privacyAnonymizedAt)
    ) {
      return { accepted: true };
    }

    const rawResetToken = generateSecureRandomToken(32);
    user.passwordResetTokenHash = hashToken(rawResetToken);
    user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await user.save();

    const env = getEnv();
    const dispatchPromise = emailService
      .sendPasswordResetEmail({
        toEmail: normalizedEmail,
        fullName: user.fullName,
        resetToken: rawResetToken,
        timeoutMs: 8000,
        idempotencyKey: `pw-reset:${user._id.toString()}:${user.passwordResetTokenHash.slice(0, 12)}`,
      })
      .then((res) => {
        if (!res.delivered && env.NODE_ENV !== 'test') {
          logger.warn('Password reset email skipped (provider not configured)', {
            userId: user._id.toString(),
            provider: res.provider,
          });
        }
      })
      .catch((err) => {
        logger.error('Password reset email delivery failed', {
          userId: user._id.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
      });

    // Wait up to 1500ms so fast/test providers settle deterministically while background dispatch continues up to 8000ms
    await Promise.race([
      dispatchPromise,
      new Promise<void>((resolve) => {
        const waitTimer = setTimeout(resolve, 1500);
        waitTimer.unref?.();
      }),
    ]);

    return {
      accepted: true,
      ...(env.NODE_ENV === 'test' ? { resetTokenPreview: rawResetToken } : {}),
    };
  },

  async resetPassword(token: string, newPassword: string): Promise<{ reset: boolean }> {
    const tokenHash = hashToken(token);
    const user = await UserModel.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    }).select('+passwordResetTokenHash +passwordResetExpiresAt');

    if (!user) {
      throw new BadRequestError('Invalid or expired password reset token', 'INVALID_RESET_TOKEN');
    }

    if (
      user.status === 'BLOCKED' ||
      user.status === 'SUSPENDED' ||
      Boolean(user.deletionRequestedAt) ||
      Boolean(user.privacyAnonymizedAt)
    ) {
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpiresAt = undefined;
      await user.save();

      throw new ForbiddenError(
        user.status === 'SUSPENDED'
          ? 'Password reset is not available for suspended accounts.'
          : 'Password reset is not available for blocked or deleted accounts.',
        user.status === 'SUSPENDED' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_BLOCKED',
      );
    }

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();

    await this.logoutAllDevices(user._id.toString());

    return { reset: true };
  },

  async verifyEmail(token: string): Promise<{ verified: boolean }> {
    const tokenHash = hashToken(token);
    const user = await UserModel.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: new Date() },
    }).select('+emailVerificationTokenHash +emailVerificationExpiresAt');

    if (!user) {
      throw new BadRequestError('Invalid or expired verification token', 'INVALID_VERIFICATION_TOKEN');
    }

    user.isEmailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();

    await rewardReferralService
      .qualifyReferralIfEligible({
        referredUserId: user._id.toString(),
        qualifyingActivitySummary: 'Account email verified',
      })
      .catch(() => {});

    return { verified: true };
  },

  async resendVerificationEmail(
    userId: string,
    requestedEmail?: string,
  ): Promise<{ accepted: boolean; alreadyVerified: boolean; cooldownActive?: boolean }> {
    const user = await UserModel.findById(userId).select('+emailVerificationExpiresAt');
    if (
      !user ||
      user.deletionRequestedAt ||
      user.privacyAnonymizedAt ||
      user.status === 'BLOCKED' ||
      user.status === 'SUSPENDED'
    ) {
      return { accepted: true, alreadyVerified: false };
    }

    // Never reveal or act upon another account's email address
    if (requestedEmail && requestedEmail.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      return { accepted: true, alreadyVerified: false };
    }

    if (user.isEmailVerified) {
      return { accepted: true, alreadyVerified: true };
    }

    // Deduplicate rapid repeated requests within 60 seconds of the previous token issuance
    const issuedAgeCutoffMs = Date.now() + (24 * 60 - 1) * 60 * 1000;
    if (
      user.emailVerificationExpiresAt &&
      user.emailVerificationExpiresAt.getTime() > issuedAgeCutoffMs
    ) {
      return { accepted: true, alreadyVerified: false, cooldownActive: true };
    }

    const previousExpiresAt = user.emailVerificationExpiresAt;
    const rawVerifyToken = generateSecureRandomToken(32);
    user.emailVerificationTokenHash = hashToken(rawVerifyToken);
    user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const minuteBucket = Math.floor(Date.now() / 60_000);
    try {
      const delivery = await emailService.sendVerificationEmail({
        toEmail: user.email,
        fullName: user.fullName,
        verificationToken: rawVerifyToken,
        idempotencyKey: `verify-email-resend:${user._id.toString()}:${minuteBucket}`,
      });
      if (
        !delivery.delivered &&
        getEnv().NODE_ENV !== 'test' &&
        getActiveEmailProvider().providerName === 'noop'
      ) {
        user.emailVerificationExpiresAt = previousExpiresAt;
        await user.save().catch(() => {});
        throw new AppError({
          message: 'Email verification service is not configured yet. Please contact support.',
          statusCode: 503,
          code: 'EMAIL_NOT_CONFIGURED',
        });
      }
    } catch (err) {
      user.emailVerificationExpiresAt = previousExpiresAt;
      await user.save().catch(() => {});
      if (err instanceof AppError && err.code === 'EMAIL_NOT_CONFIGURED') {
        throw err;
      }
      throw new AppError({
        message: 'Unable to send verification email right now. Please try the 6-digit OTP or retry shortly.',
        statusCode: 503,
        code: 'EMAIL_DELIVERY_FAILED',
      });
    }

    return { accepted: true, alreadyVerified: false };
  },

  async requestEmailOtp(
    userId: string,
  ): Promise<{
    accepted: boolean;
    alreadyVerified: boolean;
    cooldownActive?: boolean;
    expiresMinutes?: number;
  }> {
    const user = await UserModel.findById(userId).select('+emailOtpLastSentAt');
    if (
      !user ||
      user.deletionRequestedAt ||
      user.privacyAnonymizedAt ||
      user.status === 'BLOCKED' ||
      user.status === 'SUSPENDED'
    ) {
      throw new ForbiddenError('Account is ineligible for email OTP verification', 'FORBIDDEN');
    }

    if (user.isEmailVerified) {
      return { accepted: true, alreadyVerified: true };
    }

    const now = new Date();
    if (
      user.emailOtpLastSentAt &&
      now.getTime() - user.emailOtpLastSentAt.getTime() < 60_000
    ) {
      return { accepted: true, alreadyVerified: false, cooldownActive: true };
    }

    const previousLastSentAt = user.emailOtpLastSentAt;
    const otpCode = String(crypto.randomInt(100000, 1000000));
    user.emailOtpHash = hashToken(otpCode);
    user.emailOtpExpiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    user.emailOtpAttempts = 0;
    user.emailOtpLastSentAt = now;
    await user.save();

    try {
      await emailService.sendEmailOtpVerification({
        toEmail: user.email,
        fullName: user.fullName,
        otpCode,
        expiresMinutes: 10,
        idempotencyKey: `email-otp:${user._id.toString()}:${Math.floor(now.getTime() / 60_000)}`,
      });
    } catch {
      // Roll back cooldown timestamp so a transient email outage never blocks user retries
      user.emailOtpLastSentAt = previousLastSentAt;
      await user.save().catch(() => {});
      throw new AppError({
        message: 'Unable to send your email verification code right now. Please try again shortly.',
        statusCode: 503,
        code: 'EMAIL_DELIVERY_FAILED',
      });
    }

    return { accepted: true, alreadyVerified: false, expiresMinutes: 10 };
  },

  async verifyEmailOtp(userId: string, otp: string): Promise<{ verified: boolean }> {
    const user = await UserModel.findById(userId).select(
      '+emailOtpHash +emailOtpExpiresAt +emailOtpAttempts',
    );
    if (
      !user ||
      user.deletionRequestedAt ||
      user.privacyAnonymizedAt ||
      user.status === 'BLOCKED' ||
      user.status === 'SUSPENDED'
    ) {
      throw new ForbiddenError('Account is ineligible for email OTP verification', 'FORBIDDEN');
    }

    if (user.isEmailVerified) {
      return { verified: true };
    }

    if (!user.emailOtpHash || !user.emailOtpExpiresAt) {
      throw new BadRequestError(
        'No active email OTP was requested. Request a fresh 6-digit code.',
        'EMAIL_OTP_NOT_REQUESTED',
      );
    }

    if (user.emailOtpExpiresAt.getTime() <= Date.now()) {
      user.emailOtpHash = undefined;
      user.emailOtpExpiresAt = undefined;
      user.emailOtpAttempts = 0;
      await user.save();
      throw new BadRequestError(
        'This email OTP has expired. Request a new 6-digit code.',
        'EMAIL_OTP_EXPIRED',
      );
    }

    if ((user.emailOtpAttempts ?? 0) >= 5) {
      user.emailOtpHash = undefined;
      user.emailOtpExpiresAt = undefined;
      await user.save();
      throw new UnauthorizedError(
        'Maximum verification attempts exceeded. Request a new 6-digit OTP.',
        'EMAIL_OTP_LOCKED',
      );
    }

    const expectedBuf = Buffer.from(user.emailOtpHash, 'hex');
    const candidateBuf = Buffer.from(hashToken(otp.trim()), 'hex');
    const matches =
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf);

    if (!matches) {
      const nextAttempts = (user.emailOtpAttempts ?? 0) + 1;
      user.emailOtpAttempts = nextAttempts;
      if (nextAttempts >= 5) {
        user.emailOtpHash = undefined;
        user.emailOtpExpiresAt = undefined;
      }
      await user.save();
      throw new BadRequestError('Invalid 6-digit email OTP code.', 'INVALID_EMAIL_OTP');
    }

    user.isEmailVerified = true;
    user.emailOtpHash = undefined;
    user.emailOtpExpiresAt = undefined;
    user.emailOtpAttempts = 0;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();

    await rewardReferralService
      .qualifyReferralIfEligible({
        referredUserId: user._id.toString(),
        qualifyingActivitySummary: 'Account email verified via OTP',
      })
      .catch(() => {});

    return { verified: true };
  },

  async setupAdminMfa(adminUserId: string): Promise<{
    secret: string;
    otpauthUrl: string;
    enabled: boolean;
  }> {
    const user = await UserModel.findById(adminUserId);
    if (!user || !user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError('Super Admin role required', 'ADMIN_ACCESS_REQUIRED');
    }
    const secret = generateBase32Secret(20);
    user.adminMfaPendingSecretEncrypted = encryptMfaSecret(secret);
    await user.save();
    return {
      secret,
      otpauthUrl: buildOtpAuthUri(user.email, secret),
      enabled: Boolean(user.adminMfaEnabled),
    };
  },

  async enableAdminMfa(adminUserId: string, code: string): Promise<{ enabled: boolean }> {
    const user = await UserModel.findById(adminUserId).select('+adminMfaPendingSecretEncrypted');
    if (!user || !user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError('Super Admin role required', 'ADMIN_ACCESS_REQUIRED');
    }
    if (!user.adminMfaPendingSecretEncrypted) {
      throw new BadRequestError('Initiate MFA setup first before verifying code', 'MFA_NOT_INITIATED');
    }
    const secret = decryptMfaSecret(user.adminMfaPendingSecretEncrypted);
    const totpMatch = verifyTotpCodeWithStep(secret, code);
    if (!totpMatch.valid || totpMatch.step === undefined) {
      throw new UnauthorizedError('Invalid TOTP verification code', 'INVALID_MFA_CODE');
    }

    const updated = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        adminMfaPendingSecretEncrypted: user.adminMfaPendingSecretEncrypted,
      },
      {
        $set: {
          adminMfaSecretEncrypted: user.adminMfaPendingSecretEncrypted,
          adminMfaEnabled: true,
          adminMfaVerifiedAt: new Date(),
          adminMfaLastUsedStep: totpMatch.step,
        },
        $unset: { adminMfaPendingSecretEncrypted: 1 },
      },
      { new: true },
    );

    if (!updated) {
      throw new ConflictError('Pending MFA setup changed concurrently. Please retry setup.', 'MFA_SETUP_RACE');
    }

    void emailService
      .sendSecurityAlertEmail({
        toEmail: user.email,
        fullName: user.fullName,
        eventTitle: 'Super Admin TOTP MFA Enabled',
        eventSummary:
          'Two-factor authenticator verification has been activated on your FIC VYONEX administrator account.',
        idempotencyKey: `mfa-enabled:${user._id.toString()}:${totpMatch.step}`,
      })
      .catch(() => {});

    return { enabled: true };
  },

  async disableAdminMfa(adminUserId: string, code: string): Promise<{ enabled: boolean }> {
    const user = await UserModel.findById(adminUserId).select('+adminMfaSecretEncrypted');
    if (!user || !user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError('Super Admin role required', 'ADMIN_ACCESS_REQUIRED');
    }
    if (!user.adminMfaEnabled || !user.adminMfaSecretEncrypted) {
      return { enabled: false };
    }
    const secret = decryptMfaSecret(user.adminMfaSecretEncrypted);
    const totpMatch = verifyTotpCodeWithStep(secret, code);
    if (!totpMatch.valid || totpMatch.step === undefined) {
      throw new UnauthorizedError('Invalid TOTP verification code', 'INVALID_MFA_CODE');
    }

    const updated = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        adminMfaEnabled: true,
        $or: [
          { adminMfaLastUsedStep: { $exists: false } },
          { adminMfaLastUsedStep: null },
          { adminMfaLastUsedStep: { $lt: totpMatch.step } },
        ],
      },
      {
        $set: {
          adminMfaEnabled: false,
          adminMfaLastUsedStep: totpMatch.step,
        },
        $unset: { adminMfaSecretEncrypted: 1 },
      },
      { new: true },
    );

    if (!updated) {
      throw new UnauthorizedError(
        'TOTP verification code has already been used. Wait for the next 30-second code.',
        'MFA_CODE_REPLAYED',
      );
    }
    return { enabled: false };
  },
};
