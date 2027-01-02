const { AndroidConfig, withBaseMod, withGradleProperties } = require('@expo/config-plugins');

const NON_DEV_PROFILES = new Set(['staging', 'preview', 'production']);

/**
 * Resolves whether Android cleartext HTTP traffic is permitted for the active build profile.
 * Fails closed (`false`) for staging, preview, production, and unspecified environments.
 */
function resolveCleartextTrafficPolicy(config = {}, props = {}, env = process.env) {
  const rawProfile =
    props.environment ??
    env.EXPO_PUBLIC_APP_ENV ??
    env.EAS_BUILD_PROFILE ??
    (config.extra && config.extra.environment) ??
    'production';
  const profile = String(rawProfile).trim().toLowerCase() || 'production';

  const apiUrls = [env.EXPO_PUBLIC_API_BASE_URL, env.EXPO_PUBLIC_API_URL, env.EXPO_PUBLIC_SOCKET_URL]
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim());

  const isDevelopment = profile === 'development';

  if (!isDevelopment) {
    for (const url of apiUrls) {
      if (/^http:\/\//i.test(url)) {
        throw new Error(
          `Cleartext HTTP endpoint is forbidden in ${profile} profile; configure https://`,
        );
      }
    }
  }

  if (NON_DEV_PROFILES.has(profile)) {
    return { profile, allowCleartext: false };
  }

  const allowCleartext =
    typeof props.allowCleartextTraffic === 'boolean'
      ? props.allowCleartextTraffic && isDevelopment
      : isDevelopment;

  return { profile, allowCleartext };
}

function withAndroidBuildAndNetworkConfig(config, props = {}) {
  const { allowCleartext } = resolveCleartextTrafficPolicy(config, props, process.env);

  let updated = withBaseMod(config, {
    platform: 'android',
    mod: 'manifest',
    isProvider: false,
    async action(rawMod) {
      const mod =
        rawMod.modRequest && typeof rawMod.modRequest.nextMod === 'function'
          ? await rawMod.modRequest.nextMod(rawMod)
          : rawMod;
      mod.modResults.manifest.$ = mod.modResults.manifest.$ || {};
      if (!mod.modResults.manifest.$['xmlns:tools']) {
        mod.modResults.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
      }
      const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
      application.$['android:usesCleartextTraffic'] = allowCleartext ? 'true' : 'false';

      const metaList = Array.isArray(application['meta-data']) ? application['meta-data'] : [];
      for (const meta of metaList) {
        const name = meta && meta.$ && meta.$['android:name'];
        if (name === 'com.google.firebase.messaging.default_notification_channel_id') {
          meta.$['tools:replace'] = 'android:value';
        } else if (name === 'com.google.firebase.messaging.default_notification_color') {
          meta.$['tools:replace'] = 'android:resource';
        }
      }
      return mod;
    },
  });

  updated = withGradleProperties(updated, (mod) => {
    mod.modResults = mod.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'android.kotlinVersion'),
    );
    mod.modResults.push({
      type: 'property',
      key: 'android.kotlinVersion',
      value: '1.9.25',
    });
    return mod;
  });

  return updated;
}

withAndroidBuildAndNetworkConfig.resolveCleartextTrafficPolicy = resolveCleartextTrafficPolicy;

module.exports = withAndroidBuildAndNetworkConfig;
