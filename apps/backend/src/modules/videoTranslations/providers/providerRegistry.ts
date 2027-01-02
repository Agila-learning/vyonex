import { FfmpegAudioProcessingProvider } from './ffmpegAudioProvider';
import {
  OpenAiLanguageDetectionProvider,
  OpenAiSpeechToTextProvider,
  OpenAiTextToSpeechProvider,
  OpenAiTranslationProvider,
} from './openaiProviders';
import { TranslationProviderSuite } from './providerInterfaces';

const defaultSuite: TranslationProviderSuite = {
  languageDetection: new OpenAiLanguageDetectionProvider(),
  speechToText: new OpenAiSpeechToTextProvider(),
  translation: new OpenAiTranslationProvider(),
  textToSpeech: new OpenAiTextToSpeechProvider(),
  audioProcessing: new FfmpegAudioProcessingProvider(),
};

let overrideSuite: Partial<TranslationProviderSuite> | null = null;

export function setTranslationProviderOverrides(
  overrides: Partial<TranslationProviderSuite> | null,
): void {
  overrideSuite = overrides;
}

export function isTranslationProviderOverridden(): boolean {
  return Boolean(
    overrideSuite?.translation &&
      overrideSuite?.speechToText &&
      overrideSuite?.audioProcessing,
  );
}

export function getTranslationProviders(): TranslationProviderSuite {
  return {
    languageDetection: overrideSuite?.languageDetection ?? defaultSuite.languageDetection,
    speechToText: overrideSuite?.speechToText ?? defaultSuite.speechToText,
    translation: overrideSuite?.translation ?? defaultSuite.translation,
    textToSpeech: overrideSuite?.textToSpeech ?? defaultSuite.textToSpeech,
    audioProcessing: overrideSuite?.audioProcessing ?? defaultSuite.audioProcessing,
  };
}
