import { Router } from 'express';
import {
  createAuthRateLimiter,
  createVerificationResendRateLimiter,
} from '../../common/middleware/rateLimiter';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authController } from './auth.controller';
import { authenticate } from './auth.middleware';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  requestEmailOtpSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailOtpSchema,
  verifyEmailSchema,
} from './auth.validation';

export const authRouter = Router();
const authLimiter = createAuthRateLimiter();
const verificationResendLimiter = createVerificationResendRateLimiter();

authRouter.post(
  '/register',
  authLimiter,
  validateRequest({ body: registerSchema }),
  authController.register,
);
authRouter.post(
  '/login',
  authLimiter,
  validateRequest({ body: loginSchema }),
  authController.login,
);
authRouter.post(
  '/refresh',
  authLimiter,
  validateRequest({ body: refreshTokenSchema }),
  authController.refresh,
);
authRouter.post('/logout', authenticate, authController.logout);
authRouter.post('/logout-all', authenticate, authController.logoutAll);
authRouter.get('/me', authenticate, authController.me);

authRouter.post(
  '/forgot-password',
  authLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  authController.forgotPassword,
);
authRouter.post(
  '/reset-password',
  authLimiter,
  validateRequest({ body: resetPasswordSchema }),
  authController.resetPassword,
);
authRouter.post(
  '/verify-email',
  authLimiter,
  validateRequest({ body: verifyEmailSchema }),
  authController.verifyEmail,
);
authRouter.post(
  '/resend-verification',
  authenticate,
  verificationResendLimiter,
  validateRequest({ body: resendVerificationSchema }),
  authController.resendVerification,
);
authRouter.post(
  '/email-otp/request',
  authenticate,
  verificationResendLimiter,
  validateRequest({ body: requestEmailOtpSchema }),
  authController.requestEmailOtp,
);
authRouter.post(
  '/email-otp/verify',
  authenticate,
  authLimiter,
  validateRequest({ body: verifyEmailOtpSchema }),
  authController.verifyEmailOtp,
);

// Future Phase interfaces (explicitly return 501 until provider keys are configured)
authRouter.post('/otp/request', authLimiter, authController.requestMobileOtp);
authRouter.post('/otp/verify', authLimiter, authController.verifyMobileOtp);
authRouter.post('/oauth/google', authLimiter, authController.googleOAuth);
authRouter.post('/oauth/apple', authLimiter, authController.appleOAuth);
