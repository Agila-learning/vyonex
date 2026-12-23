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
import { LoginInput, RegisterInput } from '@vyonex/validation';
import {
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
import { monitoringService } from '../../config/monitoring';
import { roleService } from '../roles/role.service';
import { rewardReferralService } from '../rewards/services/rewardReferral.service';
import { rewardWalletService } from '../rewards/services/rewardWallet.service';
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
  verifyTotpCode,
} from './totp';

const BCRYPT_ROUNDS = 12;

function signAccessToken(user: UserDocument, scope: TokenScope): string {
  const env = getEnv();
  const payload: AccessTokenPayload = {
    sub: user._id.toString(),
    email: user.email,
    roles: user.roles,
    scope,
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
  const accessToken = signAccessToken(user, scope);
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
      emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      lastLoginAt: new Date(),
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

    const tokens = await issueTokenPair(user, 'USER', metadata);

    return {
      user: toUserProfileDTO(user),
      tokens,
      scope: 'USER',
    };
  },

  async login(
    input: LoginInput,
    scope: TokenScope,
    metadata: RequestMetadata,
  ): Promise<AuthSessionResponse> {
    await roleService.ensureDefaultRolesAndPermissions();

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
      if (!verifyTotpCode(decryptedSecret, mfaCode)) {
        monitoringService.recordAuthFailure({
          email: normalizedEmail,
          ip: metadata.ipAddress,
          reason: 'INVALID_ADMIN_MFA',
        });
        throw new UnauthorizedError('Invalid Super Admin TOTP verification code', 'INVALID_MFA_CODE');
      }
    }

    if (scope === 'ADMIN') {
      user.activeRole = ACCOUNT_ROLES.SUPER_ADMIN;
    }

    user.lastLoginAt = new Date();
    await user.save();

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

  async logout(userId: string, rawRefreshToken?: string): Promise<{ loggedOut: boolean }> {
    if (rawRefreshToken) {
      await RefreshTokenModel.updateOne(
        { userId, tokenHash: hashToken(rawRefreshToken), revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date(), revokedReason: 'USER_LOGOUT' } },
      );
    }
    return { loggedOut: true };
  },

  async logoutAllDevices(userId: string): Promise<{ revokedSessions: number }> {
    const result = await RefreshTokenModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: 'LOGOUT_ALL_DEVICES' } },
    );
    return { revokedSessions: result.modifiedCount };
  },

  async requestPasswordReset(
    email: string,
  ): Promise<{ accepted: boolean; resetTokenPreview?: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });

    if (!user) {
      return { accepted: true };
    }

    const rawResetToken = generateSecureRandomToken(32);
    user.passwordResetTokenHash = hashToken(rawResetToken);
    user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await user.save();

    const env = getEnv();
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
    if (!verifyTotpCode(secret, code)) {
      throw new UnauthorizedError('Invalid TOTP verification code', 'INVALID_MFA_CODE');
    }
    user.adminMfaSecretEncrypted = user.adminMfaPendingSecretEncrypted;
    user.adminMfaPendingSecretEncrypted = undefined;
    user.adminMfaEnabled = true;
    user.adminMfaVerifiedAt = new Date();
    await user.save();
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
    if (!verifyTotpCode(secret, code)) {
      throw new UnauthorizedError('Invalid TOTP verification code', 'INVALID_MFA_CODE');
    }
    user.adminMfaEnabled = false;
    user.adminMfaSecretEncrypted = undefined;
    await user.save();
    return { enabled: false };
  },
};
