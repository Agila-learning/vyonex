import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { adminMobileApi } from './api';
import {
  type AdminModerationSubScreen,
  type AdminMoreSubScreen,
  type AdminNotificationTarget,
  type AdminPrimaryTabRoute,
  resolveAdminNotificationRoute,
} from './notificationRouting';

export { resolveAdminNotificationRoute };
export type {
  AdminModerationSubScreen,
  AdminMoreSubScreen,
  AdminNotificationTarget,
  AdminPrimaryTabRoute,
};

const ADMIN_PUSH_TOKEN_STORE_KEY = 'vyonex_admin_registered_fcm_token';
const MAX_TRACKED_PUSH_IDS = 64;
const recentForegroundMessageIds: string[] = [];
let backgroundHandlerRegistered = false;
let cachedAdminToken: string | null = null;
let lastAdminPushDiagnostic: {
  provider: 'FCM';
  permissionStatus?: string;
  registered: boolean;
  lastError?: string;
  lastAttemptAt?: string;
} = { provider: 'FCM', registered: false };

export interface FirebaseRemoteMessageLike {
  messageId?: string;
  notification?: {
    title?: string;
    body?: string;
  };
  data?: Record<string, unknown>;
}

export interface RnfbMessagingInstance {
  requestPermission: () => Promise<number>;
  registerDeviceForRemoteMessages: () => Promise<void>;
  getToken: () => Promise<string>;
  deleteToken: () => Promise<void>;
  onTokenRefresh: (cb: (token: string) => void) => () => void;
  onMessage?: (cb: (message: FirebaseRemoteMessageLike) => void | Promise<void>) => () => void;
  onNotificationOpenedApp?: (cb: (message: FirebaseRemoteMessageLike) => void) => () => void;
  getInitialNotification?: () => Promise<FirebaseRemoteMessageLike | null>;
  setBackgroundMessageHandler?: (
    handler: (message: FirebaseRemoteMessageLike) => Promise<void>,
  ) => void;
}

type MessagingFactoryOverride = (() => RnfbMessagingInstance | null) | null;
let adminMessagingFactoryOverride: MessagingFactoryOverride = null;

export function setAdminFirebaseMessagingFactoryForTesting(factory: MessagingFactoryOverride): void {
  adminMessagingFactoryOverride = factory;
  backgroundHandlerRegistered = false;
  recentForegroundMessageIds.length = 0;
}

function getFirebaseMessaging(): RnfbMessagingInstance | null {
  if (adminMessagingFactoryOverride) {
    return adminMessagingFactoryOverride();
  }
  if (Platform.OS === 'web') return null;
  try {
    const mod = require('@react-native-firebase/messaging');
    const factory = mod?.default ?? mod;
    return typeof factory === 'function' ? (factory() as RnfbMessagingInstance) : null;
  } catch {
    return null;
  }
}

function trackBoundedKey(bucket: string[], key: string): boolean {
  if (bucket.includes(key)) {
    return false;
  }
  bucket.push(key);
  if (bucket.length > MAX_TRACKED_PUSH_IDS) {
    bucket.shift();
  }
  return true;
}

function extractRemoteContent(remoteMessage: FirebaseRemoteMessageLike): {
  dedupKey: string | null;
  hasSystemNotification: boolean;
  title?: string;
  body?: string;
  data: Record<string, unknown>;
} {
  const data = remoteMessage.data && typeof remoteMessage.data === 'object' ? remoteMessage.data : {};
  const notifTitle = remoteMessage.notification?.title;
  const notifBody = remoteMessage.notification?.body;
  const dataTitle = typeof data.title === 'string' ? data.title : undefined;
  const dataBody =
    typeof data.body === 'string'
      ? data.body
      : typeof data.message === 'string'
        ? data.message
        : undefined;
  const dedupKey =
    (typeof data.notificationId === 'string' && data.notificationId.trim()) ||
    remoteMessage.messageId?.trim() ||
    null;

  return {
    dedupKey,
    hasSystemNotification: Boolean(notifTitle || notifBody),
    title: notifTitle ?? dataTitle,
    body: notifBody ?? dataBody,
    data,
  };
}

function extractTapDedupKey(
  data: unknown,
  messageId?: string | null,
  fallbackId?: string | null,
): string | null {
  if (data && typeof data === 'object') {
    const rec = data as Record<string, unknown>;
    if (typeof rec.notificationId === 'string' && rec.notificationId.trim()) {
      return `notif:${rec.notificationId.trim()}`;
    }
  }
  if (typeof messageId === 'string' && messageId.trim()) {
    return `msg:${messageId.trim()}`;
  }
  if (typeof fallbackId === 'string' && fallbackId.trim()) {
    return `resp:${fallbackId.trim()}`;
  }
  return null;
}

async function persistAdminToken(token: string | null): Promise<void> {
  cachedAdminToken = token;
  if (Platform.OS === 'web') return;
  if (token) {
    await SecureStore.setItemAsync(ADMIN_PUSH_TOKEN_STORE_KEY, token).catch(() => {});
  } else {
    await SecureStore.deleteItemAsync(ADMIN_PUSH_TOKEN_STORE_KEY).catch(() => {});
  }
}

export async function getStoredAdminPushToken(): Promise<string | null> {
  if (cachedAdminToken) return cachedAdminToken;
  if (Platform.OS === 'web') return null;
  const stored = await SecureStore.getItemAsync(ADMIN_PUSH_TOKEN_STORE_KEY).catch(() => null);
  cachedAdminToken = stored;
  return stored;
}

export function getAdminPushDiagnostics() {
  return { ...lastAdminPushDiagnostic };
}

export async function ensureAdminNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('vyonex_default', {
    name: 'FIC VYONEX Admin Alerts',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 250, 250],
    enableVibrate: true,
  }).catch(() => {});
}

export async function handleAdminForegroundRemoteMessage(
  remoteMessage: FirebaseRemoteMessageLike,
): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  const { dedupKey, title, body, data } = extractRemoteContent(remoteMessage);
  if (!title && !body) {
    return false;
  }
  if (dedupKey && !trackBoundedKey(recentForegroundMessageIds, dedupKey)) {
    return false;
  }

  await ensureAdminNotificationChannel();
  await Notifications.scheduleNotificationAsync({
    ...(dedupKey ? { identifier: dedupKey } : {}),
    content: {
      title: title ?? 'FIC VYONEX Admin',
      body: body ?? '',
      data,
      sound: 'default',
    },
    trigger: { channelId: 'vyonex_default' },
  }).catch(() => {});

  return true;
}

export async function handleAdminBackgroundRemoteMessage(
  remoteMessage: FirebaseRemoteMessageLike,
): Promise<boolean> {
  const { dedupKey, hasSystemNotification, title, body, data } = extractRemoteContent(remoteMessage);
  if (hasSystemNotification || Platform.OS !== 'android' || (!title && !body)) {
    return false;
  }

  await ensureAdminNotificationChannel();
  await Notifications.scheduleNotificationAsync({
    ...(dedupKey ? { identifier: dedupKey } : {}),
    content: {
      title: title ?? 'FIC VYONEX Admin',
      body: body ?? '',
      data,
      sound: 'default',
    },
    trigger: { channelId: 'vyonex_default' },
  }).catch(() => {});

  return true;
}

export function registerAdminBackgroundPushHandler(): boolean {
  if (Platform.OS === 'web' || backgroundHandlerRegistered) {
    return false;
  }
  const fbMessaging = getFirebaseMessaging();
  if (!fbMessaging?.setBackgroundMessageHandler) {
    return false;
  }
  fbMessaging.setBackgroundMessageHandler(async (remoteMessage) => {
    await handleAdminBackgroundRemoteMessage(remoteMessage);
  });
  backgroundHandlerRegistered = true;
  return true;
}

export function subscribeAdminForegroundPushMessages(): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }
  const fbMessaging = getFirebaseMessaging();
  if (!fbMessaging?.onMessage) {
    return () => {};
  }
  return fbMessaging.onMessage((remoteMessage) => {
    void handleAdminForegroundRemoteMessage(remoteMessage);
  });
}

export function subscribeAdminNotificationTaps(
  onTargetRoute: (target: AdminNotificationTarget) => void,
): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  let active = true;
  const recentTapKeys: string[] = [];

  const dispatchRoute = (rawData: unknown, messageId?: string | null, fallbackId?: string | null) => {
    if (!active) return;
    const dedupKey = extractTapDedupKey(rawData, messageId, fallbackId);
    if (dedupKey && !trackBoundedKey(recentTapKeys, dedupKey)) {
      return;
    }
    const target = resolveAdminNotificationRoute(rawData);
    if (!target) return;
    onTargetRoute(target);
  };

  const handleExpoResponse = (response: Notifications.NotificationResponse | null | undefined) => {
    if (!response) return;
    dispatchRoute(
      response.notification?.request?.content?.data,
      null,
      response.notification?.request?.identifier ?? null,
    );
  };

  void Notifications.getLastNotificationResponseAsync()
    .then(handleExpoResponse)
    .catch(() => {});

  const expoSub = Notifications.addNotificationResponseReceivedListener(handleExpoResponse);
  const cleanups: Array<() => void> = [() => expoSub.remove()];

  const fbMessaging = getFirebaseMessaging();
  if (fbMessaging?.getInitialNotification) {
    void fbMessaging
      .getInitialNotification()
      .then((initialMessage) => {
        if (!initialMessage) return;
        dispatchRoute(initialMessage.data, initialMessage.messageId);
      })
      .catch(() => {});
  }
  if (fbMessaging?.onNotificationOpenedApp) {
    cleanups.push(
      fbMessaging.onNotificationOpenedApp((openedMessage) => {
        dispatchRoute(openedMessage.data, openedMessage.messageId);
      }),
    );
  }

  return () => {
    active = false;
    cleanups.forEach((fn) => fn());
  };
}

export function subscribeAdminPushTokenRefresh(
  onRefreshToken?: (token: string) => void,
): () => void {
  if (Platform.OS === 'web') return () => {};
  const fbMessaging = getFirebaseMessaging();
  if (!fbMessaging) return () => {};

  const unsub = fbMessaging.onTokenRefresh((nextToken) => {
    const trimmed = nextToken.trim();
    if (!trimmed) return;
    void adminMobileApi.notifications
      .registerDevice({
        token: trimmed,
        platform: 'ANDROID',
        appTarget: 'ADMIN_MOBILE',
        provider: 'FCM',
        deviceName: Device.modelName ?? undefined,
      })
      .then(async () => {
        await persistAdminToken(trimmed);
        lastAdminPushDiagnostic = {
          ...lastAdminPushDiagnostic,
          registered: true,
          lastError: undefined,
          lastAttemptAt: new Date().toISOString(),
        };
        onRefreshToken?.(trimmed);
      })
      .catch((err) => {
        lastAdminPushDiagnostic = {
          ...lastAdminPushDiagnostic,
          registered: false,
          lastError: err instanceof Error ? err.message : 'Unable to refresh Admin FCM token',
          lastAttemptAt: new Date().toISOString(),
        };
      });
  });

  return unsub;
}

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function registerAdminPushDevice(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    lastAdminPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: Platform.OS === 'web' ? 'web_unsupported' : 'emulator_or_non_device',
      registered: false,
      lastAttemptAt: new Date().toISOString(),
    };
    return null;
  }

  try {
    await ensureAdminNotificationChannel();

    const existingPerm = await Notifications.getPermissionsAsync();
    let finalStatus = existingPerm.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    const fbMessaging = getFirebaseMessaging();
    if (!fbMessaging) {
      lastAdminPushDiagnostic = {
        provider: 'FCM',
        permissionStatus: finalStatus,
        registered: false,
        lastError:
          'Native Firebase Messaging runtime is unavailable (requires EAS internal/development build with google-services.json)',
        lastAttemptAt: new Date().toISOString(),
      };
      return null;
    }

    if (finalStatus !== 'granted') {
      lastAdminPushDiagnostic = {
        provider: 'FCM',
        permissionStatus: finalStatus,
        registered: false,
        lastError: 'Android notification permission not granted on device',
        lastAttemptAt: new Date().toISOString(),
      };
      return null;
    }

    const fcmToken = (await fbMessaging.getToken())?.trim() ?? '';
    if (!fcmToken) {
      lastAdminPushDiagnostic = {
        provider: 'FCM',
        permissionStatus: finalStatus,
        registered: false,
        lastError: 'Firebase Messaging returned empty FCM token (check google-services.json)',
        lastAttemptAt: new Date().toISOString(),
      };
      return null;
    }

    await adminMobileApi.notifications.registerDevice({
      token: fcmToken,
      platform: 'ANDROID',
      appTarget: 'ADMIN_MOBILE',
      provider: 'FCM',
      deviceName: Device.modelName ?? undefined,
    });
    await persistAdminToken(fcmToken);
    lastAdminPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: finalStatus,
      registered: true,
      lastAttemptAt: new Date().toISOString(),
    };
    return fcmToken;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to register native Admin FCM token';
    lastAdminPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: 'error',
      registered: false,
      lastError: msg,
      lastAttemptAt: new Date().toISOString(),
    };
    return null;
  }
}

export async function unregisterAdminPushDevice(): Promise<string | null> {
  const tok = await getStoredAdminPushToken();
  await persistAdminToken(null);
  if (tok) {
    await adminMobileApi.notifications.unregisterDevice(tok).catch(() => {});
  }
  const fbMessaging = getFirebaseMessaging();
  if (fbMessaging) {
    await fbMessaging.deleteToken().catch(() => {});
  }
  lastAdminPushDiagnostic = {
    ...lastAdminPushDiagnostic,
    registered: false,
    lastAttemptAt: new Date().toISOString(),
  };
  return tok;
}
