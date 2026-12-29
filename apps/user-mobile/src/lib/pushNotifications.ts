import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { userApi } from './api';
import {
  parseVerificationDeepLink,
  resolveUserNotificationRoute,
  type UserNotificationRouteTarget,
} from './notificationRouting';

export { parseVerificationDeepLink, resolveUserNotificationRoute };
export type { UserNotificationRouteTarget };

let cachedRegisteredToken: string | null = null;

export function subscribeUserNotificationTaps(
  onRoute: (target: UserNotificationRouteTarget) => void,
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
    const target = resolveUserNotificationRoute(response.notification?.request?.content?.data);
    if (!target) return;
    if (responseId) {
      lastHandledResponseId = responseId;
    }
    onRoute(target);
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

export async function registerUserPushDevice(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return null;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('vyonex_default', {
        name: 'FIC VYONEX Notifications',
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

    await userApi.notifications.registerDevice({
      token: rawToken,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
      appTarget: 'USER_MOBILE',
      provider: 'FCM',
      deviceName: Device.modelName ?? undefined,
    });
    cachedRegisteredToken = rawToken;
    return rawToken;
  } catch {
    return null;
  }
}

export async function unregisterUserPushDevice(): Promise<void> {
  if (!cachedRegisteredToken) return;
  const tok = cachedRegisteredToken;
  cachedRegisteredToken = null;
  await userApi.notifications.unregisterDevice(tok).catch(() => {});
}
