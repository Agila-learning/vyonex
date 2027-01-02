import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  AppStateStatus,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AVPlaybackStatus, ResizeMode, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import {
  StoryFeedGroup,
  StoryHighlightItem,
  StoryItem,
  StoryViewerItem,
} from '@vyonex/shared-types';
import { formatCompactCount, getRoleLabel } from '@vyonex/shared-utils';
import { VAvatar, VButton, VCard, VInput, useVToast } from './ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface StoryViewerModalProps {
  visible: boolean;
  groups: StoryFeedGroup[];
  initialGroupIndex: number;
  onClose: () => void;
  onOpenCreatorProfile?: (userId: string) => void;
  onStoryMutated?: () => void;
}

const IMAGE_STORY_DURATION_MS = 6000;

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  visible,
  groups,
  initialGroupIndex,
  onClose,
  onOpenCreatorProfile,
  onStoryMutated,
}) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [localGroups, setLocalGroups] = useState<StoryFeedGroup[]>(groups);
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerItem[]>([]);

  const [highlightModalOpen, setHighlightModalOpen] = useState(false);
  const [highlights, setHighlights] = useState<StoryHighlightItem[]>([]);
  const [newHighlightTitle, setNewHighlightTitle] = useState('');
  const [highlightBusy, setHighlightBusy] = useState(false);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const progressAnim = useRef(new Animated.Value(0)).current;
  const videoRef = useRef<Video>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setLocalGroups(groups);
  }, [groups]);

  useEffect(() => {
    if (visible) {
      setGroupIdx(Math.max(0, Math.min(initialGroupIndex, groups.length - 1)));
      setStoryIdx(0);
      setPaused(false);
      setViewersOpen(false);
      setHighlightModalOpen(false);
      setReportModalOpen(false);
    }
  }, [visible, initialGroupIndex, groups.length]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      setIsAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const currentGroup = localGroups[groupIdx] ?? null;
  const currentStory: StoryItem | null = currentGroup?.stories[storyIdx] ?? null;
  const isOwner = Boolean(user && currentStory && user.id === currentStory.creatorId);
  const isEffectivelyPaused =
    !visible || !isAppActive || paused || viewersOpen || highlightModalOpen || reportModalOpen;

  const goNext = useCallback(() => {
    if (!currentGroup) {
      onClose();
      return;
    }
    if (storyIdx + 1 < currentGroup.stories.length) {
      setStoryIdx((s) => s + 1);
    } else if (groupIdx + 1 < localGroups.length) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
    } else {
      onClose();
    }
  }, [currentGroup, storyIdx, groupIdx, localGroups.length, onClose]);

  const goPrev = useCallback(() => {
    if (storyIdx > 0) {
      setStoryIdx((s) => s - 1);
    } else if (groupIdx > 0) {
      const prevGroup = localGroups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, (prevGroup?.stories.length ?? 1) - 1));
    } else {
      setStoryIdx(0);
    }
  }, [storyIdx, groupIdx, localGroups]);

  // Record view once per opened story
  useEffect(() => {
    if (!visible || !currentStory) return;
    if (viewedIdsRef.current.has(currentStory.id)) return;
    viewedIdsRef.current.add(currentStory.id);
    void userApi.stories.recordView(currentStory.id).catch(() => {});
  }, [visible, currentStory?.id]);

  // Image timer progress animation
  useEffect(() => {
    if (!visible || !currentStory || currentStory.mediaType === 'VIDEO') {
      return;
    }
    if (isEffectivelyPaused) {
      progressAnim.stopAnimation();
      return;
    }

    progressAnim.setValue(0);
    const anim = Animated.timing(progressAnim, {
      toValue: 1,
      duration: IMAGE_STORY_DURATION_MS,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) goNext();
    });
    return () => {
      anim.stop();
    };
  }, [visible, currentStory?.id, currentStory?.mediaType, isEffectivelyPaused, goNext, progressAnim]);

  const handleToggleLike = async () => {
    if (!currentStory) return;
    const prevLiked = currentStory.isLiked;
    const prevCount = currentStory.likesCount;

    const applyUpdate = (liked: boolean, likesCount: number) => {
      setLocalGroups((prev) =>
        prev.map((grp, gI) =>
          gI !== groupIdx
            ? grp
            : {
                ...grp,
                stories: grp.stories.map((st) =>
                  st.id === currentStory.id ? { ...st, isLiked: liked, likesCount } : st,
                ),
              },
        ),
      );
    };

    applyUpdate(!prevLiked, Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    try {
      const res = await userApi.stories.toggleLike(currentStory.id);
      applyUpdate(res.data.liked, res.data.likesCount);
    } catch (err) {
      applyUpdate(prevLiked, prevCount);
      showToast('Error', err instanceof Error ? err.message : 'Unable to update like', 'error');
    }
  };

  const openViewers = async () => {
    if (!currentStory) return;
    setViewersOpen(true);
    setViewersLoading(true);
    try {
      const res = await userApi.stories.getViewers(currentStory.id);
      setViewers(res.data ?? []);
    } catch (err) {
      showToast('Error', err instanceof Error ? err.message : 'Unable to load viewers', 'error');
    } finally {
      setViewersLoading(false);
    }
  };

  const handleDeleteStory = async () => {
    if (!currentStory) return;
    try {
      await userApi.stories.remove(currentStory.id);
      showToast('Deleted', 'Story removed.', 'success');
      onStoryMutated?.();
      onClose();
    } catch (err) {
      showToast('Delete Failed', err instanceof Error ? err.message : 'Unable to delete story', 'error');
    }
  };

  const openAddToHighlight = async () => {
    if (!user || !currentStory) return;
    setHighlightModalOpen(true);
    setHighlightBusy(true);
    try {
      const res = await userApi.stories.listUserHighlights(user.id);
      setHighlights(res.data ?? []);
    } catch {
      setHighlights([]);
    } finally {
      setHighlightBusy(false);
    }
  };

  const handleSaveToExistingHighlight = async (hl: StoryHighlightItem) => {
    if (!currentStory) return;
    setHighlightBusy(true);
    try {
      const nextIds = Array.from(new Set([...hl.storyIds, currentStory.id]));
      await userApi.stories.updateHighlight(hl.id, { storyIds: nextIds });
      showToast('Saved', `Added to "${hl.title}" highlight.`, 'success');
      setHighlightModalOpen(false);
      onStoryMutated?.();
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Unable to update highlight', 'error');
    } finally {
      setHighlightBusy(false);
    }
  };

  const handleCreateHighlight = async () => {
    if (!currentStory || !newHighlightTitle.trim()) return;
    setHighlightBusy(true);
    try {
      await userApi.stories.createHighlight({
        title: newHighlightTitle.trim(),
        coverUrl: resolveMediaUrl(currentStory.thumbnailUrl ?? currentStory.mediaUrl) ?? currentStory.mediaUrl,
        storyIds: [currentStory.id],
      });
      showToast('Highlight Created', 'Story pinned to your profile highlights.', 'success');
      setNewHighlightTitle('');
      setHighlightModalOpen(false);
      onStoryMutated?.();
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Unable to create highlight', 'error');
    } finally {
      setHighlightBusy(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!currentStory || reportReason.trim().length < 5) {
      showToast('Required', 'Please enter a reason (min 5 chars).', 'warning');
      return;
    }
    try {
      await userApi.reports.create({
        targetType: 'STORY',
        targetId: currentStory.id,
        reason: reportReason.trim(),
      });
      setReportReason('');
      setReportModalOpen(false);
      showToast('Reported', 'Thank you. Moderation will review this story.', 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Unable to report story', 'error');
    }
  };

  const handleOpenLink = async (url?: string) => {
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) return;
    await Linking.openURL(url).catch(() => {});
  };

  if (!visible || !currentGroup || !currentStory) return null;

  const mediaUri = resolveMediaUrl(currentStory.mediaUrl) ?? currentStory.mediaUrl;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
        {/* Media Canvas */}
        <Pressable
          style={styles.mediaArea}
          onLongPress={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          delayLongPress={180}
        >
          {currentStory.mediaType === 'VIDEO' ? (
            <Video
              ref={videoRef}
              source={{ uri: mediaUri }}
              style={styles.fullMedia}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={!isEffectivelyPaused}
              isLooping={false}
              onPlaybackStatusUpdate={(status: AVPlaybackStatus) => {
                if (!status.isLoaded) return;
                if (status.durationMillis && status.durationMillis > 0) {
                  progressAnim.setValue(
                    Math.min(1, status.positionMillis / status.durationMillis),
                  );
                }
                if (status.didJustFinish) {
                  goNext();
                }
              }}
            />
          ) : (
            <Image
              source={{ uri: mediaUri }}
              style={styles.fullMedia}
              resizeMode="contain"
            />
          )}

          {/* Left / Right Tap Areas */}
          <View style={styles.tapZones}>
            <TouchableOpacity style={styles.tapZoneHalf} onPress={goPrev} activeOpacity={1} />
            <TouchableOpacity style={styles.tapZoneHalf} onPress={goNext} activeOpacity={1} />
          </View>
        </Pressable>

        {/* Progress Bars + Header Overlay */}
        <View style={styles.topOverlay}>
          <View style={styles.progressRow}>
            {currentGroup.stories.map((st, idx) => (
              <View key={st.id} style={styles.progressTrack}>
                {idx < storyIdx ? (
                  <View style={[styles.progressFill, { width: '100%' }]} />
                ) : idx === storyIdx ? (
                  <Animated.View
                    style={[
                      styles.progressFill,
                      {
                        width: progressAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['0%', '100%'],
                        }),
                      },
                    ]}
                  />
                ) : (
                  <View style={[styles.progressFill, { width: '0%' }]} />
                )}
              </View>
            ))}
          </View>

          <View style={styles.headerRow}>
            <TouchableOpacity
              style={styles.creatorMeta}
              activeOpacity={0.8}
              onPress={() => {
                onClose();
                onOpenCreatorProfile?.(currentGroup.creator.userId);
              }}
            >
              <VAvatar
                name={currentGroup.creator.fullName}
                imageUrl={
                  resolveMediaUrl(currentGroup.creator.avatarUrl) ??
                  currentGroup.creator.avatarUrl
                }
                size="sm"
                verified={currentGroup.creator.isVerified}
              />
              <View>
                <Text style={styles.creatorName}>{currentGroup.creator.fullName}</Text>
                <Text style={styles.creatorRole}>
                  {getRoleLabel((currentGroup.creator.activeRole ?? 'FREELANCER') as never)} ·{' '}
                  {currentStory.privacy === 'FOLLOWERS' ? 'Followers' : 'Public'}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {isOwner ? (
                <TouchableOpacity onPress={() => void handleDeleteStory()} style={styles.iconAction}>
                  <Ionicons name="trash-outline" size={20} color="#FCA5A5" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setReportModalOpen(true)} style={styles.iconAction}>
                  <Ionicons name="flag-outline" size={19} color="#E2E8F0" />
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.iconAction}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Bottom Caption, Link & Actions */}
        <View style={styles.bottomOverlay}>
          {currentStory.caption ? (
            <Text style={styles.caption}>{currentStory.caption}</Text>
          ) : null}

          {currentStory.linkUrl ? (
            <TouchableOpacity
              onPress={() => void handleOpenLink(currentStory.linkUrl)}
              style={styles.linkPill}
            >
              <Ionicons name="link-outline" size={15} color="#FFFFFF" />
              <Text style={styles.linkPillText} numberOfLines={1}>
                Open Reference Link
              </Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.actionsBar}>
            <TouchableOpacity onPress={() => void handleToggleLike()} style={styles.actionPill}>
              <Ionicons
                name={currentStory.isLiked ? 'heart' : 'heart-outline'}
                size={22}
                color={currentStory.isLiked ? '#F43F5E' : '#FFFFFF'}
              />
              <Text style={styles.actionText}>
                {formatCompactCount(currentStory.likesCount)}
              </Text>
            </TouchableOpacity>

            {isOwner && (
              <>
                <TouchableOpacity onPress={() => void openViewers()} style={styles.actionPill}>
                  <Ionicons name="eye-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.actionText}>
                    {formatCompactCount(currentStory.viewsCount)} Viewers
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={() => void openAddToHighlight()} style={styles.actionPill}>
                  <Ionicons name="sparkles-outline" size={19} color="#FBBF24" />
                  <Text style={styles.actionText}>Highlight</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* Owner Viewers Sheet Modal */}
        <Modal
          visible={viewersOpen}
          transparent
          animationType={Platform.OS === 'web' ? 'none' : 'slide'}
          onRequestClose={() => setViewersOpen(false)}
        >
          <View style={styles.sheetBackdrop}>
            <VCard style={styles.sheetCard}>
              <View style={styles.sheetHeader}>
                <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                  Story Viewers ({currentStory.viewsCount})
                </Text>
                <TouchableOpacity onPress={() => setViewersOpen(false)}>
                  <Ionicons name="close" size={22} color={theme.textPrimary} />
                </TouchableOpacity>
              </View>
              {viewersLoading ? (
                <ActivityIndicator color={theme.secondary} style={{ paddingVertical: 20 }} />
              ) : viewers.length === 0 ? (
                <Text style={{ color: theme.textMuted, paddingVertical: 16 }}>
                  No viewers yet.
                </Text>
              ) : (
                <ScrollView style={{ maxHeight: 300 }}>
                  {viewers.map((vw) => (
                    <View key={vw.viewerId} style={[styles.viewerRow, { borderColor: theme.divider }]}>
                      <VAvatar
                        name={vw.fullName}
                        imageUrl={resolveMediaUrl(vw.avatarUrl) ?? vw.avatarUrl}
                        size="sm"
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', fontSize: 13, color: theme.textPrimary }}>
                          {vw.fullName}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          @{vw.username} · {new Date(vw.viewedAt).toLocaleTimeString()}
                        </Text>
                      </View>
                      {vw.liked && <Ionicons name="heart" size={16} color="#F43F5E" />}
                    </View>
                  ))}
                </ScrollView>
              )}
            </VCard>
          </View>
        </Modal>

        {/* Owner Highlight Modal */}
        <Modal
          visible={highlightModalOpen}
          transparent
          animationType={Platform.OS === 'web' ? 'none' : 'fade'}
          onRequestClose={() => setHighlightModalOpen(false)}
        >
          <View style={styles.sheetBackdrop}>
            <VCard style={styles.sheetCard}>
              <View style={styles.sheetHeader}>
                <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                  Add to Profile Highlight
                </Text>
                <TouchableOpacity onPress={() => setHighlightModalOpen(false)}>
                  <Ionicons name="close" size={22} color={theme.textPrimary} />
                </TouchableOpacity>
              </View>

              {highlights.length > 0 && (
                <ScrollView style={{ maxHeight: 160 }}>
                  {highlights.map((hl) => (
                    <TouchableOpacity
                      key={hl.id}
                      onPress={() => void handleSaveToExistingHighlight(hl)}
                      disabled={highlightBusy}
                      style={[styles.viewerRow, { borderColor: theme.divider }]}
                    >
                      <Ionicons name="albums-outline" size={18} color={theme.secondary} />
                      <Text style={{ flex: 1, fontWeight: '600', color: theme.textPrimary }}>
                        {hl.title} ({hl.storyIds.length})
                      </Text>
                      <Ionicons name="add-circle-outline" size={18} color={theme.secondary} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              <VInput
                label="Or Create New Highlight"
                placeholder="e.g. Client Launches, Workshops"
                value={newHighlightTitle}
                onChangeText={setNewHighlightTitle}
              />
              <VButton
                title="Create & Pin Highlight"
                loading={highlightBusy}
                disabled={newHighlightTitle.trim().length < 1}
                onPress={() => void handleCreateHighlight()}
              />
            </VCard>
          </View>
        </Modal>

        {/* Report Story Modal */}
        <Modal
          visible={reportModalOpen}
          transparent
          animationType={Platform.OS === 'web' ? 'none' : 'fade'}
          onRequestClose={() => setReportModalOpen(false)}
        >
          <View style={styles.sheetBackdrop}>
            <VCard style={styles.sheetCard}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                Report Story
              </Text>
              <VInput
                label="Reason"
                placeholder="Describe why this story violates policy..."
                value={reportReason}
                onChangeText={setReportReason}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <VButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setReportModalOpen(false)}
                  style={{ flex: 1 }}
                />
                <VButton
                  title="Submit"
                  variant="danger"
                  onPress={() => void handleSubmitReport()}
                  style={{ flex: 1 }}
                />
              </View>
            </VCard>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050810' },
  mediaArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  fullMedia: { width: '100%', height: '100%' },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  tapZoneHalf: { flex: 1 },
  topOverlay: {
    position: 'absolute',
    top: 44,
    left: 12,
    right: 12,
    gap: 10,
  },
  progressRow: { flexDirection: 'row', gap: 4 },
  progressTrack: {
    flex: 1,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#FFFFFF' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  creatorMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  creatorName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  creatorRole: { color: '#CBD5E1', fontSize: 11 },
  iconAction: { padding: 6 },
  bottomOverlay: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    gap: 10,
    backgroundColor: 'rgba(5,8,16,0.55)',
    borderRadius: 16,
    padding: 14,
  },
  caption: { color: '#F8FAFC', fontSize: 14, lineHeight: 20 },
  linkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(53,109,243,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
  },
  linkPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  actionsBar: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  actionPill: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.72)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheetCard: { gap: 12, width: '100%' },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
