import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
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

let cachedAdminToken: string | null = null;

export function subscribeAdminNotificationTaps(
  onTargetRoute: (target: AdminNotificationTarget) => void,
): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  let active = true;
  let lastHandledResponseId: string | null = null;

  const handleResponse = (response: Notifications.NotificationResponse | null | undefined) => {
    if (!active || !response) return;
    const responseId = response.notification?.request?.identifier ?? null;
    if (responseId && lastHandledResponseId === responseId) {
      return;
    }
    const target = resolveAdminNotificationRoute(response.notification?.request?.content?.data);
    if (!target) return;
    if (responseId) {
      lastHandledResponseId = responseId;
    }
    onTargetRoute(target);
  };

  void Notifications.getLastNotificationResponseAsync()
    .then(handleResponse)
    .catch(() => {});

  const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
  return () => {
    active = false;
    sub.remove();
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

export async function registerAdminPushDevice(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return null;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('vyonex_default', {
        name: 'FIC VYONEX Admin Alerts',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    const existingPerm = await Notifications.getPermissionsAsync();
    let finalStatus = existingPerm.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    const deviceToken = await Notifications.getDevicePushTokenAsync();
    const rawToken = typeof deviceToken?.data === 'string' ? deviceToken.data : '';
    if (!rawToken) return null;

    await adminMobileApi.notifications.registerDevice({
      token: rawToken,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
      appTarget: 'ADMIN_MOBILE',
      provider: 'FCM',
      deviceName: Device.modelName ?? undefined,
    });
    cachedAdminToken = rawToken;
    return rawToken;
  } catch {
    return null;
  }
}

export async function unregisterAdminPushDevice(): Promise<void> {
  if (!cachedAdminToken) return;
  const tok = cachedAdminToken;
  cachedAdminToken = null;
  await adminMobileApi.notifications.unregisterDevice(tok).catch(() => {});
}
