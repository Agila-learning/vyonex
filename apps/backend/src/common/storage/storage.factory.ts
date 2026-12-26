import { getEnv } from '../../config/env';
import { CloudinaryStorageAdapter } from './cloudinary.storage';
import { LocalStorageAdapter } from './local.storage';
import { S3StorageAdapter } from './s3.storage';
import { IStorageAdapter, StorageProviderType } from './storage.types';

const localAdapter = new LocalStorageAdapter();
const s3Adapter = new S3StorageAdapter();
const cloudinaryAdapter = new CloudinaryStorageAdapter();

export function getStorageAdapterForProvider(provider: StorageProviderType): IStorageAdapter {
  if (provider === 'cloudinary') return cloudinaryAdapter;
  if (provider === 's3') return s3Adapter;
  return localAdapter;
}

export function getStorageAdapter(): IStorageAdapter {
  const env = getEnv();
  return getStorageAdapterForProvider(env.STORAGE_PROVIDER);
}

export function getLocalStorageAdapter(): LocalStorageAdapter {
  return localAdapter;
}

export function getCloudinaryStorageAdapter(): CloudinaryStorageAdapter {
  return cloudinaryAdapter;
}
