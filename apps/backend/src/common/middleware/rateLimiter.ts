import rateLimit from 'express-rate-limit';

export function createGeneralRateLimiter() {
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
  const max = Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 300);
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later.',
    },
  });
}

export function createAuthRateLimiter() {
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
  const max = Number(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS ?? 30);
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts, please try again later.',
    },
  });
}

export function createAiTranslationRateLimiter() {
  const windowMs = Number(process.env.AI_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
  const max = Number(process.env.AI_RATE_LIMIT_MAX_REQUESTS ?? 10);
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'AI_RATE_LIMIT_EXCEEDED',
      message: 'Too many AI translation requests. Please wait before submitting another job.',
    },
  });
}

export function createVerificationResendRateLimiter() {
  const windowMs = Number(process.env.VERIFICATION_RESEND_WINDOW_MS ?? 15 * 60 * 1000);
  const max = Number(process.env.VERIFICATION_RESEND_MAX_REQUESTS ?? 5);
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? 'anon',
    message: {
      success: false,
      code: 'VERIFICATION_RESEND_RATE_LIMITED',
      message: 'Too many verification email requests. Please wait before requesting another link.',
    },
  });
}
