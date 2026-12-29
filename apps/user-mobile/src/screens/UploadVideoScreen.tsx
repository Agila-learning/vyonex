import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  SUPPORTED_LANGUAGES,
  TRANSLATION_LANGUAGE_CODES,
  TranslationLanguageCode,
  VIDEO_CATEGORIES,
  VideoAnalyticsSummary,
  VideoCategory,
  VideoItem,
  toTranslationLanguageCode,
} from '@vyonex/shared-types';
import { formatCompactCount, formatDurationSeconds } from '@vyonex/shared-utils';
import { createVideoSchema } from '@vyonex/validation';
import { VBadge, VButton, VCard, VInput, VSuccessBanner, useVToast } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const UploadVideoScreen: React.FC<{
  onOpenTranslationManager?: (videoId: string) => void;
  onUploadSuccess?: () => void;
}> = ({ onOpenTranslationManager, onUploadSuccess }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const isScreenFocused = useIsFocused();
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const previewVideoRef = useRef<Video>(null);
  const canPlayPreview = isScreenFocused && isAppActive;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!canPlayPreview) {
      void previewVideoRef.current?.pauseAsync().catch(() => {});
    }
  }, [canPlayPreview]);

  const [videoAsset, setVideoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);

  useEffect(() => {
    const playerRef = previewVideoRef;
    return () => {
      void playerRef.current?.stopAsync().catch(() => {});
      void playerRef.current?.unloadAsync().catch(() => {});
    };
  }, [videoAsset?.uri]);
  const [thumbAsset, setThumbAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<VideoCategory>('Startup Ideas');
  const [hashtagsText, setHashtagsText] = useState('');
  const [language, setLanguage] = useState<string>('English');

  // Optional Phase 6B Multilingual Configuration
  const [enableTranslation, setEnableTranslation] = useState(false);
  const [enquiriesEnabled, setEnquiriesEnabled] = useState(true);
  const [autoDetectSpeech, setAutoDetectSpeech] = useState(false);
  const [targetSubLangs, setTargetSubLangs] = useState<TranslationLanguageCode[]>(['HI']);
  const [generateDubbedAudio, setGenerateDubbedAudio] = useState(false);
  const [targetAudioLangs, setTargetAudioLangs] = useState<TranslationLanguageCode[]>([]);

  const selectedSourceCode = toTranslationLanguageCode(language, 'EN');

  const handleSelectOriginalLanguage = (lang: string) => {
    setLanguage(lang);
    setAutoDetectSpeech(false);
    const nextSourceCode = toTranslationLanguageCode(lang, 'EN');
    setTargetSubLangs((prev) => prev.filter((c) => c !== nextSourceCode));
    setTargetAudioLangs((prev) => prev.filter((c) => c !== nextSourceCode));
  };

  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [draftVideoId, setDraftVideoId] = useState<string | null>(null);
  const [trimStartText, setTrimStartText] = useState('');
  const [trimEndText, setTrimEndText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [myVideos, setMyVideos] = useState<VideoItem[]>([]);
  const [analyticsTarget, setAnalyticsTarget] = useState<VideoAnalyticsSummary | null>(null);
  const [appealTarget, setAppealTarget] = useState<VideoItem | null>(null);
  const [appealText, setAppealText] = useState('');

  const loadMyVideos = useCallback(async () => {
    try {
      const res = await userApi.videos.getMine(1, 20);
      setMyVideos(res.data.items);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    void loadMyVideos();
  }, [loadMyVideos]);

  const pickVideoFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Media library permission is required to select a video.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: true,
      quality: 0.9,
    });
    if (!res.canceled && res.assets[0]) {
      setVideoAsset(res.assets[0]);
      setError(null);
    }
  };

  const recordVideoWithCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Camera permission is required to record a business video.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: 180,
      quality: 0.9,
    });
    if (!res.canceled && res.assets[0]) {
      setVideoAsset(res.assets[0]);
      setError(null);
    }
  };

  const pickThumbnail = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]) {
      setThumbAsset(res.assets[0]);
    }
  };

  const handleSubmit = async () => {
    setError(null);
    setSuccessMsg(null);

    if (!videoAsset) {
      setError('Select or record a video file first.');
      return;
    }

    const hashtags = hashtagsText
      .split(/[\s,]+/)
      .map((t) => t.replace(/^#+/, '').trim())
      .filter(Boolean);

    const durationSeconds = videoAsset.duration ? Math.round(videoAsset.duration / 1000) : 0;
    const trimStartSeconds = trimStartText.trim() ? Number(trimStartText.trim()) : undefined;
    const trimEndSeconds = trimEndText.trim() ? Number(trimEndText.trim()) : undefined;

    if (
      (trimStartSeconds !== undefined && (!Number.isFinite(trimStartSeconds) || trimStartSeconds < 0)) ||
      (trimEndSeconds !== undefined && (!Number.isFinite(trimEndSeconds) || trimEndSeconds <= (trimStartSeconds ?? 0)))
    ) {
      setError('Invalid trim range: End time must be greater than Start time.');
      return;
    }

    const parsed = createVideoSchema.safeParse({
      title,
      description,
      category,
      hashtags,
      originalLanguage: language,
      durationSeconds,
      ...(trimStartSeconds !== undefined ? { trimStartSeconds } : {}),
      ...(trimEndSeconds !== undefined ? { trimEndSeconds } : {}),
      enquiriesEnabled,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check video details');
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    try {
      let videoId = draftVideoId;
      if (!videoId) {
        const draftRes = await userApi.videos.createDraft(parsed.data);
        videoId = draftRes.data.id;
        setDraftVideoId(videoId);
      }

      const webFile = Platform.OS === 'web' ? (videoAsset as unknown as { file?: File }).file : undefined;
      const CHUNK_THRESHOLD_BYTES = 5 * 1024 * 1024;

      if (webFile && webFile.size > CHUNK_THRESHOLD_BYTES) {
        const chunkSize = 4 * 1024 * 1024;
        const initRes = await userApi.videos.initChunkUpload(videoId, {
          originalName: webFile.name || `vyonex-${Date.now()}.mp4`,
          mimeType: webFile.type || 'video/mp4',
          totalSizeBytes: webFile.size,
          chunkSizeBytes: chunkSize,
        });
        const { sessionId, totalChunks } = initRes.data;
        try {
          for (let i = 0; i < totalChunks; i++) {
            const slice = webFile.slice(i * chunkSize, (i + 1) * chunkSize);
            const partForm = new FormData();
            (partForm as unknown as { append: (k: string, v: Blob, n: string) => void }).append(
              'chunk',
              slice,
              `part-${i}.bin`,
            );
            await userApi.videos.uploadChunkPart(sessionId, i, partForm);
            setUploadProgress(Math.min(92, Math.round(((i + 1) / totalChunks) * 85) + 8));
          }
          await userApi.videos.completeChunkUpload(sessionId, {
            submitForReview: !thumbAsset,
            ...(trimStartSeconds !== undefined ? { trimStartSeconds } : {}),
            ...(trimEndSeconds !== undefined ? { trimEndSeconds } : {}),
          });
          if (thumbAsset) {
            const thumbForm = new FormData();
            if ((thumbAsset as unknown as { file?: File }).file) {
              thumbForm.append('thumbnail', (thumbAsset as unknown as { file: File }).file);
            }
            await userApi.videos.uploadMedia(videoId, thumbForm, () => setUploadProgress(96));
          }
        } catch (chunkErr) {
          await userApi.videos.abortChunkUpload(sessionId).catch(() => {});
          throw chunkErr;
        }
      } else {
        const formData = new FormData();
        if (webFile) {
          formData.append('video', webFile);
        } else {
          formData.append('video', {
            uri: videoAsset.uri,
            name: videoAsset.fileName || `vyonex-${Date.now()}.mp4`,
            type: videoAsset.mimeType || 'video/mp4',
          } as unknown as Blob);
        }

        if (thumbAsset) {
          if (Platform.OS === 'web' && (thumbAsset as unknown as { file?: File }).file) {
            formData.append('thumbnail', (thumbAsset as unknown as { file: File }).file);
          } else {
            formData.append('thumbnail', {
              uri: thumbAsset.uri,
              name: thumbAsset.fileName || `thumb-${Date.now()}.jpg`,
              type: thumbAsset.mimeType || 'image/jpeg',
            } as unknown as Blob);
          }
        }

        await userApi.videos.uploadMedia(videoId, formData, (pct) => {
          setUploadProgress(Math.max(10, pct));
        });
      }

      let translationNote = '';
      if (enableTranslation && videoId) {
        const filteredSubTargets = autoDetectSpeech
          ? targetSubLangs
          : targetSubLangs.filter((c) => c !== selectedSourceCode);
        const filteredAudioTargets = autoDetectSpeech
          ? targetAudioLangs
          : targetAudioLangs.filter((c) => c !== selectedSourceCode);

        if (filteredSubTargets.length === 0) {
          translationNote = ` Note: ${language} (${selectedSourceCode}) is already your video's original language; select another target language in Translation Manager.`;
        } else {
          try {
            await userApi.videoTranslations.requestTranslation(videoId, {
              autoDetectLanguage: autoDetectSpeech,
              ...(autoDetectSpeech ? {} : { sourceLanguageCode: selectedSourceCode }),
              targetSubtitleLanguages: filteredSubTargets,
              generateDubbedAudio: generateDubbedAudio && filteredAudioTargets.length > 0,
              targetAudioLanguages: generateDubbedAudio ? filteredAudioTargets : [],
              style: 'PROFESSIONAL_BUSINESS',
              confirmQuotaEstimate: true,
            });
            translationNote = ` Multilingual job queued asynchronously (${filteredSubTargets.join(', ')}).`;
          } catch (trErr) {
            translationNote = ` Note: translation not queued (${trErr instanceof Error ? trErr.message : 'check quota'}).`;
          }
        }
      }

      setUploadProgress(100);
      setSuccessMsg(
        `Video uploaded and submitted to Super Admin moderation queue (PENDING_REVIEW).${translationNote}`,
      );
      setVideoAsset(null);
      setThumbAsset(null);
      setTitle('');
      setDescription('');
      setHashtagsText('');
      setTrimStartText('');
      setTrimEndText('');
      setDraftVideoId(null);
      await loadMyVideos();
      showToast('Video Submitted', 'Entered Super Admin moderation queue.', 'success');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — Tap Submit to retry.`
          : 'Upload interrupted. Tap Submit to retry.',
      );
    } finally {
      setUploading(false);
    }
  };

  const openAnalytics = async (videoId: string) => {
    const res = await userApi.videos.getAnalytics(videoId);
    setAnalyticsTarget(res.data);
  };

  const submitAppeal = async () => {
    if (!appealTarget || appealText.trim().length < 10) return;
    await userApi.videos.appeal(appealTarget.id, appealText.trim());
    setAppealTarget(null);
    setAppealText('');
    await loadMyVideos();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Publish Business Video</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          All uploads enter Super Admin moderation before appearing in public feeds.
        </Text>

        <VCard style={{ gap: 12 }}>
          <View style={styles.mediaRow}>
            <VButton
              title="Pick From Gallery"
              variant="outline"
              onPress={() => void pickVideoFromGallery()}
              style={{ flex: 1 }}
            />
            <VButton
              title="Record Video"
              variant="secondary"
              onPress={() => void recordVideoWithCamera()}
              style={{ flex: 1 }}
            />
          </View>

          {videoAsset && (
            <View style={styles.previewBox}>
              <Video
                ref={previewVideoRef}
                source={{ uri: videoAsset.uri }}
                useNativeControls
                shouldPlay={canPlayPreview ? undefined : false}
                resizeMode={ResizeMode.CONTAIN}
                style={styles.previewVideo}
              />
              <Text style={{ color: '#CBD5E1', fontSize: 11, padding: 8 }}>
                Selected: {videoAsset.fileName ?? 'video.mp4'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 8, paddingBottom: 8 }}>
                <View style={{ flex: 1 }}>
                  <VInput
                    label="Trim Start (sec)"
                    value={trimStartText}
                    onChangeText={setTrimStartText}
                    placeholder="0"
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <VInput
                    label="Trim End (sec)"
                    value={trimEndText}
                    onChangeText={setTrimEndText}
                    placeholder="Optional"
                    keyboardType="numeric"
                  />
                </View>
              </View>
            </View>
          )}

          <TouchableOpacity
            onPress={() => void pickThumbnail()}
            style={[styles.thumbBtn, { borderColor: theme.border, backgroundColor: theme.background }]}
          >
            {thumbAsset ? (
              <Image source={{ uri: thumbAsset.uri }} style={styles.thumbImg} />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="image-outline" size={20} color={theme.secondary} />
                <Text style={{ color: theme.secondary, fontWeight: '600', fontSize: 13 }}>
                  Select Optional Thumbnail (16:9)
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <VInput
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. How We Scaled Our B2B SaaS in 90 Days"
          />
          <VInput
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Describe key takeaways, opportunity, or pitch details..."
            multiline
          />

          <Text style={[styles.label, { color: theme.textPrimary }]}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {VIDEO_CATEGORIES.map((cat) => {
              const active = cat === category;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.secondary : theme.background,
                      borderColor: active ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.label, { color: theme.textPrimary }]}>Original Language</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = lang === language;
              return (
                <TouchableOpacity
                  key={lang}
                  onPress={() => handleSelectOriginalLanguage(lang)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.primary : theme.background,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                    {lang}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <VInput
            label="Hashtags"
            value={hashtagsText}
            onChangeText={setHashtagsText}
            placeholder="#startup #saas #b2b"
          />

          {/* Phase 6B Multilingual Configuration */}
          <View style={{ borderTopWidth: 1, borderColor: theme.border, paddingTop: 10, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.label, { color: theme.textPrimary, flex: 1 }]}>
                AI Multilingual Subtitles & Dubbing (Optional)
              </Text>
              <Switch value={enableTranslation} onValueChange={setEnableTranslation} />
            </View>
            {enableTranslation && (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Auto-detect spoken language
                  </Text>
                  <Switch value={autoDetectSpeech} onValueChange={setAutoDetectSpeech} />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Source: {language} ({selectedSourceCode}) · Auto-detect is OFF when original language is chosen
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '600' }}>
                  Target Subtitle Languages (excludes {selectedSourceCode})
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {TRANSLATION_LANGUAGE_CODES.filter((code) => autoDetectSpeech || code !== selectedSourceCode).map((code) => {
                    const active = targetSubLangs.includes(code);
                    return (
                      <TouchableOpacity
                        key={code}
                        onPress={() =>
                          setTargetSubLangs((prev) =>
                            prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
                          )
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.secondary : theme.background,
                            borderColor: active ? theme.secondary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                          {code}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Generate AI Dubbed Audio Tracks
                  </Text>
                  <Switch value={generateDubbedAudio} onValueChange={setGenerateDubbedAudio} />
                </View>

                {generateDubbedAudio && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {TRANSLATION_LANGUAGE_CODES.filter((code) => autoDetectSpeech || code !== selectedSourceCode).map((code) => {
                      const active = targetAudioLangs.includes(code);
                      return (
                        <TouchableOpacity
                          key={code}
                          onPress={() =>
                            setTargetAudioLangs((prev) =>
                              prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
                            )
                          }
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? theme.primary : theme.background,
                              borderColor: active ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                            {code} Audio
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}
              </>
            )}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <Text style={[styles.label, { color: theme.textPrimary, flex: 1 }]}>
                Allow Business Enquiries from this Video
              </Text>
              <Switch value={enquiriesEnabled} onValueChange={setEnquiriesEnabled} />
            </View>
          </View>

          {uploading && (
            <View style={{ gap: 6 }}>
              <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                Uploading & Submitting... {uploadProgress}%
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${uploadProgress}%` }]} />
              </View>
            </View>
          )}

          {error && (
            <View style={[styles.msgBox, { backgroundColor: theme.dangerSoft }]}>
              <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>
            </View>
          )}

          {successMsg && (
            <View style={{ gap: 10 }}>
              <VSuccessBanner title="Upload Submitted" subtitle={successMsg} />
              {onUploadSuccess && (
                <VButton
                  title="Return to Business Feed"
                  variant="secondary"
                  onPress={onUploadSuccess}
                  leftIcon={<Ionicons name="home-outline" size={16} color="#FFFFFF" />}
                />
              )}
            </View>
          )}

          <VButton
            title={draftVideoId ? 'Retry Upload & Submit' : 'Upload & Submit for Moderation'}
            onPress={() => void handleSubmit()}
            loading={uploading}
          />
        </VCard>

        {/* Creator Videos & Moderation Status */}
        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          My Uploaded Videos ({myVideos.length})
        </Text>

        {myVideos.map((v) => (
          <VCard key={v.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                {v.title}
              </Text>
              <VBadge
                label={v.status}
                tone={
                  v.status === 'PUBLISHED'
                    ? 'success'
                    : v.status === 'REJECTED' || v.status === 'FAILED'
                      ? 'warning'
                      : 'blue'
                }
              />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {v.category} · {v.originalLanguage} · {formatDurationSeconds(v.durationSeconds)} ·{' '}
              {formatCompactCount(v.viewsCount)} views
            </Text>
            {v.rejectionReason && (
              <Text style={{ color: theme.danger, fontSize: 12 }}>
                Rejection reason: {v.rejectionReason}
              </Text>
            )}
            {v.processingError && (
              <Text style={{ color: theme.danger, fontSize: 12 }}>
                Processing error: {v.processingError}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(v.status === 'FAILED' || v.status === 'PROCESSING') && (
                <VButton
                  title="Retry Processing"
                  variant="secondary"
                  onPress={async () => {
                    try {
                      await userApi.videos.retryProcessing(v.id);
                      await loadMyVideos();
                      showToast('Processing Complete', 'Video processed and queued for moderation.', 'success');
                    } catch (err) {
                      showToast(
                        'Processing Failed',
                        err instanceof Error ? err.message : 'Unable to retry video processing',
                        'error',
                      );
                      await loadMyVideos();
                    }
                  }}
                  style={{ flex: 1, height: 38 }}
                />
              )}
              <VButton
                title="Analytics"
                variant="outline"
                onPress={() => void openAnalytics(v.id)}
                style={{ flex: 1, height: 38 }}
              />
              {onOpenTranslationManager && (
                <VButton
                  title="Translations"
                  variant="outline"
                  onPress={() => onOpenTranslationManager(v.id)}
                  style={{ flex: 1, height: 38 }}
                />
              )}
              {v.status === 'REJECTED' && (
                <VButton
                  title="Appeal Decision"
                  onPress={() => {
                    setAppealTarget(v);
                    setAppealText('');
                  }}
                  style={{ flex: 1, height: 38 }}
                />
              )}
            </View>
          </VCard>
        ))}
      </ScrollView>

      {/* Video Analytics Modal */}
      <Modal visible={Boolean(analyticsTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Video Performance Analytics
            </Text>
            {analyticsTarget && (
              <View style={{ gap: 6 }}>
                <Text style={{ color: theme.textSecondary }}>
                  Impressions: {analyticsTarget.impressions}
                </Text>
                <Text style={{ color: theme.textSecondary }}>
                  Starts: {analyticsTarget.starts}
                </Text>
                <Text style={{ color: theme.textSecondary }}>
                  Qualified Views (≥3s): {analyticsTarget.qualifiedViews}
                </Text>
                <Text style={{ color: theme.textSecondary }}>
                  Avg Watch Duration: {analyticsTarget.avgWatchDurationSeconds}s
                </Text>
                <Text style={{ color: theme.textSecondary }}>
                  Completion Rate: {analyticsTarget.completionRate}%
                </Text>
                <Text style={{ color: theme.textSecondary }}>
                  Likes: {analyticsTarget.likesCount} · Comments: {analyticsTarget.commentsCount} ·
                  Shares: {analyticsTarget.sharesCount} · Saves: {analyticsTarget.savesCount}
                </Text>
              </View>
            )}
            <VButton title="Close" onPress={() => setAnalyticsTarget(null)} />
          </VCard>
        </View>
      </Modal>

      {/* Appeal Modal */}
      <Modal visible={Boolean(appealTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Appeal Rejection
            </Text>
            <VInput
              label="Explanation for Super Admin"
              placeholder="Explain the corrections or business context..."
              value={appealText}
              onChangeText={setAppealText}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setAppealTarget(null)}
                style={{ flex: 1 }}
              />
              <VButton title="Submit Appeal" onPress={() => void submitAppeal()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -6 },
  mediaRow: { flexDirection: 'row', gap: 10 },
  previewBox: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  previewVideo: { width: '100%', height: 200 },
  thumbBtn: {
    height: 76,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: '100%', height: '100%' },
  label: { fontSize: 13, fontWeight: '600' },
  chips: { gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#356DF3' },
  msgBox: { padding: 12, borderRadius: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
