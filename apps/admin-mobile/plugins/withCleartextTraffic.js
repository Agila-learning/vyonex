const { AndroidConfig, withAndroidManifest, withGradleProperties } = require('@expo/config-plugins');

module.exports = function withAndroidBuildAndNetworkConfig(config) {
  let updated = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });

  updated = withGradleProperties(updated, (mod) => {
    mod.modResults = mod.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'android.kotlinVersion'),
    );
    mod.modResults.push({
      type: 'property',
      key: 'android.kotlinVersion',
      value: '1.9.24',
    });
    return mod;
  });

  return updated;
};
