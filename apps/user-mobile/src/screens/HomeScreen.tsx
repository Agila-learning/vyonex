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
import { HamburgerDrawer } from '../components/HamburgerDrawer';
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
  onOpenSubscription?: () => void;
  onOpenUploadStory?: () => void;
  onOpenAnalytics?: () => void;
  onOpenRewards?: () => void;
  onOpenRoleVerification?: () => void;
  onOpenBusinessLeads?: () => void;
  onOpenSavedVideos?: () => void;
  onOpenSettings?: () => void;
  onOpenNetworkHub?: () => void;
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
  const { user, switchRole } = useAuth();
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
      {/* Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            onPress={() => setDrawerOpen(true)}
            accessibilityLabel="Open navigation menu"
            style={styles.bellBtn}
          >
            <Ionicons name="menu-outline" size={24} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onOpenOwnProfile}
            activeOpacity={0.85}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <VAvatar
              name={user?.fullName ?? 'VY'}
              imageUrl={user?.avatarUrl}
              size="sm"
              storyRing
              verified={user?.isVerified}
            />
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={[styles.brand, { color: theme.primary }]}>{VYONEX_BRAND.name}</Text>
                <LinearGradient
                  colors={['#356DF3', '#8055E8']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '700' }}>PRO</Text>
                </LinearGradient>
              </View>
              <Text style={[styles.roleText, { color: theme.secondary }]}>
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
              style={styles.bellBtn}
            >
              <Ionicons name="search-outline" size={21} color={theme.textPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setLangPickerOpen(true)}
            style={[styles.switchPill, { backgroundColor: theme.surfaceSubtle, borderWidth: 1, borderColor: theme.border }]}
          >
            <Ionicons name="globe-outline" size={14} color={theme.secondary} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textPrimary }}>
              {selectedLang ?? 'All'}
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
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={onOpenMessages}
            accessibilityLabel="Messages"
            style={styles.bellBtn}
          >
            <Ionicons name="chatbubbles-outline" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onOpenNotifications}
            accessibilityLabel="Notifications"
            style={styles.bellBtn}
          >
            <Ionicons name="notifications-outline" size={21} color={theme.textPrimary} />
            {unreadCount > 0 && (
              <View style={styles.badgeDot}>
                <Text style={styles.badgeDotText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Stories Bar */}
      <StoryBar
        refreshSignal={storyRefreshSignal}
        onAddStory={() => onOpenUploadStory?.()}
        onOpenStoryGroup={(groups, idx) => {
          setStoryGroups(groups);
          setStoryGroupIdx(idx);
          setStoryViewerOpen(true);
        }}
      />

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

      {onOpenOpportunities && (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={onOpenOpportunities}
          style={[styles.dealsBanner, { backgroundColor: theme.surfaceSubtle, borderBottomColor: theme.border }]}
        >
          <Ionicons name="briefcase-outline" size={16} color={theme.secondary} />
          <Text style={[styles.dealsBannerText, { color: theme.textPrimary }]} numberOfLines={1}>
            Active Business &amp; Sponsorship Deals
          </Text>
          <Ionicons name="chevron-forward" size={16} color={theme.secondary} />
        </TouchableOpacity>
      )}

      {trialState &&
        !['ACTIVE', 'CANCEL_PENDING'].includes(subState?.status ?? '') &&
        (trialState.status === 'ACTIVE' || trialState.status === 'EXPIRED') && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={onOpenSubscription ?? onOpenOwnProfile}
            style={[
              styles.dealsBanner,
              {
                backgroundColor:
                  trialState.status === 'ACTIVE' ? theme.infoSoft : '#FEF3C7',
                borderBottomColor: theme.border,
              },
            ]}
          >
            <Ionicons
              name={trialState.status === 'ACTIVE' ? 'time-outline' : 'alert-circle-outline'}
              size={15}
              color={trialState.status === 'ACTIVE' ? theme.secondary : '#D97706'}
            />
            <Text
              style={[
                styles.dealsBannerText,
                { color: trialState.status === 'ACTIVE' ? theme.secondary : '#92400E' },
              ]}
              numberOfLines={1}
            >
              {trialState.status === 'ACTIVE'
                ? `7-Day Free Trial · ${trialState.remainingDays} ${trialState.remainingDays === 1 ? 'day' : 'days'} pending · Manage AutoPay`
                : 'Free Trial Expired · Subscribe ₹149/mo'}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={15}
              color={trialState.status === 'ACTIVE' ? theme.secondary : '#D97706'}
            />
          </TouchableOpacity>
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
        items={[
          ...(onOpenSubscription
            ? [
                {
                  key: 'membership',
                  label: 'Membership & Billing',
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
          ...(onOpenNetworkHub
            ? [
                {
                  key: 'network',
                  label: 'Professional Network',
                  subtitle: 'Connections, requests, followers & following',
                  icon: 'people-outline' as const,
                  onPress: onOpenNetworkHub,
                },
              ]
            : []),
          ...(onOpenProfileViews
            ? [
                {
                  key: 'views',
                  label: 'Profile Views',
                  subtitle: 'Who viewed your profile & privacy mode',
                  icon: 'eye-outline' as const,
                  onPress: onOpenProfileViews,
                },
              ]
            : []),
          ...(onOpenJobsHub
            ? [
                {
                  key: 'jobs',
                  label: 'Jobs & Career Opportunities',
                  subtitle: 'Browse openings, apply & manage listings',
                  icon: 'briefcase-outline' as const,
                  onPress: onOpenJobsHub,
                },
              ]
            : []),
          ...(onOpenFeedPosts
            ? [
                {
                  key: 'posts',
                  label: 'Professional Feed Posts',
                  subtitle: 'Share text & media updates without leaving Reels',
                  icon: 'newspaper-outline' as const,
                  onPress: onOpenFeedPosts,
                },
              ]
            : []),
          ...(onOpenAnalytics
            ? [
                {
                  key: 'analytics',
                  label: 'Performance Analytics',
                  subtitle: 'Animated views, stories & engagement charts',
                  icon: 'bar-chart-outline' as const,
                  onPress: onOpenAnalytics,
                },
              ]
            : []),
          ...(onOpenUploadStory
            ? [
                {
                  key: 'story',
                  label: 'Share a 24h Story',
                  subtitle: 'Photos, clips & profile highlights',
                  icon: 'sparkles-outline' as const,
                  onPress: onOpenUploadStory,
                },
              ]
            : []),
          ...(onOpenRewards
            ? [
                {
                  key: 'rewards',
                  label: 'Rewards & Scratch Cards',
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
                  label: 'Professional Role Verification',
                  subtitle: 'Submit credentials for your active roles',
                  icon: 'shield-checkmark-outline' as const,
                  onPress: onOpenRoleVerification,
                },
              ]
            : []),
          ...(onOpenBusinessLeads
            ? [
                {
                  key: 'leads',
                  label: 'Business Lead CRM',
                  subtitle: 'Track enquiries & client pipeline',
                  icon: 'funnel-outline' as const,
                  onPress: onOpenBusinessLeads,
                },
              ]
            : []),
          ...(onOpenLanguagePrefs
            ? [
                {
                  key: 'lang',
                  label: 'Translation & Subtitles',
                  subtitle: '11-language dubbing & captions',
                  icon: 'language-outline' as const,
                  onPress: onOpenLanguagePrefs,
                },
              ]
            : []),
          ...(onOpenSavedVideos
            ? [
                {
                  key: 'saved',
                  label: 'Saved Videos',
                  subtitle: 'Your bookmarked business ideas',
                  icon: 'bookmark-outline' as const,
                  onPress: onOpenSavedVideos,
                },
              ]
            : []),
          ...(onOpenSettings
            ? [
                {
                  key: 'settings',
                  label: 'App Settings',
                  subtitle: 'Account, notifications & privacy',
                  icon: 'settings-outline' as const,
                  onPress: onOpenSettings,
                },
              ]
            : []),
        ]}
      />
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
  dealsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  dealsBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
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
