import {
  TranscriptSegment,
  TranslatedSegmentItem,
  TranslationLanguageCode,
  TranslationStyle,
  TtsVoiceProfile,
} from '@vyonex/shared-types';

export interface DetectionResult {
  languageCode: TranslationLanguageCode;
  confidence: number;
  mixedLanguagesDetected?: TranslationLanguageCode[];
  providerName: string;
}

export interface TranscriptionResult {
  detectedLanguageCode?: TranslationLanguageCode;
  confidence?: number;
  segments: TranscriptSegment[];
  fullText: string;
  providerName: string;
  providerJobId?: string;
  costUsdCents?: number;
}

export interface TranslationResult {
  segments: TranslatedSegmentItem[];
  providerName: string;
  characterCount: number;
  costUsdCents?: number;
}

export interface TtsSynthesisResult {
  audioBuffer: Buffer;
  mimeType: string;
  voiceLabel: string;
  providerName: string;
  characterCount: number;
  costUsdCents?: number;
}

export interface AudioExtractionResult {
  durationSeconds: number;
  sampleRateHz: number;
  channels: number;
  sizeBytes: number;
}

export interface DubbedAssemblyResult {
  audioBuffer: Buffer;
  durationSeconds: number;
  sizeBytes: number;
}

export interface ILanguageDetectionProvider {
  readonly name: string;
  detectLanguage(params: {
    audioFilePath: string;
    hintLanguageCode?: TranslationLanguageCode;
    timeoutMs?: number;
  }): Promise<DetectionResult>;
}

export interface ISpeechToTextProvider {
  readonly name: string;
  transcribeAudio(params: {
    audioFilePath: string;
    languageCode?: TranslationLanguageCode;
    timeoutMs?: number;
  }): Promise<TranscriptionResult>;
}

export interface ITranslationProvider {
  readonly name: string;
  translateSegments(params: {
    sourceLanguageCode: TranslationLanguageCode;
    targetLanguageCode: TranslationLanguageCode;
    style: TranslationStyle;
    segments: TranscriptSegment[];
    timeoutMs?: number;
  }): Promise<TranslationResult>;
}

export interface ITextToSpeechProvider {
  readonly name: string;
  synthesizeSpeech(params: {
    text: string;
    languageCode: TranslationLanguageCode;
    voiceProfile: TtsVoiceProfile;
    voiceLabel?: string;
    timeoutMs?: number;
  }): Promise<TtsSynthesisResult>;
}

export interface IAudioProcessingProvider {
  readonly name: string;
  extractAudioFromVideo(params: {
    inputVideoPath: string;
    outputAudioPath: string;
    timeoutMs?: number;
  }): Promise<AudioExtractionResult>;
  assembleDubbedAudioTrack(params: {
    segmentClips: Array<{ startMs: number; endMs: number; filePath: string }>;
    totalDurationSeconds: number;
    outputAudioPath: string;
    timeoutMs?: number;
  }): Promise<DubbedAssemblyResult>;
}

export interface TranslationProviderSuite {
  languageDetection: ILanguageDetectionProvider;
  speechToText: ISpeechToTextProvider;
  translation: ITranslationProvider;
  textToSpeech: ITextToSpeechProvider;
  audioProcessing: IAudioProcessingProvider;
}
