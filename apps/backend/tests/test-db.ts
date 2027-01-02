import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { NoopEmailProvider } from '../src/common/email/brevoEmailProvider';
import { setEmailProviderOverride } from '../src/common/email/email.service';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { resetEnvCache } from '../src/config/env';
import { roleService } from '../src/modules/roles/role.service';

export function buildAtlasTestUri(baseUri: string): string {
  const url = new URL(baseUri);
  url.pathname = '/vyonex_test';
  return url.toString();
}

export async function setupAtlasTestEnvironment(): Promise<string> {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });

  const baseUri = process.env.MONGODB_TEST_URI || process.env.MONGODB_URI;
  if (!baseUri) {
    throw new Error(
      'MONGODB_URI must be set in apps/backend/.env to run integration tests against MongoDB Atlas',
    );
  }

  const testUri = buildAtlasTestUri(baseUri);
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = testUri;
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET || 'vyonex_test_access_secret_key_minimum_32_characters_long';
  process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET || 'vyonex_test_refresh_secret_key_minimum_32_characters_long';
  process.env.ACCESS_TOKEN_EXPIRY = '15m';
  process.env.REFRESH_TOKEN_EXPIRY = '7d';
  process.env.STORAGE_PROVIDER = 'local';
  process.env.LOCAL_STORAGE_DIR = path.resolve(process.cwd(), '.test-uploads');

  resetEnvCache();
  // Ensure synthetic integration tests never invoke Brevo or dispatch real outbound emails
  setEmailProviderOverride(new NoopEmailProvider());

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await connectDatabase(testUri);
      if (mongoose.connection.name !== 'vyonex_test') {
        await disconnectDatabase().catch(() => {});
        throw new Error(
          `Safety guard aborted integration test setup: connected to "${mongoose.connection.name}" instead of "vyonex_test"`,
        );
      }
      await roleService.ensureDefaultRolesAndPermissions();
      return testUri;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
  throw lastError;
}

export async function teardownAtlasTestEnvironment(): Promise<void> {
  setEmailProviderOverride(null);
  await disconnectDatabase();
}
