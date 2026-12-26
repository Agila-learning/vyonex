import { App as FirebaseApp, cert, getApps, initializeApp } from 'firebase-admin/app';
import { BatchResponse, getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { DevicePushTokenModel } from './devicePushToken.model';

export interface PushDispatchPayload {
  recipientId: string;
  title: string;
  message: string;
  data?: Record<string, string>;
}

export interface PushNotificationProvider {
  readonly providerName: 'fcm' | 'noop';
  sendPush(params: PushDispatchPayload): Promise<{
    sentCount: number;
    failureCount: number;
    deactivatedCount: number;
  }>;
}

const PERMANENT_INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
  'messaging/invalid-argument',
]);

const TRANSIENT_FCM_ERROR_CODES = new Set([
  'messaging/internal-error',
  'messaging/server-unavailable',
  'messaging/quota-exceeded',
]);

export function normalizeFirebasePrivateKey(rawKey?: string): string | undefined {
  if (!rawKey) return undefined;
  const trimmed = rawKey.trim().replace(/^"(.*)"$/s, '$1');
  return trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed;
}

export function isFirebaseConfigured(): boolean {
  const env = getEnv();
  const privateKey = normalizeFirebasePrivateKey(env.FIREBASE_PRIVATE_KEY);
  return Boolean(
    env.FIREBASE_PROJECT_ID?.trim() &&
      env.FIREBASE_CLIENT_EMAIL?.trim() &&
      privateKey?.includes('BEGIN PRIVATE KEY'),
  );
}

let cachedFirebaseApp: FirebaseApp | null = null;

function getOrInitializeFirebaseApp(): FirebaseApp {
  if (cachedFirebaseApp) return cachedFirebaseApp;

  const env = getEnv();
  const privateKey = normalizeFirebasePrivateKey(env.FIREBASE_PRIVATE_KEY);
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !privateKey) {
    throw new Error('Firebase service account credentials are not configured');
  }

  const existing = getApps().find((a) => a.name === 'vyonex-fcm');
  if (existing) {
    cachedFirebaseApp = existing;
    return existing;
  }

  cachedFirebaseApp = initializeApp(
    {
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID.trim(),
        clientEmail: env.FIREBASE_CLIENT_EMAIL.trim(),
        privateKey,
      }),
    },
    'vyonex-fcm',
  );

  return cachedFirebaseApp;
}

export class NoopPushProvider implements PushNotificationProvider {
  public readonly providerName = 'noop' as const;

  async sendPush(): Promise<{
    sentCount: number;
    failureCount: number;
    deactivatedCount: number;
  }> {
    return { sentCount: 0, failureCount: 0, deactivatedCount: 0 };
  }
}

export type FcmMulticastSender = (message: MulticastMessage) => Promise<BatchResponse>;

export class FcmPushProvider implements PushNotificationProvider {
  public readonly providerName = 'fcm' as const;
  private senderOverride: FcmMulticastSender | null = null;

  constructor(senderOverride?: FcmMulticastSender) {
    if (senderOverride) {
      this.senderOverride = senderOverride;
    }
  }

  private async sendMulticast(message: MulticastMessage): Promise<BatchResponse> {
    if (this.senderOverride) {
      return this.senderOverride(message);
    }
    const app = getOrInitializeFirebaseApp();
    return getMessaging(app).sendEachForMulticast(message);
  }

  async sendPush(params: PushDispatchPayload): Promise<{
    sentCount: number;
    failureCount: number;
    deactivatedCount: number;
  }> {
    const activeDevices = await DevicePushTokenModel.find({
      userId: params.recipientId,
      isActive: true,
      provider: 'FCM',
    })
      .select('_id token')
      .lean();

    if (activeDevices.length === 0) {
      return { sentCount: 0, failureCount: 0, deactivatedCount: 0 };
    }

    const sanitizedData: Record<string, string> = {};
    if (params.data) {
      for (const [k, v] of Object.entries(params.data)) {
        if (typeof v === 'string' && v.length <= 500) {
          sanitizedData[k] = v;
        }
      }
    }

    let pendingTokens = activeDevices.map((d) => d.token);
    let totalSent = 0;
    let totalFailed = 0;
    let deactivatedCount = 0;

    for (let attempt = 1; attempt <= 2 && pendingTokens.length > 0; attempt++) {
      const response = await this.sendMulticast({
        tokens: pendingTokens,
        notification: {
          title: params.title.slice(0, 120),
          body: params.message.slice(0, 240),
        },
        data: sanitizedData,
        android: {
          priority: 'high',
          notification: {
            channelId: 'vyonex_default',
          },
        },
      });

      const retryTokens: string[] = [];

      for (let i = 0; i < response.responses.length; i++) {
        const res = response.responses[i];
        const token = pendingTokens[i];
        if (!token) continue;

        if (res.success) {
          totalSent += 1;
          await DevicePushTokenModel.updateOne(
            { token },
            { $set: { lastSeenAt: new Date(), failureCount: 0 }, $unset: { lastErrorCode: 1 } },
          ).catch(() => {});
          continue;
        }

        const errCode = res.error?.code ?? 'messaging/unknown-error';
        if (PERMANENT_INVALID_TOKEN_CODES.has(errCode)) {
          deactivatedCount += 1;
          totalFailed += 1;
          await DevicePushTokenModel.updateOne(
            { token },
            {
              $set: { isActive: false, lastErrorCode: errCode },
              $inc: { failureCount: 1 },
            },
          ).catch(() => {});
        } else if (TRANSIENT_FCM_ERROR_CODES.has(errCode) && attempt < 2) {
          retryTokens.push(token);
        } else {
          totalFailed += 1;
          await DevicePushTokenModel.updateOne(
            { token },
            {
              $set: { lastErrorCode: errCode },
              $inc: { failureCount: 1 },
            },
          ).catch(() => {});
        }
      }

      pendingTokens = retryTokens;
      if (pendingTokens.length > 0) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    if (totalFailed > 0) {
      logger.warn('FCM push dispatch had failed deliveries', {
        recipientId: params.recipientId,
        sentCount: totalSent,
        failureCount: totalFailed,
        deactivatedCount,
      });
    }

    return { sentCount: totalSent, failureCount: totalFailed, deactivatedCount };
  }
}

const noopPushProvider = new NoopPushProvider();
const fcmPushProvider = new FcmPushProvider();
let customPushProviderOverride: PushNotificationProvider | null = null;

export function setPushProviderOverride(provider: PushNotificationProvider | null): void {
  customPushProviderOverride = provider;
}

export function getActivePushProvider(): PushNotificationProvider {
  if (customPushProviderOverride) return customPushProviderOverride;
  return isFirebaseConfigured() ? fcmPushProvider : noopPushProvider;
}
