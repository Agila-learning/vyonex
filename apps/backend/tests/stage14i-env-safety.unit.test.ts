import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getEnv, resetEnvCache } from '../src/config/env';

describe('Stage 14I: Staging Database Safety Environment Validation', () => {
  const savedEnv = { ...process.env };

  function applyValidStagingEnv(): void {
    process.env.NODE_ENV = 'staging';
    process.env.MONGODB_URI =
      'mongodb+srv://staging_user:synthetic_pass@cluster0.example.mongodb.net/vyonex_staging?retryWrites=true&w=majority';
    process.env.JWT_ACCESS_SECRET = 'staging-access-secret-distinct-min-32-chars-ok';
    process.env.JWT_REFRESH_SECRET = 'staging-refresh-secret-distinct-min-32-chars-ok';
    process.env.CLIENT_ORIGINS = 'https://vyonex-staging-admin.vercel.app';
    process.env.PUBLIC_BASE_URL = 'https://vyonex-staging-api.onrender.com';
    process.env.RAZORPAY_MODE = 'test';
    process.env.ADMIN_MFA_REQUIRED = 'true';
    process.env.STORAGE_PROVIDER = 'cloudinary';
    process.env.CLOUDINARY_CLOUD_NAME = 'demo_cloud';
    process.env.CLOUDINARY_API_KEY = 'demo_key';
    process.env.CLOUDINARY_API_SECRET = 'demo_secret';
    process.env.FIREBASE_PROJECT_ID = 'vyonex-staging-unit';
    process.env.FIREBASE_CLIENT_EMAIL = 'fcm-unit@vyonex-staging-unit.iam.gserviceaccount.com';
    process.env.FIREBASE_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\\n${'A'.repeat(96)}\\n-----END PRIVATE KEY-----`;
  }

  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) {
        delete process.env[k];
      }
    }
    Object.assign(process.env, savedEnv);
    resetEnvCache();
  });

  afterAll(() => {
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) {
        delete process.env[k];
      }
    }
    Object.assign(process.env, savedEnv);
    resetEnvCache();
  });

  it('rejects vyonex_test when NODE_ENV=staging', () => {
    applyValidStagingEnv();
    process.env.MONGODB_URI =
      'mongodb+srv://staging_user:synthetic_pass@cluster0.example.mongodb.net/vyonex_test?retryWrites=true&w=majority';
    resetEnvCache();

    expect(() => getEnv()).toThrow(/vyonex_test/);
  });

  it('rejects vyonex_prod when NODE_ENV=staging', () => {
    applyValidStagingEnv();
    process.env.MONGODB_URI =
      'mongodb+srv://staging_user:synthetic_pass@cluster0.example.mongodb.net/vyonex_prod?retryWrites=true&w=majority';
    resetEnvCache();

    expect(() => getEnv()).toThrow(/vyonex_prod/);

    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/VYONEX_PROD';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/vyonex_prod/);
  });

  it('passes with valid vyonex_staging configuration', () => {
    applyValidStagingEnv();
    resetEnvCache();

    const env = getEnv();
    expect(env.NODE_ENV).toBe('staging');
    expect(env.RAZORPAY_MODE).toBe('test');
    expect(env.MONGODB_URI).toContain('/vyonex_staging');
  });

  it('preserves existing development and production validation behavior', () => {
    // Development preserves permissive local validation
    process.env.NODE_ENV = 'development';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vyonex_dev';
    process.env.JWT_ACCESS_SECRET = 'dev-access-secret-distinct-min-32-chars';
    process.env.JWT_REFRESH_SECRET = 'dev-refresh-secret-distinct-min-32-chars';
    process.env.STORAGE_PROVIDER = 'local';
    resetEnvCache();
    expect(getEnv().NODE_ENV).toBe('development');

    // Production permits vyonex_prod and continues rejecting vyonex_test
    applyValidStagingEnv();
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI =
      'mongodb+srv://prod_user:synthetic_pass@cluster0.example.mongodb.net/vyonex_prod?retryWrites=true&w=majority';
    resetEnvCache();
    expect(getEnv().NODE_ENV).toBe('production');

    process.env.MONGODB_URI =
      'mongodb+srv://prod_user:synthetic_pass@cluster0.example.mongodb.net/vyonex_test';
    resetEnvCache();
    expect(() => getEnv()).toThrow(/vyonex_test/);
  });
});
