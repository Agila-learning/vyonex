import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { SUPPORTED_LANGUAGES, VideoFeedTab, VideoItem } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { CommentsModal } from '../components/CommentsModal';
import { VButton, VCard, VEmptyState, VInput } from '../components/ui';
import { VideoFeedCard } from '../components/VideoFeedCard';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

const FEED_TABS: Array<{ key: VideoFeedTab; label: string }> = [
  { key: 'for_you', label: 'For You' },
  { key: 'following', label: 'Following' },
  { key: 'trending', label: 'Trending' },
  { key: 'business_ideas', label: 'Business Ideas' },
  { key: 'technology', label: 'Technology' },
  { key: 'projects', label: 'Projects' },
  { key: 'learning', label: 'Learning' },
];

interface HomeScreenProps {
  onOpenNotifications: () => void;
  onOpenMessages: () => void;
  onOpenCreatorProfile: (userId: string) => void;
  onOpenLanguagePrefs?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenNotifications,
  onOpenMessages,
  onOpenCreatorProfile,
  onOpenLanguagePrefs,
}) => {
  const { user, switchRole } = useAuth();
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState<VideoFeedTab>('for_you');
  const [selectedLang, setSelectedLang] = useState<string | undefined>(undefined);
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [commentTarget, setCommentTarget] = useState<VideoItem | null>(null);
  const [reportTarget, setReportTarget] = useState<VideoItem | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (reset = true, nextCursor?: string | null) => {
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const [feedRes, unreadRes] = await Promise.all([
          userApi.videos.getFeed({
            tab: activeTab,
            language: selectedLang,
            cursor: reset ? undefined : nextCursor ?? undefined,
            limit: 6,
          }),
          reset ? userApi.notifications.unreadCount().catch(() => null) : Promise.resolve(null),
        ]);

        if (reset) {
          setVideos(feedRes.data.items);
          setActiveVideoId(feedRes.data.items[0]?.id ?? null);
        } else {
          setVideos((prev) => [...prev, ...feedRes.data.items]);
        }
        setCursor(feedRes.data.nextCursor);
        setHasMore(feedRes.data.hasMore);
        if (unreadRes) setUnreadCount(unreadRes.data.unreadCount);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeTab, selectedLang],
  );

  useEffect(() => {
    void loadFeed(true);
  }, [loadFeed]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const firstVisible = viewableItems.find((item) => item.isViewable);
      if (firstVisible?.item) {
        setActiveVideoId((firstVisible.item as VideoItem).id);
      }
    },
  ).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55 }).current;

  const handleVideoUpdated = (updated: VideoItem) => {
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
  };

  const handleFollowToggled = (creatorId: string, following: boolean) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.creatorId === creatorId ? { ...v, isFollowingCreator: following } : v,
      ),
    );
  };

  const handleCommentCountChanged = (videoId: string, delta: number) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.id === videoId
          ? { ...v, commentsCount: Math.max(0, v.commentsCount + delta) }
          : v,
      ),
    );
    setCommentTarget((prev) =>
      prev && prev.id === videoId
        ? { ...prev, commentsCount: Math.max(0, prev.commentsCount + delta) }
        : prev,
    );
  };

  const handleSubmitReport = async () => {
    if (!reportTarget || reportReason.trim().length < 3) return;
    await userApi.reports
      .create({
        targetType: 'VIDEO',
        targetId: reportTarget.id,
        reason: reportReason.trim(),
      })
      .catch(() => {});
    setReportTarget(null);
    setReportReason('');
    setReportFeedback('Report submitted to VYONEX moderation.');
    setTimeout(() => setReportFeedback(null), 2500);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      {/* Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
        <View>
          <Text style={[styles.brand, { color: theme.primary }]}>{VYONEX_BRAND.name}</Text>
          <Text style={[styles.roleText, { color: theme.secondary }]}>
            {getRoleLabel(user?.activeRole ?? 'FREELANCER')}
          </Text>
        </View>

        <View style={styles.topRight}>
          <TouchableOpacity
            onPress={() => setLangPickerOpen(true)}
            style={[styles.switchPill, { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border }]}
          >
            <Ionicons name="globe-outline" size={14} color={theme.secondary} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textPrimary }}>
              {selectedLang ?? 'All Langs'}
            </Text>
          </TouchableOpacity>
          {(user?.roles ?? []).length > 1 && (
            <TouchableOpacity
              onPress={() => {
                const roles = user!.roles;
                const next = roles[(roles.indexOf(user!.activeRole) + 1) % roles.length];
                void switchRole(next);
              }}
              style={[styles.switchPill, { backgroundColor: theme.infoSoft }]}
            >
              <Ionicons name="swap-horizontal" size={14} color={theme.secondary} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
                Switch Role
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={onOpenMessages} style={styles.bellBtn}>
            <Ionicons name="chatbubbles-outline" size={22} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onOpenNotifications} style={styles.bellBtn}>
            <Ionicons name="notifications-outline" size={22} color={theme.textPrimary} />
            {unreadCount > 0 && (
              <View style={styles.badgeDot}>
                <Text style={styles.badgeDotText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Feed Tabs */}
      <View style={{ backgroundColor: theme.surface, borderBottomWidth: 1, borderBottomColor: theme.border }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
          {FEED_TABS.map((t) => {
            const active = t.key === activeTab;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setActiveTab(t.key)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? theme.secondary : theme.background,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: active ? '#FFFFFF' : theme.textSecondary,
                  }}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {reportFeedback && (
        <View style={[styles.feedbackBar, { backgroundColor: theme.infoSoft }]}>
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>
            {reportFeedback}
          </Text>
        </View>
      )}

      {/* Video Feed */}
      <FlatList
        data={videos}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadFeed(true)} />
        }
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onEndReached={() => {
          if (hasMore && !loadingMore && cursor) {
            void loadFeed(false, cursor);
          }
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <VideoFeedCard
            video={item}
            isActive={item.id === activeVideoId}
            onOpenComments={(v) => setCommentTarget(v)}
            onOpenCreator={onOpenCreatorProfile}
            onVideoUpdated={handleVideoUpdated}
            onFollowToggled={handleFollowToggled}
            onReportVideo={(v) => setReportTarget(v)}
          />
        )}
        ListEmptyComponent={
          !loading ? (
            <VEmptyState
              icon="videocam-outline"
              title="No published videos in this feed yet"
              description="Upload a business video from the Create tab and approve it in Super Admin to see it stream here."
            />
          ) : null
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={theme.secondary} /> : null
        }
      />

      <CommentsModal
        video={commentTarget}
        onClose={() => setCommentTarget(null)}
        onCommentCountChanged={handleCommentCountChanged}
      />

      <Modal visible={Boolean(reportTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Report Video
            </Text>
            <VInput
              label="Reason"
              placeholder="e.g. Spam, misleading business claims..."
              value={reportReason}
              onChangeText={setReportReason}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setReportTarget(null)}
                style={{ flex: 1 }}
              />
              <VButton
                title="Submit Report"
                variant="danger"
                onPress={() => void handleSubmitReport()}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>
      <Modal visible={langPickerOpen} transparent animationType="fade" onRequestClose={() => setLangPickerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Select Feed Language
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[undefined, ...SUPPORTED_LANGUAGES].map((lang) => {
                const active = selectedLang === lang;
                return (
                  <TouchableOpacity
                    key={lang ?? 'ALL'}
                    onPress={() => {
                      setSelectedLang(lang);
                      setLangPickerOpen(false);
                    }}
                    style={[
                      styles.tabChip,
                      {
                        backgroundColor: active ? theme.secondary : theme.background,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : theme.textPrimary,
                      }}
                    >
                      {lang ?? 'All Languages'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {onOpenLanguagePrefs && (
              <VButton
                title="Configure Subtitle & Dubbing Defaults"
                variant="outline"
                onPress={() => {
                  setLangPickerOpen(false);
                  onOpenLanguagePrefs();
                }}
              />
            )}
            <VButton title="Close" onPress={() => setLangPickerOpen(false)} />
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  brand: { fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  roleText: { fontSize: 11, fontWeight: '700' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  bellBtn: { position: 'relative', padding: 4 },
  badgeDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeDotText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  tabsRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  listContent: { padding: 14 },
  feedbackBar: { paddingHorizontal: 16, paddingVertical: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
