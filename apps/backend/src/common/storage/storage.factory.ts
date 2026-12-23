import { getEnv } from '../../config/env';
import { LocalStorageAdapter } from './local.storage';
import { S3StorageAdapter } from './s3.storage';
import { IStorageAdapter } from './storage.types';

const localAdapter = new LocalStorageAdapter();
const s3Adapter = new S3StorageAdapter();

export function getStorageAdapter(): IStorageAdapter {
  const env = getEnv();
  return env.STORAGE_PROVIDER === 's3' ? s3Adapter : localAdapter;
}

export function getLocalStorageAdapter(): LocalStorageAdapter {
  return localAdapter;
}
