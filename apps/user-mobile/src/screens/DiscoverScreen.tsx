import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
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
  SUPPORTED_LANGUAGES,
  USER_ASSIGNABLE_ROLES,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';
import { formatCompactCount, formatLocation, getRoleLabel } from '@vyonex/shared-utils';
import { VBusinessCategoryPicker, VIndiaLocationPicker } from '../components/VIndiaPickers';
import {
  VAvatar,
  VBadge,
  VCard,
  VCardSkeleton,
  VEmptyState,
  VFilterBar,
  VHeroBanner,
  VInput,
  VTintedBand,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl, userApi } from '../lib/api';

interface DiscoverScreenProps {
  onOpenProfile: (userId: string) => void;
}

export const DiscoverScreen: React.FC<DiscoverScreenProps> = ({ onOpenProfile }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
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
  const [loading, setLoading] = useState(true);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.discover.search({
        q: query.trim() || undefined,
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
        limit: 12,
      });
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [
    query,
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
  ]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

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
        refreshControl={<RefreshControl refreshing={loading} onRefresh={runSearch} />}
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
          onSubmitSearch={() => void runSearch()}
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

        {/* Popular Creators Horizontal Spotlight */}
        {data && (
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {query.trim() ? 'Matching People & Creators' : 'Featured Creators & Leaders'}
              </Text>
              <VBadge label={`${data.popularCreators.length}`} tone="blue" />
            </View>
            {data.popularCreators.length === 0 ? (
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
                {data.popularCreators.map((creator) => (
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

        {/* Matched / Trending / Recommended Videos */}
        {data && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {query.trim() ? 'Matching Business Videos' : 'Recommended & Trending Videos'}
            </Text>
            {(query.trim() ? data.videos : data.recommendedVideos.length > 0 ? data.recommendedVideos : data.trendingVideos).length === 0 ? (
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
              ).map((v) => (
                <VCard key={v.id} style={styles.discoverVideoCard}>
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
                </VCard>
              ))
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
        {data && data.newBusinesses.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>New Businesses</Text>
            {data.newBusinesses.map((biz) => (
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
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -6 },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  section: { gap: 10, marginTop: 6 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  creatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  creatorLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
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
    width: 158,
    padding: 14,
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
