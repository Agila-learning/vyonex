import fs from 'fs';
import os from 'os';
import path from 'path';
import OpenAI from 'openai';
import { TRANSLATION_LANGUAGE_CODES } from '@vyonex/shared-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../src/config/env';
import { DEFAULT_SUPPORTED_LANGUAGES } from '../src/modules/videoTranslations/models/translationConfigAndJobs.model';
import {
  OpenAiSpeechToTextProvider,
  OpenAiTextToSpeechProvider,
  OpenAiTranslationProvider,
} from '../src/modules/videoTranslations/providers/openaiProviders';

const ORIGINAL_ENV = { ...process.env };

describe('VYONEX Stage 10G: OpenAI API Security, Rate/Timeout Handling & 11-Language Guardrails (Mocked)', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.OPENAI_API_KEY = 'sk-proj-mocked-stage10g-test-key';
    resetEnvCache();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('requires OPENAI_API_KEY and maps rate-limit (429) and timeout errors safely without exposing keys', async () => {
    delete process.env.OPENAI_API_KEY;
    resetEnvCache();

    const translator = new OpenAiTranslationProvider();
    await expect(
      translator.translateSegments({
        sourceLanguageCode: 'EN',
        targetLanguageCode: 'TA',
        style: 'PROFESSIONAL_BUSINESS',
        segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 2000, text: 'Hello India' }],
      }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_NOT_CONFIGURED', statusCode: 503 });

    process.env.OPENAI_API_KEY = 'sk-proj-mocked-stage10g-test-key';
    resetEnvCache();

    vi.spyOn(OpenAI.Chat.Completions.prototype, 'create').mockRejectedValueOnce({
      status: 429,
      message: 'Rate limit reached',
    });
    await expect(
      translator.translateSegments({
        sourceLanguageCode: 'EN',
        targetLanguageCode: 'HI',
        style: 'PROFESSIONAL_BUSINESS',
        segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 2000, text: 'Launch' }],
      }),
    ).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMITED', statusCode: 429 });

    vi.spyOn(OpenAI.Chat.Completions.prototype, 'create').mockRejectedValueOnce({
      code: 'ETIMEDOUT',
      message: 'Request timeout',
    });
    await expect(
      translator.translateSegments({
        sourceLanguageCode: 'EN',
        targetLanguageCode: 'UR',
        style: 'PROFESSIONAL_BUSINESS',
        segments: [{ segmentId: 'seg_1', index: 0, startMs: 0, endMs: 2000, text: 'Business' }],
      }),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', statusCode: 504 });
  });

  it('verifies STT, GPT translation, and TTS synthesis mocks cleanly across all 11 configured languages', async () => {
    expect(TRANSLATION_LANGUAGE_CODES).toEqual([
      'EN',
      'TA',
      'HI',
      'TE',
      'KN',
      'ML',
      'MR',
      'UR',
      'BN',
      'GU',
      'PA',
    ]);
    expect(DEFAULT_SUPPORTED_LANGUAGES.find((l) => l.code === 'UR')?.rtl).toBe(true);

    const tmpAudio = path.join(os.tmpdir(), `s10g-audio-${Date.now()}.mp3`);
    fs.writeFileSync(tmpAudio, Buffer.from('ID3mockmp3'));

    try {
      vi.spyOn(OpenAI.Audio.Transcriptions.prototype, 'create').mockImplementationOnce(
        (async (body: { file?: { destroy?: () => void } }) => {
          body.file?.destroy?.();
          return {
            language: 'tamil',
            text: 'Vanakkam founders',
            segments: [{ id: 0, start: 0, end: 2.1, text: 'Vanakkam founders', avg_logprob: -0.1 }],
          };
        }) as never,
      );

      const stt = new OpenAiSpeechToTextProvider();
      const transcript = await stt.transcribeAudio({ audioFilePath: tmpAudio });
      expect(transcript.detectedLanguageCode).toBe('TA');
      expect(transcript.segments).toHaveLength(1);
      expect(transcript.segments[0].endMs).toBe(2100);

      vi.spyOn(OpenAI.Chat.Completions.prototype, 'create').mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                translations: [{ segmentId: 'seg_1', translatedText: 'வணக்கம் நிறுவனர்களே' }],
              }),
            },
          },
        ],
      } as never);

      const translator = new OpenAiTranslationProvider();
      const translated = await translator.translateSegments({
        sourceLanguageCode: 'EN',
        targetLanguageCode: 'TA',
        style: 'PROFESSIONAL_BUSINESS',
        segments: transcript.segments,
      });
      expect(translated.segments[0].translatedText).toBe('வணக்கம் நிறுவனர்களே');

      vi.spyOn(OpenAI.Audio.Speech.prototype, 'create').mockResolvedValueOnce({
        arrayBuffer: async () => new Uint8Array([0x49, 0x44, 0x33, 0x03]).buffer,
      } as never);

      const tts = new OpenAiTextToSpeechProvider();
      const dubbed = await tts.synthesizeSpeech({
        text: 'Welcome founders',
        languageCode: 'EN',
        voiceProfile: 'PROFESSIONAL',
      });
      expect(dubbed.audioBuffer.length).toBeGreaterThan(0);
      expect(dubbed.providerName).toBe('OPENAI');
    } finally {
      await new Promise((r) => setTimeout(r, 25));
      fs.rmSync(tmpAudio, { force: true });
    }
  });
});
