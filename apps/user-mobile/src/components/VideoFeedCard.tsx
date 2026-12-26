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
import { Ionicons } from '@expo/vector-icons';
import { MOTION, SHADOWS } from '@vyonex/design-tokens';
import {
  LanguagePreferenceItem,
  SubtitleCue,
  TRANSLATION_LANGUAGE_CODES,
  TranslationLanguageCode,
  VideoItem,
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
  onOpenComments: (video: VideoItem) => void;
  onOpenCreator: (userId: string) => void;
  onVideoUpdated: (updated: VideoItem) => void;
  onFollowToggled: (creatorId: string, following: boolean) => void;
  onReportVideo: (video: VideoItem) => void;
}

export const VideoFeedCard: React.FC<VideoFeedCardProps> = ({
  video,
  isActive,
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
  const [muted, setMuted] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const resolvedVideoUrl = resolveMediaUrl(video.videoUrl);
  const resolvedThumbnailUrl = resolveMediaUrl(video.thumbnailUrl);

  useEffect(() => {
    setVideoError(false);
  }, [resolvedVideoUrl]);
  const [progress, setProgress] = useState(0);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);

  // Multilingual Subtitles & Dubbed Audio state (Phase 6B)
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [langBusy, setLangBusy] = useState(false);
  const [langStatusMsg, setLangStatusMsg] = useState<string | null>(null);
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
    } else if (dubbedSoundRef.current) {
      void dubbedSoundRef.current.pauseAsync().catch(() => {});
    }
  }, [isActive, video.id]);

  useEffect(() => {
    return () => {
      if (dubbedSoundRef.current) {
        void dubbedSoundRef.current.unloadAsync().catch(() => {});
        dubbedSoundRef.current = null;
      }
    };
  }, []);

  const selectSubtitleLanguage = async (choice: 'OFF' | 'ORIGINAL' | TranslationLanguageCode) => {
    setActiveSubLang(choice);
    setLangStatusMsg(null);
    if (choice === 'OFF') {
      setSubCues([]);
      setSubAiLabel(null);
      setLangStatusMsg('Subtitles turned off.');
      return;
    }
    const available = video.availableSubtitleLanguages ?? [];
    if (choice === 'ORIGINAL' && available.length === 0) {
      setSubCues([]);
      setLangStatusMsg(`Showing original ${video.originalLanguage} video without extra subtitles.`);
      return;
    }
    const code = choice === 'ORIGINAL' ? available[0] : choice;
    if (!code) return;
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
      setLangStatusMsg(`Subtitles active: ${code} (${res.data.cues.length} cues loaded).`);
    } catch {
      setSubCues([]);
      setLangStatusMsg(`No subtitle cues available for ${code} yet.`);
    } finally {
      setLangBusy(false);
    }
  };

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
      if ((video.availableSubtitleLanguages ?? []).includes(code)) {
        await selectSubtitleLanguage(code);
      } else {
        setLangStatusMsg(
          `Preferred viewing language updated to ${code}. This video currently has Original (${video.originalLanguage}) audio only.`,
        );
      }
    } catch (err) {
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
      setLangStatusMsg(`Switched to Original (${video.originalLanguage}) audio.`);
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
      setLangStatusMsg(`Playing ${choice} AI dubbed audio track.`);
    } catch {
      setActiveAudioLang('ORIGINAL');
      setLangStatusMsg(`Dubbed ${choice} audio unavailable; reverted to Original.`);
    } finally {
      setLangBusy(false);
    }
  };

  // Auto-apply viewer language preference if user has not manually chosen a track
  useEffect(() => {
    if (!isActive || userOverrodeLangRef.current) return;
    const availSubs = video.availableSubtitleLanguages ?? [];
    const availAudio = video.availableAudioLanguages ?? [];
    if (availSubs.length === 0 && availAudio.length === 0) return;

    void loadViewerPrefsCached().then((prefs) => {
      if (!prefs || userOverrodeLangRef.current) return;
      if (prefs.autoEnableSubtitles && prefs.preferredSubtitleLanguage !== 'OFF') {
        const wanted = prefs.preferredSubtitleLanguage;
        if (wanted !== 'ORIGINAL' && availSubs.includes(wanted)) {
          void selectSubtitleLanguage(wanted);
        } else if (availSubs.includes(prefs.fallbackLanguage)) {
          void selectSubtitleLanguage(prefs.fallbackLanguage);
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
  }, [isActive, video.id]);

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
      void dubbedSoundRef.current.setIsMutedAsync(muted).catch(() => {});
      if (status.isPlaying && !pausedByUser) {
        void dubbedSoundRef.current.playAsync().catch(() => {});
      } else {
        void dubbedSoundRef.current.pauseAsync().catch(() => {});
      }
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
        message: `${video.title} on VYONEX: ${res.data.shareUrl}`,
        url: res.data.shareUrl,
      }).catch(() => {});
    } catch {
      // Ignore share cancellation
    }
  };

  return (
    <View style={[styles.card, SHADOWS.sm, { backgroundColor: theme.surface, borderColor: theme.border }]}>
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

      {/* Video Player Viewport */}
      <View style={[styles.playerBox, { height: playerHeight }]}>
        {resolvedVideoUrl && !videoError ? (
          <TouchableOpacity
            activeOpacity={0.95}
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
              shouldPlay={isActive && !pausedByUser}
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

        {/* Top Badges */}
        <View style={styles.topOverlay}>
          <View style={styles.pillDark}>
            <Text style={styles.pillText}>{video.category}</Text>
          </View>
          <View style={styles.pillDark}>
            <Text style={styles.pillText}>{video.originalLanguage}</Text>
          </View>
        </View>

        {/* Active Translated Subtitle Overlay (no video restart) */}
        {(() => {
          const activeCue =
            activeSubLang !== 'OFF'
              ? subCues.find((c) => currentPosMs >= c.startMs && currentPosMs <= c.endMs)
              : undefined;
          if (!activeCue) return null;
          return (
            <View style={styles.subtitleOverlay} pointerEvents="none">
              <Text
                style={[
                  styles.subtitleText,
                  { writingDirection: subRtl ? 'rtl' : 'ltr' },
                ]}
              >
                {activeCue.text}
              </Text>
              {subAiLabel && (
                <Text style={styles.subtitleBadge}>
                  {activeSubLang} · AI Subtitle
                </Text>
              )}
            </View>
          );
        })()}

        {/* Bottom Player Controls */}
        <View style={styles.bottomControls}>
          <TouchableOpacity onPress={() => setLangModalOpen(true)} style={styles.ctrlBtn}>
            <Ionicons name="language-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMuted((m) => !m)} style={styles.ctrlBtn}>
            <Ionicons
              name={muted ? 'volume-mute' : 'volume-high'}
              size={18}
              color="#FFFFFF"
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setFullScreenOpen(true)} style={styles.ctrlBtn}>
            <Ionicons name="expand-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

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
              Video Subtitles {(video.availableSubtitleLanguages ?? []).length === 0 ? '(None generated yet)' : '(Switches live)'}
            </Text>
            <View style={styles.langChipWrap}>
              {(['OFF', ...((video.availableSubtitleLanguages ?? []) as TranslationLanguageCode[])] as const).map(
                (opt) => {
                  const selected = activeSubLang === opt;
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
                        {opt === 'OFF' ? 'Off' : opt}
                      </Text>
                    </TouchableOpacity>
                  );
                },
              )}
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 12 }}>
              Preferred Viewing Language (All 11 Languages)
            </Text>
            <View style={styles.langChipWrap}>
              {TRANSLATION_LANGUAGE_CODES.map((code) => {
                const selected = preferredDefaultSub === code || activeSubLang === code;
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
                      {code}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {langBusy && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <ActivityIndicator size="small" color={theme.secondary} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Updating language...</Text>
              </View>
            )}
            {langStatusMsg && (
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.secondary, marginTop: 10 }}>
                {langStatusMsg}
              </Text>
            )}

            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginTop: 12 }}>
              Audio Track
            </Text>
            <View style={styles.langChipWrap}>
              {(['ORIGINAL', ...((video.availableAudioLanguages ?? []) as TranslationLanguageCode[])] as const).map(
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
        visible={fullScreenOpen}
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        onRequestClose={() => setFullScreenOpen(false)}
      >
        <View style={styles.fullScreenContainer}>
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
              shouldPlay
              resizeMode={ResizeMode.CONTAIN}
              style={{ width: '100%', height: '82%' }}
            />
          )}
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
