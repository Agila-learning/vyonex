import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { userApi } from './api';
import {
  parseResetPasswordDeepLink,
  parseVerificationDeepLink,
  resolveUserNotificationRoute,
  type UserNotificationRouteTarget,
} from './notificationRouting';

export { parseResetPasswordDeepLink, parseVerificationDeepLink, resolveUserNotificationRoute };
export type { UserNotificationRouteTarget };

const PUSH_TOKEN_STORE_KEY = 'vyonex_user_registered_fcm_token';
const MAX_TRACKED_PUSH_IDS = 64;
const recentForegroundMessageIds: string[] = [];
let backgroundHandlerRegistered = false;
let cachedRegisteredToken: string | null = null;
let lastPushDiagnostic: {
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
let messagingFactoryOverride: MessagingFactoryOverride = null;

export function setUserFirebaseMessagingFactoryForTesting(factory: MessagingFactoryOverride): void {
  messagingFactoryOverride = factory;
  backgroundHandlerRegistered = false;
  recentForegroundMessageIds.length = 0;
}

function getFirebaseMessaging(): RnfbMessagingInstance | null {
  if (messagingFactoryOverride) {
    return messagingFactoryOverride();
  }
  if (Platform.OS === 'web') return null;
  try {
    // Lazy-loaded so Web bundles and Vitest unit environments never evaluate native Firebase bindings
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

async function persistRegisteredToken(token: string | null): Promise<void> {
  cachedRegisteredToken = token;
  if (Platform.OS === 'web') return;
  if (token) {
    await SecureStore.setItemAsync(PUSH_TOKEN_STORE_KEY, token).catch(() => {});
  } else {
    await SecureStore.deleteItemAsync(PUSH_TOKEN_STORE_KEY).catch(() => {});
  }
}

export async function getStoredUserPushToken(): Promise<string | null> {
  if (cachedRegisteredToken) return cachedRegisteredToken;
  if (Platform.OS === 'web') return null;
  const stored = await SecureStore.getItemAsync(PUSH_TOKEN_STORE_KEY).catch(() => null);
  cachedRegisteredToken = stored;
  return stored;
}

export function getUserPushDiagnostics() {
  return { ...lastPushDiagnostic };
}

export async function ensureUserNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('vyonex_default', {
    name: 'FIC VYONEX Notifications',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 250, 250],
    enableVibrate: true,
  }).catch(() => {});
}

export async function handleUserForegroundRemoteMessage(
  remoteMessage: FirebaseRemoteMessageLike,
): Promise<boolean> {
  // On iOS, RNFB forwards UNUserNotificationCenter willPresentNotification to expo-notifications.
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

  await ensureUserNotificationChannel();
  await Notifications.scheduleNotificationAsync({
    ...(dedupKey ? { identifier: dedupKey } : {}),
    content: {
      title: title ?? 'FIC VYONEX',
      body: body ?? '',
      data,
      sound: 'default',
    },
    trigger: { channelId: 'vyonex_default' },
  }).catch(() => {});

  return true;
}

export async function handleUserBackgroundRemoteMessage(
  remoteMessage: FirebaseRemoteMessageLike,
): Promise<boolean> {
  const { dedupKey, hasSystemNotification, title, body, data } = extractRemoteContent(remoteMessage);
  // Backend hybrid payloads include `notification`; OS displays those directly without local re-scheduling.
  if (hasSystemNotification || Platform.OS !== 'android' || (!title && !body)) {
    return false;
  }

  await ensureUserNotificationChannel();
  await Notifications.scheduleNotificationAsync({
    ...(dedupKey ? { identifier: dedupKey } : {}),
    content: {
      title: title ?? 'FIC VYONEX',
      body: body ?? '',
      data,
      sound: 'default',
    },
    trigger: { channelId: 'vyonex_default' },
  }).catch(() => {});

  return true;
}

export function registerUserBackgroundPushHandler(): boolean {
  if (Platform.OS === 'web' || backgroundHandlerRegistered) {
    return false;
  }
  const fbMessaging = getFirebaseMessaging();
  if (!fbMessaging?.setBackgroundMessageHandler) {
    return false;
  }
  fbMessaging.setBackgroundMessageHandler(async (remoteMessage) => {
    await handleUserBackgroundRemoteMessage(remoteMessage);
  });
  backgroundHandlerRegistered = true;
  return true;
}

export function subscribeUserForegroundPushMessages(): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }
  const fbMessaging = getFirebaseMessaging();
  if (!fbMessaging?.onMessage) {
    return () => {};
  }
  return fbMessaging.onMessage((remoteMessage) => {
    void handleUserForegroundRemoteMessage(remoteMessage);
  });
}

export function subscribeUserNotificationTaps(
  onRoute: (target: UserNotificationRouteTarget) => void,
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
    const target = resolveUserNotificationRoute(rawData);
    if (!target) return;
    onRoute(target);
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

export function subscribeUserPushTokenRefresh(
  onRefreshToken?: (token: string) => void,
): () => void {
  if (Platform.OS === 'web') return () => {};
  const fbMessaging = getFirebaseMessaging();
  const cleanups: Array<() => void> = [];

  const submitRefreshedToken = async (nextToken: string) => {
    const trimmed = nextToken.trim();
    if (!trimmed) return;
    try {
      await userApi.notifications.registerDevice({
        token: trimmed,
        platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
        appTarget: 'USER_MOBILE',
        provider: 'FCM',
        deviceName: Device.modelName ?? undefined,
      });
      await persistRegisteredToken(trimmed);
      lastPushDiagnostic = {
        ...lastPushDiagnostic,
        registered: true,
        lastError: undefined,
        lastAttemptAt: new Date().toISOString(),
      };
      onRefreshToken?.(trimmed);
    } catch (err) {
      lastPushDiagnostic = {
        ...lastPushDiagnostic,
        registered: false,
        lastError: err instanceof Error ? err.message : 'Unable to refresh FCM device token',
        lastAttemptAt: new Date().toISOString(),
      };
    }
  };

  if (fbMessaging) {
    cleanups.push(fbMessaging.onTokenRefresh((tok) => void submitRefreshedToken(tok)));
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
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

export async function registerUserPushDevice(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    lastPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: Platform.OS === 'web' ? 'web_unsupported' : 'emulator_or_non_device',
      registered: false,
      lastAttemptAt: new Date().toISOString(),
    };
    return null;
  }

  try {
    await ensureUserNotificationChannel();

    const existingPerm = await Notifications.getPermissionsAsync();
    let finalStatus = existingPerm.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    const fbMessaging = getFirebaseMessaging();
    if (!fbMessaging) {
      lastPushDiagnostic = {
        provider: 'FCM',
        permissionStatus: finalStatus,
        registered: false,
        lastError:
          'Native Firebase Messaging runtime is unavailable (requires EAS internal/development build with GoogleService configs)',
        lastAttemptAt: new Date().toISOString(),
      };
      return null;
    }

    if (Platform.OS === 'ios') {
      const authStatus = await fbMessaging.requestPermission();
      const iosAuthorized = authStatus === 1 || authStatus === 2; // AUTHORIZED or PROVISIONAL
      if (!iosAuthorized && finalStatus !== 'granted') {
        lastPushDiagnostic = {
          provider: 'FCM',
          permissionStatus: 'denied',
          registered: false,
          lastError: 'iOS push permission not granted on device',
          lastAttemptAt: new Date().toISOString(),
        };
        return null;
      }
      await fbMessaging.registerDeviceForRemoteMessages().catch(() => {});
    } else if (finalStatus !== 'granted') {
      lastPushDiagnostic = {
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
      lastPushDiagnostic = {
        provider: 'FCM',
        permissionStatus: finalStatus,
        registered: false,
        lastError: 'Firebase Messaging returned empty FCM token (check google-services.json / GoogleService-Info.plist)',
        lastAttemptAt: new Date().toISOString(),
      };
      return null;
    }

    await userApi.notifications.registerDevice({
      token: fcmToken,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
      deviceName: Device.modelName ?? undefined,
    });
    await persistRegisteredToken(fcmToken);
    lastPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: finalStatus,
      registered: true,
      lastAttemptAt: new Date().toISOString(),
    };
    return fcmToken;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to register native FCM device token';
    lastPushDiagnostic = {
      provider: 'FCM',
      permissionStatus: 'error',
      registered: false,
      lastError: msg,
      lastAttemptAt: new Date().toISOString(),
    };
    return null;
  }
}

export async function unregisterUserPushDevice(): Promise<string | null> {
  const tok = await getStoredUserPushToken();
  await persistRegisteredToken(null);
  if (tok) {
    await userApi.notifications.unregisterDevice(tok).catch(() => {});
  }
  const fbMessaging = getFirebaseMessaging();
  if (fbMessaging) {
    await fbMessaging.deleteToken().catch(() => {});
  }
  lastPushDiagnostic = {
    ...lastPushDiagnostic,
    registered: false,
    lastAttemptAt: new Date().toISOString(),
  };
  return tok;
}
