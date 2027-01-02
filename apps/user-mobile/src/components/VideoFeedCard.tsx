import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { AVPlaybackStatus, Audio, ResizeMode, Video } from 'expo-av';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { MOTION, SHADOWS } from '@vyonex/design-tokens';
import {
  LanguagePreferenceItem,
  SubtitleCue,
  TRANSLATION_LANGUAGE_CODES,
  TranslationJobItem,
  TranslationLanguageCode,
  VideoItem,
  VideoTranslationOverviewResponse,
  toTranslationLanguageCode,
} from '@vyonex/shared-types';
import { formatCompactCount, getRoleLabel } from '@vyonex/shared-utils';
import { RewardBadge } from './RewardBadge';
import { EnquiryFormModal } from './EnquiryFormModal';
import { VAvatar, useReducedMotion } from './ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

let cachedViewerPrefs: LanguagePreferenceItem | null = null;
async function loadViewerPrefsCached(): Promise<LanguagePreferenceItem | null> {
  if (cachedViewerPrefs) return cachedViewerPrefs;
  try {
    const res = await userApi.videoTranslations.getMyLanguagePreferences();
    cachedViewerPrefs = res.data;
    return cachedViewerPrefs;
  } catch {
    return null;
  }
}

interface VideoFeedCardProps {
  video: VideoItem;
  isActive: boolean;
  mode?: 'card' | 'reel';
  reelHeight?: number;
  isMuted?: boolean;
  onToggleMute?: () => void;
  onOpenComments: (video: VideoItem) => void;
  onOpenCreator: (userId: string) => void;
  onVideoUpdated: (updated: VideoItem) => void;
  onFollowToggled: (creatorId: string, following: boolean) => void;
  onReportVideo: (video: VideoItem) => void;
}

export const VideoFeedCard: React.FC<VideoFeedCardProps> = ({
  video,
  isActive,
  mode = 'card',
  reelHeight,
  isMuted: controlledMuted,
  onToggleMute,
  onOpenComments,
  onOpenCreator,
  onVideoUpdated,
  onFollowToggled,
  onReportVideo,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { height: windowHeight } = useWindowDimensions();
  const playerHeight = Math.min(340, Math.max(200, Math.round(windowHeight * 0.4)));
  const isOwnVideo = user?.id === video.creatorId;
  const reducedMotion = useReducedMotion();
  const likeScale = useRef(new Animated.Value(1)).current;
  const saveScale = useRef(new Animated.Value(1)).current;
  const triggerBounce = (anim: Animated.Value) => {
    if (reducedMotion) return;
    Animated.sequence([
      Animated.timing(anim, { toValue: 1.24, duration: MOTION.fastMs, useNativeDriver: true }),
      Animated.timing(anim, { toValue: 1, duration: MOTION.fastMs, useNativeDriver: true }),
    ]).start();
  };
  const videoRef = useRef<Video>(null);
  const [localMuted, setLocalMuted] = useState(false);
  const muted = controlledMuted ?? localMuted;
  const handleToggleMute = () => {
    if (onToggleMute) onToggleMute();
    else setLocalMuted((m) => !m);
  };
  const [pausedByUser, setPausedByUser] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const resolvedVideoUrl = resolveMediaUrl(video.videoUrl);
  const resolvedThumbnailUrl = resolveMediaUrl(video.thumbnailUrl);

  useEffect(() => {
    setVideoError(false);
  }, [resolvedVideoUrl]);

  // Reset per-video track state when list cells recycle across videos
  useEffect(() => {
    setActiveSubLang('OFF');
    setActiveAudioLang('ORIGINAL');
    setSubCues([]);
    setSubRtl(false);
    setSubAiLabel(null);
    setCurrentPosMs(0);
    setProgress(0);
    setPausedByUser(false);
    setCaptionExpanded(false);
    setLangStatusMsg(null);
    userOverrodeLangRef.current = false;
    lastPosRef.current = 0;
    recordedStartRef.current = false;
    recordedQualifiedRef.current = false;
    recordedCompleteRef.current = false;
    sessionKeyRef.current = `${video.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (dubbedSoundRef.current) {
      void dubbedSoundRef.current.stopAsync().catch(() => {});
      void dubbedSoundRef.current.unloadAsync().catch(() => {});
      dubbedSoundRef.current = null;
    }
  }, [video.id]);
  const [progress, setProgress] = useState(0);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  // Multilingual Subtitles & Dubbed Audio state (Phase 6B + Stage 15)
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [langBusy, setLangBusy] = useState(false);
  const [langStatusMsg, setLangStatusMsg] = useState<string | null>(null);
  const [translationStage, setTranslationStage] = useState<
    'ORIGINAL' | 'REQUESTED' | 'PROCESSING' | 'READY' | 'UNAVAILABLE'
  >('ORIGINAL');
  const [liveSubLangs, setLiveSubLangs] = useState<TranslationLanguageCode[]>(
    (video.availableSubtitleLanguages ?? []) as TranslationLanguageCode[],
  );
  const [liveAudioLangs, setLiveAudioLangs] = useState<TranslationLanguageCode[]>(
    (video.availableAudioLanguages ?? []) as TranslationLanguageCode[],
  );
  const [translationOverview, setTranslationOverview] =
    useState<VideoTranslationOverviewResponse | null>(null);
  const [preferredDefaultSub, setPreferredDefaultSub] = useState<TranslationLanguageCode | null>(null);
  const [activeSubLang, setActiveSubLang] = useState<'OFF' | 'ORIGINAL' | TranslationLanguageCode>('OFF');
  const [activeAudioLang, setActiveAudioLang] = useState<'ORIGINAL' | TranslationLanguageCode>('ORIGINAL');
  const [subCues, setSubCues] = useState<SubtitleCue[]>([]);
  const [subRtl, setSubRtl] = useState(false);
  const [subAiLabel, setSubAiLabel] = useState<string | null>(null);
  const [currentPosMs, setCurrentPosMs] = useState(0);
  const dubbedSoundRef = useRef<Audio.Sound | null>(null);
  const userOverrodeLangRef = useRef(false);
  const lastPosRef = useRef(0);

  const sessionKeyRef = useRef(`${video.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const recordedStartRef = useRef(false);
  const recordedQualifiedRef = useRef(false);
  const recordedCompleteRef = useRef(false);

  useEffect(() => {
    if (isActive) {
      setPausedByUser(false);
      void userApi.videos
        .recordAnalytics(video.id, {
          eventType: 'IMPRESSION',
          sessionKey: sessionKeyRef.current,
          watchDurationSeconds: 0,
        })
        .catch(() => {});
    } else {
      setFullScreenOpen(false);
      void videoRef.current?.pauseAsync().catch(() => {});
      void dubbedSoundRef.current?.pauseAsync().catch(() => {});
    }
  }, [isActive, video.id]);

  useEffect(() => {
    const playerRef = videoRef;
    return () => {
      void playerRef.current?.stopAsync().catch(() => {});
      void playerRef.current?.unloadAsync().catch(() => {});
      if (dubbedSoundRef.current) {
        void dubbedSoundRef.current.stopAsync().catch(() => {});
        void dubbedSoundRef.current.unloadAsync().catch(() => {});
        dubbedSoundRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setLiveSubLangs((video.availableSubtitleLanguages ?? []) as TranslationLanguageCode[]);
    setLiveAudioLangs((video.availableAudioLanguages ?? []) as TranslationLanguageCode[]);
    setTranslationOverview(null);
    setTranslationStage('ORIGINAL');
  }, [video.id, video.availableSubtitleLanguages, video.availableAudioLanguages]);

  const refreshTranslationOverview = async (): Promise<VideoTranslationOverviewResponse | null> => {
    try {
      const res = await userApi.videoTranslations.getVideoTranslations(video.id);
      const ov = res.data;
      setTranslationOverview(ov);

      const readySubCodes = ov.translations
        .filter((t) => t.status === 'READY' && !t.isDisabledByAdmin && t.hasSubtitles)
        .map((t) => t.targetLanguageCode);
      const readyAudioCodes = ov.translations
        .filter(
          (t) =>
            t.status === 'READY' &&
            !t.isDisabledByAdmin &&
            t.hasDubbedAudio &&
            Boolean(t.dubbedAudioUrl),
        )
        .map((t) => t.targetLanguageCode);

      const mergedSubs = Array.from(
        new Set<TranslationLanguageCode>([
          ...((video.availableSubtitleLanguages ?? []) as TranslationLanguageCode[]),
          ...(ov.transcript && ov.transcript.segments.length > 0 && ov.originalLanguageCode
            ? [ov.originalLanguageCode]
            : []),
          ...readySubCodes,
        ]),
      );
      setLiveSubLangs(mergedSubs);
      setLiveAudioLangs(readyAudioCodes);
      return ov;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!isActive || !langModalOpen) return;
    void refreshTranslationOverview();
    const timer = setInterval(() => {
      void refreshTranslationOverview();
    }, 4500);
    return () => clearInterval(timer);
  }, [isActive, langModalOpen, video.id]);

  const selectSubtitleLanguage = async (
    choice: 'OFF' | 'ORIGINAL' | TranslationLanguageCode,
    overrideAvailable?: TranslationLanguageCode[],
  ) => {
    setActiveSubLang(choice);
    setLangStatusMsg(null);
    if (choice === 'OFF') {
      setSubCues([]);
      setSubAiLabel(null);
      setLangStatusMsg('Subtitles turned off.');
      return;
    }
    const available = overrideAvailable ?? liveSubLangs;
    const origCode = toTranslationLanguageCode(video.originalLanguage, 'EN');
    const code = choice === 'ORIGINAL'
      ? (available.includes(origCode) ? origCode : available[0])
      : choice;
    if (!code) {
      setSubCues([]);
      setActiveSubLang('OFF');
      setTranslationStage('ORIGINAL');
      setLangStatusMsg(`No subtitle cues available for ${video.originalLanguage} yet.`);
      return;
    }
    setLangBusy(true);
    try {
      const res = await userApi.videoTranslations.getSubtitles(
        video.id,
        code as TranslationLanguageCode,
        'VTT',
      );
      setSubCues(res.data.cues);
      setSubRtl(res.data.rtl);
      setSubAiLabel(res.data.aiGeneratedLabel);
      setTranslationStage('READY');
      setLangStatusMsg(
        liveAudioLangs.includes(code)
          ? `Translation ready: ${code} subtitles active (${res.data.cues.length} cues). Dubbed ${code} audio is also available below.`
          : `Translation ready: ${code} subtitles active (${res.data.cues.length} cues). Audio remains Original (${video.originalLanguage}).`,
      );
    } catch {
      setSubCues([]);
      setActiveSubLang('OFF');
      setTranslationStage('UNAVAILABLE');
      setLangStatusMsg(`No subtitle cues available for ${code} yet.`);
    } finally {
      setLangBusy(false);
    }
  };

  const findRelevantJobForLang = (
    jobs: TranslationJobItem[],
    code: TranslationLanguageCode,
  ): TranslationJobItem | undefined =>
    jobs.find((j) => j.targetSubtitleLanguages.includes(code));

  const setDefaultViewingLanguage = async (code: TranslationLanguageCode) => {
    setLangBusy(true);
    setLangStatusMsg(null);
    try {
      const res = await userApi.videoTranslations.updateMyLanguagePreferences({
        preferredSubtitleLanguage: code,
        fallbackLanguage: code,
        autoEnableSubtitles: true,
      });
      cachedViewerPrefs = res.data;
      setPreferredDefaultSub(code);

      const origCode = toTranslationLanguageCode(video.originalLanguage, 'EN');
      const overview = await refreshTranslationOverview();
      const readySubs = overview
        ? overview.translations
            .filter((t) => t.status === 'READY' && !t.isDisabledByAdmin && t.hasSubtitles)
            .map((t) => t.targetLanguageCode)
        : liveSubLangs;

      if (readySubs.includes(code) || liveSubLangs.includes(code)) {
        await selectSubtitleLanguage(code, Array.from(new Set([...liveSubLangs, ...readySubs])));
        return;
      }

      if (code === origCode) {
        setSubCues([]);
        setActiveSubLang('OFF');
        setTranslationStage('ORIGINAL');
        setLangStatusMsg(
          `Preferred language updated to ${code}. Playing Original (${video.originalLanguage}) audio.`,
        );
        return;
      }

      const existingJob = overview ? findRelevantJobForLang(overview.jobs, code) : undefined;
      if (existingJob && ['QUEUED', 'AUDIO_EXTRACTING', 'LANGUAGE_DETECTING', 'TRANSCRIBING', 'TRANSLATING', 'GENERATING_SUBTITLES', 'GENERATING_AUDIO', 'VALIDATING'].includes(existingJob.status)) {
        setTranslationStage(existingJob.status === 'QUEUED' ? 'REQUESTED' : 'PROCESSING');
        setLangStatusMsg(
          `Translation ${existingJob.status === 'QUEUED' ? 'requested' : 'processing'} for ${code} (${existingJob.progressPercent}% · ${existingJob.currentStepLabel}). Playing Original (${video.originalLanguage}) meanwhile.`,
        );
        return;
      }

      if (overview && overview.providerConfigured === false) {
        setTranslationStage('UNAVAILABLE');
        setLangStatusMsg(
          `Preference saved (${code}). Translation unavailable: ${overview.providerStatusReason || 'Translation provider is not configured on the server.'} Playing Original (${video.originalLanguage}) audio.`,
        );
        return;
      }

      try {
        const reqRes = await userApi.videoTranslations.requestViewerTranslation(video.id, code);
        if (reqRes.data.outcome === 'ALREADY_READY') {
          const fresh = await refreshTranslationOverview();
          const refreshedSubs =
            fresh?.translations
              .filter((t) => t.status === 'READY' && !t.isDisabledByAdmin && t.hasSubtitles)
              .map((t) => t.targetLanguageCode) ?? [];
          await selectSubtitleLanguage(code, Array.from(new Set([...liveSubLangs, ...refreshedSubs])));
        } else if (reqRes.data.outcome === 'ORIGINAL_LANGUAGE') {
          setTranslationStage('ORIGINAL');
          setLangStatusMsg(`Playing Original (${video.originalLanguage}) audio.`);
        } else {
          const job = reqRes.data.job;
          setTranslationStage(job?.status === 'QUEUED' ? 'REQUESTED' : 'PROCESSING');
          setLangStatusMsg(
            reqRes.data.outcome === 'QUEUED'
              ? `Translation requested for ${code}. Subtitles will appear automatically once processing finishes.`
              : `Translation processing for ${code} (${job?.progressPercent ?? 0}% · ${job?.currentStepLabel ?? 'In progress'}).`,
          );
          await refreshTranslationOverview();
        }
      } catch (reqErr) {
        setTranslationStage('UNAVAILABLE');
        const msg =
          reqErr instanceof Error
            ? reqErr.message
            : `Unable to start ${code} translation right now.`;
        setLangStatusMsg(
          `Preference saved (${code}). Translation unavailable: ${msg}. Audio remains Original (${video.originalLanguage}).`,
        );
      }
    } catch (err) {
      setTranslationStage('UNAVAILABLE');
      setLangStatusMsg(err instanceof Error ? err.message : 'Unable to save preferred language.');
    } finally {
      setLangBusy(false);
    }
  };

  const selectAudioLanguage = async (choice: 'ORIGINAL' | TranslationLanguageCode) => {
    if (dubbedSoundRef.current) {
      await dubbedSoundRef.current.unloadAsync().catch(() => {});
      dubbedSoundRef.current = null;
    }
    setActiveAudioLang(choice);
    setLangStatusMsg(null);
    if (choice === 'ORIGINAL') {
      setTranslationStage(activeSubLang === 'OFF' ? 'ORIGINAL' : 'READY');
      setLangStatusMsg(`Switched to Original (${video.originalLanguage}) audio.`);
      return;
    }
    if (!liveAudioLangs.includes(choice)) {
      setActiveAudioLang('ORIGINAL');
      setLangStatusMsg(
        `Dubbed ${choice} audio is not available yet. Playing Original (${video.originalLanguage}) audio.`,
      );
      return;
    }

    setLangBusy(true);
    try {
      const res = await userApi.videoTranslations.getDubbedAudio(video.id, choice);
      const { sound } = await Audio.Sound.createAsync(
        { uri: resolveMediaUrl(res.data.audioUrl) ?? res.data.audioUrl },
        {
          shouldPlay: isActive && !pausedByUser,
          positionMillis: lastPosRef.current,
          isMuted: muted,
        },
      );
      dubbedSoundRef.current = sound;
      setTranslationStage('READY');
      setLangStatusMsg(`Playing ${choice} AI dubbed audio track.`);
    } catch {
      setActiveAudioLang('ORIGINAL');
      setLangStatusMsg(`Dubbed ${choice} audio unavailable; reverted to Original (${video.originalLanguage}).`);
    } finally {
      setLangBusy(false);
    }
  };

  // Enable valid subtitles by default and apply viewer language preferences unless overridden
  useEffect(() => {
    if (!isActive || userOverrodeLangRef.current) return;
    const availSubs = liveSubLangs;
    const availAudio = liveAudioLangs;
    const origCode = toTranslationLanguageCode(video.originalLanguage, 'EN');
    if (availSubs.length === 0 && availAudio.length === 0) return;

    const defaultSubLang =
      availSubs.length > 0
        ? availSubs.includes(origCode)
          ? origCode
          : availSubs[0]
        : null;

    if (defaultSubLang) {
      void selectSubtitleLanguage(defaultSubLang);
    }

    void loadViewerPrefsCached().then((prefs) => {
      if (!prefs || userOverrodeLangRef.current) return;
      if (availSubs.length > 0) {
        if (!prefs.autoEnableSubtitles || prefs.preferredSubtitleLanguage === 'OFF') {
          void selectSubtitleLanguage('OFF');
        } else {
          const wanted = prefs.preferredSubtitleLanguage;
          if (wanted === 'ORIGINAL' && availSubs.includes(origCode)) {
            if (defaultSubLang !== origCode) void selectSubtitleLanguage(origCode);
          } else if (wanted !== 'ORIGINAL' && availSubs.includes(wanted)) {
            if (defaultSubLang !== wanted) void selectSubtitleLanguage(wanted);
          } else if (availSubs.includes(prefs.fallbackLanguage) && defaultSubLang !== prefs.fallbackLanguage) {
            void selectSubtitleLanguage(prefs.fallbackLanguage);
          }
        }
      }
      if (
        prefs.useTranslatedAudioByDefault &&
        prefs.preferredAudioLanguage !== 'ORIGINAL' &&
        availAudio.includes(prefs.preferredAudioLanguage)
      ) {
        void selectAudioLanguage(prefs.preferredAudioLanguage);
      }
    });
  }, [isActive, video.id, liveSubLangs, liveAudioLangs]);

  const renderSubtitleOverlay = (fullscreen = false, reelLayout = false) => {
    const activeCue =
      activeSubLang !== 'OFF'
        ? subCues.find((c) => currentPosMs >= c.startMs && currentPosMs <= c.endMs)
        : undefined;
    if (!activeCue) return null;
    const originalCode = toTranslationLanguageCode(video.originalLanguage, 'EN');
    return (
      <View
        style={[
          styles.subtitleOverlay,
          reelLayout ? { bottom: captionExpanded ? 196 : 146, right: 78 } : null,
          fullscreen ? { bottom: 92 } : null,
        ]}
        pointerEvents="none"
      >
        <Text
          style={[
            styles.subtitleText,
            { writingDirection: subRtl ? 'rtl' : 'ltr' },
          ]}
        >
          {activeCue.text}
        </Text>
        <Text style={styles.subtitleBadge}>
          {activeSubLang === originalCode
            ? `${activeSubLang} · Original Subtitle`
            : `${activeSubLang} · ${subAiLabel ? 'AI Subtitle' : 'Subtitle'}`}
        </Text>
      </View>
    );
  };

  const handleStatusUpdate = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) {
      if ('error' in status && status.error) {
        setVideoError(true);
      }
      return;
    }

    setBuffering(status.isBuffering);
    const durationMs = status.durationMillis ?? 0;
    const positionMs = status.positionMillis ?? 0;
    lastPosRef.current = positionMs;
    setCurrentPosMs(positionMs);
    if (durationMs > 0) {
      setProgress(Math.min(1, positionMs / durationMs));
    }

    if (dubbedSoundRef.current) {
      const sound = dubbedSoundRef.current;
      void sound.setIsMutedAsync(muted).catch(() => {});
      void sound
        .getStatusAsync()
        .then(async (dubStatus) => {
          if (!dubStatus.isLoaded) return;
          if (Math.abs((dubStatus.positionMillis ?? 0) - positionMs) > 650) {
            await sound.setPositionAsync(positionMs).catch(() => {});
          }
          if (status.isPlaying && !pausedByUser) {
            if (!dubStatus.isPlaying) await sound.playAsync().catch(() => {});
          } else if (dubStatus.isPlaying) {
            await sound.pauseAsync().catch(() => {});
          }
        })
        .catch(() => {});
    }

    const watchSec = Math.floor(positionMs / 1000);
    if (status.isPlaying && !recordedStartRef.current) {
      recordedStartRef.current = true;
      void userApi.videos
        .recordAnalytics(video.id, {
          eventType: 'START',
          watchDurationSeconds: watchSec,
          sessionKey: sessionKeyRef.current,
        })
        .catch(() => {});
    }

    if (watchSec >= 3 && !recordedQualifiedRef.current) {
      recordedQualifiedRef.current = true;
      void userApi.videos
        .recordAnalytics(video.id, {
          eventType: 'QUALIFIED_VIEW',
          watchDurationSeconds: watchSec,
          sessionKey: sessionKeyRef.current,
        })
        .catch(() => {});
    }

    if (status.didJustFinish && !recordedCompleteRef.current) {
      recordedCompleteRef.current = true;
      void userApi.videos
        .recordAnalytics(video.id, {
          eventType: 'COMPLETE',
          watchDurationSeconds: watchSec,
          sessionKey: sessionKeyRef.current,
        })
        .catch(() => {});
    }
  };

  const toggleLike = async () => {
    triggerBounce(likeScale);
    try {
      const res = video.isLiked
        ? await userApi.videos.unlike(video.id)
        : await userApi.videos.like(video.id);
      onVideoUpdated({
        ...video,
        isLiked: res.data.liked,
        likesCount: res.data.likesCount,
      });
    } catch {
      // Ignore transient errors
    }
  };

  const toggleSave = async () => {
    triggerBounce(saveScale);
    try {
      const res = video.isSaved
        ? await userApi.videos.unsave(video.id)
        : await userApi.videos.save(video.id);
      onVideoUpdated({
        ...video,
        isSaved: res.data.saved,
        savesCount: res.data.savesCount,
      });
    } catch {
      // Ignore transient errors
    }
  };

  const toggleFollow = async () => {
    try {
      const res = video.isFollowingCreator
        ? await userApi.social.unfollow(video.creatorId)
        : await userApi.social.follow(video.creatorId);
      onFollowToggled(video.creatorId, res.data.following);
    } catch {
      // Ignore self-follow or transient errors
    }
  };

  const handleShare = async () => {
    try {
      const res = await userApi.videos.trackShare(video.id);
      onVideoUpdated({ ...video, sharesCount: res.data.sharesCount });
      await Clipboard.setStringAsync(res.data.shareUrl);
      setShareFeedback('Link copied');
      setTimeout(() => setShareFeedback(null), 2000);
      await Share.share({
        title: video.title,
        message: `${video.title} on FIC VYONEX: ${res.data.shareUrl}`,
        url: res.data.shareUrl,
      }).catch(() => {});
    } catch {
      // Ignore share cancellation
    }
  };

  const renderPlayerViewport = (isReelMode: boolean) => (
    <View
      style={
        isReelMode
          ? [styles.reelViewport, { height: reelHeight ?? Math.max(480, windowHeight - 170) }]
          : [styles.playerBox, { height: playerHeight }]
      }
    >
      {resolvedVideoUrl && !videoError ? (
        <TouchableOpacity
          activeOpacity={0.96}
          style={styles.playerTouchable}
          onPress={() => setPausedByUser((p) => !p)}
        >
          <Video
            ref={videoRef}
            source={{ uri: resolvedVideoUrl }}
            posterSource={resolvedThumbnailUrl ? { uri: resolvedThumbnailUrl } : undefined}
            usePoster={Boolean(resolvedThumbnailUrl)}
            resizeMode={ResizeMode.COVER}
            isLooping
            shouldPlay={isActive && !pausedByUser && !fullScreenOpen}
            isMuted={muted || activeAudioLang !== 'ORIGINAL'}
            onPlaybackStatusUpdate={handleStatusUpdate}
            onError={() => setVideoError(true)}
            style={styles.video}
          />
          {buffering && (
            <View style={styles.overlayCenter}>
              <ActivityIndicator color="#FFFFFF" size="large" />
            </View>
          )}
          {pausedByUser && !buffering && (
            <View style={styles.overlayCenter}>
              <View style={styles.playCircle}>
                <Ionicons name="play" size={28} color="#FFFFFF" />
              </View>
            </View>
          )}
        </TouchableOpacity>
      ) : (
        <View style={styles.errorBox}>
          <Ionicons name="videocam-off-outline" size={32} color="#94A3B8" />
          <Text style={styles.errorText}>Video stream unavailable</Text>
          {resolvedVideoUrl && (
            <TouchableOpacity
              onPress={() => setVideoError(false)}
              style={{
                marginTop: 4,
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: 'rgba(53, 109, 243, 0.22)',
                borderWidth: 1,
                borderColor: 'rgba(96, 165, 250, 0.5)',
              }}
            >
              <Text style={{ color: '#93C5FD', fontSize: 12, fontWeight: '700' }}>
                Retry Stream
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {isReelMode && (
        <>
          <LinearGradient
            colors={['rgba(11,18,32,0.58)', 'rgba(11,18,32,0)']}
            style={styles.reelTopScrim}
            pointerEvents="none"
          />
          <LinearGradient
            colors={['rgba(11,18,32,0)', 'rgba(11,18,32,0.86)']}
            style={styles.reelBottomScrim}
            pointerEvents="none"
          />
        </>
      )}

      {/* Top Badges */}
      <View style={styles.topOverlay}>
        <View style={styles.pillDark}>
          <Text style={styles.pillText}>{video.category}</Text>
        </View>
        <View style={styles.pillDark}>
          <Text style={styles.pillText}>{video.originalLanguage}</Text>
        </View>
      </View>

      {isReelMode && (
        <View style={styles.reelTopRightControls}>
          <TouchableOpacity
            onPress={() => setLangModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Subtitles and Audio Language"
            style={styles.ctrlBtn}
          >
            <Ionicons name="language-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleToggleMute}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute video' : 'Mute video'}
            style={styles.ctrlBtn}
          >
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFullScreenOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Fullscreen playback"
            style={styles.ctrlBtn}
          >
            <Ionicons name="expand-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      )}

      {/* Active Subtitle Overlay */}
      {renderSubtitleOverlay(false, isReelMode)}

      {!isReelMode && (
        <View style={styles.bottomControls}>
          <TouchableOpacity onPress={() => setLangModalOpen(true)} style={styles.ctrlBtn}>
            <Ionicons name="language-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleToggleMute} style={styles.ctrlBtn}>
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setFullScreenOpen(true)} style={styles.ctrlBtn}>
            <Ionicons name="expand-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      )}

      {isReelMode && (
        <>
          <View style={styles.reelRightRail}>
            <TouchableOpacity
              style={styles.reelRailBtn}
              accessibilityRole="button"
              accessibilityLabel={video.isLiked ? 'Unlike video' : 'Like video'}
              onPress={() => void toggleLike()}
            >
              <Animated.View style={{ transform: [{ scale: likeScale }] }}>
                <Ionicons
                  name={video.isLiked ? 'heart' : 'heart-outline'}
                  size={25}
                  color={video.isLiked ? '#F87171' : '#FFFFFF'}
                />
              </Animated.View>
              <Text style={styles.reelRailLabel}>{formatCompactCount(video.likesCount)}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.reelRailBtn}
              accessibilityRole="button"
              accessibilityLabel="Open comments"
              onPress={() => onOpenComments(video)}
            >
              <Ionicons name="chatbubble-outline" size={23} color="#FFFFFF" />
              <Text style={styles.reelRailLabel}>{formatCompactCount(video.commentsCount)}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.reelRailBtn}
              accessibilityRole="button"
              accessibilityLabel="Share video"
              onPress={() => void handleShare()}
            >
              <Ionicons name="share-social-outline" size={23} color="#FFFFFF" />
              <Text style={styles.reelRailLabel}>
                {shareFeedback ?? formatCompactCount(video.sharesCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.reelRailBtn}
              accessibilityRole="button"
              accessibilityLabel={video.isSaved ? 'Remove bookmark' : 'Save video'}
              onPress={() => void toggleSave()}
            >
              <Animated.View style={{ transform: [{ scale: saveScale }] }}>
                <Ionicons
                  name={video.isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={23}
                  color={video.isSaved ? '#35C9D0' : '#FFFFFF'}
                />
              </Animated.View>
              <Text style={styles.reelRailLabel}>{formatCompactCount(video.savesCount)}</Text>
            </TouchableOpacity>

            {!isOwnVideo && video.enquiriesEnabled !== false && (
              <TouchableOpacity
                style={styles.reelRailBtn}
                accessibilityRole="button"
                accessibilityLabel="Send Business Enquiry"
                onPress={() => setEnquiryOpen(true)}
              >
                <Ionicons name="briefcase-outline" size={22} color="#35C9D0" />
                <Text style={[styles.reelRailLabel, { color: '#35C9D0' }]}>Enquire</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.reelRailBtn}
              accessibilityRole="button"
              accessibilityLabel="Report video"
              onPress={() => onReportVideo(video)}
            >
              <Ionicons name="flag-outline" size={20} color="#CBD5E1" />
            </TouchableOpacity>
          </View>

          <View style={styles.reelBottomMeta}>
            <View style={styles.reelCreatorLine}>
              <TouchableOpacity
                onPress={() => onOpenCreator(video.creatorId)}
                style={styles.reelCreatorTap}
                activeOpacity={0.85}
              >
                <VAvatar
                  name={video.creator.fullName}
                  imageUrl={video.creator.avatarUrl}
                  size="sm"
                  verified={video.creator.isVerified}
                />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.reelCreatorName} numberOfLines={1}>
                      {video.creator.fullName}
                    </Text>
                    {video.creator.rewardLevel && video.creator.rewardBadgeVisible !== false && (
                      <RewardBadge level={video.creator.rewardLevel} compact />
                    )}
                  </View>
                  <Text style={styles.reelCreatorSub} numberOfLines={1}>
                    @{video.creator.username} · {getRoleLabel(video.creator.activeRole)}
                  </Text>
                </View>
              </TouchableOpacity>

              {!isOwnVideo && (
                <TouchableOpacity
                  onPress={() => void toggleFollow()}
                  style={[
                    styles.reelFollowBtn,
                    {
                      backgroundColor: video.isFollowingCreator
                        ? 'rgba(255,255,255,0.16)'
                        : '#356DF3',
                      borderColor: video.isFollowingCreator
                        ? 'rgba(255,255,255,0.5)'
                        : '#356DF3',
                    },
                  ]}
                >
                  <Text style={styles.reelFollowText}>
                    {video.isFollowingCreator ? 'Following' : 'Follow'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => setCaptionExpanded((prev) => !prev)}
            >
              <Text style={styles.reelTitle} numberOfLines={captionExpanded ? 3 : 1}>
                {video.title}
              </Text>
              {Boolean(video.description) && (
                <Text style={styles.reelDesc} numberOfLines={captionExpanded ? 6 : 2}>
                  {video.description}
                </Text>
              )}
            </TouchableOpacity>

            {video.hashtags.length > 0 && (
              <Text style={styles.reelHashtags} numberOfLines={1}>
                {video.hashtags.map((h) => `#${h}`).join('  ')}
              </Text>
            )}
          </View>
        </>
      )}

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
      </View>
    </View>
  );

  return (
    <View
      style={
        mode === 'reel'
          ? { width: '100%', backgroundColor: '#0B1220' }
          : [styles.card, SHADOWS.sm, { backgroundColor: theme.surface, borderColor: theme.border }]
      }
    >
      {mode === 'reel' ? (
        renderPlayerViewport(true)
      ) : (
        <>
          {/* Creator Header */}
          <View style={styles.creatorRow}>
            <TouchableOpacity
              style={styles.creatorLeft}
              onPress={() => onOpenCreator(video.creatorId)}
            >
              <VAvatar
                name={video.creator.fullName}
                imageUrl={video.creator.avatarUrl}
                size="md"
                storyRing
                verified={video.creator.isVerified}
              />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.creatorName, { color: theme.textPrimary }]} numberOfLines={1}>
                    {video.creator.fullName}
                  </Text>
                  {video.creator.rewardLevel && video.creator.rewardBadgeVisible !== false && (
                    <RewardBadge level={video.creator.rewardLevel} compact />
                  )}
                </View>
                <Text style={[styles.creatorSub, { color: theme.textSecondary }]} numberOfLines={1}>
                  @{video.creator.username} · {getRoleLabel(video.creator.activeRole)}
                </Text>
              </View>
            </TouchableOpacity>

            {!isOwnVideo && (
              <TouchableOpacity
                onPress={() => void toggleFollow()}
                style={[
                  styles.followBtn,
                  {
                    backgroundColor: video.isFollowingCreator ? theme.background : theme.secondary,
                    borderColor: theme.secondary,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: video.isFollowingCreator ? theme.secondary : '#FFFFFF',
                  }}
                >
                  {video.isFollowingCreator ? 'Following' : 'Follow'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {renderPlayerViewport(false)}

          {/* Metadata & Description */}
          <View style={styles.metaBlock}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>{video.title}</Text>
            <Text style={[styles.desc, { color: theme.textSecondary }]} numberOfLines={3}>
              {video.description}
            </Text>
            {video.hashtags.length > 0 && (
              <Text style={[styles.hashtags, { color: theme.secondary }]} numberOfLines={1}>
                {video.hashtags.map((h) => `#${h}`).join('  ')}
              </Text>
            )}
          </View>

          {/* Action Rail */}
          <View style={[styles.actionRail, { borderTopColor: theme.border }]}>
            <TouchableOpacity
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel={video.isLiked ? 'Unlike video' : 'Like video'}
              onPress={() => void toggleLike()}
            >
              <Animated.View style={{ transform: [{ scale: likeScale }] }}>
                <Ionicons
                  name={video.isLiked ? 'heart' : 'heart-outline'}
                  size={20}
                  color={video.isLiked ? theme.danger : theme.textSecondary}
                />
              </Animated.View>
              <Text style={[styles.actionCount, { color: theme.textSecondary }]}>
                {formatCompactCount(video.likesCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel="Open comments"
              onPress={() => onOpenComments(video)}
            >
              <Ionicons name="chatbubble-outline" size={19} color={theme.textSecondary} />
              <Text style={[styles.actionCount, { color: theme.textSecondary }]}>
                {formatCompactCount(video.commentsCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel="Share video"
              onPress={() => void handleShare()}
            >
              <Ionicons name="share-social-outline" size={19} color={theme.textSecondary} />
              <Text style={[styles.actionCount, { color: theme.textSecondary }]}>
                {shareFeedback ?? formatCompactCount(video.sharesCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel={video.isSaved ? 'Remove bookmark' : 'Save video'}
              onPress={() => void toggleSave()}
            >
              <Animated.View style={{ transform: [{ scale: saveScale }] }}>
                <Ionicons
                  name={video.isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={19}
                  color={video.isSaved ? theme.secondary : theme.textSecondary}
                />
              </Animated.View>
              <Text style={[styles.actionCount, { color: theme.textSecondary }]}>
                {formatCompactCount(video.savesCount)}
              </Text>
            </TouchableOpacity>

            {!isOwnVideo && video.enquiriesEnabled !== false && (
              <TouchableOpacity
                style={styles.actionBtn}
                accessibilityRole="button"
                accessibilityLabel="Send Business Enquiry"
                onPress={() => setEnquiryOpen(true)}
              >
                <Ionicons name="briefcase-outline" size={18} color={theme.secondary} />
                <Text style={[styles.actionCount, { color: theme.secondary }]}>
                  Enquire
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel="Report video"
              onPress={() => onReportVideo(video)}
            >
              <Ionicons name="flag-outline" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Language Selection Modal (Subtitles & Audio Tracks) */}
      <Modal
        visible={langModalOpen}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'slide'}
        onRequestClose={() => setLangModalOpen(false)}
      >
        <View style={styles.langBackdrop}>
          <View style={[styles.langSheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.nameRow}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                Subtitles & Audio Language
              </Text>
              <TouchableOpacity onPress={() => setLangModalOpen(false)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 10 }}>
              Video Subtitles ({translationStage === 'ORIGINAL'
                ? 'Original audio'
                : translationStage === 'REQUESTED'
                ? 'Translation requested'
                : translationStage === 'PROCESSING'
                ? 'Translation processing'
                : translationStage === 'READY'
                ? 'Translation ready'
                : 'Translation unavailable / failed'})
            </Text>
            {liveSubLangs.length > 0 ? (
              <View style={styles.langChipWrap}>
                {(['OFF', ...liveSubLangs] as const).map(
                  (opt) => {
                    const selected = activeSubLang === opt;
                    const originalCode = toTranslationLanguageCode(video.originalLanguage, 'EN');
                    return (
                      <TouchableOpacity
                        key={opt}
                        onPress={() => {
                          userOverrodeLangRef.current = true;
                          void selectSubtitleLanguage(opt);
                        }}
                        style={[
                          styles.langChip,
                          {
                            backgroundColor: selected ? theme.secondary : theme.background,
                            borderColor: selected ? theme.secondary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: selected ? '#FFF' : theme.textPrimary }}>
                          {opt === 'OFF' ? 'Off' : opt === originalCode ? `${opt} (Original)` : opt}
                        </Text>
                      </TouchableOpacity>
                    );
                  },
                )}
              </View>
            ) : (
              <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>
                No subtitle track generated for this video yet (Audio: {video.originalLanguage}).
              </Text>
            )}

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 12 }}>
              Preferred Viewing Language (All 11 Languages)
            </Text>
            <View style={styles.langChipWrap}>
              {TRANSLATION_LANGUAGE_CODES.map((code) => {
                const selected = preferredDefaultSub === code || activeSubLang === code;
                const readyMark = liveSubLangs.includes(code);
                return (
                  <TouchableOpacity
                    key={`pref-${code}`}
                    onPress={() => {
                      userOverrodeLangRef.current = true;
                      void setDefaultViewingLanguage(code);
                    }}
                    style={[
                      styles.langChip,
                      {
                        backgroundColor: selected ? theme.accent : theme.background,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: selected ? '#FFF' : theme.textPrimary }}>
                      {readyMark ? `${code} ✓` : code}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {translationOverview && translationOverview.jobs.length > 0 && (
              <View style={{ marginTop: 10, gap: 6 }}>
                {translationOverview.jobs.slice(0, 2).map((j) => {
                  const canCreatorRetry =
                    isOwnVideo && ['FAILED', 'PARTIALLY_COMPLETED', 'CANCELLED'].includes(j.status);
                  const viewerRetryCode = j.targetSubtitleLanguages[0];
                  const isActiveJob = [
                    'QUEUED',
                    'AUDIO_EXTRACTING',
                    'LANGUAGE_DETECTING',
                    'TRANSCRIBING',
                    'TRANSLATING',
                    'GENERATING_SUBTITLES',
                    'GENERATING_AUDIO',
                    'VALIDATING',
                  ].includes(j.status);
                  return (
                    <View
                      key={j.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: 8,
                        borderRadius: 10,
                        backgroundColor: theme.surfaceSubtle,
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 11,
                          color:
                            j.status === 'FAILED'
                              ? theme.danger
                              : j.status === 'COMPLETED'
                              ? theme.success
                              : theme.textSecondary,
                        }}
                      >
                        {j.targetSubtitleLanguages.join(', ')}: {j.status} ({j.progressPercent}%) —{' '}
                        {j.status === 'FAILED' || isActiveJob
                          ? j.currentStepLabel || j.errorMessage
                          : j.currentStepLabel}
                      </Text>
                      {(canCreatorRetry || (j.status === 'FAILED' && viewerRetryCode)) && (
                        <TouchableOpacity
                          disabled={langBusy}
                          onPress={async () => {
                            if (canCreatorRetry) {
                              setLangBusy(true);
                              setLangStatusMsg(null);
                              try {
                                await userApi.videoTranslations.retryJob(j.id);
                                setTranslationStage('REQUESTED');
                                setLangStatusMsg('Translation job re-queued for processing.');
                                await refreshTranslationOverview();
                              } catch (retryErr) {
                                setLangStatusMsg(
                                  retryErr instanceof Error
                                    ? retryErr.message
                                    : 'Unable to retry translation right now.',
                                );
                              } finally {
                                setLangBusy(false);
                              }
                            } else if (viewerRetryCode) {
                              userOverrodeLangRef.current = true;
                              await setDefaultViewingLanguage(viewerRetryCode);
                            }
                          }}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: theme.secondary,
                          }}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                            Retry
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {langBusy && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <ActivityIndicator size="small" color={theme.secondary} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Checking &amp; updating language...</Text>
              </View>
            )}
            {langStatusMsg && (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: translationStage === 'UNAVAILABLE' ? theme.danger : theme.secondary,
                  marginTop: 10,
                }}
              >
                {langStatusMsg}
              </Text>
            )}

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 12 }}>
              Audio Track
            </Text>
            <View style={styles.langChipWrap}>
              {(['ORIGINAL', ...liveAudioLangs] as const).map(
                (opt) => {
                  const selected = activeAudioLang === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      onPress={() => {
                        userOverrodeLangRef.current = true;
                        void selectAudioLanguage(opt);
                      }}
                      style={[
                        styles.langChip,
                        {
                          backgroundColor: selected ? theme.primary : theme.background,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: selected ? '#FFF' : theme.textPrimary }}>
                        {opt === 'ORIGINAL' ? `Original (${video.originalLanguage})` : `${opt} (AI Dub)`}
                      </Text>
                    </TouchableOpacity>
                  );
                },
              )}
            </View>

            {activeSubLang !== 'OFF' && (
              <TouchableOpacity
                style={{ marginTop: 14 }}
                onPress={async () => {
                  await userApi.videoTranslations
                    .reportTranslation(video.id, {
                      languageCode: activeSubLang === 'ORIGINAL' ? undefined : activeSubLang,
                      reason: 'Inaccurate or broken subtitle translation reported from player',
                    })
                    .catch(() => {});
                  setLangModalOpen(false);
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: '#D97706' }}>
                  Report issue with {activeSubLang} translation
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      {/* Fullscreen Playback Modal */}
      <Modal
        visible={isActive && fullScreenOpen}
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        onRequestClose={() => setFullScreenOpen(false)}
      >
        <View style={styles.fullScreenContainer}>
          <TouchableOpacity
            onPress={() => {
              setFullScreenOpen(false);
              setLangModalOpen(true);
            }}
            style={[styles.fullCloseBtn, { right: 64 }]}
          >
            <Ionicons name="language-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFullScreenOpen(false)}
            style={styles.fullCloseBtn}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {resolvedVideoUrl && (
            <Video
              source={{ uri: resolvedVideoUrl }}
              useNativeControls
              shouldPlay={isActive && fullScreenOpen}
              isMuted={muted || activeAudioLang !== 'ORIGINAL'}
              progressUpdateIntervalMillis={250}
              onPlaybackStatusUpdate={handleStatusUpdate}
              resizeMode={ResizeMode.CONTAIN}
              style={{ width: '100%', height: '82%' }}
            />
          )}
          {renderSubtitleOverlay(true)}
        </View>
      </Modal>

      <EnquiryFormModal
        visible={enquiryOpen}
        onClose={() => setEnquiryOpen(false)}
        businessUserId={video.creator.userId}
        businessName={video.creator.businessName || video.creator.fullName}
        source="BUSINESS_VIDEO"
        sourceEntityId={video.id}
        sourceLabel={`Video: ${video.title}`}
        defaultCategory={video.category}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    gap: 10,
  },
  creatorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  creatorName: { fontSize: 14, fontWeight: '700' },
  creatorSub: { fontSize: 11, marginTop: 1 },
  followBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  playerBox: {
    width: '100%',
    height: 360,
    backgroundColor: '#0B1220',
    position: 'relative',
  },
  reelViewport: {
    width: '100%',
    backgroundColor: '#0B1220',
    position: 'relative',
    overflow: 'hidden',
  },
  reelTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 92,
  },
  reelBottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  reelTopRightControls: {
    position: 'absolute',
    top: 10,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  reelRightRail: {
    position: 'absolute',
    right: 10,
    bottom: 24,
    alignItems: 'center',
    gap: 14,
  },
  reelRailBtn: {
    alignItems: 'center',
    gap: 2,
    minWidth: 44,
  },
  reelRailLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  reelBottomMeta: {
    position: 'absolute',
    left: 14,
    right: 76,
    bottom: 20,
    gap: 6,
  },
  reelCreatorLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reelCreatorTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reelCreatorName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  reelCreatorSub: {
    color: '#CBD5E1',
    fontSize: 11,
  },
  reelFollowBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  reelFollowText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  reelTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  reelDesc: {
    color: '#E2E8F0',
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
  reelHashtags: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  playerTouchable: { flex: 1 },
  video: { width: '100%', height: '100%' },
  overlayCenter: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  playCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(20,33,61,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  errorText: { color: '#94A3B8', fontSize: 13 },
  topOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    gap: 6,
  },
  pillDark: {
    backgroundColor: 'rgba(20,33,61,0.78)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  bottomControls: {
    position: 'absolute',
    bottom: 12,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  ctrlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(20,33,61,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#35C9D0',
  },
  metaBlock: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 5,
  },
  title: { fontSize: 15, fontWeight: '700' },
  desc: { fontSize: 13, lineHeight: 18 },
  hashtags: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  actionRail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
  actionCount: { fontSize: 12, fontWeight: '600' },
  fullScreenContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  fullCloseBtn: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  subtitleOverlay: {
    position: 'absolute',
    bottom: 54,
    left: 14,
    right: 14,
    alignItems: 'center',
  },
  subtitleText: {
    backgroundColor: 'rgba(11,18,32,0.84)',
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    textAlign: 'center',
  },
  subtitleBadge: {
    color: '#35C9D0',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  langBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.65)',
    justifyContent: 'flex-end',
  },
  langSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    paddingBottom: 32,
  },
  langChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  langChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
});
