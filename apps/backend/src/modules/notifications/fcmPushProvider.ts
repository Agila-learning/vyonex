import { App as FirebaseApp, cert, getApps, initializeApp } from 'firebase-admin/app';
import { BatchResponse, getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import {
  getEnv,
  normalizeFirebasePrivateKey,
  validateFirebaseCredentials,
} from '../../config/env';
import { logger } from '../../config/logger';
import { DevicePushTokenModel } from './devicePushToken.model';

export { normalizeFirebasePrivateKey };

export const FCM_MULTICAST_MAX_BATCH = 500;

export interface PushDispatchPayload {
  recipientId: string;
  title: string;
  message: string;
  data?: Record<string, string>;
}

export interface PushDispatchOutcome {
  sentCount: number;
  failureCount: number;
  deactivatedCount: number;
  targetedCount: number;
  errorCodes: string[];
}

export interface PushNotificationProvider {
  readonly providerName: 'fcm' | 'noop';
  sendPush(params: PushDispatchPayload): Promise<PushDispatchOutcome>;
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

export function chunkArray<T>(items: T[], size = FCM_MULTICAST_MAX_BATCH): T[][] {
  const safeSize = Math.max(1, size);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

export function isIncompatibleFcmToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return true;
  if (/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(trimmed)) return true;
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) return true;
  return false;
}

export function buildFcmMulticastPayload(
  tokens: string[],
  params: Pick<PushDispatchPayload, 'title' | 'message'>,
  sanitizedData: Record<string, string>,
): MulticastMessage {
  const safeTitle = params.title.slice(0, 120);
  const safeBody = params.message.slice(0, 240);
  return {
    tokens,
    notification: {
      title: safeTitle,
      body: safeBody,
    },
    data: sanitizedData,
    android: {
      priority: 'high',
      notification: {
        channelId: 'vyonex_default',
        sound: 'default',
      },
    },
    apns: {
      headers: {
        'apns-priority': '10',
        'apns-push-type': 'alert',
      },
      payload: {
        aps: {
          alert: {
            title: safeTitle,
            body: safeBody,
          },
          sound: 'default',
          badge: 1,
        },
      },
    },
  };
}

export function isFirebaseConfigured(): boolean {
  const env = getEnv();
  return validateFirebaseCredentials({
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKey: env.FIREBASE_PRIVATE_KEY,
  }).valid;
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

  async sendPush(): Promise<PushDispatchOutcome> {
    return {
      sentCount: 0,
      failureCount: 0,
      deactivatedCount: 0,
      targetedCount: 0,
      errorCodes: [],
    };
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

  async sendPush(params: PushDispatchPayload): Promise<PushDispatchOutcome> {
    const activeDevices = await DevicePushTokenModel.find({
      userId: params.recipientId,
      isActive: true,
      provider: 'FCM',
    })
      .select('_id token')
      .lean();

    if (activeDevices.length === 0) {
      return {
        sentCount: 0,
        failureCount: 0,
        deactivatedCount: 0,
        targetedCount: 0,
        errorCodes: [],
      };
    }

    const compatibleTokens: string[] = [];
    const incompatibleTokens: string[] = [];
    for (const d of activeDevices) {
      if (isIncompatibleFcmToken(d.token)) {
        incompatibleTokens.push(d.token);
      } else {
        compatibleTokens.push(d.token);
      }
    }

    let totalSent = 0;
    let totalFailed = incompatibleTokens.length;
    let deactivatedCount = 0;
    const errorCodeSet = new Set<string>();

    if (incompatibleTokens.length > 0) {
      deactivatedCount += incompatibleTokens.length;
      errorCodeSet.add('INCOMPATIBLE_TOKEN_FORMAT');
      await DevicePushTokenModel.updateMany(
        { token: { $in: incompatibleTokens } },
        {
          $set: { isActive: false, lastErrorCode: 'INCOMPATIBLE_TOKEN_FORMAT' },
          $inc: { failureCount: 1 },
        },
      ).catch(() => {});
    }

    if (compatibleTokens.length === 0) {
      return {
        sentCount: 0,
        failureCount: totalFailed,
        deactivatedCount,
        targetedCount: activeDevices.length,
        errorCodes: Array.from(errorCodeSet),
      };
    }

    const sanitizedData: Record<string, string> = {};
    if (params.data) {
      for (const [k, v] of Object.entries(params.data)) {
        if (typeof v === 'string' && v.length <= 500) {
          sanitizedData[k] = v;
        }
      }
    }

    const chunks = chunkArray(compatibleTokens, FCM_MULTICAST_MAX_BATCH);
    for (const chunk of chunks) {
      let pendingTokens = chunk;
      for (let attempt = 1; attempt <= 2 && pendingTokens.length > 0; attempt++) {
        const response = await this.sendMulticast(
          buildFcmMulticastPayload(pendingTokens, params, sanitizedData),
        );

        const retryTokens: string[] = [];
        const succeededTokens: string[] = [];
        const permInvalidByCode = new Map<string, string[]>();
        const failedByCode = new Map<string, string[]>();

        for (let i = 0; i < response.responses.length; i++) {
          const res = response.responses[i];
          const token = pendingTokens[i];
          if (!token) continue;

          if (res.success) {
            totalSent += 1;
            succeededTokens.push(token);
            continue;
          }

          const errCode = res.error?.code ?? 'messaging/unknown-error';
          errorCodeSet.add(errCode);
          if (PERMANENT_INVALID_TOKEN_CODES.has(errCode)) {
            deactivatedCount += 1;
            totalFailed += 1;
            const list = permInvalidByCode.get(errCode) ?? [];
            list.push(token);
            permInvalidByCode.set(errCode, list);
          } else if (TRANSIENT_FCM_ERROR_CODES.has(errCode) && attempt < 2) {
            retryTokens.push(token);
          } else {
            totalFailed += 1;
            const list = failedByCode.get(errCode) ?? [];
            list.push(token);
            failedByCode.set(errCode, list);
          }
        }

        if (succeededTokens.length > 0) {
          await DevicePushTokenModel.updateMany(
            { token: { $in: succeededTokens } },
            { $set: { lastSeenAt: new Date(), failureCount: 0 }, $unset: { lastErrorCode: 1 } },
          ).catch(() => {});
        }
        for (const [errCode, tokensForCode] of permInvalidByCode.entries()) {
          await DevicePushTokenModel.updateMany(
            { token: { $in: tokensForCode } },
            {
              $set: { isActive: false, lastErrorCode: errCode },
              $inc: { failureCount: 1 },
            },
          ).catch(() => {});
        }
        for (const [errCode, tokensForCode] of failedByCode.entries()) {
          await DevicePushTokenModel.updateMany(
            { token: { $in: tokensForCode } },
            {
              $set: { lastErrorCode: errCode },
              $inc: { failureCount: 1 },
            },
          ).catch(() => {});
        }

        pendingTokens = retryTokens;
        if (pendingTokens.length > 0) {
          await new Promise((r) => setTimeout(r, 150));
        }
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

    return {
      sentCount: totalSent,
      failureCount: totalFailed,
      deactivatedCount,
      targetedCount: activeDevices.length,
      errorCodes: Array.from(errorCodeSet),
    };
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
