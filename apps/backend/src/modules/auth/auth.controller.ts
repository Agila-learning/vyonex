import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { userService } from '../users/user.service';
import { appleOAuthProvider, googleOAuthProvider, otpProvider } from './auth.providers';
import { authService } from './auth.service';
import { RequestMetadata } from './auth.types';

function extractMetadata(req: Request): RequestMetadata {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  };
}

export const authController = {
  register: asyncHandler(async (req: Request, res: Response) => {
    const session = await authService.register(req.body, extractMetadata(req));
    return sendSuccess(res, session, 'Account registered successfully', 201);
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const session = await authService.login(req.body, 'USER', extractMetadata(req));
    return sendSuccess(res, session, 'Logged in successfully');
  }),

  refresh: asyncHandler(async (req: Request, res: Response) => {
    const tokens = await authService.refreshTokens(req.body.refreshToken, extractMetadata(req));
    return sendSuccess(res, tokens, 'Session refreshed successfully');
  }),

  logout: asyncHandler(async (req: Request, res: Response) => {
    const pushToken = typeof req.body?.pushToken === 'string' ? req.body.pushToken : undefined;
    const result = await authService.logout(
      req.auth!.userId,
      req.body?.refreshToken,
      pushToken,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, result, 'Logged out successfully');
  }),

  logoutAll: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.logoutAllDevices(req.auth!.userId);
    return sendSuccess(res, result, 'All sessions revoked successfully');
  }),

  me: asyncHandler(async (req: Request, res: Response) => {
    const user = await userService.getProfileById(req.auth!.userId);
    return sendSuccess(
      res,
      { user, permissions: req.auth!.permissions },
      'Current session retrieved',
    );
  }),

  forgotPassword: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.requestPasswordReset(req.body.email);
    return sendSuccess(
      res,
      result,
      'If an account exists for that email, password reset instructions have been prepared',
    );
  }),

  resetPassword: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.resetPassword(req.body.token, req.body.newPassword);
    return sendSuccess(res, result, 'Password has been reset successfully');
  }),

  verifyEmail: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.verifyEmail(req.body.token);
    return sendSuccess(res, result, 'Email verified successfully');
  }),

  resendVerification: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.resendVerificationEmail(
      req.auth!.userId,
      req.body?.email,
    );
    return sendSuccess(
      res,
      result,
      'If your account email requires verification, verification instructions have been prepared',
    );
  }),

  requestEmailOtp: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.requestEmailOtp(req.auth!.userId);
    return sendSuccess(res, result, 'Email verification OTP processed');
  }),

  verifyEmailOtp: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.verifyEmailOtp(req.auth!.userId, req.body.otp);
    return sendSuccess(res, result, 'Email verified with OTP successfully');
  }),

  requestMobileOtp: asyncHandler(async (req: Request, res: Response) => {
    const result = await otpProvider.sendOtp(req.body?.phoneNumber ?? '');
    return sendSuccess(res, result, 'OTP sent');
  }),

  verifyMobileOtp: asyncHandler(async (req: Request, res: Response) => {
    const result = await otpProvider.verifyOtp(req.body?.phoneNumber ?? '', req.body?.code ?? '');
    return sendSuccess(res, result, 'OTP verified');
  }),

  googleOAuth: asyncHandler(async (req: Request, res: Response) => {
    const result = await googleOAuthProvider.verifyIdToken(req.body?.idToken ?? '');
    return sendSuccess(res, result, 'Google OAuth verified');
  }),

  appleOAuth: asyncHandler(async (req: Request, res: Response) => {
    const result = await appleOAuthProvider.verifyIdToken(req.body?.idToken ?? '');
    return sendSuccess(res, result, 'Apple OAuth verified');
  }),
};
