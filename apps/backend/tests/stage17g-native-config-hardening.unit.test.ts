import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getEnv,
  normalizeFirebaseEnvString,
  normalizeFirebasePrivateKey,
  resetEnvCache,
  validateFirebaseCredentials,
} from '../src/config/env';
import { getActivePushProvider, setPushProviderOverride } from '../src/modules/notifications/fcmPushProvider';

const REPO_ROOT = path.resolve(process.cwd(), '../..');
const USER_MOBILE_DIR = path.join(REPO_ROOT, 'apps/user-mobile');
const ADMIN_MOBILE_DIR = path.join(REPO_ROOT, 'apps/admin-mobile');

const { privateKey: TEST_PEM_PRIVATE_KEY } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const ESCAPED_TEST_PEM = TEST_PEM_PRIVATE_KEY.trim().replace(/\n/g, '\\n');

describe('Stage 17G: Native Configuration Hardening, Firebase Fail-Closed Validation & Push Lifecycle', () => {
  const savedEnv = { ...process.env };

  function applyValidEnv(mode: 'staging' | 'production'): void {
    process.env.NODE_ENV = mode;
    process.env.MONGODB_URI =
      mode === 'production'
        ? 'mongodb+srv://produser:synthetic_pass@cluster0.mongodb.net/vyonex_prod?retryWrites=true&w=majority'
        : 'mongodb+srv://stageuser:synthetic_pass@cluster0.mongodb.net/vyonex_staging?retryWrites=true&w=majority';
    process.env.JWT_ACCESS_SECRET = `vyonex-${mode}-access-secret-distinct-min-32-chars`;
    process.env.JWT_REFRESH_SECRET = `vyonex-${mode}-refresh-secret-distinct-min-32-chars`;
    process.env.CLIENT_ORIGINS =
      mode === 'production' ? 'https://admin.vyonex.com' : 'https://vyonex-staging-admin.pages.dev';
    process.env.PUBLIC_BASE_URL =
      mode === 'production' ? 'https://api.vyonex.com' : 'https://vyonex-staging-api.onrender.com';
    process.env.ADMIN_MFA_REQUIRED = 'true';
    process.env.RAZORPAY_MODE = mode === 'production' ? 'live' : 'test';
    process.env.STORAGE_PROVIDER = mode === 'production' ? 's3' : 'cloudinary';
    if (mode === 'production') {
      process.env.S3_BUCKET = 'vyonex-prod-media-private';
      process.env.S3_REGION = 'ap-south-1';
    } else {
      process.env.CLOUDINARY_CLOUD_NAME = 'vyonex-stage-cloud';
      process.env.CLOUDINARY_API_KEY = '998877665544332';
      process.env.CLOUDINARY_API_SECRET = 'synthetic_stage_cloudinary_signing_key';
    }
    process.env.FIREBASE_PROJECT_ID = `vyonex-${mode}-unit`;
    process.env.FIREBASE_CLIENT_EMAIL = `fcm-service@vyonex-${mode}-unit.iam.gserviceaccount.com`;
    process.env.FIREBASE_PRIVATE_KEY = ESCAPED_TEST_PEM;
  }

  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
    setPushProviderOverride(null);
    resetEnvCache();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
    setPushProviderOverride(null);
    resetEnvCache();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  describe('17G.1 Production Network Security (withCleartextTraffic & app.config.ts)', () => {
    it.each([
      { appName: 'user-mobile', appDir: USER_MOBILE_DIR },
      { appName: 'admin-mobile', appDir: ADMIN_MOBILE_DIR },
    ])(
      '$appName enforces android:usesCleartextTraffic=false in staging, preview, production, and default profiles, allowing true only in development',
      async ({ appDir }) => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const plugin = require(path.join(appDir, 'plugins/withCleartextTraffic.js'));
        const { resolveCleartextTrafficPolicy } = plugin;

        expect(resolveCleartextTrafficPolicy({}, { environment: 'development' }, {})).toEqual({
          profile: 'development',
          allowCleartext: true,
        });
        expect(resolveCleartextTrafficPolicy({}, { environment: 'staging' }, {})).toEqual({
          profile: 'staging',
          allowCleartext: false,
        });
        expect(resolveCleartextTrafficPolicy({}, { environment: 'preview' }, {})).toEqual({
          profile: 'preview',
          allowCleartext: false,
        });
        expect(resolveCleartextTrafficPolicy({}, { environment: 'production' }, {})).toEqual({
          profile: 'production',
          allowCleartext: false,
        });
        // Even if allowCleartextTraffic=true is mistakenly passed, non-dev profiles fail closed
        expect(
          resolveCleartextTrafficPolicy({}, { environment: 'production', allowCleartextTraffic: true }, {}),
        ).toEqual({
          profile: 'production',
          allowCleartext: false,
        });
        // Default fails closed when unset
        expect(resolveCleartextTrafficPolicy({}, {}, {})).toEqual({
          profile: 'production',
          allowCleartext: false,
        });

        // Insecure http:// URL in staging or production throws explicitly
        expect(() =>
          resolveCleartextTrafficPolicy(
            {},
            { environment: 'staging' },
            { EXPO_PUBLIC_API_BASE_URL: 'http://vyonex-staging-api.onrender.com/api/v1' },
          ),
        ).toThrow(/Cleartext HTTP endpoint is forbidden/);

        expect(() =>
          resolveCleartextTrafficPolicy(
            {},
            { environment: 'production' },
            { EXPO_PUBLIC_API_URL: 'http://api.vyonex.com/api/v1' },
          ),
        ).toThrow(/Cleartext HTTP endpoint is forbidden/);

        // Apply plugin to config and evaluate generated AndroidManifest & Gradle properties mods
        for (const envName of ['development', 'staging', 'production'] as const) {
          const baseConfig = {
            name: 'Test',
            slug: 'test',
            extra: { environment: envName },
          };
          const resultConfig = plugin(baseConfig, { environment: envName });
          const manifestMod = resultConfig.mods.android.manifest;
          const gradleMod = resultConfig.mods.android.gradleProperties;

          const manifestResult = await manifestMod({
            modRequest: {},
            modResults: {
              manifest: {
                $: {},
                application: [
                  {
                    $: { 'android:name': '.MainApplication' },
                    'meta-data': [
                      {
                        $: {
                          'android:name':
                            'com.google.firebase.messaging.default_notification_channel_id',
                          'android:value': 'vyonex_default',
                        },
                      },
                      {
                        $: {
                          'android:name':
                            'com.google.firebase.messaging.default_notification_color',
                          'android:resource': '@color/notification_icon_color',
                        },
                      },
                    ],
                  },
                ],
              },
            },
          });
          expect(manifestResult.modResults.manifest.$['xmlns:tools']).toBe(
            'http://schemas.android.com/tools',
          );
          expect(manifestResult.modResults.manifest.application[0].$['android:usesCleartextTraffic']).toBe(
            envName === 'development' ? 'true' : 'false',
          );
          expect(
            manifestResult.modResults.manifest.application[0]['meta-data'][0].$['tools:replace'],
          ).toBe('android:value');
          expect(
            manifestResult.modResults.manifest.application[0]['meta-data'][1].$['tools:replace'],
          ).toBe('android:resource');

          const gradleResult = await gradleMod({
            modRequest: {},
            modResults: [],
          });
          expect(gradleResult.modResults).toContainEqual({
            type: 'property',
            key: 'android.kotlinVersion',
            value: '1.9.25',
          });
        }
      },
    );

    it('resolves User Mobile and Admin Mobile app.config.ts consistently across environments while preserving platform scope', async () => {
      const userAppJson = JSON.parse(
        fs.readFileSync(path.join(USER_MOBILE_DIR, 'app.json'), 'utf8'),
      ).expo;
      const adminAppJson = JSON.parse(
        fs.readFileSync(path.join(ADMIN_MOBILE_DIR, 'app.json'), 'utf8'),
      ).expo;

      const userConfigModule = await import(path.join(USER_MOBILE_DIR, 'app.config.ts'));
      const adminConfigModule = await import(path.join(ADMIN_MOBILE_DIR, 'app.config.ts'));

      for (const profile of ['development', 'staging', 'preview', 'production'] as const) {
        process.env.EXPO_PUBLIC_APP_ENV = profile;
        if (profile !== 'development') {
          process.env.EXPO_PUBLIC_API_BASE_URL =
            profile === 'production'
              ? 'https://api.vyonex.com/api/v1'
              : 'https://vyonex-staging-api.onrender.com/api/v1';
          process.env.EXPO_PUBLIC_SOCKET_URL =
            profile === 'production'
              ? 'https://api.vyonex.com'
              : 'https://vyonex-staging-api.onrender.com';
        } else {
          delete process.env.EXPO_PUBLIC_API_BASE_URL;
          delete process.env.EXPO_PUBLIC_SOCKET_URL;
        }

        const userResolved = userConfigModule.default({ config: userAppJson });
        const adminResolved = adminConfigModule.default({ config: adminAppJson });

        const userCleartextEntry = (userResolved.plugins as unknown[]).find(
          (p): p is [string, { allowCleartextTraffic: boolean }] =>
            Array.isArray(p) && p[0] === './plugins/withCleartextTraffic',
        );
        const adminCleartextEntry = (adminResolved.plugins as unknown[]).find(
          (p): p is [string, { allowCleartextTraffic: boolean }] =>
            Array.isArray(p) && p[0] === './plugins/withCleartextTraffic',
        );

        expect(userCleartextEntry?.[1].allowCleartextTraffic).toBe(profile === 'development');
        expect(adminCleartextEntry?.[1].allowCleartextTraffic).toBe(profile === 'development');
        expect(userResolved.android?.package).toBe('com.vyonex.user');
        expect(userResolved.ios?.bundleIdentifier).toBe('com.vyonex.user');
        expect(adminResolved.android?.package).toBe('com.vyonex.admin');
        expect(adminResolved.platforms).toEqual(['android', 'web']);
      }
    });
  });

  describe('17G.2 Android Notification Branding & Resource Generation', () => {
    it('configures monochrome notification icon, brand color, and defaultChannel without replacing app icons', async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const notificationsAndroid = require('expo-notifications/plugin/build/withNotificationsAndroid');

      for (const appDir of [USER_MOBILE_DIR, ADMIN_MOBILE_DIR]) {
        const appJson = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8')).expo;
        expect(appJson.icon).toBe('./assets/icon.png');
        expect(appJson.splash?.image).toBe('./assets/splash-icon.png');
        expect(appJson.notification).toEqual({
          icon: './assets/notification-icon.png',
          color: '#356DF3',
        });

        const iconFile = path.join(appDir, 'assets/notification-icon.png');
        expect(fs.existsSync(iconFile)).toBe(true);
        const pngHeader = fs.readFileSync(iconFile);
        expect(pngHeader.subarray(0, 8)).toEqual(
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        );
        expect(pngHeader.readUInt32BE(16)).toBe(96);
        expect(pngHeader.readUInt32BE(20)).toBe(96);

        const pluginEntry = (appJson.plugins as unknown[]).find(
          (p): p is [string, Record<string, string>] =>
            Array.isArray(p) && p[0] === 'expo-notifications',
        );
        expect(pluginEntry?.[1]).toEqual({
          icon: './assets/notification-icon.png',
          color: '#356DF3',
          defaultChannel: 'vyonex_default',
        });

        // Verify expo-notifications writes drawable-*dpi/notification_icon.png resources
        const tempRoot = fs.mkdtempSync(
          path.join(REPO_ROOT, 'apps/backend/.tmp-notif-res-'),
        );
        try {
          fs.mkdirSync(path.join(tempRoot, '.expo/web/cache/production/images/android-notification'), {
            recursive: true,
          });
          await notificationsAndroid.setNotificationIconAsync(tempRoot, iconFile);
          for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
            const generated = path.join(
              tempRoot,
              `android/app/src/main/res/drawable-${density}/notification_icon.png`,
            );
            expect(fs.existsSync(generated)).toBe(true);
          }
        } finally {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        }
      }
    });
  });

  describe('17G.3 Backend Firebase Fail-Closed Validation', () => {
    it('fails closed in staging and production when Firebase credentials are missing or invalid without leaking secrets', () => {
      for (const mode of ['staging', 'production'] as const) {
        applyValidEnv(mode);
        delete process.env.FIREBASE_PROJECT_ID;
        resetEnvCache();
        expect(() => getEnv()).toThrow(/FIREBASE_PROJECT_ID is required in staging\/production/);

        applyValidEnv(mode);
        process.env.FIREBASE_CLIENT_EMAIL = 'not-an-email';
        resetEnvCache();
        let caughtMsg = '';
        try {
          getEnv();
        } catch (err) {
          caughtMsg = err instanceof Error ? err.message : String(err);
        }
        expect(caughtMsg).toMatch(/FIREBASE_CLIENT_EMAIL/);
        expect(caughtMsg).not.toContain('not-an-email');

        applyValidEnv(mode);
        process.env.FIREBASE_PRIVATE_KEY = 'INVALID_SECRET_VALUE_SHOULD_NOT_APPEAR';
        resetEnvCache();
        caughtMsg = '';
        try {
          getEnv();
        } catch (err) {
          caughtMsg = err instanceof Error ? err.message : String(err);
        }
        expect(caughtMsg).toMatch(/FIREBASE_PRIVATE_KEY must be a valid PEM private key/);
        expect(caughtMsg).not.toContain('INVALID_SECRET_VALUE_SHOULD_NOT_APPEAR');
      }
    });

    it('normalizes escaped newline PEM keys and initializes FCM provider in valid staging/production while keeping NoopPushProvider in dev/test', () => {
      expect(normalizeFirebasePrivateKey(`"${ESCAPED_TEST_PEM}"`)).toContain(
        '-----BEGIN PRIVATE KEY-----\n',
      );
      expect(
        validateFirebaseCredentials({
          projectId: 'vyonex-prod-123',
          clientEmail: 'firebase-admin@vyonex-prod-123.iam.gserviceaccount.com',
          privateKey: ESCAPED_TEST_PEM,
        }).valid,
      ).toBe(true);

      applyValidEnv('staging');
      resetEnvCache();
      const stagingEnv = getEnv();
      expect(stagingEnv.FIREBASE_PRIVATE_KEY).toContain('\n-----END PRIVATE KEY-----');
      expect(getActivePushProvider().providerName).toBe('fcm');

      applyValidEnv('production');
      resetEnvCache();
      expect(getActivePushProvider().providerName).toBe('fcm');

      // Local development & test preserve intentional NoopPushProvider when Firebase env vars are absent
      for (const localMode of ['development', 'test'] as const) {
        process.env.NODE_ENV = localMode;
        process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vyonex_test';
        process.env.JWT_ACCESS_SECRET = 'local-access-secret-distinct-min-32-chars';
        process.env.JWT_REFRESH_SECRET = 'local-refresh-secret-distinct-min-32-chars';
        process.env.STORAGE_PROVIDER = 'local';
        delete process.env.FIREBASE_PROJECT_ID;
        delete process.env.FIREBASE_CLIENT_EMAIL;
        delete process.env.FIREBASE_PRIVATE_KEY;
        resetEnvCache();
        expect(getEnv().NODE_ENV).toBe(localMode);
        expect(getActivePushProvider().providerName).toBe('noop');
      }
    });

    it('normalizes surrounding whitespace and single/double quotes for Firebase projectId and clientEmail while rejecting invalid/placeholder values and preserving privateKey normalization', () => {
      // 1. Valid unquoted email + projectId
      const unquoted = validateFirebaseCredentials({
        projectId: 'vyonex-staging-7fd14',
        clientEmail: 'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
        privateKey: ESCAPED_TEST_PEM,
      });
      expect(unquoted.valid).toBe(true);
      expect(unquoted.normalizedProjectId).toBe('vyonex-staging-7fd14');
      expect(unquoted.normalizedClientEmail).toBe(
        'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
      );

      // 2. Valid email & projectId accidentally surrounded by double quotes + inner/outer whitespace
      const doubleQuoted = validateFirebaseCredentials({
        projectId: '  " vyonex-staging-7fd14 "  ',
        clientEmail: '  " firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com "  ',
        privateKey: `"${ESCAPED_TEST_PEM}"`,
      });
      expect(doubleQuoted.valid).toBe(true);
      expect(doubleQuoted.normalizedProjectId).toBe('vyonex-staging-7fd14');
      expect(doubleQuoted.normalizedClientEmail).toBe(
        'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
      );
      expect(doubleQuoted.normalizedPrivateKey).toContain('-----BEGIN PRIVATE KEY-----\n');

      // 3. Valid email & projectId surrounded by single quotes
      const singleQuoted = validateFirebaseCredentials({
        projectId: " 'vyonex-staging-7fd14' ",
        clientEmail: "'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com'",
        privateKey: `'${ESCAPED_TEST_PEM}'`,
      });
      expect(singleQuoted.valid).toBe(true);
      expect(singleQuoted.normalizedProjectId).toBe('vyonex-staging-7fd14');
      expect(singleQuoted.normalizedClientEmail).toBe(
        'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
      );

      // Also verify getEnv() resolves normalized projectId and clientEmail in staging
      applyValidEnv('staging');
      process.env.FIREBASE_PROJECT_ID = '"vyonex-staging-7fd14"';
      process.env.FIREBASE_CLIENT_EMAIL =
        ' "firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com" ';
      resetEnvCache();
      const stagingNormalized = getEnv();
      expect(stagingNormalized.FIREBASE_PROJECT_ID).toBe('vyonex-staging-7fd14');
      expect(stagingNormalized.FIREBASE_CLIENT_EMAIL).toBe(
        'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
      );

      // 4. Invalid email, internal quotes (not rewritten), and mismatched/nested quotes still fail
      expect(normalizeFirebaseEnvString('foo"bar@vyonex.iam.gserviceaccount.com')).toBe(
        'foo"bar@vyonex.iam.gserviceaccount.com',
      );
      expect(normalizeFirebaseEnvString('""email@vyonex.com""')).toBe('"email@vyonex.com"');
      for (const badEmail of [
        'not-an-email',
        '"not-an-email"',
        'foo"bar@vyonex.iam.gserviceaccount.com',
        '"firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com\'',
        '""firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com""',
      ]) {
        const res = validateFirebaseCredentials({
          projectId: 'vyonex-staging-7fd14',
          clientEmail: badEmail,
          privateKey: ESCAPED_TEST_PEM,
        });
        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => e.includes('FIREBASE_CLIENT_EMAIL'))).toBe(true);
      }

      // 5. Empty and placeholder values (even when quoted) still fail closed
      for (const emptyOrPlaceholder of [
        '',
        '   ',
        '""',
        "''",
        '"replace_with_email@vyonex.com"',
        "'firebase-admin@example.com'",
        '"<client-email>"',
      ]) {
        const res = validateFirebaseCredentials({
          projectId: '"vyonex-staging-7fd14"',
          clientEmail: emptyOrPlaceholder,
          privateKey: ESCAPED_TEST_PEM,
        });
        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => e.includes('FIREBASE_CLIENT_EMAIL'))).toBe(true);
      }

      // 6. Project ID placeholder / bad format (even when quoted) still fails closed
      for (const badProjectId of ['""', '"<project-id>"', "'replace_with_project'", '"bad"']) {
        const res = validateFirebaseCredentials({
          projectId: badProjectId,
          clientEmail: 'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
          privateKey: ESCAPED_TEST_PEM,
        });
        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => e.includes('FIREBASE_PROJECT_ID'))).toBe(true);
      }

      // 7. Private key normalization regression
      const normalizedKey = normalizeFirebasePrivateKey(` "${ESCAPED_TEST_PEM}" `);
      expect(normalizedKey).toContain('-----BEGIN PRIVATE KEY-----\n');
      expect(normalizedKey).toContain('\n-----END PRIVATE KEY-----');
      expect(
        validateFirebaseCredentials({
          projectId: 'vyonex-staging-7fd14',
          clientEmail: 'firebase-admin@vyonex-staging-7fd14.iam.gserviceaccount.com',
          privateKey: '"short-invalid-key"',
        }).valid,
      ).toBe(false);
    });

    it('documents Firebase env vars cleanly with empty placeholders in backend staging and production examples', () => {
      for (const envExamplePath of [
        path.join(REPO_ROOT, 'apps/backend/.env.staging.example'),
        path.join(REPO_ROOT, 'apps/backend/.env.production.example'),
      ]) {
        const content = fs.readFileSync(envExamplePath, 'utf8');
        expect(content).toContain('FIREBASE_PROJECT_ID=');
        expect(content).toContain('FIREBASE_CLIENT_EMAIL=');
        expect(content).toContain('FIREBASE_PRIVATE_KEY=');
        expect(content).not.toContain('BEGIN PRIVATE KEY');
      }
    });
  });

  describe('17G.4 EAS Environment Mapping & 17G.5 Runtime Version Policy', () => {
    it('enforces distinct staging, preview, production, and development EAS profiles and fingerprint runtimeVersion policy', () => {
      const userEas = JSON.parse(fs.readFileSync(path.join(USER_MOBILE_DIR, 'eas.json'), 'utf8'));
      const adminEas = JSON.parse(fs.readFileSync(path.join(ADMIN_MOBILE_DIR, 'eas.json'), 'utf8'));

      // User Mobile EAS profiles (Android + iOS)
      expect(userEas.build.development.environment).toBe('development');
      expect(userEas.build.development.env.EXPO_PUBLIC_APP_ENV).toBe('development');
      expect(userEas.build.staging.environment).toBe('preview');
      expect(userEas.build.staging.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://vyonex-staging-api.onrender.com/api/v1',
      );
      expect(userEas.build.staging.env.EXPO_PUBLIC_SOCKET_URL).toBe(
        'https://vyonex-staging-api.onrender.com',
      );
      expect(userEas.build.preview.environment).toBe('preview');
      expect(userEas.build.preview.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://vyonex-staging-api.onrender.com/api/v1',
      );
      expect(userEas.build.production.environment).toBe('production');
      expect(userEas.build.production.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://api.vyonex.com/api/v1',
      );
      expect(userEas.build.production.env.EXPO_PUBLIC_SOCKET_URL).toBe('https://api.vyonex.com');
      expect(JSON.stringify(userEas.build.staging)).not.toContain('api.vyonex.com');
      expect(userEas.submit.production.ios).toBeDefined();

      // Admin Mobile EAS profiles (Android-only, never production URLs in staging/preview)
      expect(adminEas.build.development.environment).toBe('development');
      expect(adminEas.build.staging.environment).toBe('preview');
      expect(adminEas.build.staging.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://vyonex-staging-api.onrender.com/api/v1',
      );
      expect(adminEas.build.preview.environment).toBe('preview');
      expect(adminEas.build.preview.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://vyonex-staging-api.onrender.com/api/v1',
      );
      expect(adminEas.build.production.environment).toBe('production');
      expect(adminEas.build.production.env.EXPO_PUBLIC_API_BASE_URL).toBe(
        'https://api.vyonex.com/api/v1',
      );
      expect(JSON.stringify(adminEas)).not.toContain('"ios"');

      // Runtime version policy: fingerprint across both apps with distinct project IDs
      const userAppJson = JSON.parse(fs.readFileSync(path.join(USER_MOBILE_DIR, 'app.json'), 'utf8')).expo;
      const adminAppJson = JSON.parse(fs.readFileSync(path.join(ADMIN_MOBILE_DIR, 'app.json'), 'utf8')).expo;
      expect(userAppJson.runtimeVersion).toEqual({ policy: 'fingerprint' });
      expect(adminAppJson.runtimeVersion).toEqual({ policy: 'fingerprint' });
      expect(userAppJson.extra.eas.projectId).not.toBe(adminAppJson.extra.eas.projectId);

      // File secret documentation matches platform requirements
      const userStagingDoc = fs.readFileSync(path.join(USER_MOBILE_DIR, '.env.staging.example'), 'utf8');
      expect(userStagingDoc).toContain('GOOGLE_SERVICES_JSON');
      expect(userStagingDoc).toContain('GOOGLE_SERVICES_INFO_PLIST');

      const adminStagingDoc = fs.readFileSync(path.join(ADMIN_MOBILE_DIR, '.env.staging.example'), 'utf8');
      expect(adminStagingDoc).toContain('GOOGLE_SERVICES_JSON');
      expect(adminStagingDoc).toContain('no GOOGLE_SERVICES_INFO_PLIST');
    });
  });

  describe('17G.6 Push Notification Lifecycle (Foreground, Background, Terminated & Deduplication)', () => {
    it('routes foreground, background, and terminated FCM pushes cleanly without duplicate presentations or taps', async () => {
      const mockSchedule = vi.fn(async () => 'local-id');
      const mockSetChannel = vi.fn(async () => null);
      const mockSetHandler = vi.fn();
      let expoTapListener: ((resp: unknown) => void) | null = null;
      let fbOnMessage: ((msg: unknown) => void | Promise<void>) | null = null;
      let fbOpenedApp: ((msg: unknown) => void) | null = null;
      let fbBackgroundHandler: ((msg: unknown) => Promise<void>) | null = null;
      const platformObj = { OS: 'android' as 'android' | 'ios' | 'web' };

      vi.doMock('react-native', () => ({ Platform: platformObj }));
      vi.doMock('expo-device', () => ({ isDevice: true, modelName: 'Pixel-Test' }));
      vi.doMock('expo-secure-store', () => ({
        getItemAsync: vi.fn(async () => null),
        setItemAsync: vi.fn(async () => {}),
        deleteItemAsync: vi.fn(async () => {}),
      }));
      vi.doMock('expo-notifications', () => ({
        AndroidImportance: { HIGH: 4 },
        setNotificationHandler: mockSetHandler,
        setNotificationChannelAsync: mockSetChannel,
        scheduleNotificationAsync: mockSchedule,
        getPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
        requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
        getLastNotificationResponseAsync: vi.fn(async () => ({
          notification: {
            request: {
              identifier: 'cold-expo-1',
              content: {
                data: {
                  notificationId: 'n-cold-1',
                  entityType: 'VIDEO',
                  entityId: 'vid-99',
                },
              },
            },
          },
        })),
        addNotificationResponseReceivedListener: vi.fn((cb: (resp: unknown) => void) => {
          expoTapListener = cb;
          return { remove: vi.fn() };
        }),
      }));

      const userPush = await import(path.join(USER_MOBILE_DIR, 'src/lib/pushNotifications.ts'));
      const fakeMessaging = {
        requestPermission: vi.fn(async () => 1),
        registerDeviceForRemoteMessages: vi.fn(async () => {}),
        getToken: vi.fn(async () => 'fcm-token-sample'),
        deleteToken: vi.fn(async () => {}),
        onTokenRefresh: vi.fn(() => () => {}),
        onMessage: vi.fn((cb: (msg: unknown) => void | Promise<void>) => {
          fbOnMessage = cb;
          return () => {};
        }),
        onNotificationOpenedApp: vi.fn((cb: (msg: unknown) => void) => {
          fbOpenedApp = cb;
          return () => {};
        }),
        getInitialNotification: vi.fn(async () => ({
          messageId: 'msg-cold-1',
          data: {
            notificationId: 'n-cold-1',
            entityType: 'VIDEO',
            entityId: 'vid-99',
          },
        })),
        setBackgroundMessageHandler: vi.fn((handler: (msg: unknown) => Promise<void>) => {
          fbBackgroundHandler = handler;
        }),
      };

      userPush.setUserFirebaseMessagingFactoryForTesting(() => fakeMessaging);

      // 1. Background handler avoids duplicate scheduling when system notification payload exists
      expect(userPush.registerUserBackgroundPushHandler()).toBe(true);
      expect(fbBackgroundHandler).not.toBeNull();
      await fbBackgroundHandler!({
        messageId: 'bg-hybrid-1',
        notification: { title: 'New reply', body: 'Hello' },
        data: { notificationId: 'n-bg-1' },
      });
      expect(mockSchedule).not.toHaveBeenCalled();

      // 2. Android data-only background message falls back cleanly once
      await fbBackgroundHandler!({
        messageId: 'bg-data-only-1',
        data: { notificationId: 'n-bg-data-1', title: 'Alert', message: 'Check dashboard' },
      });
      expect(mockSchedule).toHaveBeenCalledTimes(1);

      // 3. Android foreground schedules local banner and suppresses duplicate messageId
      const unsubForeground = userPush.subscribeUserForegroundPushMessages();
      await fbOnMessage!({
        messageId: 'fg-msg-1',
        notification: { title: 'Foreground', body: 'Ping' },
        data: { notificationId: 'n-fg-1', entityType: 'CONVERSATION', entityId: 'conv-1' },
      });
      await fbOnMessage!({
        messageId: 'fg-msg-1',
        notification: { title: 'Foreground', body: 'Ping' },
        data: { notificationId: 'n-fg-1', entityType: 'CONVERSATION', entityId: 'conv-1' },
      });
      await vi.waitFor(() => {
        expect(mockSchedule).toHaveBeenCalledTimes(2);
      });
      expect(mockSchedule).toHaveBeenLastCalledWith(
        expect.objectContaining({
          identifier: 'n-fg-1',
          trigger: { channelId: 'vyonex_default' },
        }),
      );

      // 4. iOS foreground does NOT schedule duplicate local banner (UNUserNotificationCenter handles it)
      platformObj.OS = 'ios';
      await expect(
        userPush.handleUserForegroundRemoteMessage({
          messageId: 'ios-fg-msg-1',
          notification: { title: 'iOS Foreground', body: 'Native banner already shown' },
          data: { notificationId: 'n-ios-fg-1' },
        }),
      ).resolves.toBe(false);
      expect(mockSchedule).toHaveBeenCalledTimes(2);
      unsubForeground();

      // 5. Cold-start + background + duplicate dual-bridge tap routing invokes callback once per notification
      platformObj.OS = 'android';
      const routes: unknown[] = [];
      const unsubTaps = userPush.subscribeUserNotificationTaps((target: unknown) => {
        routes.push(target);
      });

      await vi.waitFor(() => {
        expect(routes.length).toBe(1);
      });

      // Same notificationId firing on both Expo and RNFB bridges routes only once
      fbOpenedApp!({
        messageId: 'msg-open-2',
        data: { notificationId: 'n-open-2', entityType: 'CONVERSATION', entityId: 'conv-42' },
      });
      expoTapListener!({
        notification: {
          request: {
            identifier: 'expo-open-2',
            content: {
              data: { notificationId: 'n-open-2', entityType: 'CONVERSATION', entityId: 'conv-42' },
            },
          },
        },
      });
      expect(routes).toEqual([
        { screen: 'Notifications' },
        { screen: 'Chat', params: { conversationId: 'conv-42' } },
      ]);
      unsubTaps();

      // Also verify Admin Mobile tap & foreground lifecycle deduplication
      const mockedNotifs = await import('expo-notifications');
      vi.mocked(mockedNotifs.getLastNotificationResponseAsync).mockResolvedValueOnce(null);
      const adminPush = await import(path.join(ADMIN_MOBILE_DIR, 'src/lib/pushNotifications.ts'));
      let adminOpenedApp: ((msg: unknown) => void) | null = null;
      adminPush.setAdminFirebaseMessagingFactoryForTesting(() => ({
        requestPermission: vi.fn(async () => 1),
        registerDeviceForRemoteMessages: vi.fn(async () => {}),
        getToken: vi.fn(async () => 'admin-fcm-token'),
        deleteToken: vi.fn(async () => {}),
        onTokenRefresh: vi.fn(() => () => {}),
        onNotificationOpenedApp: vi.fn((cb: (msg: unknown) => void) => {
          adminOpenedApp = cb;
          return () => {};
        }),
      }));

      const adminRoutes: unknown[] = [];
      const unsubAdmin = adminPush.subscribeAdminNotificationTaps((t: unknown) => {
        adminRoutes.push(t);
      });
      await Promise.resolve();
      adminOpenedApp!({
        messageId: 'admin-msg-1',
        data: { notificationId: 'admin-notif-1', entityType: 'REPORT' },
      });
      adminOpenedApp!({
        messageId: 'admin-msg-1',
        data: { notificationId: 'admin-notif-1', entityType: 'REPORT' },
      });
      expect(adminRoutes).toEqual([{ tab: 'Moderation', screen: 'Approvals' }]);
      unsubAdmin();
    });
  });
});
