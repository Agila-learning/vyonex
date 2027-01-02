import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ResizeMode, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import {
  AdminAuditLogEntry,
  ContentReportItem,
  FeedPostItem,
  FeedPostStatus,
  JobPostingItem,
  JobStatus,
  StoryItem,
  StoryStatus,
  VideoItem,
} from '@vyonex/shared-types';
import { formatDurationSeconds } from '@vyonex/shared-utils';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminInput,
  AdminSkeleton,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi, resolveAdminMediaUrl } from '../lib/api';
import { AdminRoleVerificationsPanel } from './AdminRoleVerificationsScreen';

type ApprovalsMode =
  | 'videos'
  | 'posts'
  | 'stories'
  | 'jobs'
  | 'comments'
  | 'reports'
  | 'roles'
  | 'resolved';

type QueueStatusFilter = 'ALL' | 'ACTIVE' | 'REMOVED';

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
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [posts, setPosts] = useState<FeedPostItem[]>([]);
  const [jobs, setJobs] = useState<JobPostingItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reports, setReports] = useState<ContentReportItem[]>([]);
  const [resolvedReports, setResolvedReports] = useState<ContentReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  const [pendingRoleCount, setPendingRoleCount] = useState<number>(0);
  const [openMessageReportCount, setOpenMessageReportCount] = useState<number>(0);
  const [counts, setCounts] = useState({
    videosTotal: 0,
    postsTotal: 0,
    jobsTotal: 0,
    storiesTotal: 0,
    openReportsTotal: 0,
    resolvedTotal: 0,
  });

  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonTarget, setReasonTarget] = useState<ReasonModalTarget | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    const q = searchQuery.trim() || undefined;
    const postStatus: FeedPostStatus | undefined =
      statusFilter === 'ACTIVE'
        ? 'PUBLISHED'
        : statusFilter === 'REMOVED'
          ? 'REMOVED_BY_ADMIN'
          : undefined;
    const jobStatus: JobStatus | undefined =
      statusFilter === 'ACTIVE'
        ? 'OPEN'
        : statusFilter === 'REMOVED'
          ? 'REMOVED_BY_ADMIN'
          : undefined;
    const storyStatus: StoryStatus | undefined =
      statusFilter === 'ACTIVE'
        ? 'ACTIVE'
        : statusFilter === 'REMOVED'
          ? 'HIDDEN_BY_ADMIN'
          : undefined;

    try {
      const [
        vidRes,
        postRes,
        jobRes,
        storyRes,
        reportRes,
        roleRes,
        msgReportRes,
        actionedRes,
        dismissedRes,
        auditRes,
      ] = await Promise.all([
        adminMobileApi.admin.listPendingVideos(1, 25),
        adminMobileApi.admin.listAdminPosts(postStatus, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listAdminJobs(jobStatus, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listAdminStories(storyStatus, 1, 25, q).catch(() => null),
        adminMobileApi.admin.listReports('OPEN', 1, 30).catch(() => null),
        adminMobileApi.admin
          .listRoleVerifications({ status: 'SUBMITTED', page: 1, limit: 1 })
          .catch(() => null),
        adminMobileApi.admin.listMessageReports('OPEN', 1, 1).catch(() => null),
        adminMobileApi.admin.listReports('ACTION_TAKEN', 1, 15).catch(() => null),
        adminMobileApi.admin.listReports('DISMISSED', 1, 15).catch(() => null),
        adminMobileApi.admin.listAuditLogs(1, 15).catch(() => null),
      ]);

      setVideos(vidRes.data.items);
      if (postRes) setPosts(postRes.data.items);
      if (jobRes) setJobs(jobRes.data.items);
      if (storyRes) setStories(storyRes.data.items);
      if (reportRes) setReports(reportRes.data.items);
      if (roleRes) setPendingRoleCount(roleRes.data.pagination.total);
      if (msgReportRes) setOpenMessageReportCount(msgReportRes.data.pagination.total);

      const resolvedMerged = [
        ...(actionedRes?.data.items ?? []),
        ...(dismissedRes?.data.items ?? []),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setResolvedReports(resolvedMerged);
      if (auditRes) setAuditLogs(auditRes.data.items);

      setCounts({
        videosTotal: vidRes.data.pagination.total,
        postsTotal: postRes?.data.pagination.total ?? 0,
        jobsTotal: jobRes?.data.pagination.total ?? 0,
        storiesTotal: storyRes?.data.pagination.total ?? 0,
        openReportsTotal: reportRes?.data.pagination.total ?? 0,
        resolvedTotal:
          (actionedRes?.data.pagination.total ?? 0) +
          (dismissedRes?.data.pagination.total ?? 0),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation workspace');
    } finally {
      setRefreshing(false);
    }
  }, [searchQuery, statusFilter]);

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
      setError('Enter a mandatory moderation reason (minimum 5 characters)');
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

  const qLower = searchQuery.trim().toLowerCase();
  const filteredVideos = videos.filter((v) =>
    !qLower
      ? true
      : v.title.toLowerCase().includes(qLower) ||
        v.category.toLowerCase().includes(qLower) ||
        v.creator.fullName.toLowerCase().includes(qLower),
  );
  const commentReports = reports.filter(
    (r) =>
      r.targetType === 'COMMENT' &&
      (!qLower ||
        r.reason.toLowerCase().includes(qLower) ||
        (r.details ?? '').toLowerCase().includes(qLower)),
  );
  const nonCommentReports = reports.filter(
    (r) =>
      r.targetType !== 'COMMENT' &&
      (!qLower ||
        r.reason.toLowerCase().includes(qLower) ||
        r.targetType.toLowerCase().includes(qLower) ||
        (r.details ?? '').toLowerCase().includes(qLower)),
  );

  const isDestructiveModal = Boolean(
    reasonTarget?.kind === 'VIDEO_REJECT' ||
      (reasonTarget?.kind === 'REPORT_ACTION' && reasonTarget.action === 'REMOVE_COMMENT') ||
      (reasonTarget && 'action' in reasonTarget && reasonTarget.action === 'REMOVE'),
  );

  const summaryCards = [
    { label: 'Pending Videos', val: counts.videosTotal, tone: theme.secondary, tab: 'videos' as ApprovalsMode },
    { label: 'Post Reviews', val: counts.postsTotal, tone: '#0284C7', tab: 'posts' as ApprovalsMode },
    { label: 'Job Reviews', val: counts.jobsTotal, tone: '#7C3AED', tab: 'jobs' as ApprovalsMode },
    { label: 'Story Reviews', val: counts.storiesTotal, tone: '#0D9488', tab: 'stories' as ApprovalsMode },
    { label: 'Comment Reports', val: commentReports.length, tone: '#DC2626', tab: 'comments' as ApprovalsMode },
    { label: 'Open Reports', val: counts.openReportsTotal, tone: '#D97706', tab: 'reports' as ApprovalsMode },
    { label: 'Pending Roles', val: pendingRoleCount, tone: '#4F46E5', tab: 'roles' as ApprovalsMode },
    { label: 'Message Reports', val: openMessageReportCount, tone: '#B91C1C', tab: undefined },
    { label: 'Resolved Cases', val: counts.resolvedTotal, tone: '#15803D', tab: 'resolved' as ApprovalsMode },
  ];

  const renderHeaderSection = () => (
    <View style={{ gap: 10 }}>
      <Text style={[styles.heading, { color: theme.textPrimary }]}>
        Safety &amp; Moderation Workspace
      </Text>

      {/* Summary Dashboard Metrics (Real Backend Counts) */}
      <View style={styles.summaryGrid}>
        {summaryCards.map((c) => (
          <TouchableOpacity
            key={c.label}
            disabled={!c.tab}
            onPress={() => c.tab && setMode(c.tab)}
            activeOpacity={0.8}
            style={[
              styles.summaryCard,
              {
                backgroundColor: theme.surface,
                borderColor: mode === c.tab ? c.tone : theme.border,
              },
            ]}
          >
            <Text style={[styles.summaryVal, { color: c.tone }]}>{c.val}</Text>
            <Text style={[styles.summaryLabel, { color: theme.textSecondary }]} numberOfLines={1}>
              {c.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {mode !== 'roles' && (
        <AdminInput
          label="Search Queue"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search title, creator, category, or reason..."
        />
      )}

      {/* Status Filter Bar for Posts/Jobs/Stories */}
      {['posts', 'jobs', 'stories'].includes(mode) && (
        <View style={styles.filterRow}>
          {(
            [
              ['ALL', 'All Statuses'],
              ['ACTIVE', 'Active / Live'],
              ['REMOVED', 'Removed / Hidden'],
            ] as Array<[QueueStatusFilter, string]>
          ).map(([k, label]) => {
            const active = statusFilter === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setStatusFilter(k)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Queue Selector Tabs */}
      <View style={styles.chipGrid}>
        {(
          [
            ['videos', `Videos (${filteredVideos.length})`],
            ['posts', `Posts (${posts.length})`],
            ['stories', `Stories (${stories.length})`],
            ['jobs', `Jobs (${jobs.length})`],
            ['comments', `Comments (${commentReports.length})`],
            ['reports', `User Reports (${nonCommentReports.length})`],
            ['roles', `Role Verify (${pendingRoleCount})`],
            ['resolved', `Resolved (${resolvedReports.length})`],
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

      {error && (
        <AdminCard style={{ borderColor: theme.danger, borderWidth: 1 }}>
          <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
        </AdminCard>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      {mode === 'roles' ? (
        <View style={{ flex: 1 }}>
          <View style={{ padding: 14, paddingBottom: 4 }}>{renderHeaderSection()}</View>
          <AdminRoleVerificationsPanel />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadPending} />}
        >
          {renderHeaderSection()}

        {mode === 'comments' ? (
          commentReports.length === 0 ? (
            <AdminEmptyState
              icon="chatbox-ellipses-outline"
              title="No Reported Comments"
              description="Comment safety reports awaiting Super Admin review appear here."
            />
          ) : (
            commentReports.map((r) => (
              <AdminCard key={r.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <AdminBadge label="COMMENT REPORT" tone="danger" />
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    {new Date(r.createdAt).toLocaleString()}
                  </Text>
                </View>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{r.reason}</Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Target Comment ID: {r.targetId}
                </Text>
                {r.details && (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{r.details}</Text>
                )}
                <View style={styles.actions}>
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
                </View>
              </AdminCard>
            ))
          )
        ) : mode === 'resolved' ? (
          <View style={{ gap: 12 }}>
            <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
              Recently Resolved Reports ({resolvedReports.length})
            </Text>
            {resolvedReports.length === 0 ? (
              <AdminEmptyState
                icon="checkmark-done-outline"
                title="No Resolved Reports Yet"
                description="Actioned and dismissed moderation reports appear here."
              />
            ) : (
              resolvedReports.map((r) => (
                <AdminCard key={r.id} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <AdminBadge label={r.targetType} tone="blue" />
                    <AdminBadge
                      label={r.status}
                      tone={r.status === 'ACTION_TAKEN' ? 'success' : 'navy'}
                    />
                  </View>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{r.reason}</Text>
                  {r.resolutionNotes && (
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                      Decision Reason: {r.resolutionNotes}
                    </Text>
                  )}
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Reported: {new Date(r.createdAt).toLocaleString()}
                  </Text>
                </AdminCard>
              ))
            )}

            <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
              Recent Moderation Activity ({auditLogs.length})
            </Text>
            {auditLogs.map((log) => (
              <AdminCard key={log.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AdminBadge label={log.action} tone="violet" />
                  <Text style={{ color: theme.textMuted, fontSize: 10.5 }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </Text>
                </View>
                <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                  Moderator: {log.actorEmail} · {log.targetType}
                </Text>
                {typeof log.metadata?.reason === 'string' && (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Reason: {log.metadata.reason}
                  </Text>
                )}
              </AdminCard>
            ))}
          </View>
        ) : mode === 'posts' ? (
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
                  By {p.author.fullName} (@{p.author.username}) · {p.format} ·{' '}
                  {new Date(p.createdAt).toLocaleDateString()}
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
                  {j.companyName} · Posted by {j.poster.fullName} (@{j.poster.username}) ·{' '}
                  {new Date(j.createdAt).toLocaleDateString()}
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
                  {st.mediaType} · {st.privacy} · {st.viewsCount} views · {st.likesCount} likes ·{' '}
                  {new Date(st.createdAt).toLocaleDateString()}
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
          nonCommentReports.length === 0 ? (
            <AdminEmptyState
              icon="flag-outline"
              title="No Open User Reports"
              description="Reported videos, posts, and profiles appear here."
            />
          ) : (
            nonCommentReports.map((r) => (
              <AdminCard key={r.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <AdminBadge label={r.targetType} tone="blue" />
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    {new Date(r.createdAt).toLocaleString()}
                  </Text>
                </View>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{r.reason}</Text>
                {r.details && (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{r.details}</Text>
                )}
                <View style={styles.actions}>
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
            title="Video Queue Clear"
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
                {formatDurationSeconds(v.durationSeconds)} · {new Date(v.createdAt).toLocaleDateString()}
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
      )}

      <Modal visible={Boolean(reasonTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', gap: 12 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              {reasonTarget?.kind === 'VIDEO_REJECT'
                ? `Reject Video: ${reasonTarget.video.title}`
                : reasonTarget?.kind === 'REPORT_ACTION'
                  ? reasonTarget.action === 'REMOVE_COMMENT'
                    ? 'Confirm Comment Removal'
                    : reasonTarget.action === 'DISMISSED'
                      ? 'Dismiss Report'
                      : 'Mark Report Action Taken'
                  : reasonTarget
                    ? `${reasonTarget.action === 'REMOVE' ? 'Confirm Removal' : 'Restore'} ${reasonTarget.kind}`
                    : 'Moderation Reason'}
            </Text>
            {isDestructiveModal && (
              <View style={styles.warnBox}>
                <Ionicons name="warning-outline" size={16} color="#B91C1C" />
                <Text style={{ flex: 1, fontSize: 12, color: '#991B1B', fontWeight: '600' }}>
                  This action is logged to the Super Admin audit trail and notifies the affected user.
                </Text>
              </View>
            )}
            <AdminInput
              label="Mandatory Moderator Reason (min 5 characters)"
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
                title={isDestructiveModal ? 'Confirm & Apply' : 'Confirm'}
                variant={isDestructiveModal ? 'danger' : 'primary'}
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
  scroll: { padding: 14, gap: 12, paddingBottom: 28 },
  heading: { fontSize: 20, fontWeight: '800' },
  sectionLabel: { fontSize: 14, fontWeight: '800', marginTop: 4 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryCard: {
    width: '31%',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 2,
  },
  summaryVal: { fontSize: 18, fontWeight: '800' },
  summaryLabel: { fontSize: 10.5, fontWeight: '700' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  videoPlayer: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#000' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
