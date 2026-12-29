import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as envConfig from '../src/config/env';
import * as databaseConfig from '../src/config/database';
import { VideoTranslationModel as AuthoritativeVideoTranslationModel } from '../src/modules/videoTranslations/models/transcriptsAndTranslations.model';
import { VideoTranslationModel as LegacyPathVideoTranslationModel } from '../src/modules/videos/videoTranslation.model';
import { loadAllRegisteredModels, verifyIndexes } from '../src/scripts/verifyIndexes';

describe('VYONEX Mongoose Model Initialization & Index Registration Regression Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads all backend models via loadAllRegisteredModels() without OverwriteModelError and registers 116 unique models', async () => {
    const modelNames = await loadAllRegisteredModels();

    expect(modelNames.length).toBe(116);
    expect(new Set(modelNames).size).toBe(116);
    expect(modelNames).toContain('VideoTranslation');
    expect(modelNames).toContain('VideoTranscript');
    expect(modelNames).toContain('VideoTranslationSegment');
    expect(modelNames).toContain('UserVideoHistory');
    expect(modelNames).toContain('RoleVerification');

    // Repeated call remains idempotent
    const secondLoad = await loadAllRegisteredModels();
    expect(secondLoad.length).toBe(116);
  });

  it('reuses the authoritative Phase 6B VideoTranslation schema cleanly across legacy and Phase 6B import paths', async () => {
    expect(LegacyPathVideoTranslationModel).toBe(AuthoritativeVideoTranslationModel);
    expect(AuthoritativeVideoTranslationModel.collection.collectionName).toBe('videoTranslations');
    expect(AuthoritativeVideoTranslationModel.schema.path('targetLanguageCode')).toBeDefined();
    expect(AuthoritativeVideoTranslationModel.schema.path('language')).toBeUndefined();

    // Verify idempotent re-evaluation if module cache resets
    vi.resetModules();
    const reloadedAuth = await import(
      '../src/modules/videoTranslations/models/transcriptsAndTranslations.model'
    );
    const reloadedLegacy = await import('../src/modules/videos/videoTranslation.model');
    expect(reloadedLegacy.VideoTranslationModel).toBe(reloadedAuth.VideoTranslationModel);
    expect(reloadedAuth.VideoTranslationModel).toBe(mongoose.model('VideoTranslation'));
  });

  it('blocks verifyIndexes from running against vyonex_test in staging before connecting', async () => {
    vi.spyOn(envConfig, 'getEnv').mockReturnValue({
      NODE_ENV: 'staging',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/vyonex_test',
    } as ReturnType<typeof envConfig.getEnv>);
    const connectSpy = vi.spyOn(databaseConfig, 'connectDatabase');

    await expect(verifyIndexes()).rejects.toThrow(/Refusing index verification against vyonex_test/i);
    expect(connectSpy).not.toHaveBeenCalled();
  });
});
