import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AccountRole,
  DiscoverResponse,
  SUPPORTED_LANGUAGES,
  USER_ASSIGNABLE_ROLES,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';
import { formatCompactCount, getInitials, getRoleLabel } from '@vyonex/shared-utils';
import { VBadge, VCard, VEmptyState, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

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
  const [data, setData] = useState<DiscoverResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.discover.search({
        q: query.trim() || undefined,
        category: selectedCategory,
        role: selectedRole,
        language: selectedLanguage,
        location: locationFilter.trim() || undefined,
        limit: 12,
      });
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [query, selectedCategory, selectedRole, selectedLanguage, locationFilter]);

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
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Discover Opportunities</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          Search business videos, companies, freelancers, and trending hashtags
        </Text>

        <VInput
          placeholder="Search people, companies, videos, #hashtags..."
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={() => void runSearch()}
        />

        <VInput
          placeholder="Filter by city, state, or country..."
          value={locationFilter}
          onChangeText={setLocationFilter}
        />

        {/* Role Filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <TouchableOpacity
            onPress={() => setSelectedRole(undefined)}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedRole ? theme.secondary : theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={{ fontSize: 12, color: !selectedRole ? '#fff' : theme.textSecondary }}>
              All Roles
            </Text>
          </TouchableOpacity>
          {USER_ASSIGNABLE_ROLES.map((role) => {
            const active = selectedRole === role;
            return (
              <TouchableOpacity
                key={role}
                onPress={() => setSelectedRole(active ? undefined : role)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: active ? '#fff' : theme.textSecondary }}>
                  {getRoleLabel(role)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Category & Language Filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {VIDEO_CATEGORIES.slice(0, 8).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setSelectedCategory(active ? undefined : cat)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: active ? '#fff' : theme.textSecondary }}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
          {SUPPORTED_LANGUAGES.slice(0, 5).map((lang) => {
            const active = selectedLanguage === lang;
            return (
              <TouchableOpacity
                key={lang}
                onPress={() => setSelectedLanguage(active ? undefined : lang)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: active ? '#fff' : theme.textSecondary }}>
                  {lang}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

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

        {/* Popular Creators */}
        {data && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {query.trim() ? 'Matching People & Creators' : 'Popular Creators'}
            </Text>
            {data.popularCreators.length === 0 ? (
              <VEmptyState
                icon="people-outline"
                title="No creators matched"
                description="Try adjusting your search keywords or role filters."
              />
            ) : (
              data.popularCreators.map((creator) => (
                <VCard key={creator.id} style={styles.creatorCard}>
                  <TouchableOpacity
                    style={styles.creatorLeft}
                    onPress={() => onOpenProfile(creator.userId)}
                  >
                    <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
                      <Text style={styles.avatarText}>{getInitials(creator.fullName)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={[styles.creatorName, { color: theme.textPrimary }]}>
                          {creator.fullName}
                        </Text>
                        {creator.isVerified && (
                          <Ionicons name="checkmark-circle" size={14} color={theme.secondary} />
                        )}
                      </View>
                      <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                        @{creator.username} · {getRoleLabel(creator.activeRole)}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {formatCompactCount(creator.followersCount)} followers ·{' '}
                        {creator.industry ?? 'Business'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {user?.id !== creator.userId && (
                    <TouchableOpacity
                      onPress={() => void toggleFollow(creator.userId, creator.isFollowing)}
                      style={[
                        styles.followBtn,
                        {
                          backgroundColor: creator.isFollowing ? theme.background : theme.secondary,
                          borderColor: theme.secondary,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: creator.isFollowing ? theme.secondary : '#FFFFFF',
                        }}
                      >
                        {creator.isFollowing ? 'Following' : 'Follow'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </VCard>
              ))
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
                <VCard key={v.id} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[styles.videoTitle, { color: theme.textPrimary, flex: 1 }]}>
                      {v.title}
                    </Text>
                    <VBadge label={v.category} tone="blue" />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }} numberOfLines={2}>
                    {v.description}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    By @{v.creator.username} · {formatCompactCount(v.viewsCount)} views ·{' '}
                    {formatCompactCount(v.likesCount)} likes · {v.originalLanguage}
                  </Text>
                </VCard>
              ))
            )}
          </View>
        )}

        {/* New Businesses */}
        {data && data.newBusinesses.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>New Businesses</Text>
            {data.newBusinesses.map((biz) => (
              <TouchableOpacity key={biz.id} onPress={() => onOpenProfile(biz.userId)}>
                <VCard style={{ gap: 4 }}>
                  <Text style={[styles.creatorName, { color: theme.textPrimary }]}>
                    {biz.companyDetails?.companyName || biz.fullName}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    {biz.industry ?? 'Enterprise'} · @{biz.username}
                  </Text>
                </VCard>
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
});
