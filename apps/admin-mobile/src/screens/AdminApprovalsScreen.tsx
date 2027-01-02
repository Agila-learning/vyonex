import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ResizeMode, Video } from 'expo-av';
import {
  ContentReportItem,
  FeedPostItem,
  JobPostingItem,
  StoryItem,
  VideoItem,
} from '@vyonex/shared-types';
import { formatDurationSeconds } from '@vyonex/shared-utils';
import { AdminBadge, AdminButton, AdminCard, AdminEmptyState, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi, resolveAdminMediaUrl } from '../lib/api';

type ApprovalsMode = 'videos' | 'posts' | 'jobs' | 'stories' | 'reports';

type ReasonModalTarget =
  | { kind: 'VIDEO_REJECT'; video: VideoItem }
  | { kind: 'POST'; post: FeedPostItem; action: 'REMOVE' | 'RESTORE' }
  | { kind: 'JOB'; job: JobPostingItem; action: 'REMOVE' | 'RESTORE' }
  | { kind: 'STORY'; story: StoryItem; action: 'REMOVE' | 'RESTORE' }
  | {
      kind: 'REPORT_ACTION';
      report: ContentReportItem;
      action: 'DISMISSED' | 'ACTION_TAKEN' | 'REMOVE_COMMENT';
    };

export const AdminApprovalsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [mode, setMode] = useState<ApprovalsMode>('videos');
  const [searchQuery, setSearchQuery] = useState('');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [posts, setPosts] = useState<FeedPostItem[]>([]);
  const [jobs, setJobs] = useState<JobPostingItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reports, setReports] = useState<ContentReportItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonTarget, setReasonTarget] = useState<ReasonModalTarget | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    const q = searchQuery.trim() || undefined;
    try {
      const [vidRes, postRes, jobRes, storyRes, reportRes] = await Promise.all([
        adminMobileApi.admin.listPendingVideos(1, 25),
        adminMobileApi.admin.listAdminPosts(undefined, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listAdminJobs(undefined, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listAdminStories(undefined, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listReports('OPEN', 1, 25).catch(() => null),
      ]);
      setVideos(vidRes.data.items);
      if (postRes) setPosts(postRes.data.items);
      if (jobRes) setJobs(jobRes.data.items);
      if (storyRes) setStories(storyRes.data.items);
      if (reportRes) setReports(reportRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue');
    } finally {
      setRefreshing(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const handleApproveVideo = async (videoId: string) => {
    if (busyId) return;
    setBusyId(videoId);
    setError(null);
    try {
      await adminMobileApi.admin.approveVideo(videoId, 'Approved via Admin Mobile', true);
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve video');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReasonAction = async () => {
    if (!reasonTarget || busyId) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 5) {
      setError('Enter a moderation reason (minimum 5 characters)');
      return;
    }

    const targetId =
      reasonTarget.kind === 'VIDEO_REJECT'
        ? reasonTarget.video.id
        : reasonTarget.kind === 'POST'
          ? reasonTarget.post.id
          : reasonTarget.kind === 'JOB'
            ? reasonTarget.job.id
            : reasonTarget.kind === 'STORY'
              ? reasonTarget.story.id
              : reasonTarget.report.id;

    setBusyId(targetId);
    setError(null);
    try {
      if (reasonTarget.kind === 'VIDEO_REJECT') {
        await adminMobileApi.admin.rejectVideo(reasonTarget.video.id, trimmed);
      } else if (reasonTarget.kind === 'POST') {
        await adminMobileApi.admin.moderateAdminPost(reasonTarget.post.id, {
          action: reasonTarget.action,
          reason: trimmed,
        });
      } else if (reasonTarget.kind === 'JOB') {
        await adminMobileApi.admin.moderateAdminJob(reasonTarget.job.id, {
          action: reasonTarget.action,
          reason: trimmed,
        });
      } else if (reasonTarget.kind === 'STORY') {
        await adminMobileApi.admin.moderateAdminStory(reasonTarget.story.id, {
          status: reasonTarget.action === 'REMOVE' ? 'HIDDEN_BY_ADMIN' : 'ACTIVE',
          reason: trimmed,
        });
      } else if (reasonTarget.action === 'REMOVE_COMMENT') {
        await adminMobileApi.admin.removeComment(
          reasonTarget.report.targetId,
          trimmed,
          reasonTarget.report.id,
        );
      } else {
        await adminMobileApi.admin.resolveReport(
          reasonTarget.report.id,
          reasonTarget.action,
          trimmed,
        );
      }
      setReasonTarget(null);
      setReasonText('');
      await loadPending();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation update failed');
    } finally {
      setBusyId(null);
    }
  };

  const filteredVideos = videos.filter((v) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      v.title.toLowerCase().includes(q) ||
      v.category.toLowerCase().includes(q) ||
      v.creator.fullName.toLowerCase().includes(q)
    );
  });

  const filteredReports = reports.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.reason.toLowerCase().includes(q) ||
      r.targetType.toLowerCase().includes(q) ||
      (r.details ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadPending} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Content Moderation</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          {videos.length} pending videos · {posts.length} posts · {jobs.length} jobs ·{' '}
          {stories.length} stories · {reports.length} open reports
        </Text>

        <AdminInput
          label="Search Queue"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search title, creator, category, or reason..."
        />

        <View style={styles.chipGrid}>
          {(
            [
              ['videos', `Videos (${videos.length})`],
              ['posts', `Posts (${posts.length})`],
              ['jobs', `Jobs (${jobs.length})`],
              ['stories', `Stories (${stories.length})`],
              ['reports', `Reports (${reports.length})`],
            ] as Array<[ApprovalsMode, string]>
          ).map(([key, label]) => (
            <AdminButton
              key={key}
              title={label}
              variant={mode === key ? 'primary' : 'outline'}
              onPress={() => setMode(key)}
            />
          ))}
        </View>

        {error && <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>}

        {mode === 'posts' ? (
          posts.length === 0 ? (
            <AdminEmptyState
              icon="document-text-outline"
              title="No posts found"
              description="Professional text and media posts appear here for moderation."
            />
          ) : (
            posts.map((p) => (
              <AdminCard key={p.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                    {p.title || p.content.slice(0, 60)}
                  </Text>
                  <AdminBadge
                    label={p.status}
                    tone={p.status === 'PUBLISHED' ? 'success' : 'danger'}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  By {p.author.fullName} (@{p.author.username}) · {p.format}
                </Text>
                <Text numberOfLines={3} style={{ color: theme.textPrimary, fontSize: 13 }}>
                  {p.content}
                </Text>
                {p.moderationReason && (
                  <Text style={{ color: theme.warning, fontSize: 11 }}>
                    History: {p.moderationReason}
                  </Text>
                )}
                <View style={styles.actions}>
                  {p.status === 'PUBLISHED' ? (
                    <AdminButton
                      title="Remove Post"
                      variant="danger"
                      loading={busyId === p.id}
                      onPress={() => {
                        setReasonText('');
                        setReasonTarget({ kind: 'POST', post: p, action: 'REMOVE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <AdminButton
                      title="Restore Post"
                      loading={busyId === p.id}
                      onPress={() => {
                        setReasonText('Restored after Super Admin compliance review');
                        setReasonTarget({ kind: 'POST', post: p, action: 'RESTORE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              </AdminCard>
            ))
          )
        ) : mode === 'jobs' ? (
          jobs.length === 0 ? (
            <AdminEmptyState
              icon="briefcase-outline"
              title="No job postings found"
              description="Employer job listings appear here for moderation."
            />
          ) : (
            jobs.map((j) => (
              <AdminCard key={j.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                    {j.title}
                  </Text>
                  <AdminBadge
                    label={j.status}
                    tone={j.status === 'OPEN' ? 'success' : j.status === 'REMOVED_BY_ADMIN' ? 'danger' : 'warning'}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {j.companyName} · Posted by {j.poster.fullName} (@{j.poster.username})
                </Text>
                <Text numberOfLines={3} style={{ color: theme.textPrimary, fontSize: 13 }}>
                  {j.description}
                </Text>
                {j.moderationReason && (
                  <Text style={{ color: theme.warning, fontSize: 11 }}>
                    History: {j.moderationReason}
                  </Text>
                )}
                <View style={styles.actions}>
                  {j.status !== 'REMOVED_BY_ADMIN' ? (
                    <AdminButton
                      title="Remove Job"
                      variant="danger"
                      loading={busyId === j.id}
                      onPress={() => {
                        setReasonText('');
                        setReasonTarget({ kind: 'JOB', job: j, action: 'REMOVE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <AdminButton
                      title="Restore Job"
                      loading={busyId === j.id}
                      onPress={() => {
                        setReasonText('Restored after Super Admin compliance review');
                        setReasonTarget({ kind: 'JOB', job: j, action: 'RESTORE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              </AdminCard>
            ))
          )
        ) : mode === 'stories' ? (
          stories.length === 0 ? (
            <AdminEmptyState
              icon="albums-outline"
              title="No stories available"
              description="Active and moderated user stories appear here for compliance review."
            />
          ) : (
            stories.map((st) => (
              <AdminCard key={st.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                    {st.creator?.fullName ?? 'Member'} (@{st.creator?.username ?? 'user'})
                  </Text>
                  <AdminBadge
                    label={st.status}
                    tone={st.status === 'ACTIVE' ? 'success' : st.status === 'HIDDEN_BY_ADMIN' ? 'danger' : 'warning'}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {st.mediaType} · {st.privacy} · {st.viewsCount} views · {st.likesCount} likes
                </Text>
                {st.caption ? (
                  <Text style={{ color: theme.textPrimary, fontSize: 13 }}>{st.caption}</Text>
                ) : null}
                {st.moderationReason && (
                  <Text style={{ color: theme.warning, fontSize: 11 }}>
                    History: {st.moderationReason}
                  </Text>
                )}
                <View style={styles.actions}>
                  {st.status !== 'HIDDEN_BY_ADMIN' ? (
                    <AdminButton
                      title="Hide Story"
                      variant="danger"
                      loading={busyId === st.id}
                      onPress={() => {
                        setReasonText('');
                        setReasonTarget({ kind: 'STORY', story: st, action: 'REMOVE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <AdminButton
                      title="Restore Story"
                      loading={busyId === st.id}
                      onPress={() => {
                        setReasonText('Restored after Super Admin compliance review');
                        setReasonTarget({ kind: 'STORY', story: st, action: 'RESTORE' });
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              </AdminCard>
            ))
          )
        ) : mode === 'reports' ? (
          filteredReports.length === 0 ? (
            <AdminEmptyState
              icon="flag-outline"
              title="No Open Reports"
              description="Reported videos, comments, and posts will appear here."
            />
          ) : (
            filteredReports.map((r) => (
              <AdminCard key={r.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <AdminBadge label={r.targetType} tone="blue" />
                  <AdminBadge label={r.status} tone="warning" />
                </View>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{r.reason}</Text>
                {r.details && (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{r.details}</Text>
                )}
                <View style={styles.actions}>
                  {r.targetType === 'COMMENT' && (
                    <AdminButton
                      title="Remove Comment"
                      variant="danger"
                      loading={busyId === r.id}
                      onPress={() => {
                        setError(null);
                        setReasonText('');
                        setReasonTarget({
                          kind: 'REPORT_ACTION',
                          report: r,
                          action: 'REMOVE_COMMENT',
                        });
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                  <AdminButton
                    title="Dismiss"
                    variant="outline"
                    loading={busyId === r.id}
                    onPress={() => {
                      setError(null);
                      setReasonText('');
                      setReasonTarget({
                        kind: 'REPORT_ACTION',
                        report: r,
                        action: 'DISMISSED',
                      });
                    }}
                    style={{ flex: 1 }}
                  />
                  <AdminButton
                    title="Mark Actioned"
                    loading={busyId === r.id}
                    onPress={() => {
                      setError(null);
                      setReasonText('');
                      setReasonTarget({
                        kind: 'REPORT_ACTION',
                        report: r,
                        action: 'ACTION_TAKEN',
                      });
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              </AdminCard>
            ))
          )
        ) : refreshing && filteredVideos.length === 0 ? (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={160} />
            <AdminSkeleton height={160} />
          </View>
        ) : filteredVideos.length === 0 && !refreshing ? (
          <AdminEmptyState
            icon="checkmark-done-circle-outline"
            title="Queue Clear"
            description="No uploaded business videos are currently awaiting moderation review."
          />
        ) : (
          filteredVideos.map((v) => (
            <AdminCard key={v.id} style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                  {v.title}
                </Text>
                <AdminBadge label={v.category} tone="blue" />
              </View>

              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                By {v.creator.fullName} (@{v.creator.username}) · {v.originalLanguage} ·{' '}
                {formatDurationSeconds(v.durationSeconds)}
              </Text>

              {resolveAdminMediaUrl(v.videoUrl) && (
                <Video
                  source={{ uri: resolveAdminMediaUrl(v.videoUrl)! }}
                  posterSource={
                    resolveAdminMediaUrl(v.thumbnailUrl)
                      ? { uri: resolveAdminMediaUrl(v.thumbnailUrl)! }
                      : undefined
                  }
                  useNativeControls
                  resizeMode={ResizeMode.CONTAIN}
                  style={styles.videoPlayer}
                />
              )}

              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{v.description}</Text>

              <View style={styles.actions}>
                <AdminButton
                  title="Reject"
                  variant="danger"
                  loading={busyId === v.id}
                  onPress={() => {
                    setReasonText('');
                    setReasonTarget({ kind: 'VIDEO_REJECT', video: v });
                  }}
                  style={{ flex: 1 }}
                />
                <AdminButton
                  title="Approve & Publish"
                  loading={busyId === v.id}
                  onPress={() => void handleApproveVideo(v.id)}
                  style={{ flex: 1 }}
                />
              </View>
            </AdminCard>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(reasonTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', gap: 12 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              {reasonTarget?.kind === 'VIDEO_REJECT'
                ? `Reject Video: ${reasonTarget.video.title}`
                : reasonTarget?.kind === 'REPORT_ACTION'
                  ? reasonTarget.action === 'REMOVE_COMMENT'
                    ? 'Remove Reported Comment'
                    : reasonTarget.action === 'DISMISSED'
                      ? 'Dismiss Report'
                      : 'Mark Report Action Taken'
                  : reasonTarget
                    ? `${reasonTarget.action === 'REMOVE' ? 'Remove / Hide' : 'Restore'} ${reasonTarget.kind}`
                    : 'Moderation Reason'}
            </Text>
            <AdminInput
              label="Moderator Reason (min 5 characters)"
              placeholder="Explain compliance reason for notification and audit log..."
              value={reasonText}
              onChangeText={setReasonText}
              multiline
            />
            <View style={styles.actions}>
              <AdminButton
                title="Cancel"
                variant="outline"
                onPress={() => !busyId && setReasonTarget(null)}
                style={{ flex: 1 }}
              />
              <AdminButton
                title="Confirm"
                variant={
                  reasonTarget?.kind === 'VIDEO_REJECT' ||
                  (reasonTarget?.kind === 'REPORT_ACTION' &&
                    reasonTarget.action === 'REMOVE_COMMENT') ||
                  (reasonTarget &&
                    'action' in reasonTarget &&
                    reasonTarget.action === 'REMOVE')
                    ? 'danger'
                    : 'primary'
                }
                loading={Boolean(busyId)}
                onPress={() => void handleConfirmReasonAction()}
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -6 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  videoPlayer: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#000' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
