import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import {
  LanguagePreferenceItem,
  TRANSLATION_STYLES,
  TranscriptVersionItem,
  TranslationJobItem,
  TranslationLanguage,
  TranslationLanguageCode,
  TranslationStyle,
  TranslationUsageSummary,
  VideoTranscriptItem,
  VideoTranslationItem,
} from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VCardSkeleton, VEmptyState, VHeader, VInput } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type ManagerTab = 'tracks' | 'transcript' | 'preferences' | 'usage';

export const VideoTranslationManagerScreen: React.FC<{
  videoId?: string;
  initialTab?: ManagerTab;
  onBack: () => void;
}> = ({ videoId, initialTab = videoId ? 'tracks' : 'preferences', onBack }) => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<ManagerTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [languages, setLanguages] = useState<TranslationLanguage[]>([]);
  const [transcript, setTranscript] = useState<VideoTranscriptItem | null>(null);
  const [versions, setVersions] = useState<TranscriptVersionItem[]>([]);
  const [translations, setTranslations] = useState<VideoTranslationItem[]>([]);
  const [jobs, setJobs] = useState<TranslationJobItem[]>([]);
  const [prefs, setPrefs] = useState<LanguagePreferenceItem>({
    preferredSubtitleLanguage: 'ORIGINAL',
    preferredAudioLanguage: 'ORIGINAL',
    fallbackLanguage: 'EN',
    autoEnableSubtitles: true,
    useTranslatedAudioByDefault: false,
    autoTranslateUploads: false,
    defaultTargetLanguages: ['EN', 'HI'],
  });
  const [usage, setUsage] = useState<TranslationUsageSummary | null>(null);

  // Add translation modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [videoOriginalLanguage, setVideoOriginalLanguage] = useState<string>('Tamil');
  const [reqSubLangs, setReqSubLangs] = useState<TranslationLanguageCode[]>(['EN', 'HI']);
  const [reqAudioEnabled, setReqAudioEnabled] = useState(false);
  const [reqAudioLangs, setReqAudioLangs] = useState<TranslationLanguageCode[]>([]);
  const [reqStyle, setReqStyle] = useState<TranslationStyle>('PROFESSIONAL_BUSINESS');
  const [reqAutoDetect, setReqAutoDetect] = useState(false);
  const [reqSourceCode, setReqSourceCode] = useState<TranslationLanguageCode>('TA');

  // Preview / Edit modals
  const [previewText, setPreviewText] = useState<{ title: string; body: string; rtl?: boolean } | null>(null);
  const [editOriginalOpen, setEditOriginalOpen] = useState(false);
  const [editedSegments, setEditedSegments] = useState<Record<string, string>>({});
  const [editTranslationTarget, setEditTranslationTarget] = useState<VideoTranslationItem | null>(null);
  const [editedTrSegments, setEditedTrSegments] = useState<Record<string, string>>({});
  const [playingAudioLang, setPlayingAudioLang] = useState<string | null>(null);
  const [soundObj, setSoundObj] = useState<Audio.Sound | null>(null);

  const stopPreviewAudio = useCallback(async () => {
    if (soundObj) {
      await soundObj.unloadAsync().catch(() => {});
      setSoundObj(null);
      setPlayingAudioLang(null);
    }
  }, [soundObj]);

  useEffect(() => {
    return () => {
      if (soundObj) {
        void soundObj.unloadAsync().catch(() => {});
      }
    };
  }, [soundObj]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, prefRes, usageRes] = await Promise.all([
        userApi.videoTranslations.getConfig(),
        userApi.videoTranslations.getMyLanguagePreferences(),
        userApi.videoTranslations.getMyUsage(),
      ]);
      setLanguages(cfgRes.data.languages);
      if (prefRes.data) setPrefs(prefRes.data);
      setUsage(usageRes.data);

      if (videoId) {
        const [ovRes, verRes] = await Promise.all([
          userApi.videoTranslations.getVideoTranslations(videoId),
          userApi.videoTranslations.getTranscriptVersions(videoId).catch(() => null),
        ]);
        setTranscript(ovRes.data.transcript);
        setTranslations(ovRes.data.translations);
        setJobs(ovRes.data.jobs);
        if (verRes) setVersions(verRes.data);
        if (ovRes.data.originalLanguage) {
          setVideoOriginalLanguage(ovRes.data.originalLanguage);
        }
        const resolvedSource =
          ovRes.data.originalLanguageCode ?? ovRes.data.transcript?.originalLanguageCode;
        if (resolvedSource) {
          setReqSourceCode(resolvedSource);
          setReqAutoDetect(false);
          setReqSubLangs((prev) => prev.filter((c) => c !== resolvedSource));
          setReqAudioLangs((prev) => prev.filter((c) => c !== resolvedSource));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load translation manager');
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRequestTranslation = async () => {
    if (!videoId) return;
    const filteredSub = reqAutoDetect
      ? reqSubLangs
      : reqSubLangs.filter((c) => c !== reqSourceCode);
    const filteredAudio = reqAutoDetect
      ? reqAudioLangs
      : reqAudioLangs.filter((c) => c !== reqSourceCode);

    if (filteredSub.length === 0) {
      setError(
        reqSubLangs.includes(reqSourceCode)
          ? `${reqSourceCode} is already the video's original language (${videoOriginalLanguage}). Select another target language.`
          : 'Select at least one target language different from the original language.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await userApi.videoTranslations.requestTranslation(videoId, {
        autoDetectLanguage: reqAutoDetect,
        ...(reqAutoDetect ? {} : { sourceLanguageCode: reqSourceCode }),
        targetSubtitleLanguages: filteredSub,
        generateDubbedAudio: reqAudioEnabled && filteredAudio.length > 0,
        targetAudioLanguages: reqAudioEnabled ? filteredAudio : [],
        style: reqStyle,
        confirmQuotaEstimate: true,
      });
      setAddModalOpen(false);
      setNotice('Translation job queued asynchronously.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue translation job');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOriginalTranscript = async () => {
    if (!videoId || !transcript) return;
    setBusy(true);
    setError(null);
    try {
      await userApi.videoTranslations.updateTranscript(videoId, {
        confirmDetectedLanguage: true,
        changeNote: 'Creator edit from mobile app',
        segments: transcript.segments.map((s) => ({
          segmentId: s.segmentId,
          startMs: s.startMs,
          endMs: s.endMs,
          text: editedSegments[s.segmentId] ?? s.text,
          speakerId: s.speakerId,
        })),
      });
      setEditOriginalOpen(false);
      setNotice('Transcript updated. Existing translations marked outdated for regeneration.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transcript');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTranslatedTranscript = async () => {
    if (!videoId || !editTranslationTarget) return;
    setBusy(true);
    setError(null);
    try {
      await userApi.videoTranslations.updateTranslatedTranscript(
        videoId,
        editTranslationTarget.targetLanguageCode,
        {
          changeNote: 'Creator edited translated subtitle lines',
          regenerateAssets: true,
          segments: editTranslationTarget.segments.map((s) => ({
            segmentId: s.segmentId,
            translatedText: editedTrSegments[s.segmentId] ?? s.translatedText,
          })),
        },
      );
      setEditTranslationTarget(null);
      setNotice('Translated subtitles regenerated cleanly.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update translation');
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewSubtitle = async (tr: VideoTranslationItem) => {
    if (!videoId) return;
    try {
      const res = await userApi.videoTranslations.getSubtitles(
        videoId,
        tr.targetLanguageCode,
        'VTT',
      );
      setPreviewText({
        title: `${tr.targetLanguageCode} WebVTT Subtitles (${tr.provenance})`,
        body: res.data.content,
        rtl: res.data.rtl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subtitle preview');
    }
  };

  const handlePreviewAudio = async (tr: VideoTranslationItem) => {
    if (!videoId) return;
    if (playingAudioLang === tr.targetLanguageCode) {
      await stopPreviewAudio();
      return;
    }
    await stopPreviewAudio();
    try {
      const res = await userApi.videoTranslations.getDubbedAudio(videoId, tr.targetLanguageCode);
      const { sound } = await Audio.Sound.createAsync(
        { uri: res.data.audioUrl },
        { shouldPlay: true },
      );
      setSoundObj(sound);
      setPlayingAudioLang(tr.targetLanguageCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to play dubbed audio preview');
    }
  };

  const handleSavePrefs = async () => {
    if (!prefs) return;
    setBusy(true);
    setError(null);
    try {
      const res = await userApi.videoTranslations.updateMyLanguagePreferences(prefs);
      setPrefs(res.data);
      setNotice('Language preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setBusy(false);
    }
  };

  const toggleCodeInList = (
    list: TranslationLanguageCode[],
    code: TranslationLanguageCode,
  ): TranslationLanguageCode[] =>
    list.includes(code) ? list.filter((c) => c !== code) : [...list, code];

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Multilingual Translations"
          subtitle={videoId ? 'Creator Tracks, Transcripts & Jobs' : 'Viewer Language Preferences & Quotas'}
          onBack={onBack}
        />

        {loading && languages.length === 0 && (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        <View style={styles.tabRow}>
          {(
            [
              ...(videoId ? ([['tracks', 'Tracks & Jobs'], ['transcript', 'Transcript']] as const) : []),
              ['preferences', 'Preferences'],
              ['usage', 'Quota & Usage'],
            ] as const
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => setTab(key)}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: tab === key ? theme.secondary : theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: tab === key ? '#FFFFFF' : theme.textPrimary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {error && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
          </VCard>
        )}
        {notice && (
          <VCard style={{ borderColor: '#059669', borderWidth: 1 }}>
            <Text style={{ color: '#059669', fontSize: 13 }}>{notice}</Text>
          </VCard>
        )}

        {/* TRACKS & JOBS TAB */}
        {tab === 'tracks' && videoId && (
          <>
            <VButton title="+ Add Target Language / Dubbing" onPress={() => setAddModalOpen(true)} />

            {transcript?.requiresLanguageConfirmation && (
              <VCard style={{ borderColor: '#D97706', borderWidth: 1, gap: 8 }}>
                <Text style={{ color: '#D97706', fontWeight: '700', fontSize: 13 }}>
                  Low Spoken Language Confidence ({Math.round((transcript.detectionConfidence ?? 0) * 100)}%)
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Detected {transcript.detectedLanguageCode}. Confirm or override the source language in Transcript tab.
                </Text>
              </VCard>
            )}

            {translations.length === 0 ? (
              <VEmptyState
                icon="language-outline"
                title="No Translations Generated Yet"
                description="Add target languages to generate Unicode VTT/SRT subtitles and optional dubbed audio."
              />
            ) : (
              translations.map((tr) => (
                <VCard key={tr.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '800' }}>
                      {tr.targetLanguageCode} ← {tr.sourceLanguageCode}
                    </Text>
                    <VBadge
                      label={tr.isOutdated ? 'OUTDATED' : tr.status}
                      tone={tr.status === 'READY' && !tr.isOutdated ? 'cyan' : 'warning'}
                    />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                    {tr.provenance} · v{tr.version} · {tr.aiGeneratedLabel}
                  </Text>
                  {tr.errorMessage && (
                    <Text style={{ color: '#DC2626', fontSize: 12 }}>{tr.errorMessage}</Text>
                  )}
                  <View style={styles.btnWrap}>
                    {tr.hasSubtitles && (
                      <VButton
                        title="Preview Subtitles"
                        variant="outline"
                        onPress={() => void handlePreviewSubtitle(tr)}
                        style={{ flex: 1, height: 38 }}
                      />
                    )}
                    {tr.hasDubbedAudio && (
                      <VButton
                        title={
                          playingAudioLang === tr.targetLanguageCode
                            ? 'Stop Dubbed Audio'
                            : 'Preview Dubbed Audio'
                        }
                        variant="outline"
                        onPress={() => void handlePreviewAudio(tr)}
                        style={{ flex: 1, height: 38 }}
                      />
                    )}
                  </View>
                  <View style={styles.btnWrap}>
                    <VButton
                      title="Edit Translation"
                      variant="outline"
                      onPress={() => {
                        const map: Record<string, string> = {};
                        tr.segments.forEach((s) => {
                          map[s.segmentId] = s.translatedText;
                        });
                        setEditedTrSegments(map);
                        setEditTranslationTarget(tr);
                      }}
                      style={{ flex: 1, height: 38 }}
                    />
                    <VButton
                      title="Delete Track"
                      variant="danger"
                      onPress={async () => {
                        await userApi.videoTranslations.deleteTranslation(videoId, tr.id);
                        await load();
                      }}
                      style={{ flex: 1, height: 38 }}
                    />
                  </View>
                </VCard>
              ))
            )}

            {/* Background Jobs */}
            <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 6 }}>
              Translation Jobs ({jobs.length})
            </Text>
            {jobs.map((job) => (
              <VCard key={job.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {job.targetSubtitleLanguages.join(', ')} ({job.progressPercent}%)
                  </Text>
                  <VBadge
                    label={job.status}
                    tone={job.status === 'COMPLETED' ? 'cyan' : job.status === 'FAILED' ? 'warning' : 'blue'}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {job.currentStepLabel} · Attempts: {job.attempts}/{job.maxAttempts}
                </Text>
                {(job.errorCode || job.errorMessage) && (
                  <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '600' }}>
                    {job.errorCode ? `[${job.errorCode}] ` : ''}{job.errorMessage}
                  </Text>
                )}
                <View style={styles.btnWrap}>
                  {['FAILED', 'PARTIALLY_COMPLETED', 'CANCELLED'].includes(job.status) && (
                    <VButton
                      title="Retry Job"
                      onPress={async () => {
                        await userApi.videoTranslations.retryJob(job.id);
                        await load();
                      }}
                      style={{ flex: 1, height: 38 }}
                    />
                  )}
                  {[
                    'QUEUED',
                    'AUDIO_EXTRACTING',
                    'LANGUAGE_DETECTING',
                    'TRANSCRIBING',
                    'TRANSLATING',
                    'GENERATING_SUBTITLES',
                    'GENERATING_AUDIO',
                    'VALIDATING',
                  ].includes(job.status) && (
                    <VButton
                      title="Cancel Job"
                      variant="danger"
                      onPress={async () => {
                        await userApi.videoTranslations.cancelJob(job.id);
                        await load();
                      }}
                      style={{ flex: 1, height: 38 }}
                    />
                  )}
                </View>
              </VCard>
            ))}
          </>
        )}

        {/* TRANSCRIPT TAB */}
        {tab === 'transcript' && videoId && (
          <VCard style={{ gap: 10 }}>
            {!transcript ? (
              <VEmptyState
                icon="document-text-outline"
                title="Transcript Pending"
                description="Run a translation job to extract spoken audio and create timestamped transcript segments."
              />
            ) : (
              <>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                    Original Transcript ({transcript.originalLanguageCode} · v{transcript.activeVersion})
                  </Text>
                  <VBadge label={`${transcript.segments.length} segs`} tone="blue" />
                </View>
                {transcript.segments.map((s) => (
                  <View key={s.segmentId} style={[styles.segRow, { borderColor: theme.border }]}>
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                      {(s.startMs / 1000).toFixed(1)}s → {(s.endMs / 1000).toFixed(1)}s
                    </Text>
                    <Text style={{ color: theme.textPrimary, fontSize: 13 }}>{s.text}</Text>
                  </View>
                ))}
                <VButton
                  title="Edit Original Transcript"
                  onPress={() => {
                    const map: Record<string, string> = {};
                    transcript.segments.forEach((s) => {
                      map[s.segmentId] = s.text;
                    });
                    setEditedSegments(map);
                    setEditOriginalOpen(true);
                  }}
                />
                {versions.length > 0 && (
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Saved versions: {versions.map((v) => `v${v.versionNumber} (${v.source})`).join(', ')}
                  </Text>
                )}
              </>
            )}
          </VCard>
        )}

        {/* PREFERENCES TAB */}
        {tab === 'preferences' && prefs && (
          <VCard style={{ gap: 12 }}>
            <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
              Viewer Subtitle & Audio Defaults
            </Text>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1 }}>
                Auto-enable matching subtitles when watching videos
              </Text>
              <Switch
                value={prefs.autoEnableSubtitles}
                onValueChange={(v) => setPrefs({ ...prefs, autoEnableSubtitles: v })}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1 }}>
                Prefer AI dubbed audio over original spoken audio when available
              </Text>
              <Switch
                value={prefs.useTranslatedAudioByDefault}
                onValueChange={(v) => setPrefs({ ...prefs, useTranslatedAudioByDefault: v })}
              />
            </View>

            <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Preferred Subtitle Language
            </Text>
            <View style={styles.chipWrap}>
              {(['ORIGINAL', 'OFF', ...languages.filter((l) => l.isEnabled).map((l) => l.code)] as const).map(
                (code) => (
                  <TouchableOpacity
                    key={code}
                    onPress={() => setPrefs({ ...prefs, preferredSubtitleLanguage: code })}
                  >
                    <VBadge
                      label={code}
                      tone={prefs.preferredSubtitleLanguage === code ? 'blue' : 'violet'}
                    />
                  </TouchableOpacity>
                ),
              )}
            </View>

            <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Preferred Audio Language
            </Text>
            <View style={styles.chipWrap}>
              {(['ORIGINAL', ...languages.filter((l) => l.isEnabled && l.ttsSupported).map((l) => l.code)] as const).map(
                (code) => (
                  <TouchableOpacity
                    key={code}
                    onPress={() => setPrefs({ ...prefs, preferredAudioLanguage: code })}
                  >
                    <VBadge
                      label={code}
                      tone={prefs.preferredAudioLanguage === code ? 'blue' : 'cyan'}
                    />
                  </TouchableOpacity>
                ),
              )}
            </View>

            <VButton title="Save Language Preferences" loading={busy} onPress={handleSavePrefs} />
          </VCard>
        )}

        {/* QUOTA & USAGE TAB */}
        {tab === 'usage' && usage && (
          <VCard style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Monthly AI Translation Usage ({usage.periodMonth})
              </Text>
              <VBadge label={`Tier: ${usage.tier}`} tone="blue" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Audio Processed: {usage.audioMinutesUsed} / {usage.audioMinutesLimit} mins
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Max Target Languages per Video: {usage.subtitleLanguagesLimit}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              AI Dubbing Eligible: {usage.dubbingEnabledForTier ? 'Yes' : 'Upgrade to FIC VYONEX Premium'}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Translated Characters: {usage.translationCharactersUsed} · TTS Characters:{' '}
              {usage.ttsCharactersUsed}
            </Text>
          </VCard>
        )}
      </ScrollView>

      {/* Request Translation Modal */}
      <Modal visible={addModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <VCard style={{ gap: 12 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 16, fontWeight: '800' }}>
                Request AI Video Translation
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Original Audio Language: {videoOriginalLanguage} ({reqSourceCode})
              </Text>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textPrimary, fontSize: 13 }}>Auto-detect language</Text>
                <Switch value={reqAutoDetect} onValueChange={setReqAutoDetect} />
              </View>
              {!reqAutoDetect && (
                <View style={styles.chipWrap}>
                  {languages.map((l) => (
                    <TouchableOpacity
                      key={l.code}
                      onPress={() => {
                        setReqSourceCode(l.code);
                        setReqSubLangs((prev) => prev.filter((c) => c !== l.code));
                        setReqAudioLangs((prev) => prev.filter((c) => c !== l.code));
                      }}
                    >
                      <VBadge
                        label={`${l.code} (${l.name})`}
                        tone={reqSourceCode === l.code ? 'blue' : 'violet'}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Target Subtitle Languages
              </Text>
              <View style={styles.chipWrap}>
                {languages.filter((l) => l.isEnabled && (reqAutoDetect || l.code !== reqSourceCode)).map((l) => (
                  <TouchableOpacity
                    key={l.code}
                    onPress={() => setReqSubLangs((prev) => toggleCodeInList(prev, l.code))}
                  >
                    <VBadge
                      label={`${l.code} · ${l.nativeName}`}
                      tone={reqSubLangs.includes(l.code) ? 'blue' : 'violet'}
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textPrimary, fontSize: 13 }}>
                  Generate AI Dubbed Audio
                </Text>
                <Switch value={reqAudioEnabled} onValueChange={setReqAudioEnabled} />
              </View>

              {reqAudioEnabled && (
                <View style={styles.chipWrap}>
                  {languages
                    .filter((l) => l.isEnabled && l.ttsSupported && (reqAutoDetect || l.code !== reqSourceCode))
                    .map((l) => (
                      <TouchableOpacity
                        key={l.code}
                        onPress={() =>
                          setReqAudioLangs((prev) => toggleCodeInList(prev, l.code))
                        }
                      >
                        <VBadge
                          label={l.code}
                          tone={reqAudioLangs.includes(l.code) ? 'cyan' : 'violet'}
                        />
                      </TouchableOpacity>
                    ))}
                </View>
              )}

              <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Translation Style
              </Text>
              <View style={styles.chipWrap}>
                {TRANSLATION_STYLES.map((st) => (
                  <TouchableOpacity key={st} onPress={() => setReqStyle(st)}>
                    <VBadge label={st} tone={reqStyle === st ? 'blue' : 'violet'} />
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.btnWrap}>
                <VButton
                  title="Close"
                  variant="outline"
                  onPress={() => setAddModalOpen(false)}
                  style={{ flex: 1 }}
                />
                <VButton
                  title="Start Job"
                  loading={busy}
                  onPress={() => void handleRequestTranslation()}
                  style={{ flex: 1 }}
                />
              </View>
            </VCard>
          </ScrollView>
        </View>
      </Modal>

      {/* Edit Original Transcript Modal */}
      <Modal visible={editOriginalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <VCard style={{ gap: 10 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '800' }}>
                Edit Original Transcript
              </Text>
              {transcript?.segments.map((s) => (
                <VInput
                  key={s.segmentId}
                  label={`${(s.startMs / 1000).toFixed(1)}s - ${(s.endMs / 1000).toFixed(1)}s`}
                  value={editedSegments[s.segmentId] ?? s.text}
                  onChangeText={(txt) =>
                    setEditedSegments((prev) => ({ ...prev, [s.segmentId]: txt }))
                  }
                />
              ))}
              <View style={styles.btnWrap}>
                <VButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setEditOriginalOpen(false)}
                  style={{ flex: 1 }}
                />
                <VButton
                  title="Save Version"
                  loading={busy}
                  onPress={() => void handleSaveOriginalTranscript()}
                  style={{ flex: 1 }}
                />
              </View>
            </VCard>
          </ScrollView>
        </View>
      </Modal>

      {/* Edit Translated Transcript Modal */}
      <Modal visible={Boolean(editTranslationTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <VCard style={{ gap: 10 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '800' }}>
                Edit {editTranslationTarget?.targetLanguageCode} Subtitles
              </Text>
              {editTranslationTarget?.segments.map((s) => (
                <VInput
                  key={s.segmentId}
                  label={`Src: ${s.sourceText.slice(0, 60)}`}
                  value={editedTrSegments[s.segmentId] ?? s.translatedText}
                  onChangeText={(txt) =>
                    setEditedTrSegments((prev) => ({ ...prev, [s.segmentId]: txt }))
                  }
                />
              ))}
              <View style={styles.btnWrap}>
                <VButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setEditTranslationTarget(null)}
                  style={{ flex: 1 }}
                />
                <VButton
                  title="Save & Rebuild"
                  loading={busy}
                  onPress={() => void handleSaveTranslatedTranscript()}
                  style={{ flex: 1 }}
                />
              </View>
            </VCard>
          </ScrollView>
        </View>
      </Modal>

      {/* Subtitle Content Preview Modal */}
      <Modal visible={Boolean(previewText)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ gap: 10, maxHeight: '80%' }}>
            <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '800' }}>
              {previewText?.title}
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Text
                style={{
                  color: theme.textSecondary,
                  fontSize: 12,
                  writingDirection: previewText?.rtl ? 'rtl' : 'ltr',
                }}
              >
                {previewText?.body}
              </Text>
            </ScrollView>
            <VButton title="Close" onPress={() => setPreviewText(null)} />
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  btnWrap: { flexDirection: 'row', gap: 8 },
  segRow: { borderBottomWidth: 1, paddingBottom: 6, gap: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.72)',
    justifyContent: 'center',
    padding: 16,
  },
  modalScroll: { justifyContent: 'center', flexGrow: 1 },
});
