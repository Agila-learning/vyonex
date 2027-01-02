import crypto from 'crypto';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const PLACEHOLDER_PATTERNS = [
  'replace_with',
  'changeme',
  'dev_secret',
  'test_secret',
  '<',
  'example',
];

function containsPlaceholderSecret(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
}

export function normalizeFirebaseEnvString(rawValue?: string): string | undefined {
  if (!rawValue) return undefined;
  let trimmed = rawValue.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed || undefined;
}

export function normalizeFirebasePrivateKey(rawKey?: string): string | undefined {
  if (!rawKey) return undefined;
  const trimmed = rawKey.trim().replace(/^"(.*)"$/s, '$1').replace(/^'(.*)'$/s, '$1');
  if (!trimmed) return undefined;
  return trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed;
}

export function validateFirebaseCredentials(input: {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
}): {
  valid: boolean;
  errors: string[];
  normalizedProjectId?: string;
  normalizedClientEmail?: string;
  normalizedPrivateKey?: string;
} {
  const errors: string[] = [];
  const projectId = normalizeFirebaseEnvString(input.projectId) ?? '';
  const clientEmail = normalizeFirebaseEnvString(input.clientEmail) ?? '';
  const normalizedPrivateKey = normalizeFirebasePrivateKey(input.privateKey);

  if (!projectId) {
    errors.push('FIREBASE_PROJECT_ID is required in staging/production');
  } else if (
    containsPlaceholderSecret(projectId) ||
    !/^[a-z0-9][a-z0-9-]{3,62}[a-z0-9]$/i.test(projectId)
  ) {
    errors.push('FIREBASE_PROJECT_ID must be a valid non-placeholder Firebase project ID');
  }

  if (!clientEmail) {
    errors.push('FIREBASE_CLIENT_EMAIL is required in staging/production');
  } else if (
    containsPlaceholderSecret(clientEmail) ||
    !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clientEmail)
  ) {
    errors.push('FIREBASE_CLIENT_EMAIL must be a valid non-placeholder service account email');
  }

  if (!normalizedPrivateKey) {
    errors.push('FIREBASE_PRIVATE_KEY is required in staging/production');
  } else if (
    containsPlaceholderSecret(normalizedPrivateKey) ||
    !normalizedPrivateKey.includes('-----BEGIN PRIVATE KEY-----') ||
    !normalizedPrivateKey.includes('-----END PRIVATE KEY-----') ||
    normalizedPrivateKey.length < 100
  ) {
    errors.push(
      'FIREBASE_PRIVATE_KEY must be a valid PEM private key with BEGIN/END PRIVATE KEY markers',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    normalizedProjectId: projectId || undefined,
    normalizedClientEmail: clientEmail || undefined,
    normalizedPrivateKey,
  };
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_PREFIX: z.string().default('/api/v1'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(2).max(200).optional(),
  MONGODB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(50).default(2),
  MONGODB_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(3000).max(60000).default(20000),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRY: z.string().default('7d'),
  ADMIN_MFA_REQUIRED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://localhost:8081,http://localhost:8082,http://localhost:19006'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
  SEED_ADMIN_NAME: z.string().min(2).optional(),
  ADMIN_INVITE_CODE: z.string().min(8).optional(),
  STORAGE_PROVIDER: z.enum(['local', 's3', 'cloudinary']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('uploads'),
  MAX_VIDEO_SIZE_MB: z.coerce.number().positive().default(200),
  MAX_IMAGE_SIZE_MB: z.coerce.number().positive().default(10),
  PUBLIC_BASE_URL: z.string().default('http://localhost:5000'),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER_PREFIX: z.string().default('vyonex'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  CDN_BASE_URL: z.string().optional(),
  CLOUDFRONT_KEY_PAIR_ID: z.string().optional(),
  CLOUDFRONT_PRIVATE_KEY: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_PLAN_ID_MONTHLY: z.string().optional(),
  RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
  SUBSCRIPTION_RECONCILIATION_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  SUBSCRIPTION_RECONCILIATION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(7 * 86400_000)
    .default(6 * 60 * 60 * 1000),
  SUBSCRIPTION_RECONCILIATION_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .default(150),
  SUBSCRIPTION_RECONCILIATION_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  TRANSLATION_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  TRANSLATION_PROVIDER: z.enum(['OPENAI', 'GOOGLE', 'AWS', 'DISABLED', 'MOCK']).default('OPENAI'),
  TRANSCRIPTION_PROVIDER: z.enum(['OPENAI', 'GOOGLE', 'AWS', 'DISABLED', 'MOCK']).default('OPENAI'),
  TTS_PROVIDER: z.enum(['OPENAI', 'GOOGLE', 'AWS', 'DISABLED', 'MOCK']).default('OPENAI'),
  TRANSLATION_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  ENABLE_IN_PROCESS_WORKERS: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true' || v === '1')),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(5000).max(300000).default(30000),
  OPENAI_API_KEY: z.string().optional(),
  GOOGLE_CLOUD_PROJECT_ID: z.string().optional(),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().optional(),
  FFMPEG_PATH: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  ALERT_WEBHOOK_URL: z.string().optional(),
  METRICS_AUTH_TOKEN: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().optional(),
  EMAIL_FROM_NAME: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
});

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  PORT: number;
  API_PREFIX: string;
  MONGODB_URI: string;
  MONGODB_MAX_POOL_SIZE: number;
  MONGODB_MIN_POOL_SIZE: number;
  MONGODB_SOCKET_TIMEOUT_MS: number;
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: number;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  ACCESS_TOKEN_EXPIRY: string;
  REFRESH_TOKEN_EXPIRY: string;
  ADMIN_MFA_REQUIRED: boolean;
  CLIENT_ORIGINS_LIST: string[];
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_MAX_REQUESTS: number;
  AUTH_RATE_LIMIT_MAX_REQUESTS: number;
  SEED_ADMIN_EMAIL?: string;
  SEED_ADMIN_PASSWORD?: string;
  SEED_ADMIN_NAME?: string;
  ADMIN_INVITE_CODE?: string;
  STORAGE_PROVIDER: 'local' | 's3' | 'cloudinary';
  LOCAL_STORAGE_DIR: string;
  MAX_VIDEO_SIZE_MB: number;
  MAX_IMAGE_SIZE_MB: number;
  PUBLIC_BASE_URL: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_API_KEY?: string;
  CLOUDINARY_API_SECRET?: string;
  CLOUDINARY_FOLDER_PREFIX: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  S3_ENDPOINT?: string;
  CDN_BASE_URL?: string;
  CLOUDFRONT_KEY_PAIR_ID?: string;
  CLOUDFRONT_PRIVATE_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RAZORPAY_PLAN_ID_MONTHLY?: string;
  RAZORPAY_MODE: 'test' | 'live';
  SUBSCRIPTION_RECONCILIATION_ENABLED: boolean;
  SUBSCRIPTION_RECONCILIATION_INTERVAL_MS: number;
  SUBSCRIPTION_RECONCILIATION_BATCH_SIZE: number;
  SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS: number;
  SUBSCRIPTION_RECONCILIATION_MAX_RETRIES: number;
  TRANSLATION_ENABLED: boolean;
  TRANSLATION_PROVIDER: 'OPENAI' | 'GOOGLE' | 'AWS' | 'DISABLED' | 'MOCK';
  TRANSCRIPTION_PROVIDER: 'OPENAI' | 'GOOGLE' | 'AWS' | 'DISABLED' | 'MOCK';
  TTS_PROVIDER: 'OPENAI' | 'GOOGLE' | 'AWS' | 'DISABLED' | 'MOCK';
  TRANSLATION_WORKER_CONCURRENCY: number;
  ENABLE_IN_PROCESS_WORKERS: boolean;
  WORKER_HEARTBEAT_INTERVAL_MS: number;
  OPENAI_API_KEY?: string;
  GOOGLE_CLOUD_PROJECT_ID?: string;
  GOOGLE_APPLICATION_CREDENTIALS?: string;
  FFMPEG_PATH?: string;
  SENTRY_DSN?: string;
  ALERT_WEBHOOK_URL?: string;
  METRICS_AUTH_TOKEN?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM_ADDRESS?: string;
  EMAIL_FROM_NAME?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  INSTANCE_ID: string;
}

const INSTANCE_ID = `${process.env.HOSTNAME || 'node'}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
let cachedEnv: AppEnv | null = null;

function extractMongoDatabaseName(uri: string): string | undefined {
  const withoutQuery = uri.split('?')[0] ?? '';
  const match = withoutQuery.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/i);
  return match?.[1]?.trim().toLowerCase() || undefined;
}

function validateStrictEnvironment(env: AppEnv): void {
  if (env.NODE_ENV !== 'production' && env.NODE_ENV !== 'staging') {
    return;
  }

  const errors: string[] = [];
  const mongoDbName = extractMongoDatabaseName(env.MONGODB_URI);
  const mongoUriLower = env.MONGODB_URI.toLowerCase();

  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in staging/production');
  }
  if (containsPlaceholderSecret(env.JWT_ACCESS_SECRET) || containsPlaceholderSecret(env.JWT_REFRESH_SECRET)) {
    errors.push('JWT secrets cannot contain placeholder/default substrings in staging/production');
  }
  if (env.CLIENT_ORIGINS_LIST.length === 0 || env.CLIENT_ORIGINS_LIST.includes('*')) {
    errors.push('CLIENT_ORIGINS must list explicit allowed origins without wildcard (*) in staging/production');
  }
  if (mongoDbName === 'vyonex_test' || mongoUriLower.includes('vyonex_test')) {
    errors.push('Staging/Production cannot connect to the vyonex_test database');
  }
  if (
    env.NODE_ENV === 'staging' &&
    (mongoDbName === 'vyonex_prod' || mongoUriLower.includes('vyonex_prod'))
  ) {
    errors.push('Staging cannot connect to the vyonex_prod database');
  }

  if (env.NODE_ENV === 'staging' && env.RAZORPAY_MODE === 'live') {
    errors.push('RAZORPAY_MODE=live is forbidden in staging environment');
  }

  if (!env.ADMIN_MFA_REQUIRED) {
    errors.push('ADMIN_MFA_REQUIRED=true is mandatory in staging/production');
  }

  if (env.STORAGE_PROVIDER === 'local') {
    errors.push('STORAGE_PROVIDER=s3 or cloudinary is required in staging/production (local disk is ephemeral)');
  } else if (env.STORAGE_PROVIDER === 'cloudinary') {
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      errors.push(
        'STORAGE_PROVIDER=cloudinary requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET',
      );
    }
  } else if (env.STORAGE_PROVIDER === 's3' && (!env.S3_BUCKET || !env.S3_REGION)) {
    errors.push('STORAGE_PROVIDER=s3 requires S3_BUCKET and S3_REGION in staging/production');
  }

  if (env.NODE_ENV === 'production') {
    if (!env.PUBLIC_BASE_URL.startsWith('https://')) {
      errors.push('PUBLIC_BASE_URL must use https:// in production');
    }
    if (env.MONGODB_URI.includes('127.0.0.1') || env.MONGODB_URI.includes('localhost')) {
      errors.push('Production MONGODB_URI must point to MongoDB Atlas, not localhost');
    }
  }

  const firebaseCheck = validateFirebaseCredentials({
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKey: env.FIREBASE_PRIVATE_KEY,
  });
  if (!firebaseCheck.valid) {
    errors.push(...firebaseCheck.errors);
  }

  if (errors.length > 0) {
    throw new Error(`Strict ${env.NODE_ENV} environment validation failed: ${errors.join('; ')}`);
  }
}

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  const isProdLike = data.NODE_ENV === 'production' || data.NODE_ENV === 'staging';

  const resolved: AppEnv = {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    API_PREFIX: data.API_PREFIX.startsWith('/') ? data.API_PREFIX : `/${data.API_PREFIX}`,
    MONGODB_URI: data.MONGODB_URI,
    MONGODB_MAX_POOL_SIZE: data.MONGODB_MAX_POOL_SIZE ?? (isProdLike ? 25 : 10),
    MONGODB_MIN_POOL_SIZE: data.MONGODB_MIN_POOL_SIZE,
    MONGODB_SOCKET_TIMEOUT_MS: data.MONGODB_SOCKET_TIMEOUT_MS,
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: data.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    JWT_ACCESS_SECRET: data.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: data.JWT_REFRESH_SECRET,
    ACCESS_TOKEN_EXPIRY: data.ACCESS_TOKEN_EXPIRY,
    REFRESH_TOKEN_EXPIRY: data.REFRESH_TOKEN_EXPIRY,
    ADMIN_MFA_REQUIRED: data.ADMIN_MFA_REQUIRED ?? false,
    CLIENT_ORIGINS_LIST: data.CLIENT_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    RATE_LIMIT_WINDOW_MS: data.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX_REQUESTS: data.RATE_LIMIT_MAX_REQUESTS,
    AUTH_RATE_LIMIT_MAX_REQUESTS: data.AUTH_RATE_LIMIT_MAX_REQUESTS,
    SEED_ADMIN_EMAIL: data.SEED_ADMIN_EMAIL,
    SEED_ADMIN_PASSWORD: data.SEED_ADMIN_PASSWORD,
    SEED_ADMIN_NAME: data.SEED_ADMIN_NAME,
    ADMIN_INVITE_CODE: data.ADMIN_INVITE_CODE,
    STORAGE_PROVIDER: data.STORAGE_PROVIDER,
    LOCAL_STORAGE_DIR: data.LOCAL_STORAGE_DIR,
    MAX_VIDEO_SIZE_MB: data.MAX_VIDEO_SIZE_MB,
    MAX_IMAGE_SIZE_MB: data.MAX_IMAGE_SIZE_MB,
    PUBLIC_BASE_URL: data.PUBLIC_BASE_URL.replace(/\/+$/, ''),
    CLOUDINARY_CLOUD_NAME: data.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: data.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: data.CLOUDINARY_API_SECRET,
    CLOUDINARY_FOLDER_PREFIX: data.CLOUDINARY_FOLDER_PREFIX,
    S3_BUCKET: data.S3_BUCKET,
    S3_REGION: data.S3_REGION,
    S3_ACCESS_KEY_ID: data.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: data.S3_SECRET_ACCESS_KEY,
    S3_ENDPOINT: data.S3_ENDPOINT,
    CDN_BASE_URL: data.CDN_BASE_URL?.replace(/\/+$/, ''),
    CLOUDFRONT_KEY_PAIR_ID: data.CLOUDFRONT_KEY_PAIR_ID,
    CLOUDFRONT_PRIVATE_KEY: data.CLOUDFRONT_PRIVATE_KEY,
    RAZORPAY_KEY_ID: data.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: data.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: data.RAZORPAY_WEBHOOK_SECRET,
    RAZORPAY_PLAN_ID_MONTHLY: data.RAZORPAY_PLAN_ID_MONTHLY,
    RAZORPAY_MODE: data.RAZORPAY_MODE,
    SUBSCRIPTION_RECONCILIATION_ENABLED: data.SUBSCRIPTION_RECONCILIATION_ENABLED,
    SUBSCRIPTION_RECONCILIATION_INTERVAL_MS: data.SUBSCRIPTION_RECONCILIATION_INTERVAL_MS,
    SUBSCRIPTION_RECONCILIATION_BATCH_SIZE: data.SUBSCRIPTION_RECONCILIATION_BATCH_SIZE,
    SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS: data.SUBSCRIPTION_RECONCILIATION_REQUEST_DELAY_MS,
    SUBSCRIPTION_RECONCILIATION_MAX_RETRIES: data.SUBSCRIPTION_RECONCILIATION_MAX_RETRIES,
    TRANSLATION_ENABLED: data.TRANSLATION_ENABLED,
    TRANSLATION_PROVIDER: data.TRANSLATION_PROVIDER,
    TRANSCRIPTION_PROVIDER: data.TRANSCRIPTION_PROVIDER,
    TTS_PROVIDER: data.TTS_PROVIDER,
    TRANSLATION_WORKER_CONCURRENCY: data.TRANSLATION_WORKER_CONCURRENCY,
    ENABLE_IN_PROCESS_WORKERS: data.ENABLE_IN_PROCESS_WORKERS ?? !isProdLike,
    WORKER_HEARTBEAT_INTERVAL_MS: data.WORKER_HEARTBEAT_INTERVAL_MS,
    OPENAI_API_KEY: data.OPENAI_API_KEY,
    GOOGLE_CLOUD_PROJECT_ID: data.GOOGLE_CLOUD_PROJECT_ID,
    GOOGLE_APPLICATION_CREDENTIALS: data.GOOGLE_APPLICATION_CREDENTIALS,
    FFMPEG_PATH: data.FFMPEG_PATH,
    SENTRY_DSN: data.SENTRY_DSN,
    ALERT_WEBHOOK_URL: data.ALERT_WEBHOOK_URL,
    METRICS_AUTH_TOKEN: data.METRICS_AUTH_TOKEN,
    BREVO_API_KEY: data.BREVO_API_KEY,
    EMAIL_FROM_ADDRESS: data.EMAIL_FROM_ADDRESS,
    EMAIL_FROM_NAME: data.EMAIL_FROM_NAME,
    FIREBASE_PROJECT_ID: normalizeFirebaseEnvString(data.FIREBASE_PROJECT_ID),
    FIREBASE_CLIENT_EMAIL: normalizeFirebaseEnvString(data.FIREBASE_CLIENT_EMAIL),
    FIREBASE_PRIVATE_KEY: normalizeFirebasePrivateKey(data.FIREBASE_PRIVATE_KEY),
    INSTANCE_ID,
  };

  validateStrictEnvironment(resolved);
  cachedEnv = resolved;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
