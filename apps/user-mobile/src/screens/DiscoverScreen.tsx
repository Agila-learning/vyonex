import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  AccountRole,
  BUSINESS_PROFILE_TYPE_LABELS,
  BUSINESS_PROFILE_TYPES,
  BusinessProfileType,
  DiscoverResponse,
  FeedPostItem,
  JobPostingItem,
  NetworkUserItem,
  ProjectItem,
  RecommendationDismissTarget,
  RecommendationOverviewResponse,
  SponsorshipCampaignItem,
  SUPPORTED_LANGUAGES,
  USER_ASSIGNABLE_ROLES,
  VIDEO_CATEGORIES,
  VideoCategory,
  VideoItem,
} from '@vyonex/shared-types';
import { formatCompactCount, formatLocation, getRoleLabel } from '@vyonex/shared-utils';
import { CommentsModal } from '../components/CommentsModal';
import { VBusinessCategoryPicker, VIndiaLocationPicker } from '../components/VIndiaPickers';
import { VideoFeedCard } from '../components/VideoFeedCard';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VEmptyState,
  VFilterBar,
  VHeroBanner,
  VInput,
  VSegmentedControl,
  VTintedBand,
  useVToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface DiscoverScreenProps {
  onOpenProfile: (userId: string) => void;
  onOpenJob?: (jobId: string) => void;
  onOpenJobsHub?: () => void;
  onOpenProject?: (projectId: string) => void;
  onOpenOpportunities?: () => void;
  onOpenCampaign?: (campaignId: string) => void;
  onOpenSponsorships?: () => void;
  onOpenFeedPosts?: () => void;
}

export const DiscoverScreen: React.FC<DiscoverScreenProps> = ({
  onOpenProfile,
  onOpenJob,
  onOpenJobsHub,
  onOpenProject,
  onOpenOpportunities,
  onOpenCampaign,
  onOpenSponsorships,
  onOpenFeedPosts,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { showToast } = useVToast();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [discoverSegment, setDiscoverSegment] = useState<
    'all' | 'videos' | 'creators' | 'opportunities' | 'businesses'
  >('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [resultLimit, setResultLimit] = useState(12);
  const [previewVideo, setPreviewVideo] = useState<VideoItem | null>(null);
  const [commentTarget, setCommentTarget] = useState<VideoItem | null>(null);
  const [reportTarget, setReportTarget] = useState<VideoItem | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const searchSeqRef = useRef(0);
  const [selectedCategory, setSelectedCategory] = useState<VideoCategory | undefined>(undefined);
  const [selectedRole, setSelectedRole] = useState<AccountRole | undefined>(undefined);
  const [selectedLanguage, setSelectedLanguage] = useState<string | undefined>(undefined);
  const [locationFilter, setLocationFilter] = useState('');
  const [stateFilter, setStateFilter] = useState<string | undefined>(undefined);
  const [districtFilter, setDistrictFilter] = useState<string | undefined>(undefined);
  const [cityFilter, setCityFilter] = useState<string | undefined>(undefined);
  const [pinCodeFilter, setPinCodeFilter] = useState<string | undefined>(undefined);
  const [businessCategoryFilter, setBusinessCategoryFilter] = useState<string | undefined>(undefined);
  const [businessTypeFilter, setBusinessTypeFilter] = useState<BusinessProfileType | undefined>(undefined);
  const [productFilter, setProductFilter] = useState('');
  const [indiaOnly, setIndiaOnly] = useState(true);
  const [data, setData] = useState<DiscoverResponse | null>(null);
  const [matchedJobs, setMatchedJobs] = useState<JobPostingItem[]>([]);
  const [collaboratorProjects, setCollaboratorProjects] = useState<ProjectItem[]>([]);
  const [sponsorshipDeals, setSponsorshipDeals] = useState<SponsorshipCampaignItem[]>([]);
  const [recPosts, setRecPosts] = useState<FeedPostItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [recSection, setRecSection] = useState<'professionals' | 'business_ideas' | 'reels'>(
    'professionals',
  );
  const [recOverview, setRecOverview] = useState<RecommendationOverviewResponse | null>(null);
  const [recProfiles, setRecProfiles] = useState<NetworkUserItem[]>([]);
  const [recVideos, setRecVideos] = useState<VideoItem[]>([]);
  const [recCursor, setRecCursor] = useState<string | null>(null);
  const [recHasMore, setRecHasMore] = useState(false);
  const [recLoading, setRecLoading] = useState(true);
  const [recLoadingMore, setRecLoadingMore] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [dismissingKeys, setDismissingKeys] = useState<Record<string, boolean>>({});
  const dismissedKeysRef = useRef<Set<string>>(new Set());
  const recSeqRef = useRef(0);
  const recLoadingMoreRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  const runSearch = useCallback(async () => {
    const reqSeq = ++searchSeqRef.current;
    setLoading(true);
    setSearchError(null);
    const qVal = debouncedQuery.trim() || undefined;
    try {
      const [res, jobsRes, projectsRes, campaignsRes, postsRes] = await Promise.all([
        userApi.discover.search({
          q: qVal,
          category: selectedCategory,
          businessCategory: businessCategoryFilter,
          businessProfileType: businessTypeFilter,
          productOrService: productFilter.trim() || undefined,
          role: selectedRole,
          language: selectedLanguage,
          location: locationFilter.trim() || undefined,
          state: stateFilter,
          district: districtFilter,
          city: cityFilter,
          pinCode: pinCodeFilter,
          indiaOnly,
          limit: resultLimit,
        }),
        userApi.jobs.list({ q: qVal, limit: 5 }).catch(() => null),
        userApi.projects.discover({ q: qVal, limit: 5 }).catch(() => null),
        userApi.sponsorships.discoverCampaigns({ q: qVal, limit: 5 }).catch(() => null),
        userApi.posts.getFeed({ tab: 'for_you', q: qVal, limit: 5 }).catch(() => null),
      ]);
      if (reqSeq !== searchSeqRef.current) return;
      setData(res.data);
      if (jobsRes) setMatchedJobs(jobsRes.data.items);
      if (projectsRes) setCollaboratorProjects(projectsRes.data.items);
      if (campaignsRes) setSponsorshipDeals(campaignsRes.data.items);
      if (postsRes) setRecPosts(postsRes.data.items);
    } catch (err) {
      if (reqSeq !== searchSeqRef.current) return;
      setSearchError(err instanceof Error ? err.message : 'Unable to load Discover feed');
    } finally {
      if (reqSeq === searchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    debouncedQuery,
    selectedCategory,
    businessCategoryFilter,
    businessTypeFilter,
    productFilter,
    selectedRole,
    selectedLanguage,
    locationFilter,
    stateFilter,
    districtFilter,
    cityFilter,
    pinCodeFilter,
    indiaOnly,
    resultLimit,
  ]);

  const handleSubmitVideoReport = async () => {
    if (!reportTarget || reportReason.trim().length < 5) {
      showToast('Required', 'Please enter a report reason (at least 5 characters).', 'warning');
      return;
    }
    setReportBusy(true);
    try {
      await userApi.reports.create({
        targetType: 'VIDEO',
        targetId: reportTarget.id,
        reason: reportReason.trim(),
      });
      setReportTarget(null);
      setReportReason('');
      showToast('Reported', 'Thank you. Moderation will review this video.', 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Unable to submit report', 'error');
    } finally {
      setReportBusy(false);
    }
  };

  const loadRecommendationsSection = useCallback(
    async (section: 'professionals' | 'business_ideas' | 'reels') => {
      const seq = ++recSeqRef.current;
      setRecLoading(true);
      setRecError(null);
      try {
        const [overviewRes, sectionRes] = await Promise.all([
          userApi.recommendations.getOverview(5).catch(() => null),
          section === 'professionals'
            ? userApi.recommendations.listSection<NetworkUserItem>(section, { limit: 6 })
            : userApi.recommendations.listSection<VideoItem>(section, { limit: 6 }),
        ]);
        if (seq !== recSeqRef.current) return;
        if (overviewRes) setRecOverview(overviewRes.data);
        if (section === 'professionals') {
          const items = (sectionRes.data.items as NetworkUserItem[]).filter(
            (p) => !dismissedKeysRef.current.has(`PROFILE:${p.userId}`),
          );
          setRecProfiles(items);
        } else {
          const items = (sectionRes.data.items as VideoItem[]).filter(
            (v) => !dismissedKeysRef.current.has(`VIDEO:${v.id}`),
          );
          setRecVideos(items);
        }
        setRecCursor(sectionRes.data.nextCursor);
        setRecHasMore(sectionRes.data.hasMore);
      } catch (err) {
        if (seq !== recSeqRef.current) return;
        setRecError(err instanceof Error ? err.message : 'Unable to load recommendations');
      } finally {
        if (seq === recSeqRef.current) {
          setRecLoading(false);
        }
      }
    },
    [],
  );

  const handleLoadMoreRecs = async () => {
    if (recLoadingMoreRef.current || !recHasMore || !recCursor) return;
    recLoadingMoreRef.current = true;
    setRecLoadingMore(true);
    setRecError(null);
    const activeSec = recSection;
    try {
      if (activeSec === 'professionals') {
        const res = await userApi.recommendations.listSection<NetworkUserItem>(activeSec, {
          cursor: recCursor,
          limit: 6,
        });
        setRecProfiles((prev) => {
          const seen = new Set(prev.map((p) => p.userId));
          const next = res.data.items.filter(
            (p) => !seen.has(p.userId) && !dismissedKeysRef.current.has(`PROFILE:${p.userId}`),
          );
          return [...prev, ...next];
        });
        setRecCursor(res.data.nextCursor);
        setRecHasMore(res.data.hasMore);
      } else {
        const res = await userApi.recommendations.listSection<VideoItem>(activeSec, {
          cursor: recCursor,
          limit: 6,
        });
        setRecVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          const next = res.data.items.filter(
            (v) => !seen.has(v.id) && !dismissedKeysRef.current.has(`VIDEO:${v.id}`),
          );
          return [...prev, ...next];
        });
        setRecCursor(res.data.nextCursor);
        setRecHasMore(res.data.hasMore);
      }
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Unable to load more recommendations');
    } finally {
      recLoadingMoreRef.current = false;
      setRecLoadingMore(false);
    }
  };

  const handleDismissRecommendation = async (
    targetType: RecommendationDismissTarget,
    targetId: string,
  ) => {
    const key = `${targetType}:${targetId}`;
    if (dismissingKeys[key]) return;
    setDismissingKeys((prev) => ({ ...prev, [key]: true }));
    try {
      await userApi.recommendations.dismiss(targetType, targetId);
      dismissedKeysRef.current.add(key);
      if (targetType === 'PROFILE') {
        setRecProfiles((prev) => prev.filter((p) => p.userId !== targetId));
        setRecOverview((prev) =>
          prev ? { ...prev, profiles: prev.profiles.filter((p) => p.userId !== targetId) } : prev,
        );
      } else if (targetType === 'VIDEO') {
        setRecVideos((prev) => prev.filter((v) => v.id !== targetId));
        setRecOverview((prev) =>
          prev
            ? { ...prev, businessIdeas: prev.businessIdeas.filter((v) => v.id !== targetId) }
            : prev,
        );
        setData((prev) =>
          prev
            ? {
                ...prev,
                recommendedVideos: prev.recommendedVideos.filter((v) => v.id !== targetId),
              }
            : prev,
        );
      }
      showToast('Updated', 'Recommendation hidden for 30 days.', 'info');
    } catch (err) {
      showToast(
        'Failed',
        err instanceof Error ? err.message : 'Unable to dismiss recommendation',
        'error',
      );
    } finally {
      setDismissingKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  useEffect(() => {
    void loadRecommendationsSection(recSection);
  }, [loadRecommendationsSection, recSection]);

  const toggleFollow = async (userId: string, currentlyFollowing?: boolean) => {
    const res = currentlyFollowing
      ? await userApi.social.unfollow(userId)
      : await userApi.social.follow(userId);
    setData((prev) =>
      prev
        ? {
            ...prev,
            popularCreators: prev.popularCreators.map((c) =>
              c.userId === userId
                ? { ...c, isFollowing: res.data.following, followersCount: res.data.followersCount }
                : c,
            ),
            newBusinesses: prev.newBusinesses.map((c) =>
              c.userId === userId
                ? { ...c, isFollowing: res.data.following, followersCount: res.data.followersCount }
                : c,
            ),
          }
        : prev,
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading || recLoading}
            onRefresh={() => {
              void runSearch();
              void loadRecommendationsSection(recSection);
            }}
          />
        }
      >
        <VHeroBanner
          tone="brand"
          eyebrow="EXPLORE ECOSYSTEM"
          title="Discover Network"
          subtitle="Find founders, vetted freelancers, trending business reels & industry hashtags."
          icon="compass-outline"
        />

        <VFilterBar
          searchValue={query}
          onSearchChange={setQuery}
          searchPlaceholder="Search people, companies, videos, #hashtags..."
          onSubmitSearch={() => {
            setDebouncedQuery(query);
          }}
          quickChips={[
            { label: 'All Roles', value: '' },
            ...USER_ASSIGNABLE_ROLES.map((role) => ({
              label: getRoleLabel(role),
              value: role,
            })),
          ]}
          selectedChip={selectedRole ?? ''}
          onSelectChip={(val) => setSelectedRole(val ? (val as AccountRole) : undefined)}
          activeFilterCount={
            (selectedRole ? 1 : 0) +
            (selectedCategory ? 1 : 0) +
            (businessCategoryFilter ? 1 : 0) +
            (businessTypeFilter ? 1 : 0) +
            (productFilter.trim() ? 1 : 0) +
            (selectedLanguage ? 1 : 0) +
            (locationFilter.trim() ? 1 : 0) +
            (stateFilter ? 1 : 0) +
            (districtFilter ? 1 : 0) +
            (cityFilter ? 1 : 0) +
            (pinCodeFilter ? 1 : 0)
          }
          onClearAll={() => {
            setQuery('');
            setLocationFilter('');
            setStateFilter(undefined);
            setDistrictFilter(undefined);
            setCityFilter(undefined);
            setPinCodeFilter(undefined);
            setBusinessCategoryFilter(undefined);
            setBusinessTypeFilter(undefined);
            setProductFilter('');
            setIndiaOnly(true);
            setSelectedRole(undefined);
            setSelectedCategory(undefined);
            setSelectedLanguage(undefined);
          }}
          onResetFilters={() => {
            setLocationFilter('');
            setStateFilter(undefined);
            setDistrictFilter(undefined);
            setCityFilter(undefined);
            setPinCodeFilter(undefined);
            setBusinessCategoryFilter(undefined);
            setBusinessTypeFilter(undefined);
            setProductFilter('');
            setIndiaOnly(true);
            setSelectedRole(undefined);
            setSelectedCategory(undefined);
            setSelectedLanguage(undefined);
          }}
          sheetTitle="India Business & Network Filters"
          advancedContent={
            <>
              <VIndiaLocationPicker
                compact
                value={{
                  state: stateFilter,
                  district: districtFilter,
                  city: cityFilter,
                  pinCode: pinCodeFilter,
                }}
                onChange={(loc) => {
                  setStateFilter(loc.state);
                  setDistrictFilter(loc.district);
                  setCityFilter(loc.city);
                  setPinCodeFilter(loc.pinCode);
                }}
              />
              <VBusinessCategoryPicker
                label="Filter by Business Category"
                categorySlug={businessCategoryFilter}
                onChange={(slug) => setBusinessCategoryFilter(slug)}
              />
              <VInput
                label="Products or Services"
                placeholder="e.g. ERP software, packaging, logistics"
                value={productFilter}
                onChangeText={setProductFilter}
              />
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                Business Profile Type
              </Text>
              <View style={styles.wrapRow}>
                {BUSINESS_PROFILE_TYPES.map((typeKey) => {
                  const active = businessTypeFilter === typeKey;
                  return (
                    <TouchableOpacity
                      key={typeKey}
                      onPress={() => setBusinessTypeFilter(active ? undefined : typeKey)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.secondary : theme.background,
                          borderColor: active ? theme.secondary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: active ? '#fff' : theme.textSecondary }}>
                        {BUSINESS_PROFILE_TYPE_LABELS[typeKey]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <VInput
                label="Free-text Location Keyword"
                placeholder="e.g. Whitefield, T Nagar"
                leftIcon="location-outline"
                value={locationFilter}
                onChangeText={setLocationFilter}
              />
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                Category
              </Text>
              <View style={styles.wrapRow}>
                {VIDEO_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setSelectedCategory(active ? undefined : cat)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.accent : theme.background,
                          borderColor: active ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: active ? '#fff' : theme.textSecondary }}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                Language
              </Text>
              <View style={styles.wrapRow}>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = selectedLanguage === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      onPress={() => setSelectedLanguage(active ? undefined : lang)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.primary : theme.background,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: active ? '#fff' : theme.textSecondary }}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          }
        />

        {loading && !data && (
          <View style={{ gap: 12 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {searchError && (
          <VCard style={{ gap: 8, borderColor: theme.danger, borderWidth: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.danger }}>
              {searchError}
            </Text>
            <VButton title="Retry Discover" variant="outline" onPress={() => void runSearch()} />
          </VCard>
        )}

        {/* Trending Hashtags */}
        {data && data.trendingHashtags.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Trending Hashtags
            </Text>
            <View style={styles.wrapRow}>
              {data.trendingHashtags.map((tag) => (
                <TouchableOpacity key={tag.tag} onPress={() => setQuery(`#${tag.tag}`)}>
                  <VBadge label={`#${tag.tag} (${tag.usageCount})`} tone="cyan" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Personalized Recommendations (Section Pagination & 30-day Dismiss) */}
        <VTintedBand tone="blue" style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Recommended For You
            </Text>
            {recOverview && (
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {recOverview.profiles.length} peers · {recOverview.businessIdeas.length} ideas
              </Text>
            )}
          </View>

          <VSegmentedControl
            options={[
              { key: 'professionals', label: 'Professionals' },
              { key: 'business_ideas', label: 'Business Ideas' },
              { key: 'reels', label: 'Reels' },
            ]}
            selectedKey={recSection}
            onSelect={(val) => setRecSection(val as typeof recSection)}
          />

          {recLoading ? (
            <View style={{ gap: 8 }}>
              <VCardSkeleton />
            </View>
          ) : recError ? (
            <VCard style={{ gap: 8, borderColor: theme.danger, borderWidth: 1 }}>
              <Text style={{ fontSize: 12, color: theme.danger, fontWeight: '600' }}>
                {recError}
              </Text>
              <VButton
                title="Retry"
                variant="outline"
                onPress={() => void loadRecommendationsSection(recSection)}
              />
            </VCard>
          ) : recSection === 'professionals' ? (
            recProfiles.length === 0 ? (
              <VEmptyState
                icon="sparkles-outline"
                title="No Recommended Professionals"
                description="Dismissed profiles stay hidden for 30 days. Pull to refresh later."
              />
            ) : (
              <View style={{ gap: 8 }}>
                {recProfiles.map((p) => {
                  const dismissKey = `PROFILE:${p.userId}`;
                  return (
                    <VCard key={p.userId} style={{ gap: 8 }}>
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                        onPress={() => onOpenProfile(p.userId)}
                      >
                        <VAvatar
                          name={p.fullName}
                          imageUrl={p.avatarUrl}
                          size="md"
                          verified={p.isVerified}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.creatorName, { color: theme.textPrimary }]} numberOfLines={1}>
                            {p.fullName}
                          </Text>
                          <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '600' }} numberOfLines={1}>
                            {getRoleLabel(p.activeRole)}
                            {p.industry ? ` · ${p.industry}` : ''}
                          </Text>
                          {p.headline ? (
                            <Text style={{ fontSize: 11, color: theme.textSecondary }} numberOfLines={1}>
                              {p.headline}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <TouchableOpacity
                          accessibilityLabel={`Not interested in ${p.fullName}`}
                          disabled={Boolean(dismissingKeys[dismissKey])}
                          onPress={() => void handleDismissRecommendation('PROFILE', p.userId)}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}
                        >
                          <Ionicons name="close-circle-outline" size={16} color={theme.textMuted} />
                          <Text style={{ fontSize: 12, color: theme.textMuted, fontWeight: '600' }}>
                            {dismissingKeys[dismissKey] ? 'Hiding...' : 'Not interested'}
                          </Text>
                        </TouchableOpacity>
                        <VButton
                          title="View Profile"
                          variant="outline"
                          onPress={() => onOpenProfile(p.userId)}
                        />
                      </View>
                    </VCard>
                  );
                })}
                {recHasMore && recCursor && (
                  <VButton
                    title="Load More Professionals"
                    variant="outline"
                    loading={recLoadingMore}
                    onPress={() => void handleLoadMoreRecs()}
                  />
                )}
              </View>
            )
          ) : recVideos.length === 0 ? (
            <VEmptyState
              icon="videocam-outline"
              title="No Recommended Videos"
              description="New personalized business ideas and reels will appear here."
            />
          ) : (
            <View style={{ gap: 8 }}>
              {recVideos.map((v) => {
                const dismissKey = `VIDEO:${v.id}`;
                return (
                  <VCard key={`rec-vid-${v.id}`} style={{ gap: 8 }}>
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                      onPress={() => setPreviewVideo(v)}
                    >
                      <View style={styles.videoThumbBox}>
                        {resolveMediaUrl(v.thumbnailUrl) ? (
                          <Image source={{ uri: resolveMediaUrl(v.thumbnailUrl)! }} style={styles.videoThumbImg} />
                        ) : (
                          <LinearGradient colors={['#14213D', '#356DF3']} style={styles.videoThumbImg} />
                        )}
                        <View style={styles.playPillOverlay}>
                          <Ionicons name="play" size={14} color="#FFFFFF" />
                        </View>
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <VBadge label={v.category} tone="blue" />
                        <Text numberOfLines={2} style={[styles.videoTitle, { color: theme.textPrimary }]}>
                          {v.title}
                        </Text>
                        <Text style={{ color: theme.textSecondary, fontSize: 11 }} numberOfLines={1}>
                          @{v.creator.username} · {formatCompactCount(v.viewsCount)} views
                        </Text>
                      </View>
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <TouchableOpacity
                        accessibilityLabel={`Not interested in ${v.title}`}
                        disabled={Boolean(dismissingKeys[dismissKey])}
                        onPress={() => void handleDismissRecommendation('VIDEO', v.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}
                      >
                        <Ionicons name="close-circle-outline" size={16} color={theme.textMuted} />
                        <Text style={{ fontSize: 12, color: theme.textMuted, fontWeight: '600' }}>
                          {dismissingKeys[dismissKey] ? 'Hiding...' : 'Not interested'}
                        </Text>
                      </TouchableOpacity>
                      <VButton
                        title="Watch"
                        variant="outline"
                        onPress={() => setPreviewVideo(v)}
                      />
                    </View>
                  </VCard>
                );
              })}
              {recHasMore && recCursor && (
                <VButton
                  title={recSection === 'business_ideas' ? 'Load More Business Ideas' : 'Load More Reels'}
                  variant="outline"
                  loading={recLoadingMore}
                  onPress={() => void handleLoadMoreRecs()}
                />
              )}
            </View>
          )}
        </VTintedBand>

        {/* Segment & Verified Toggle */}
        <VSegmentedControl
          options={[
            { key: 'all', label: 'All' },
            { key: 'videos', label: 'Reels' },
            { key: 'creators', label: 'People' },
            { key: 'opportunities', label: 'Work' },
            { key: 'businesses', label: 'India Biz' },
          ]}
          selectedKey={discoverSegment}
          onSelect={(val) => setDiscoverSegment(val as typeof discoverSegment)}
        />

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
            Verified Accounts &amp; Businesses Only
          </Text>
          <Switch value={verifiedOnly} onValueChange={setVerifiedOnly} />
        </View>

        {/* Popular Creators Horizontal Spotlight */}
        {data && (discoverSegment === 'all' || discoverSegment === 'creators') && (
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {query.trim() ? 'Matching People & Creators' : 'Featured Creators & Leaders'}
              </Text>
              <VBadge label={`${data.popularCreators.filter((c) => !verifiedOnly || c.isVerified).length}`} tone="blue" />
            </View>
            {data.popularCreators.filter((c) => !verifiedOnly || c.isVerified).length === 0 ? (
              <VEmptyState
                icon="people-outline"
                title="No creators matched"
                description="Try adjusting your search keywords or role filters."
              />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingVertical: 4 }}
              >
                {data.popularCreators.filter((c) => !verifiedOnly || c.isVerified).map((creator) => (
                  <VCard key={creator.id} style={styles.creatorSpotCard}>
                    <TouchableOpacity
                      style={{ alignItems: 'center', gap: 6 }}
                      onPress={() => onOpenProfile(creator.userId)}
                    >
                      <VAvatar
                        name={creator.fullName}
                        imageUrl={creator.avatarUrl}
                        size="lg"
                        storyRing
                        verified={creator.isVerified}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.creatorName, { color: theme.textPrimary, textAlign: 'center' }]}
                      >
                        {creator.fullName}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.secondary, fontSize: 11, fontWeight: '600' }}
                      >
                        {getRoleLabel(creator.activeRole)}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {formatCompactCount(creator.followersCount)} followers
                      </Text>
                    </TouchableOpacity>
                    {user?.id !== creator.userId && (
                      <TouchableOpacity
                        onPress={() => void toggleFollow(creator.userId, creator.isFollowing)}
                        style={[
                          styles.followBtn,
                          {
                            alignSelf: 'stretch',
                            alignItems: 'center',
                            backgroundColor: creator.isFollowing ? theme.surfaceSubtle : theme.secondary,
                            borderColor: creator.isFollowing ? theme.border : theme.secondary,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: creator.isFollowing ? theme.textPrimary : '#FFFFFF',
                          }}
                        >
                          {creator.isFollowing ? 'Following' : 'Follow'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </VCard>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        {/* Structured Business Ecosystem Carousels: Jobs, Projects, Sponsorships & Recommended Posts */}
        {(discoverSegment === 'all' || discoverSegment === 'opportunities') && (
          <>
            {/* Jobs Matching You */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Jobs Matching You
                </Text>
                {onOpenJobsHub && (
                  <TouchableOpacity onPress={onOpenJobsHub}>
                    <Text style={[styles.seeAllText, { color: theme.secondary }]}>View all</Text>
                  </TouchableOpacity>
                )}
              </View>
              {matchedJobs.length === 0 ? (
                <VEmptyState
                  icon="briefcase-outline"
                  title="No matching job openings"
                  description="New roles tailored to your professional skills will appear here."
                />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carouselRow}
                >
                  {matchedJobs.map((job) => (
                    <TouchableOpacity
                      key={job.id}
                      activeOpacity={0.85}
                      onPress={() => onOpenJob?.(job.id)}
                    >
                      <VCard style={styles.ecosystemCard}>
                        <View style={styles.cardBadgeRow}>
                          <VBadge label={job.workMode} tone="blue" />
                          <VBadge label={job.employmentType} tone="cyan" />
                        </View>
                        <Text
                          numberOfLines={2}
                          style={[styles.ecosystemCardTitle, { color: theme.textPrimary }]}
                        >
                          {job.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}
                        >
                          {job.companyName}
                        </Text>
                        <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 11 }}>
                          {formatLocation(job.location) || 'India'}
                        </Text>
                      </VCard>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Projects Seeking Collaborators */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Projects Seeking Collaborators
                </Text>
                {onOpenOpportunities && (
                  <TouchableOpacity onPress={onOpenOpportunities}>
                    <Text style={[styles.seeAllText, { color: theme.secondary }]}>Explore</Text>
                  </TouchableOpacity>
                )}
              </View>
              {collaboratorProjects.length === 0 ? (
                <VEmptyState
                  icon="layers-outline"
                  title="No open projects right now"
                  description="Founder and freelance project collaborations appear here."
                />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carouselRow}
                >
                  {collaboratorProjects.map((proj) => (
                    <TouchableOpacity
                      key={proj.id}
                      activeOpacity={0.85}
                      onPress={() => onOpenProject?.(proj.id)}
                    >
                      <VCard style={styles.ecosystemCard}>
                        <View style={styles.cardBadgeRow}>
                          <VBadge label={proj.category} tone="violet" />
                        </View>
                        <Text
                          numberOfLines={2}
                          style={[styles.ecosystemCardTitle, { color: theme.textPrimary }]}
                        >
                          {proj.title}
                        </Text>
                        <Text numberOfLines={2} style={{ color: theme.textSecondary, fontSize: 11.5, lineHeight: 16 }}>
                          {proj.shortDescription}
                        </Text>
                        <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 11 }}>
                          By {proj.owner.fullName}
                        </Text>
                      </VCard>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Sponsorship Opportunities */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Sponsorship Opportunities
                </Text>
                {onOpenSponsorships && (
                  <TouchableOpacity onPress={onOpenSponsorships}>
                    <Text style={[styles.seeAllText, { color: theme.secondary }]}>Campaigns</Text>
                  </TouchableOpacity>
                )}
              </View>
              {sponsorshipDeals.length === 0 ? (
                <VEmptyState
                  icon="megaphone-outline"
                  title="No active sponsorship deals"
                  description="Brand campaigns seeking creators and influencers will appear here."
                />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carouselRow}
                >
                  {sponsorshipDeals.map((camp) => (
                    <TouchableOpacity
                      key={camp.id}
                      activeOpacity={0.85}
                      onPress={() => onOpenCampaign?.(camp.id)}
                    >
                      <VCard style={styles.ecosystemCard}>
                        <View style={styles.cardBadgeRow}>
                          <VBadge label={camp.compensationType} tone="success" />
                        </View>
                        <Text
                          numberOfLines={2}
                          style={[styles.ecosystemCardTitle, { color: theme.textPrimary }]}
                        >
                          {camp.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}
                        >
                          {camp.brand.companyName}
                        </Text>
                        <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 11 }}>
                          ₹{camp.budgetAmount?.toLocaleString('en-IN') ?? '0'} · {camp.currency}
                        </Text>
                      </VCard>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          </>
        )}

        {/* Recommended Professional Posts */}
        {(discoverSegment === 'all' || discoverSegment === 'creators') && recPosts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Recommended Posts
              </Text>
              {onOpenFeedPosts && (
                <TouchableOpacity onPress={onOpenFeedPosts}>
                  <Text style={[styles.seeAllText, { color: theme.secondary }]}>All Posts</Text>
                </TouchableOpacity>
              )}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselRow}
            >
              {recPosts.map((post) => (
                <TouchableOpacity
                  key={post.id}
                  activeOpacity={0.85}
                  onPress={() => onOpenFeedPosts?.()}
                >
                  <VCard style={styles.ecosystemCard}>
                    <VBadge label={post.format} tone="navy" />
                    <Text
                      numberOfLines={2}
                      style={[styles.ecosystemCardTitle, { color: theme.textPrimary }]}
                    >
                      {post.title || post.content}
                    </Text>
                    <Text numberOfLines={2} style={{ color: theme.textSecondary, fontSize: 11.5, lineHeight: 16 }}>
                      {post.content}
                    </Text>
                    <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 11 }}>
                      By {post.author.fullName} · {formatCompactCount(post.likesCount)} likes
                    </Text>
                  </VCard>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Matched / Trending / Recommended Videos */}
        {data && (discoverSegment === 'all' || discoverSegment === 'videos') && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {query.trim() ? 'Matching Business Videos' : 'Recommended & Trending Videos'}
            </Text>
            {(query.trim() ? data.videos : data.recommendedVideos.length > 0 ? data.recommendedVideos : data.trendingVideos).filter((v) => !verifiedOnly || v.creator.isVerified).length === 0 ? (
              <VEmptyState
                icon="videocam-outline"
                title="No published videos found"
                description="Approved business videos matching your query will appear here."
              />
            ) : (
              (query.trim()
                ? data.videos
                : data.recommendedVideos.length > 0
                  ? data.recommendedVideos
                  : data.trendingVideos
              )
                .filter((v) => !verifiedOnly || v.creator.isVerified)
                .map((v) => {
                  const dismissKey = `VIDEO:${v.id}`;
                  const isRecommendedCard = !query.trim() && data.recommendedVideos.length > 0;
                  return (
                    <VCard key={v.id} style={{ gap: 8, padding: 12 }}>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => setPreviewVideo(v)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                      >
                        <View style={styles.videoThumbBox}>
                          {resolveMediaUrl(v.thumbnailUrl) ? (
                            <Image source={{ uri: resolveMediaUrl(v.thumbnailUrl)! }} style={styles.videoThumbImg} />
                          ) : (
                            <LinearGradient
                              colors={['#14213D', '#356DF3']}
                              style={styles.videoThumbImg}
                            />
                          )}
                          <View style={styles.playPillOverlay}>
                            <Ionicons name="play" size={14} color="#FFFFFF" />
                          </View>
                        </View>
                        <View style={{ flex: 1, gap: 4 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
                            <VBadge label={v.category} tone="blue" />
                            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
                              {v.originalLanguage}
                            </Text>
                          </View>
                          <Text numberOfLines={2} style={[styles.videoTitle, { color: theme.textPrimary }]}>
                            {v.title}
                          </Text>
                          <Text style={{ color: theme.textSecondary, fontSize: 11 }} numberOfLines={1}>
                            @{v.creator.username} · {formatCompactCount(v.viewsCount)} views · {formatCompactCount(v.likesCount)} likes
                          </Text>
                        </View>
                      </TouchableOpacity>
                      {isRecommendedCard && (
                        <TouchableOpacity
                          accessibilityLabel={`Not interested in ${v.title}`}
                          disabled={Boolean(dismissingKeys[dismissKey])}
                          onPress={() => void handleDismissRecommendation('VIDEO', v.id)}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
                        >
                          <Ionicons name="close-circle-outline" size={15} color={theme.textMuted} />
                          <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: '600' }}>
                            {dismissingKeys[dismissKey] ? 'Hiding...' : 'Not interested'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </VCard>
                  );
                })
            )}
          </View>
        )}

        {/* Business Categories Directory */}
        {data && data.businessCategories && data.businessCategories.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Indian Business Categories
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {data.businessCategories.slice(0, 10).map((cat) => {
                const active = businessCategoryFilter === cat.slug;
                return (
                  <TouchableOpacity
                    key={cat.slug}
                    onPress={() => setBusinessCategoryFilter(active ? undefined : cat.slug)}
                  >
                    <VBadge label={cat.name} tone={active ? 'blue' : 'violet'} />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* India-Matched Businesses */}
        {data && data.matchedBusinesses && data.matchedBusinesses.length > 0 && (
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Indian Businesses &amp; Service Providers
              </Text>
              <VBadge label={`${data.matchedBusinesses.length}`} tone="success" />
            </View>
            {data.matchedBusinesses.map((biz) => (
              <TouchableOpacity key={`matched-${biz.id}`} onPress={() => onOpenProfile(biz.userId)}>
                <VCard style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <VAvatar
                      name={biz.companyDetails?.companyName || biz.fullName}
                      imageUrl={biz.avatarUrl}
                      size="md"
                      verified={biz.isVerified || biz.businessVerificationStatus === 'VERIFIED'}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.creatorName, { color: theme.textPrimary }]}>
                        {biz.companyDetails?.companyName || biz.fullName}
                      </Text>
                      <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>
                        {biz.businessProfileType
                          ? BUSINESS_PROFILE_TYPE_LABELS[biz.businessProfileType]
                          : getRoleLabel(biz.activeRole)}
                        {biz.industry ? ` · ${biz.industry}` : ''}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {formatLocation(biz.location)}
                      </Text>
                    </View>
                    {biz.businessVerificationStatus === 'VERIFIED' && (
                      <VBadge label="Verified" tone="success" />
                    )}
                  </View>
                  {biz.productsAndServices && biz.productsAndServices.length > 0 && (
                    <View style={styles.wrapRow}>
                      {biz.productsAndServices.slice(0, 3).map((ps) => (
                        <VBadge key={ps} label={ps} tone="cyan" />
                      ))}
                    </View>
                  )}
                </VCard>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* New Businesses */}
        {data && (discoverSegment === 'all' || discoverSegment === 'businesses') && data.newBusinesses.filter((b) => !verifiedOnly || b.isVerified || b.businessVerificationStatus === 'VERIFIED').length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>New Businesses</Text>
            {data.newBusinesses.filter((b) => !verifiedOnly || b.isVerified || b.businessVerificationStatus === 'VERIFIED').map((biz) => (
              <TouchableOpacity key={biz.id} onPress={() => onOpenProfile(biz.userId)}>
                <VTintedBand tone="navy" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <VAvatar name={biz.companyDetails?.companyName || biz.fullName} size="md" verified={biz.isVerified} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.creatorName, { color: theme.textPrimary }]}>
                      {biz.companyDetails?.companyName || biz.fullName}
                    </Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                      {biz.industry ?? 'Enterprise'} · @{biz.username}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                </VTintedBand>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {resultLimit < 48 && data && (
          <VButton
            title="Load More Discover Results"
            variant="outline"
            loading={loading}
            onPress={() => setResultLimit((prev) => Math.min(48, prev + 12))}
          />
        )}
      </ScrollView>

      {/* Discover Video Playback Modal */}
      <Modal
        visible={Boolean(previewVideo)}
        animationType={Platform.OS === 'web' ? 'none' : 'slide'}
        onRequestClose={() => setPreviewVideo(null)}
      >
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: theme.border }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }} numberOfLines={1}>
              {previewVideo?.title ?? 'Business Video'}
            </Text>
            <TouchableOpacity onPress={() => setPreviewVideo(null)} style={{ padding: 4 }}>
              <Ionicons name="close" size={24} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 14 }}>
            {previewVideo && (
              <VideoFeedCard
                video={previewVideo}
                isActive={Boolean(previewVideo && !commentTarget)}
                mode="card"
                onOpenComments={(v) => setCommentTarget(v)}
                onOpenCreator={(uid) => {
                  setPreviewVideo(null);
                  onOpenProfile(uid);
                }}
                onVideoUpdated={(updated) => setPreviewVideo(updated)}
                onFollowToggled={() => {}}
                onReportVideo={(v) => {
                  setReportReason('');
                  setReportTarget(v);
                }}
              />
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={Boolean(reportTarget)}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(11,18,32,0.7)', justifyContent: 'center', padding: 20 }}>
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
                loading={reportBusy}
                onPress={() => void handleSubmitVideoReport()}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>

      <CommentsModal
        video={commentTarget}
        onClose={() => setCommentTarget(null)}
        onCommentCountChanged={(videoId, count) => {
          setPreviewVideo((prev) =>
            prev && prev.id === videoId ? { ...prev, commentsCount: count } : prev,
          );
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 14, gap: 14, paddingBottom: 28 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -6 },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  section: { gap: 10, marginTop: 4 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  seeAllText: { fontSize: 12.5, fontWeight: '700' },
  carouselRow: { gap: 10, paddingVertical: 2 },
  cardBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ecosystemCard: {
    width: 244,
    minHeight: 142,
    padding: 13,
    gap: 6,
    justifyContent: 'space-between',
  },
  ecosystemCardTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  creatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  creatorLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  creatorName: { fontSize: 14, fontWeight: '700' },
  followBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  videoTitle: { fontSize: 14, fontWeight: '700' },
  creatorSpotCard: {
    width: 156,
    minHeight: 186,
    padding: 13,
    gap: 10,
    justifyContent: 'space-between',
  },
  discoverVideoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  videoThumbBox: {
    width: 94,
    height: 70,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    flexShrink: 0,
  },
  videoThumbImg: {
    width: '100%',
    height: '100%',
    backgroundColor: '#14213D',
  },
  playPillOverlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(20,33,61,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
