import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  FlatList,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import {
  NotificationItem,
  SOCKET_EVENTS,
  StoryFeedGroup,
  SUPPORTED_LANGUAGES,
  SubscriptionTrialItem,
  UserSubscriptionItem,
  VideoFeedTab,
  VideoItem,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { CommentsModal } from '../components/CommentsModal';
import { DrawerSection, HamburgerDrawer } from '../components/HamburgerDrawer';
import { StoryBar } from '../components/StoryBar';
import { StoryViewerModal } from '../components/StoryViewerModal';
import {
  VAvatar,
  VButton,
  VCard,
  VEmptyState,
  VFeedSkeleton,
  VInput,
} from '../components/ui';
import { VideoFeedCard } from '../components/VideoFeedCard';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { socketManager } from '../lib/socket';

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
  onOpenDiscover?: () => void;
  onOpenOpportunities?: () => void;
  onOpenOwnProfile?: () => void;
  onOpenEditProfile?: () => void;
  onOpenSponsorships?: () => void;
  onOpenCreatorHub?: () => void;
  onOpenSubscription?: () => void;
  onOpenUploadStory?: () => void;
  onOpenAnalytics?: () => void;
  onOpenRewards?: () => void;
  onOpenRoleVerification?: () => void;
  onOpenBusinessLeads?: () => void;
  onOpenSavedVideos?: () => void;
  onOpenSettings?: () => void;
  onOpenNetworkHub?: (initialTab?: 'connections' | 'requests' | 'followers' | 'following') => void;
  onOpenProfileViews?: () => void;
  onOpenJobsHub?: () => void;
  onOpenFeedPosts?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenNotifications,
  onOpenMessages,
  onOpenCreatorProfile,
  onOpenLanguagePrefs,
  onOpenDiscover,
  onOpenOpportunities,
  onOpenOwnProfile,
  onOpenEditProfile,
  onOpenSponsorships,
  onOpenCreatorHub,
  onOpenSubscription,
  onOpenUploadStory,
  onOpenAnalytics,
  onOpenRewards,
  onOpenRoleVerification,
  onOpenBusinessLeads,
  onOpenSavedVideos,
  onOpenSettings,
  onOpenNetworkHub,
  onOpenProfileViews,
  onOpenJobsHub,
  onOpenFeedPosts,
}) => {
  const { user, switchRole, logout } = useAuth();
  const { theme } = useTheme();
  const isScreenFocused = useIsFocused();
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const [activeTab, setActiveTab] = useState<VideoFeedTab>('for_you');
  const [selectedLang, setSelectedLang] = useState<string | undefined>(undefined);
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [reelViewportHeight, setReelViewportHeight] = useState(0);
  const [feedMuted, setFeedMuted] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [trialBannerDismissed, setTrialBannerDismissed] = useState(false);
  const [trialState, setTrialState] = useState<SubscriptionTrialItem | null>(null);
  const [subState, setSubState] = useState<UserSubscriptionItem | null>(null);

  const [commentTarget, setCommentTarget] = useState<VideoItem | null>(null);
  const [reportTarget, setReportTarget] = useState<VideoItem | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [storyGroups, setStoryGroups] = useState<StoryFeedGroup[]>([]);
  const [storyGroupIdx, setStoryGroupIdx] = useState(0);
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyRefreshSignal, setStoryRefreshSignal] = useState(0);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (reset = true, nextCursor?: string | null) => {
      if (reset) {
        setLoading(true);
        setFeedError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const [feedRes, unreadRes, subRes] = await Promise.all([
          userApi.videos.getFeed({
            tab: activeTab,
            language: selectedLang,
            cursor: reset ? undefined : nextCursor ?? undefined,
            limit: 6,
          }),
          reset ? userApi.notifications.unreadCount().catch(() => null) : Promise.resolve(null),
          reset ? userApi.subscriptions.getMySubscription().catch(() => null) : Promise.resolve(null),
        ]);

        if (reset) {
          setVideos(feedRes.data.items);
          setActiveVideoId(feedRes.data.items[0]?.id ?? null);
        } else {
          setVideos((prev) => {
            const existingIds = new Set(prev.map((v) => v.id));
            const uniqueNew = feedRes.data.items.filter((v) => !existingIds.has(v.id));
            return [...prev, ...uniqueNew];
          });
        }
        setCursor(feedRes.data.nextCursor);
        setHasMore(feedRes.data.hasMore);
        if (unreadRes) setUnreadCount(unreadRes.data.unreadCount);
        if (subRes) {
          setTrialState(subRes.data.trial);
          setSubState(subRes.data.subscription);
        }
      } catch (err) {
        setFeedError(
          err instanceof Error
            ? err.message
            : 'Unable to load feed. Check your network connection and retry.',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeTab, selectedLang],
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void loadFeed(true);
  }, [loadFeed]);

  useFocusEffect(
    useCallback(() => {
      userApi.notifications
        .unreadCount()
        .then((res) => setUnreadCount(res.data.unreadCount))
        .catch(() => undefined);
    }, []),
  );

  useEffect(() => {
    let mounted = true;
    let activeSocket: Awaited<ReturnType<typeof socketManager.connect>> = null;
    const onNewNotification = (payload: NotificationItem) => {
      if (!mounted) return;
      if (user?.id && payload?.recipientId && payload.recipientId !== user.id) return;
      setUnreadCount((prev) => prev + 1);
    };

    void socketManager.connect().then((sock) => {
      if (!mounted || !sock) return;
      activeSocket = sock;
      sock.on(SOCKET_EVENTS.NOTIFICATION_NEW, onNewNotification);
    });

    return () => {
      mounted = false;
      activeSocket?.off(SOCKET_EVENTS.NOTIFICATION_NEW, onNewNotification);
    };
  }, [user?.id]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const firstVisible = viewableItems.find((item) => item.isViewable);
      if (firstVisible?.item) {
        setActiveVideoId((firstVisible.item as VideoItem).id);
      }
    },
  ).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 80 }).current;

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
    setReportFeedback('Report submitted to FIC VYONEX moderation.');
    setTimeout(() => setReportFeedback(null), 2500);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      {/* Clean 2-Row Responsive Header (Zero horizontal clipping on narrow screens) */}
      <View style={[styles.headerShell, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
        <View style={styles.topBar}>
          <View style={styles.topLeft}>
            <TouchableOpacity
              onPress={() => setDrawerOpen(true)}
              accessibilityLabel="Open navigation menu"
              style={styles.headerIconBtn}
            >
              <Ionicons name="menu-outline" size={23} color={theme.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onOpenOwnProfile}
              activeOpacity={0.85}
              style={styles.brandTouch}
            >
              <VAvatar
                name={user?.fullName ?? 'VY'}
                imageUrl={user?.avatarUrl}
                size="sm"
                storyRing
                verified={user?.isVerified}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.brandRow}>
                  <Text style={[styles.brand, { color: theme.primary }]} numberOfLines={1}>
                    {VYONEX_BRAND.name}
                  </Text>
                  <LinearGradient
                    colors={['#356DF3', '#8055E8']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.proPill}
                  >
                    <Text style={styles.proPillText}>PRO</Text>
                  </LinearGradient>
                </View>
                <Text style={[styles.roleText, { color: theme.secondary }]} numberOfLines={1}>
                  {getRoleLabel(user?.activeRole ?? 'FREELANCER')}
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          <View style={styles.topRight}>
            {onOpenDiscover && (
              <TouchableOpacity
                onPress={onOpenDiscover}
                accessibilityLabel="Search FIC VYONEX"
                style={styles.headerIconBtn}
              >
                <Ionicons name="search-outline" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={onOpenMessages}
              accessibilityLabel="Messages"
              style={styles.headerIconBtn}
            >
              <Ionicons name="chatbubbles-outline" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onOpenNotifications}
              accessibilityLabel="Notifications"
              style={styles.headerIconBtn}
            >
              <Ionicons name="notifications-outline" size={20} color={theme.textPrimary} />
              {unreadCount > 0 && (
                <View style={styles.badgeDot}>
                  <Text style={styles.badgeDotText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Secondary Utility Row: Language Selector, Role Switch, Quick Deals/Posts */}
        <View style={[styles.secondaryRow, { borderTopColor: theme.divider }]}>
          <View style={styles.secondaryLeft}>
            <TouchableOpacity
              onPress={() => setLangPickerOpen(true)}
              accessibilityLabel="Select feed language"
              style={[
                styles.utilityPill,
                { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="globe-outline" size={13} color={theme.secondary} />
              <Text style={[styles.utilityPillText, { color: theme.textPrimary }]} numberOfLines={1}>
                {selectedLang ?? 'All Languages'}
              </Text>
              <Ionicons name="chevron-down" size={12} color={theme.textMuted} />
            </TouchableOpacity>

            {(user?.roles ?? []).length > 1 && (
              <TouchableOpacity
                onPress={() => {
                  const roles = user!.roles;
                  const next = roles[(roles.indexOf(user!.activeRole) + 1) % roles.length];
                  void switchRole(next);
                }}
                accessibilityLabel="Switch active role"
                style={[
                  styles.utilityPill,
                  { backgroundColor: theme.infoSoft, borderColor: 'transparent' },
                ]}
              >
                <Ionicons name="swap-horizontal" size={13} color={theme.secondary} />
                <Text style={[styles.utilityPillText, { color: theme.secondary }]} numberOfLines={1}>
                  Switch Role
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {onOpenFeedPosts && (
            <TouchableOpacity
              onPress={onOpenFeedPosts}
              accessibilityLabel="Open professional posts"
              style={[
                styles.utilityPill,
                { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="newspaper-outline" size={13} color={theme.textSecondary} />
              <Text style={[styles.utilityPillText, { color: theme.textSecondary }]}>Posts</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Stories Strip (Visually separated above feed filters) */}
      <View style={styles.storiesSection}>
        <StoryBar
          refreshSignal={storyRefreshSignal}
          onAddStory={() => onOpenUploadStory?.()}
          onOpenStoryGroup={(groups, idx) => {
            setStoryGroups(groups);
            setStoryGroupIdx(idx);
            setStoryViewerOpen(true);
          }}
        />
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

      {/* Compact Ecosystem & Dismissible Trial Banner Strip */}
      {(onOpenOpportunities ||
        (!trialBannerDismissed &&
          trialState &&
          !['ACTIVE', 'CANCEL_PENDING'].includes(subState?.status ?? '') &&
          (trialState.status === 'ACTIVE' || trialState.status === 'EXPIRED'))) && (
        <View style={[styles.compactStrip, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
          {onOpenOpportunities && (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={onOpenOpportunities}
              style={[styles.stripChip, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}
            >
              <Ionicons name="briefcase-outline" size={14} color={theme.secondary} />
              <Text style={[styles.stripChipText, { color: theme.textPrimary }]} numberOfLines={1}>
                Deals &amp; Opportunities
              </Text>
            </TouchableOpacity>
          )}

          {!trialBannerDismissed &&
            trialState &&
            !['ACTIVE', 'CANCEL_PENDING'].includes(subState?.status ?? '') &&
            (trialState.status === 'ACTIVE' || trialState.status === 'EXPIRED') && (
              <View
                style={[
                  styles.stripChip,
                  {
                    flex: 1,
                    backgroundColor: trialState.status === 'ACTIVE' ? theme.infoSoft : '#FEF3C7',
                    borderColor: 'transparent',
                  },
                ]}
              >
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={onOpenSubscription ?? onOpenOwnProfile}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 }}
                >
                  <Ionicons
                    name={trialState.status === 'ACTIVE' ? 'time-outline' : 'alert-circle-outline'}
                    size={13}
                    color={trialState.status === 'ACTIVE' ? theme.secondary : '#D97706'}
                  />
                  <Text
                    style={[
                      styles.stripChipText,
                      { color: trialState.status === 'ACTIVE' ? theme.secondary : '#92400E', flex: 1 },
                    ]}
                    numberOfLines={1}
                  >
                    {trialState.status === 'ACTIVE'
                      ? `${trialState.remainingDays}d Free Trial · AutoPay`
                      : 'Trial Expired · ₹149/mo'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTrialBannerDismissed(true)}
                  accessibilityLabel="Dismiss trial banner"
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons
                    name="close"
                    size={14}
                    color={trialState.status === 'ACTIVE' ? theme.secondary : '#92400E'}
                  />
                </TouchableOpacity>
              </View>
            )}
        </View>
      )}

      {/* Full-Screen Vertical Reels Video Feed */}
      <View
        style={{ flex: 1, backgroundColor: '#0B1220' }}
        onLayout={(e) => {
          const nextHeight = Math.round(e.nativeEvent.layout.height);
          if (nextHeight > 200 && nextHeight !== reelViewportHeight) {
            setReelViewportHeight(nextHeight);
          }
        }}
      >
        <FlatList
          data={videos}
          keyExtractor={(item) => item.id}
          pagingEnabled={reelViewportHeight > 0}
          snapToInterval={reelViewportHeight > 0 ? reelViewportHeight : undefined}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsVerticalScrollIndicator={false}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews={Platform.OS !== 'web'}
          getItemLayout={
            reelViewportHeight > 0
              ? (_data, index) => ({
                  length: reelViewportHeight,
                  offset: reelViewportHeight * index,
                  index,
                })
              : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={loading}
              tintColor="#FFFFFF"
              onRefresh={() => void loadFeed(true)}
            />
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
              mode="reel"
              reelHeight={reelViewportHeight > 0 ? reelViewportHeight : undefined}
              isMuted={feedMuted}
              onToggleMute={() => setFeedMuted((m) => !m)}
              isActive={
                isScreenFocused &&
                isAppActive &&
                !storyViewerOpen &&
                !drawerOpen &&
                item.id === activeVideoId
              }
              onOpenComments={(v) => setCommentTarget(v)}
              onOpenCreator={onOpenCreatorProfile}
              onVideoUpdated={handleVideoUpdated}
              onFollowToggled={handleFollowToggled}
              onReportVideo={(v) => setReportTarget(v)}
            />
          )}
          ListEmptyComponent={
            loading ? (
              <View style={{ padding: 14, gap: 14 }}>
                <VFeedSkeleton />
                <VFeedSkeleton />
              </View>
            ) : feedError ? (
              <View style={{ padding: 16 }}>
                <VCard style={{ borderColor: theme.danger, gap: 10 }}>
                  <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '600' }}>
                    {feedError}
                  </Text>
                  <VButton
                    title="Retry Feed"
                    variant="outline"
                    onPress={() => void loadFeed(true)}
                  />
                </VCard>
              </View>
            ) : (
              <View style={{ padding: 16 }}>
                <VEmptyState
                  icon="videocam-outline"
                  title="No published videos in this feed yet"
                  description="Upload a business video from the Create tab and approve it in Super Admin to see it stream here."
                />
              </View>
            )
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color="#FFFFFF" /> : null
          }
        />
      </View>

      <CommentsModal
        video={commentTarget}
        onClose={() => setCommentTarget(null)}
        onCommentCountChanged={handleCommentCountChanged}
      />

      <Modal
        visible={Boolean(reportTarget)}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
      >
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
      <Modal
        visible={langPickerOpen}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        onRequestClose={() => setLangPickerOpen(false)}
      >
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

      <StoryViewerModal
        visible={storyViewerOpen}
        groups={storyGroups}
        initialGroupIndex={storyGroupIdx}
        onClose={() => setStoryViewerOpen(false)}
        onOpenCreatorProfile={onOpenCreatorProfile}
        onStoryMutated={() => setStoryRefreshSignal((n) => n + 1)}
      />

      <HamburgerDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onLogout={() => void logout()}
        sections={(
          [
            {
              title: 'My Workspace',
              items: [
                ...(onOpenOwnProfile
                  ? [
                      {
                        key: 'my-profile',
                        label: 'My Profile',
                        subtitle: 'Bio, roles & public showcase',
                        icon: 'person-outline' as const,
                        onPress: onOpenOwnProfile,
                      },
                    ]
                  : []),
                ...(onOpenEditProfile
                  ? [
                      {
                        key: 'edit-profile',
                        label: 'Edit Profile',
                        subtitle: 'Skills, company & location details',
                        icon: 'create-outline' as const,
                        onPress: onOpenEditProfile,
                      },
                    ]
                  : []),
                ...(onOpenAnalytics
                  ? [
                      {
                        key: 'analytics',
                        label: 'My Analytics',
                        subtitle: 'Video reach, views & audience insights',
                        icon: 'bar-chart-outline' as const,
                        onPress: onOpenAnalytics,
                      },
                    ]
                  : []),
                ...(onOpenProfileViews
                  ? [
                      {
                        key: 'views',
                        label: 'Profile Views',
                        subtitle: 'Who visited your profile',
                        icon: 'eye-outline' as const,
                        onPress: onOpenProfileViews,
                      },
                    ]
                  : []),
              ],
            },
            {
              title: 'Professional Network',
              items: [
                ...(onOpenNetworkHub
                  ? [
                      {
                        key: 'connections',
                        label: 'Connections',
                        subtitle: 'Mutual connections & pending requests',
                        icon: 'git-network-outline' as const,
                        onPress: () => onOpenNetworkHub('connections'),
                      },
                      {
                        key: 'followers',
                        label: 'Followers',
                        subtitle: 'People following your updates',
                        icon: 'people-outline' as const,
                        onPress: () => onOpenNetworkHub('followers'),
                      },
                      {
                        key: 'following',
                        label: 'Following',
                        subtitle: 'Creators & businesses you follow',
                        icon: 'person-add-outline' as const,
                        onPress: () => onOpenNetworkHub('following'),
                      },
                    ]
                  : []),
                {
                  key: 'messages',
                  label: 'Messages',
                  subtitle: 'Direct chats, voice notes & project rooms',
                  icon: 'chatbubbles-outline' as const,
                  onPress: onOpenMessages,
                },
              ],
            },
            {
              title: 'Business & Opportunities',
              items: [
                ...(onOpenJobsHub
                  ? [
                      {
                        key: 'jobs',
                        label: 'Jobs',
                        subtitle: 'Browse openings & applications',
                        icon: 'briefcase-outline' as const,
                        onPress: onOpenJobsHub,
                      },
                    ]
                  : []),
                ...(onOpenOpportunities
                  ? [
                      {
                        key: 'projects',
                        label: 'Projects',
                        subtitle: 'Collaboration & milestone workspaces',
                        icon: 'layers-outline' as const,
                        onPress: onOpenOpportunities,
                      },
                    ]
                  : []),
                ...(onOpenSponsorships
                  ? [
                      {
                        key: 'business-opportunities',
                        label: 'Business Opportunities',
                        subtitle: 'Brand campaigns & partnerships',
                        icon: 'sparkles-outline' as const,
                        onPress: onOpenSponsorships,
                      },
                    ]
                  : []),
                ...(onOpenCreatorHub
                  ? [
                      {
                        key: 'sponsorships',
                        label: 'Sponsorships',
                        subtitle: 'Creator hub, rates & deliverables',
                        icon: 'megaphone-outline' as const,
                        onPress: onOpenCreatorHub,
                      },
                    ]
                  : []),
                ...(onOpenBusinessLeads
                  ? [
                      {
                        key: 'leads',
                        label: 'Business Leads',
                        subtitle: 'Track incoming enquiries & CRM',
                        icon: 'funnel-outline' as const,
                        onPress: onOpenBusinessLeads,
                      },
                    ]
                  : []),
              ],
            },
            {
              title: 'Creator Tools',
              items: [
                ...(onOpenOwnProfile
                  ? [
                      {
                        key: 'my-videos',
                        label: 'My Videos',
                        subtitle: 'Uploaded pitches & translation tracks',
                        icon: 'videocam-outline' as const,
                        onPress: onOpenOwnProfile,
                      },
                    ]
                  : []),
                ...(onOpenSavedVideos
                  ? [
                      {
                        key: 'saved',
                        label: 'Saved Videos',
                        subtitle: 'Bookmarked business reels',
                        icon: 'bookmark-outline' as const,
                        onPress: onOpenSavedVideos,
                      },
                    ]
                  : []),
                ...(onOpenUploadStory
                  ? [
                      {
                        key: 'story',
                        label: 'Stories & Highlights',
                        subtitle: 'Share 24h photos, clips & highlights',
                        icon: 'aperture-outline' as const,
                        onPress: onOpenUploadStory,
                      },
                    ]
                  : []),
                ...(onOpenFeedPosts
                  ? [
                      {
                        key: 'posts',
                        label: 'Feed Posts',
                        subtitle: 'Text, article & business updates',
                        icon: 'newspaper-outline' as const,
                        onPress: onOpenFeedPosts,
                      },
                    ]
                  : []),
                ...(onOpenLanguagePrefs
                  ? [
                      {
                        key: 'lang',
                        label: 'Video Translation',
                        subtitle: '11-language dubbing & subtitles',
                        icon: 'language-outline' as const,
                        onPress: onOpenLanguagePrefs,
                      },
                    ]
                  : []),
              ],
            },
            {
              title: 'Account & Settings',
              items: [
                ...(onOpenSubscription
                  ? [
                      {
                        key: 'membership',
                        label: 'Subscription',
                        subtitle:
                          trialState?.status === 'ACTIVE'
                            ? `${trialState.remainingDays}d Free Trial Active`
                            : '₹149/mo · UPI AutoPay & Invoices',
                        icon: 'card-outline' as const,
                        badge:
                          trialState?.status === 'ACTIVE'
                            ? `${trialState.remainingDays}d`
                            : undefined,
                        onPress: onOpenSubscription,
                      },
                    ]
                  : []),
                ...(onOpenRewards
                  ? [
                      {
                        key: 'rewards',
                        label: 'Rewards',
                        subtitle: 'Scratch cards, referrals & prize store',
                        icon: 'gift-outline' as const,
                        onPress: onOpenRewards,
                      },
                    ]
                  : []),
                ...(onOpenRoleVerification
                  ? [
                      {
                        key: 'verify',
                        label: 'Role Verification',
                        subtitle: 'Submit credentials for your roles',
                        icon: 'shield-checkmark-outline' as const,
                        onPress: onOpenRoleVerification,
                      },
                    ]
                  : []),
                {
                  key: 'notifications',
                  label: 'Notifications',
                  subtitle: 'Alerts, billing notices & preferences',
                  icon: 'notifications-outline' as const,
                  badge: unreadCount > 0 ? String(unreadCount) : undefined,
                  onPress: onOpenNotifications,
                },
                ...(onOpenSettings
                  ? [
                      {
                        key: 'privacy-security',
                        label: 'Privacy & Security',
                        subtitle: 'DM controls, sessions & DPDP compliance',
                        icon: 'lock-closed-outline' as const,
                        onPress: onOpenSettings,
                      },
                      {
                        key: 'settings',
                        label: 'Settings',
                        subtitle: 'Theme, language & account preferences',
                        icon: 'settings-outline' as const,
                        onPress: onOpenSettings,
                      },
                      {
                        key: 'help',
                        label: 'Help & Support',
                        subtitle: 'API connectivity & support details',
                        icon: 'help-circle-outline' as const,
                        onPress: onOpenSettings,
                      },
                    ]
                  : []),
              ],
            },
          ] as DrawerSection[]
        )}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerShell: {
    borderBottomWidth: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  topLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandTouch: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  brand: { fontSize: 15.5, fontWeight: '900', letterSpacing: 0.6, flexShrink: 1 },
  proPill: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5 },
  proPillText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '800' },
  roleText: { fontSize: 11, fontWeight: '700' },
  topRight: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerIconBtn: {
    position: 'relative',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderTopWidth: 1,
    gap: 8,
  },
  secondaryLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  utilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  utilityPillText: { fontSize: 11, fontWeight: '700' },
  storiesSection: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.16)',
  },
  badgeDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeDotText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  tabsRow: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  compactStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  stripChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  stripChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  tabChip: {
    paddingHorizontal: 13,
    paddingVertical: 6.5,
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
