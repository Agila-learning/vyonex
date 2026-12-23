import { NotImplementedError } from '../../common/errors/AppError';

export interface OtpChallengeResult {
  challengeId: string;
  expiresInSeconds: number;
}

export interface OAuthIdentity {
  provider: 'GOOGLE' | 'APPLE';
  providerUserId: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
  emailVerified: boolean;
}

export interface IOtpAuthProvider {
  sendOtp(phoneNumber: string): Promise<OtpChallengeResult>;
  verifyOtp(phoneNumber: string, code: string): Promise<{ verified: boolean }>;
}

export interface IOAuthProvider {
  verifyIdToken(idToken: string): Promise<OAuthIdentity>;
}

export class UnconfiguredOtpProvider implements IOtpAuthProvider {
  async sendOtp(_phoneNumber: string): Promise<OtpChallengeResult> {
    throw new NotImplementedError(
      'Mobile OTP provider is not configured in Phase 1. Configure an SMS gateway in Milestone 2.',
      'OTP_PROVIDER_NOT_CONFIGURED',
    );
  }

  async verifyOtp(_phoneNumber: string, _code: string): Promise<{ verified: boolean }> {
    throw new NotImplementedError(
      'Mobile OTP verification is not configured in Phase 1.',
      'OTP_PROVIDER_NOT_CONFIGURED',
    );
  }
}

export class UnconfiguredOAuthProvider implements IOAuthProvider {
  constructor(private readonly providerName: 'GOOGLE' | 'APPLE') {}

  async verifyIdToken(_idToken: string): Promise<OAuthIdentity> {
    throw new NotImplementedError(
      `${this.providerName} OAuth provider is not configured in Phase 1.`,
      `${this.providerName}_OAUTH_NOT_CONFIGURED`,
    );
  }
}

export const otpProvider: IOtpAuthProvider = new UnconfiguredOtpProvider();
export const googleOAuthProvider: IOAuthProvider = new UnconfiguredOAuthProvider('GOOGLE');
export const appleOAuthProvider: IOAuthProvider = new UnconfiguredOAuthProvider('APPLE');
