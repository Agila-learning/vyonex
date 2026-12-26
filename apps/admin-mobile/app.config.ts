import fs from 'fs';
import path from 'path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const localGoogleServices = path.resolve(__dirname, 'google-services.json');
  const envGoogleServices = process.env.GOOGLE_SERVICES_JSON;
  const resolvedGoogleServices =
    envGoogleServices && fs.existsSync(envGoogleServices)
      ? envGoogleServices
      : fs.existsSync(localGoogleServices)
        ? './google-services.json'
        : undefined;

  return {
    ...config,
    name: config.name ?? 'VYONEX Admin',
    slug: config.slug ?? 'vyonex-admin',
    android: {
      ...config.android,
      ...(resolvedGoogleServices ? { googleServicesFile: resolvedGoogleServices } : {}),
    },
  };
};
