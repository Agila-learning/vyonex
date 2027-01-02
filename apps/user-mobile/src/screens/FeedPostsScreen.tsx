import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
  FeedPostCommentItem,
  FeedPostFormat,
  FeedPostItem,
  JobPostingItem,
  NetworkUserItem,
  RecommendationDismissTarget,
  RecommendationOverviewResponse,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VEmptyState,
  VHeader,
  VInput,
  VSegmentedControl,
  VTintedBand,
  useVToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const FeedPostsScreen: React.FC<{
  onBack: () => void;
  onCreatePost: () => void;
  onOpenPublicProfile: (userId: string) => void;
  onOpenJob?: (jobId: string) => void;
}> = ({ onBack, onCreatePost, onOpenPublicProfile, onOpenJob }) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [tab, setTab] = useState<'for_you' | 'following' | 'trending'>('for_you');
  const [formatFilter, setFormatFilter] = useState<FeedPostFormat | undefined>(undefined);
  const [posts, setPosts] = useState<FeedPostItem[]>([]);
  const [recs, setRecs] = useState<RecommendationOverviewResponse | null>(null);
  const [recProfiles, setRecProfiles] = useState<NetworkUserItem[]>([]);
  const [recJobs, setRecJobs] = useState<JobPostingItem[]>([]);
  const [profCursor, setProfCursor] = useState<string | null>(null);
  const [profHasMore, setProfHasMore] = useState(false);
  const [profLoadingMore, setProfLoadingMore] = useState(false);
  const [jobCursor, setJobCursor] = useState<string | null>(null);
  const [jobHasMore, setJobHasMore] = useState(false);
  const [jobLoadingMore, setJobLoadingMore] = useState(false);
  const [recLoading, setRecLoading] = useState(true);
  const [recError, setRecError] = useState<string | null>(null);
  const [dismissingKeys, setDismissingKeys] = useState<Record<string, boolean>>({});
  const dismissedKeysRef = useRef<Set<string>>(new Set());
  const profLoadingRef = useRef(false);
  const jobLoadingRef = useRef(false);
  const [loading, setLoading] = useState(true);

  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<FeedPostCommentItem[]>([]);
  const [commentDraft, setCommentDraft] = useState('');

  const loadRecommendations = useCallback(async () => {
    setRecLoading(true);
    setRecError(null);
    try {
      const [overviewRes, profPageRes, jobPageRes] = await Promise.all([
        userApi.recommendations.getOverview(5),
        userApi.recommendations.listSection<NetworkUserItem>('professionals', { limit: 5 }),
        userApi.recommendations.listSection<JobPostingItem>('jobs', { limit: 5 }),
      ]);
      setRecs(overviewRes.data);

      const nextProfiles = (profPageRes.data.items.length > 0
        ? profPageRes.data.items
        : overviewRes.data.profiles
      ).filter((p) => !dismissedKeysRef.current.has(`PROFILE:${p.userId}`));
      const nextJobs = (jobPageRes.data.items.length > 0
        ? jobPageRes.data.items
        : overviewRes.data.jobs
      ).filter((j) => !dismissedKeysRef.current.has(`JOB:${j.id}`));

      setRecProfiles(nextProfiles);
      setProfCursor(profPageRes.data.nextCursor);
      setProfHasMore(profPageRes.data.hasMore);

      setRecJobs(nextJobs);
      setJobCursor(jobPageRes.data.nextCursor);
      setJobHasMore(jobPageRes.data.hasMore);
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Unable to load recommendations');
    } finally {
      setRecLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [feedRes] = await Promise.all([
        userApi.posts.getFeed({ tab, format: formatFilter, limit: 25 }),
        loadRecommendations(),
      ]);
      setPosts(feedRes.data.items);
    } catch {
      // Transient error
    } finally {
      setLoading(false);
    }
  }, [formatFilter, loadRecommendations, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleLoadMoreProfiles = async () => {
    if (profLoadingRef.current || !profHasMore || !profCursor) return;
    profLoadingRef.current = true;
    setProfLoadingMore(true);
    setRecError(null);
    try {
      const res = await userApi.recommendations.listSection<NetworkUserItem>('professionals', {
        cursor: profCursor,
        limit: 5,
      });
      setRecProfiles((prev) => {
        const existing = new Set(prev.map((p) => p.userId));
        const additions = res.data.items.filter(
          (p) => !existing.has(p.userId) && !dismissedKeysRef.current.has(`PROFILE:${p.userId}`),
        );
        return [...prev, ...additions];
      });
      setProfCursor(res.data.nextCursor);
      setProfHasMore(res.data.hasMore);
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Unable to load more people');
    } finally {
      profLoadingRef.current = false;
      setProfLoadingMore(false);
    }
  };

  const handleLoadMoreJobs = async () => {
    if (jobLoadingRef.current || !jobHasMore || !jobCursor) return;
    jobLoadingRef.current = true;
    setJobLoadingMore(true);
    setRecError(null);
    try {
      const res = await userApi.recommendations.listSection<JobPostingItem>('jobs', {
        cursor: jobCursor,
        limit: 5,
      });
      setRecJobs((prev) => {
        const existing = new Set(prev.map((j) => j.id));
        const additions = res.data.items.filter(
          (j) => !existing.has(j.id) && !dismissedKeysRef.current.has(`JOB:${j.id}`),
        );
        return [...prev, ...additions];
      });
      setJobCursor(res.data.nextCursor);
      setJobHasMore(res.data.hasMore);
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Unable to load more jobs');
    } finally {
      jobLoadingRef.current = false;
      setJobLoadingMore(false);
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
        setRecs((prev) =>
          prev ? { ...prev, profiles: prev.profiles.filter((p) => p.userId !== targetId) } : prev,
        );
      } else if (targetType === 'JOB') {
        setRecJobs((prev) => prev.filter((j) => j.id !== targetId));
        setRecs((prev) =>
          prev ? { ...prev, jobs: prev.jobs.filter((j) => j.id !== targetId) } : prev,
        );
      }
      showToast('Updated', 'Hidden from recommendations for 30 days.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to dismiss recommendation', 'error');
    } finally {
      setDismissingKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const toggleLike = async (post: FeedPostItem) => {
    try {
      const res = post.isLiked
        ? await userApi.posts.unlike(post.id)
        : await userApi.posts.like(post.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, isLiked: res.data.liked, likesCount: res.data.likesCount }
            : p,
        ),
      );
    } catch {
      // Ignore
    }
  };

  const openComments = async (postId: string) => {
    if (activeCommentPostId === postId) {
      setActiveCommentPostId(null);
      return;
    }
    setActiveCommentPostId(postId);
    try {
      const res = await userApi.posts.listComments(postId, 1, 20);
      setComments(res.data.items);
    } catch {
      setComments([]);
    }
  };

  const submitComment = async (postId: string) => {
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    try {
      const res = await userApi.posts.addComment(postId, trimmed);
      setComments((prev) => [res.data, ...prev]);
      setCommentDraft('');
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p)),
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to post comment', 'error');
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <VHeader
          title="Professional Feed & Posts"
          subtitle="Articles, business updates & media without leaving Reels"
          onBack={onBack}
          rightElement={
            <TouchableOpacity onPress={onCreatePost} style={{ padding: 6 }}>
              <Ionicons name="add-circle" size={24} color={theme.secondary} />
            </TouchableOpacity>
          }
        />

        <VButton
          title="Write a Text or Media Post"
          onPress={onCreatePost}
          leftIcon={<Ionicons name="create-outline" size={16} color="#FFF" />}
        />

        <VSegmentedControl
          options={[
            { key: 'for_you', label: 'For You' },
            { key: 'following', label: 'Following' },
            { key: 'trending', label: 'Trending' },
          ]}
          selectedKey={tab}
          onSelect={(v) => setTab(v as typeof tab)}
        />

        <View style={styles.chipRow}>
          {[
            { key: undefined, label: 'All Formats' },
            { key: 'TEXT' as const, label: 'Text Posts' },
            { key: 'MEDIA' as const, label: 'Photo / Video' },
          ].map((opt) => {
            const active = formatFilter === opt.key;
            return (
              <TouchableOpacity
                key={opt.label}
                onPress={() => setFormatFilter(opt.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <VTintedBand tone="blue" style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.textPrimary }}>
              Recommended Network &amp; Hiring Signals
            </Text>
            {recs && (
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {recProfiles.length} people · {recJobs.length} roles
              </Text>
            )}
          </View>

          {recLoading && recProfiles.length === 0 && recJobs.length === 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
              <ActivityIndicator size="small" color={theme.secondary} />
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Loading personalized recommendations...
              </Text>
            </View>
          ) : recError ? (
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12, color: theme.danger }}>{recError}</Text>
              <VButton
                title="Retry Recommendations"
                variant="outline"
                onPress={() => void loadRecommendations()}
              />
            </View>
          ) : recProfiles.length === 0 && recJobs.length === 0 ? (
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              No new recommendations right now. Pull down to refresh later.
            </Text>
          ) : (
            <View style={{ gap: 10 }}>
              {recProfiles.length > 0 && (
                <View style={{ gap: 6 }}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {recProfiles.map((p) => {
                      const dismissKey = `PROFILE:${p.userId}`;
                      return (
                        <View
                          key={p.userId}
                          style={[
                            styles.recPill,
                            { backgroundColor: theme.surface, borderColor: theme.border, gap: 6 },
                          ]}
                        >
                          <TouchableOpacity onPress={() => onOpenPublicProfile(p.userId)}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }} numberOfLines={1}>
                              {p.fullName}
                            </Text>
                            <Text style={{ fontSize: 11, color: theme.secondary }} numberOfLines={1}>
                              {getRoleLabel(p.activeRole)}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            accessibilityLabel={`Not interested in ${p.fullName}`}
                            disabled={Boolean(dismissingKeys[dismissKey])}
                            onPress={() => void handleDismissRecommendation('PROFILE', p.userId)}
                            style={styles.dismissRow}
                          >
                            <Ionicons name="close-circle-outline" size={14} color={theme.textMuted} />
                            <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: '600' }}>
                              {dismissingKeys[dismissKey] ? 'Hiding...' : 'Not interested'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </ScrollView>
                  {profHasMore && profCursor && (
                    <VButton
                      title="Load More People"
                      variant="outline"
                      loading={profLoadingMore}
                      onPress={() => void handleLoadMoreProfiles()}
                    />
                  )}
                </View>
              )}

              {onOpenJob && recJobs.length > 0 && (
                <View style={{ gap: 6 }}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {recJobs.map((j) => {
                      const dismissKey = `JOB:${j.id}`;
                      return (
                        <View
                          key={j.id}
                          style={[
                            styles.recPill,
                            { backgroundColor: theme.surface, borderColor: theme.border, gap: 6 },
                          ]}
                        >
                          <TouchableOpacity onPress={() => onOpenJob(j.id)}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }} numberOfLines={1}>
                              {j.title}
                            </Text>
                            <Text style={{ fontSize: 11, color: theme.accent }} numberOfLines={1}>
                              {j.companyName}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            accessibilityLabel={`Not interested in ${j.title}`}
                            disabled={Boolean(dismissingKeys[dismissKey])}
                            onPress={() => void handleDismissRecommendation('JOB', j.id)}
                            style={styles.dismissRow}
                          >
                            <Ionicons name="close-circle-outline" size={14} color={theme.textMuted} />
                            <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: '600' }}>
                              {dismissingKeys[dismissKey] ? 'Hiding...' : 'Not interested'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </ScrollView>
                  {jobHasMore && jobCursor && (
                    <VButton
                      title="Load More Roles"
                      variant="outline"
                      loading={jobLoadingMore}
                      onPress={() => void handleLoadMoreJobs()}
                    />
                  )}
                </View>
              )}
            </View>
          )}
        </VTintedBand>

        {posts.length === 0 && !loading ? (
          <VEmptyState
            icon="newspaper-outline"
            title="No Posts Yet"
            description="Be the first to share a business insight, case study, or showcase image."
          />
        ) : (
          posts.map((post) => (
            <VCard key={post.id} style={{ gap: 10 }}>
              <TouchableOpacity
                onPress={() => onOpenPublicProfile(post.authorId)}
                style={styles.authorRow}
              >
                <VAvatar
                  name={post.author.fullName}
                  imageUrl={post.author.avatarUrl}
                  size="sm"
                  verified={post.author.isVerified}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                    {post.author.fullName}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.secondary }}>
                    @{post.author.username} · {getRoleLabel(post.author.activeRole)}
                  </Text>
                </View>
                <VBadge label={post.format} tone={post.format === 'MEDIA' ? 'violet' : 'cyan'} />
              </TouchableOpacity>

              {post.title && (
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                  {post.title}
                </Text>
              )}
              <Text style={{ fontSize: 13, color: theme.textPrimary, lineHeight: 20 }}>
                {post.content}
              </Text>

              {post.attachments.map((att) =>
                att.mediaType === 'IMAGE' ? (
                  <Image key={att.id} source={{ uri: att.url }} style={styles.postImage} />
                ) : (
                  <VTintedBand key={att.id} tone="navy" style={{ gap: 4 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                      Attached Video Clip
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textSecondary }} numberOfLines={1}>
                      {att.url}
                    </Text>
                  </VTintedBand>
                ),
              )}

              {post.hashtags.length > 0 && (
                <Text style={{ fontSize: 12, color: theme.secondary }}>
                  {post.hashtags.map((t) => `#${t}`).join(' ')}
                </Text>
              )}

              <View style={styles.footerRow}>
                <TouchableOpacity onPress={() => void toggleLike(post)} style={styles.actionPill}>
                  <Ionicons
                    name={post.isLiked ? 'heart' : 'heart-outline'}
                    size={17}
                    color={post.isLiked ? theme.danger : theme.textSecondary}
                  />
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>{post.likesCount}</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={() => void openComments(post.id)} style={styles.actionPill}>
                  <Ionicons name="chatbubble-outline" size={16} color={theme.textSecondary} />
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>{post.commentsCount}</Text>
                </TouchableOpacity>

                {user?.id === post.authorId && (
                  <TouchableOpacity
                    onPress={async () => {
                      await userApi.posts.remove(post.id);
                      setPosts((prev) => prev.filter((p) => p.id !== post.id));
                    }}
                    style={styles.actionPill}
                  >
                    <Ionicons name="trash-outline" size={16} color={theme.danger} />
                  </TouchableOpacity>
                )}
              </View>

              {activeCommentPostId === post.id && (
                <View style={{ gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.divider }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <View style={{ flex: 1 }}>
                      <VInput
                        placeholder="Add a comment..."
                        value={commentDraft}
                        onChangeText={setCommentDraft}
                      />
                    </View>
                    <VButton title="Post" onPress={() => void submitComment(post.id)} />
                  </View>
                  {comments.map((c) => (
                    <Text key={c.id} style={{ fontSize: 12, color: theme.textSecondary }}>
                      <Text style={{ fontWeight: '700', color: theme.textPrimary }}>
                        {c.author.fullName}:{' '}
                      </Text>
                      {c.content}
                    </Text>
                  ))}
                </View>
              )}
            </VCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  recPill: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, width: 175 },
  dismissRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  postImage: { width: '100%', height: 210, borderRadius: 10 },
  footerRow: { flexDirection: 'row', gap: 16, paddingTop: 4 },
  actionPill: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
