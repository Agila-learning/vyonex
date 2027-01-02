import fs from 'fs';
import OpenAI from 'openai';
import {
  TranscriptSegment,
  TranslatedSegmentItem,
  TranslationLanguageCode,
  TranslationStyle,
  TtsVoiceProfile,
} from '@vyonex/shared-types';
import { AppError } from '../../../common/errors/AppError';
import { getEnv } from '../../../config/env';
import { languageCodeToName, normalizeLanguageToCode } from '../subtitleFormatter';
import {
  DetectionResult,
  ILanguageDetectionProvider,
  ISpeechToTextProvider,
  ITextToSpeechProvider,
  ITranslationProvider,
  TranscriptionResult,
  TranslationResult,
  TtsSynthesisResult,
} from './providerInterfaces';

function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as {
    headers?: Record<string, unknown> | { get?: (name: string) => string | null };
  };
  const headers = anyErr.headers;
  if (!headers) return undefined;

  const readHeader = (name: string): string | undefined => {
    if (typeof (headers as { get?: unknown }).get === 'function') {
      const val = (headers as { get: (k: string) => string | null }).get(name);
      return val ?? undefined;
    }
    const rec = headers as Record<string, unknown>;
    const direct = rec[name] ?? rec[name.toLowerCase()];
    return typeof direct === 'string' ? direct : undefined;
  };

  const retryMsRaw = readHeader('retry-after-ms');
  if (retryMsRaw) {
    const ms = Number(retryMsRaw);
    if (Number.isFinite(ms) && ms > 0) return Math.round(ms);
  }

  const retrySecRaw = readHeader('retry-after');
  if (retrySecRaw) {
    const sec = Number(retrySecRaw);
    if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 1000);
  }

  const resetReqRaw = readHeader('x-ratelimit-reset-requests');
  if (resetReqRaw) {
    const secMatch = resetReqRaw.match(/(\d+(?:\.\d+)?)s/i);
    const msMatch = resetReqRaw.match(/(\d+(?:\.\d+)?)ms/i);
    if (msMatch) return Math.round(Number(msMatch[1]));
    if (secMatch) return Math.round(Number(secMatch[1]) * 1000);
  }
  return undefined;
}

export function sanitizeProviderErrorMessage(rawMessage?: string): string {
  const fallback = 'AI translation provider encountered an error';
  if (!rawMessage) return fallback;
  return rawMessage
    .replace(/sk-[a-zA-Z0-9_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 400);
}

function createOpenAiClient(timeoutMs = 90_000): OpenAI {
  const env = getEnv();
  if (!env.OPENAI_API_KEY) {
    throw new AppError({
      message: 'OpenAI API key is not configured on the server',
      statusCode: 503,
      code: 'AI_PROVIDER_NOT_CONFIGURED',
    });
  }
  return new OpenAI({
    apiKey: env.OPENAI_API_KEY,
    timeout: timeoutMs,
    maxRetries: 0,
  });
}

function wrapProviderError(err: unknown, providerOp: string): never {
  if (err instanceof AppError) throw err;
  const anyErr = err as { status?: number; code?: string; message?: string };
  if (anyErr?.status === 429) {
    const retryAfterMs = extractRetryAfterMs(err);
    throw new AppError({
      message: `OpenAI ${providerOp} rate limit exceeded; scheduled for retry`,
      statusCode: 429,
      code: 'PROVIDER_RATE_LIMITED',
      ...(retryAfterMs
        ? { errors: [{ field: 'retryAfterMs', message: String(retryAfterMs) }] }
        : {}),
    });
  }
  if (anyErr?.code === 'ETIMEDOUT' || anyErr?.message?.toLowerCase().includes('timeout')) {
    throw new AppError({
      message: `OpenAI ${providerOp} request timed out`,
      statusCode: 504,
      code: 'PROVIDER_TIMEOUT',
    });
  }
  throw new AppError({
    message: sanitizeProviderErrorMessage(anyErr?.message) || `OpenAI ${providerOp} failed`,
    statusCode: 502,
    code: 'PROVIDER_ERROR',
  });
}

const STYLE_INSTRUCTIONS: Record<TranslationStyle, string> = {
  NATURAL_CONVERSATIONAL: 'Natural conversational spoken business tone.',
  PROFESSIONAL_BUSINESS: 'Formal, clear executive B2B & entrepreneurship tone.',
  EDUCATIONAL: 'Clear instructional and easy-to-follow learning tone.',
  TECHNICAL: 'Preserve software, engineering, finance, and technical terminology accurately.',
  GENERAL: 'Clear neutral international business tone.',
};

const VOICE_MAP: Record<TtsVoiceProfile, 'alloy' | 'nova' | 'onyx'> = {
  NEUTRAL: 'alloy',
  CONVERSATIONAL: 'nova',
  PROFESSIONAL: 'onyx',
};

export class OpenAiSpeechToTextProvider implements ISpeechToTextProvider {
  public readonly name = 'OPENAI';

  async transcribeAudio(params: {
    audioFilePath: string;
    languageCode?: TranslationLanguageCode;
    timeoutMs?: number;
  }): Promise<TranscriptionResult> {
    try {
      const client = createOpenAiClient(params.timeoutMs ?? 90_000);
      const response = await client.audio.transcriptions.create({
        file: fs.createReadStream(params.audioFilePath),
        model: 'whisper-1',
        response_format: 'verbose_json',
        timestamp_granularities: ['segment'],
        ...(params.languageCode
          ? { language: params.languageCode.toLowerCase() }
          : {}),
      });

      const raw = response as unknown as {
        language?: string;
        text?: string;
        segments?: Array<{
          id?: number;
          start?: number;
          end?: number;
          text?: string;
          avg_logprob?: number;
        }>;
      };

      const rawSegments = raw.segments ?? [];
      const segments: TranscriptSegment[] =
        rawSegments.length > 0
          ? rawSegments.map((s, idx) => ({
              segmentId: `seg_${idx + 1}`,
              index: idx,
              startMs: Math.max(0, Math.round((s.start ?? 0) * 1000)),
              endMs: Math.max(
                Math.round((s.start ?? 0) * 1000) + 500,
                Math.round((s.end ?? 1) * 1000),
              ),
              text: (s.text ?? '').trim(),
              confidence:
                typeof s.avg_logprob === 'number'
                  ? Math.max(0, Math.min(1, Math.exp(s.avg_logprob)))
                  : undefined,
            }))
          : raw.text?.trim()
          ? [
              {
                segmentId: 'seg_1',
                index: 0,
                startMs: 0,
                endMs: 3000,
                text: raw.text.trim(),
              },
            ]
          : [];

      const confValues = segments
        .map((s) => s.confidence)
        .filter((v): v is number => typeof v === 'number');
      const avgConfidence =
        confValues.length > 0
          ? Number((confValues.reduce((a, b) => a + b, 0) / confValues.length).toFixed(3))
          : undefined;

      return {
        detectedLanguageCode: raw.language
          ? normalizeLanguageToCode(raw.language, params.languageCode ?? 'EN')
          : params.languageCode,
        confidence: avgConfidence,
        segments,
        fullText: (raw.text ?? segments.map((s) => s.text).join(' ')).trim(),
        providerName: 'OPENAI',
      };
    } catch (err) {
      wrapProviderError(err, 'transcription');
    }
  }
}

export class OpenAiLanguageDetectionProvider implements ILanguageDetectionProvider {
  public readonly name = 'OPENAI';
  private readonly stt = new OpenAiSpeechToTextProvider();

  async detectLanguage(params: {
    audioFilePath: string;
    hintLanguageCode?: TranslationLanguageCode;
    timeoutMs?: number;
  }): Promise<DetectionResult> {
    const res = await this.stt.transcribeAudio({
      audioFilePath: params.audioFilePath,
      timeoutMs: params.timeoutMs,
    });
    return {
      languageCode: res.detectedLanguageCode ?? params.hintLanguageCode ?? 'EN',
      confidence: res.confidence ?? 0.85,
      providerName: 'OPENAI',
    };
  }
}

export class OpenAiTranslationProvider implements ITranslationProvider {
  public readonly name = 'OPENAI';

  async translateSegments(params: {
    sourceLanguageCode: TranslationLanguageCode;
    targetLanguageCode: TranslationLanguageCode;
    style: TranslationStyle;
    segments: TranscriptSegment[];
    timeoutMs?: number;
  }): Promise<TranslationResult> {
    try {
      const client = createOpenAiClient(params.timeoutMs ?? 90_000);
      const sourceName = languageCodeToName(params.sourceLanguageCode);
      const targetName = languageCodeToName(params.targetLanguageCode);

      const inputSegments = params.segments.map((s) => ({
        segmentId: s.segmentId,
        text: s.text,
      }));

      const completion = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              `You translate ${sourceName} video transcript segments into ${targetName}. ` +
              `Style: ${STYLE_INSTRUCTIONS[params.style]} ` +
              `Preserve business terms, brand names, proper nouns, numbers, and financial amounts accurately. ` +
              `Return strict JSON: { "translations": [ { "segmentId": string, "translatedText": string } ] }.`,
          },
          {
            role: 'user',
            content: JSON.stringify({ segments: inputSegments }),
          },
        ],
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new Error('Empty translation response from OpenAI');
      }
      const parsed = JSON.parse(content) as {
        translations?: Array<{ segmentId: string; translatedText: string }>;
      };
      const map = new Map(
        (parsed.translations ?? []).map((t) => [t.segmentId, t.translatedText.trim()]),
      );

      let characterCount = 0;
      const segments: TranslatedSegmentItem[] = params.segments.map((s) => {
        const translatedText = map.get(s.segmentId) || s.text;
        characterCount += s.text.length + translatedText.length;
        return {
          segmentId: s.segmentId,
          index: s.index,
          startMs: s.startMs,
          endMs: s.endMs,
          sourceText: s.text,
          translatedText,
        };
      });

      return {
        segments,
        providerName: 'OPENAI',
        characterCount,
      };
    } catch (err) {
      wrapProviderError(err, 'translation');
    }
  }
}

export class OpenAiTextToSpeechProvider implements ITextToSpeechProvider {
  public readonly name = 'OPENAI';

  async synthesizeSpeech(params: {
    text: string;
    languageCode: TranslationLanguageCode;
    voiceProfile: TtsVoiceProfile;
    voiceLabel?: string;
    timeoutMs?: number;
  }): Promise<TtsSynthesisResult> {
    try {
      const client = createOpenAiClient(params.timeoutMs ?? 90_000);
      const voice = VOICE_MAP[params.voiceProfile] ?? 'alloy';
      const speech = await client.audio.speech.create({
        model: 'gpt-4o-mini-tts',
        voice,
        input: params.text,
        response_format: 'mp3',
      });

      const arrayBuffer = await speech.arrayBuffer();
      const audioBuffer = Buffer.from(arrayBuffer);
      return {
        audioBuffer,
        mimeType: 'audio/mpeg',
        voiceLabel: params.voiceLabel || `${voice} (OpenAI gpt-4o-mini-tts)`,
        providerName: 'OPENAI',
        characterCount: params.text.length,
      };
    } catch (err) {
      wrapProviderError(err, 'tts');
    }
  }
}
