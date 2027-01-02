import fs from 'fs';
import path from 'path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const { resolveCleartextTrafficPolicy } = require('./plugins/withCleartextTraffic');

export default ({ config }: ConfigContext): ExpoConfig => {
  const activeEnvironment = String(
    process.env.EXPO_PUBLIC_APP_ENV ||
      process.env.EAS_BUILD_PROFILE ||
      config.extra?.environment ||
      'production',
  )
    .trim()
    .toLowerCase();

  const { allowCleartext } = resolveCleartextTrafficPolicy(
    { ...config, extra: { ...config.extra, environment: activeEnvironment } },
    { environment: activeEnvironment },
    process.env,
  );

  const localGoogleServices = path.resolve(__dirname, 'google-services.json');
  const envGoogleServices = process.env.GOOGLE_SERVICES_JSON;
  const resolvedGoogleServices =
    envGoogleServices && fs.existsSync(envGoogleServices)
      ? envGoogleServices
      : fs.existsSync(localGoogleServices)
        ? './google-services.json'
        : undefined;

  const localGoogleServicesPlist = path.resolve(__dirname, 'GoogleService-Info.plist');
  const envGoogleServicesPlist = process.env.GOOGLE_SERVICES_INFO_PLIST;
  const resolvedGoogleServicesPlist =
    envGoogleServicesPlist && fs.existsSync(envGoogleServicesPlist)
      ? envGoogleServicesPlist
      : fs.existsSync(localGoogleServicesPlist)
        ? './GoogleService-Info.plist'
        : undefined;

  const existingPermissions = Array.isArray(config.android?.permissions)
    ? config.android.permissions
    : [];
  const mergedPermissions = existingPermissions.includes('android.permission.POST_NOTIFICATIONS')
    ? existingPermissions
    : [...existingPermissions, 'android.permission.POST_NOTIFICATIONS'];

  const existingPlugins = Array.isArray(config.plugins)
    ? config.plugins.filter((entry) => {
        const name = Array.isArray(entry) ? entry[0] : entry;
        return name !== './plugins/withCleartextTraffic';
      })
    : [];

  existingPlugins.push([
    './plugins/withCleartextTraffic',
    { allowCleartextTraffic: allowCleartext, environment: activeEnvironment },
  ]);

  const hasPlugin = (pluginName: string) =>
    existingPlugins.some((entry) =>
      Array.isArray(entry) ? entry[0] === pluginName : entry === pluginName,
    );

  if (!hasPlugin('expo-build-properties')) {
    existingPlugins.push(['expo-build-properties', { ios: { useFrameworks: 'static' } }]);
  }
  if (!hasPlugin('@react-native-firebase/app')) {
    existingPlugins.push('@react-native-firebase/app');
  }
  if (!hasPlugin('@react-native-firebase/messaging')) {
    existingPlugins.push('@react-native-firebase/messaging');
  }

  return {
    ...config,
    name: config.name ?? 'FIC VYONEX',
    slug: config.slug ?? 'vyonex-user',
    runtimeVersion: config.runtimeVersion ?? { policy: 'fingerprint' },
    notification: {
      icon: './assets/notification-icon.png',
      color: '#356DF3',
      ...config.notification,
    },
    android: {
      ...config.android,
      permissions: mergedPermissions,
      ...(resolvedGoogleServices ? { googleServicesFile: resolvedGoogleServices } : {}),
    },
    ios: {
      ...config.ios,
      ...(resolvedGoogleServicesPlist ? { googleServicesFile: resolvedGoogleServicesPlist } : {}),
    },
    extra: {
      ...config.extra,
      environment: activeEnvironment,
    },
    plugins: existingPlugins,
  };
};
