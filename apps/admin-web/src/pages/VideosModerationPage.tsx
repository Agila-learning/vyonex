import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  Video as VideoIcon,
  XCircle,
} from 'lucide-react';
import {
  ContentReportItem,
  FeedPostItem,
  FeedPostStatus,
  JobPostingItem,
  JobStatus,
  ModerationHistoryEntry,
  PlatformVideoAnalyticsSummary,
  StoryItem,
  StoryStatus,
  VideoItem,
  VideoStatus,
} from '@vyonex/shared-types';
import { formatCompactCount, formatDurationSeconds } from '@vyonex/shared-utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FilterBar,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  TableColumn,
  useToast,
} from '../components/ui';
import { adminApi } from '../lib/api';

type ModerationTab =
  | 'PENDING_REVIEW'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'ALL'
  | 'POSTS'
  | 'JOBS'
  | 'STORIES'
  | 'REPORTS';

const STATUS_BADGE: Record<
  VideoStatus,
  'warning' | 'success' | 'danger' | 'neutral' | 'blue' | 'violet'
> = {
  DRAFT: 'neutral',
  UPLOADING: 'blue',
  PROCESSING: 'blue',
  PENDING_REVIEW: 'warning',
  APPROVED: 'violet',
  PUBLISHED: 'success',
  REJECTED: 'danger',
  REMOVED: 'danger',
  ARCHIVED: 'neutral',
  FAILED: 'danger',
};

type ContentModTarget =
  | { kind: 'POST'; item: FeedPostItem; action: 'REMOVE' | 'RESTORE' }
  | { kind: 'JOB'; item: JobPostingItem; action: 'REMOVE' | 'RESTORE' }
  | { kind: 'STORY'; item: StoryItem; action: 'REMOVE' | 'RESTORE' };

type ReportModTarget = {
  report: ContentReportItem;
  action: 'DISMISSED' | 'ACTION_TAKEN' | 'REMOVE_COMMENT';
};

export const VideosModerationPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ModerationTab>('PENDING_REVIEW');
  const [queueSearch, setQueueSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [contentStatusFilter, setContentStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [posts, setPosts] = useState<FeedPostItem[]>([]);
  const [jobs, setJobs] = useState<JobPostingItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reports, setReports] = useState<ContentReportItem[]>([]);
  const [overview, setOverview] = useState<PlatformVideoAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
  const [contentTarget, setContentTarget] = useState<ContentModTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportModTarget | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [history, setHistory] = useState<ModerationHistoryEntry[]>([]);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overviewRes = await adminApi.admin.getVideoAnalyticsOverview();
      setOverview(overviewRes.data);

      if (activeTab === 'REPORTS') {
        const res = await adminApi.admin.listReports(undefined, page, 25);
        setReports(res.data.items);
        setTotalPages(res.data.pagination.totalPages);
      } else if (activeTab === 'POSTS') {
        const st = (contentStatusFilter || undefined) as FeedPostStatus | undefined;
        const res = await adminApi.admin.listAdminPosts(st, page, 25, queueSearch);
        setPosts(res.data.items);
        setTotalPages(res.data.pagination.totalPages);
      } else if (activeTab === 'JOBS') {
        const st = (contentStatusFilter || undefined) as JobStatus | undefined;
        const res = await adminApi.admin.listAdminJobs(st, page, 25, queueSearch);
        setJobs(res.data.items);
        setTotalPages(res.data.pagination.totalPages);
      } else if (activeTab === 'STORIES') {
        const st = (contentStatusFilter || undefined) as StoryStatus | undefined;
        const res = await adminApi.admin.listAdminStories(st, page, 25, queueSearch);
        setStories(res.data.items);
        setTotalPages(res.data.pagination.totalPages);
      } else {
        const res = await adminApi.admin.listVideos(
          activeTab === 'ALL' ? undefined : activeTab,
          page,
          25,
        );
        setVideos(res.data.items);
        setTotalPages(res.data.pagination.totalPages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue');
    } finally {
      setLoading(false);
    }
  }, [activeTab, contentStatusFilter, page, queueSearch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openReviewModal = async (video: VideoItem) => {
    setSelectedVideo(video);
    setDecisionNotes('');
    setRejectReason('');
    setHistory([]);
    try {
      const res = await adminApi.admin.getModerationHistory(video.id);
      setHistory(res.data);
    } catch {
      // Ignore optional history fetch errors
    }
  };

  const handleApprove = async () => {
    if (!selectedVideo || submitting) return;
    setSubmitting(true);
    try {
      await adminApi.admin.approveVideo(selectedVideo.id, decisionNotes.trim() || undefined, true);
      showToast('Video Approved', `"${selectedVideo.title}" is now published to FIC VYONEX feeds.`, 'success');
      setSelectedVideo(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve video');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selectedVideo || submitting) return;
    if (rejectReason.trim().length < 5) {
      setError('Enter a rejection reason (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await adminApi.admin.rejectVideo(
        selectedVideo.id,
        rejectReason.trim(),
        decisionNotes.trim() || undefined,
      );
      showToast('Video Rejected', 'Creator notification has been sent.', 'warning');
      setSelectedVideo(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject video');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemovePublished = async () => {
    if (!selectedVideo || submitting) return;
    if (rejectReason.trim().length < 5) {
      setError('Enter a removal reason (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await adminApi.admin.removeVideo(selectedVideo.id, rejectReason.trim());
      showToast('Video Removed', 'Published video has been unpublished.', 'warning');
      setSelectedVideo(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove video');
    } finally {
      setSubmitting(false);
    }
  };

  const handleModerateContentSubmit = async () => {
    if (!contentTarget || submitting) return;
    const reasonText =
      rejectReason.trim() ||
      (contentTarget.action === 'RESTORE' ? 'Restored by Super Admin after compliance review' : '');
    if (reasonText.length < 5) {
      setError('Enter a moderation reason (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (contentTarget.kind === 'POST') {
        await adminApi.admin.moderateAdminPost(contentTarget.item.id, {
          action: contentTarget.action,
          reason: reasonText,
        });
      } else if (contentTarget.kind === 'JOB') {
        await adminApi.admin.moderateAdminJob(contentTarget.item.id, {
          action: contentTarget.action,
          reason: reasonText,
        });
      } else {
        await adminApi.admin.moderateAdminStory(contentTarget.item.id, {
          status: contentTarget.action === 'REMOVE' ? 'HIDDEN_BY_ADMIN' : 'ACTIVE',
          reason: reasonText,
        });
      }
      showToast(
        `${contentTarget.kind} ${contentTarget.action === 'REMOVE' ? 'Removed' : 'Restored'}`,
        'Moderation action recorded with audit log.',
        contentTarget.action === 'REMOVE' ? 'warning' : 'success',
      );
      setContentTarget(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to moderate item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReportAction = async () => {
    if (!reportTarget || submitting) return;
    const trimmedReason = reportReason.trim();
    if (trimmedReason.length < 5) {
      setError('Enter a moderator reason (minimum 5 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (reportTarget.action === 'REMOVE_COMMENT') {
        await adminApi.admin.removeComment(
          reportTarget.report.targetId,
          trimmedReason,
          reportTarget.report.id,
        );
        showToast(
          'Comment Removed',
          'Reported comment removed, audit-logged, and users notified.',
          'warning',
        );
      } else {
        await adminApi.admin.resolveReport(
          reportTarget.report.id,
          reportTarget.action,
          trimmedReason,
        );
        showToast('Report Updated', `Report marked ${reportTarget.action}.`, 'success');
      }
      setReportTarget(null);
      setReportReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process report action');
    } finally {
      setSubmitting(false);
    }
  };

  const videoColumns: TableColumn<VideoItem>[] = [
    {
      key: 'title',
      header: 'Video',
      render: (v) => (
        <div className="max-w-xs">
          <p className="truncate font-semibold text-[#172033] dark:text-slate-100">{v.title}</p>
          <p className="truncate text-xs text-slate-500">
            {v.category} · {v.originalLanguage} · {formatDurationSeconds(v.durationSeconds)}
          </p>
        </div>
      ),
    },
    {
      key: 'creator',
      header: 'Creator',
      render: (v) => (
        <div>
          <p className="text-xs font-semibold">{v.creator.fullName}</p>
          <p className="text-[11px] text-slate-500">@{v.creator.username}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (v) => <Badge variant={STATUS_BADGE[v.status]}>{v.status}</Badge>,
    },
    {
      key: 'metrics',
      header: 'Performance',
      render: (v) => (
        <span className="text-xs text-slate-500">
          {formatCompactCount(v.viewsCount)} views · {formatCompactCount(v.likesCount)} likes
        </span>
      ),
    },
    {
      key: 'uploaded',
      header: 'Uploaded',
      render: (v) => (
        <span className="text-xs text-slate-400">
          {new Date(v.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Review',
      className: 'text-right',
      render: (v) => (
        <Button
          size="sm"
          variant={v.status === 'PENDING_REVIEW' ? 'primary' : 'outline'}
          onClick={() => void openReviewModal(v)}
          leftIcon={<Play className="h-3.5 w-3.5" />}
        >
          {v.status === 'PENDING_REVIEW' ? 'Review' : 'Inspect'}
        </Button>
      ),
    },
  ];

  const postColumns: TableColumn<FeedPostItem>[] = [
    {
      key: 'post',
      header: 'Post Content',
      render: (p) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-[#172033] dark:text-slate-100">
            {p.title || p.content}
          </p>
          <p className="truncate text-xs text-slate-500">
            {p.format} · {p.category ?? 'General'} · {p.content.slice(0, 80)}
          </p>
          {p.moderationReason && (
            <p className="mt-1 text-[11px] text-amber-700">Note: {p.moderationReason}</p>
          )}
        </div>
      ),
    },
    {
      key: 'author',
      header: 'Author',
      render: (p) => (
        <div>
          <p className="text-xs font-semibold">{p.author.fullName}</p>
          <p className="text-[11px] text-slate-500">@{p.author.username}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (
        <Badge variant={p.status === 'PUBLISHED' ? 'success' : 'danger'}>{p.status}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Moderation',
      className: 'text-right',
      render: (p) =>
        p.status === 'PUBLISHED' ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setRejectReason('');
              setContentTarget({ kind: 'POST', item: p, action: 'REMOVE' });
            }}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Remove
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => {
              setRejectReason('Restored after Super Admin review');
              setContentTarget({ kind: 'POST', item: p, action: 'RESTORE' });
            }}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Restore
          </Button>
        ),
    },
  ];

  const jobColumns: TableColumn<JobPostingItem>[] = [
    {
      key: 'job',
      header: 'Job Posting',
      render: (j) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-[#172033] dark:text-slate-100">{j.title}</p>
          <p className="truncate text-xs text-slate-500">
            {j.companyName} · {j.workMode} · {j.employmentType}
          </p>
          {j.moderationReason && (
            <p className="mt-1 text-[11px] text-amber-700">Note: {j.moderationReason}</p>
          )}
        </div>
      ),
    },
    {
      key: 'poster',
      header: 'Poster',
      render: (j) => (
        <div>
          <p className="text-xs font-semibold">{j.poster.fullName}</p>
          <p className="text-[11px] text-slate-500">@{j.poster.username}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (j) => (
        <Badge
          variant={
            j.status === 'OPEN'
              ? 'success'
              : j.status === 'REMOVED_BY_ADMIN'
                ? 'danger'
                : 'warning'
          }
        >
          {j.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Moderation',
      className: 'text-right',
      render: (j) =>
        j.status !== 'REMOVED_BY_ADMIN' ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setRejectReason('');
              setContentTarget({ kind: 'JOB', item: j, action: 'REMOVE' });
            }}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Remove
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => {
              setRejectReason('Restored after Super Admin review');
              setContentTarget({ kind: 'JOB', item: j, action: 'RESTORE' });
            }}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Restore
          </Button>
        ),
    },
  ];

  const storyColumns: TableColumn<StoryItem>[] = [
    {
      key: 'story',
      header: 'Story',
      render: (s) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-[#172033] dark:text-slate-100">
            {s.caption || `${s.mediaType} Story`}
          </p>
          <p className="truncate text-xs text-slate-500">
            {s.mediaType} · {s.privacy} · {s.viewsCount} views
          </p>
          {s.moderationReason && (
            <p className="mt-1 text-[11px] text-amber-700">Note: {s.moderationReason}</p>
          )}
        </div>
      ),
    },
    {
      key: 'creator',
      header: 'Creator',
      render: (s) => (
        <div>
          <p className="text-xs font-semibold">{s.creator?.fullName ?? 'Member'}</p>
          <p className="text-[11px] text-slate-500">@{s.creator?.username ?? s.creatorId}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <Badge
          variant={
            s.status === 'ACTIVE'
              ? 'success'
              : s.status === 'HIDDEN_BY_ADMIN'
                ? 'danger'
                : 'neutral'
          }
        >
          {s.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Moderation',
      className: 'text-right',
      render: (s) =>
        s.status !== 'HIDDEN_BY_ADMIN' ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setRejectReason('');
              setContentTarget({ kind: 'STORY', item: s, action: 'REMOVE' });
            }}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
          >
            Hide
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => {
              setRejectReason('Restored after Super Admin review');
              setContentTarget({ kind: 'STORY', item: s, action: 'RESTORE' });
            }}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Restore
          </Button>
        ),
    },
  ];

  const reportColumns: TableColumn<ContentReportItem>[] = [
    {
      key: 'target',
      header: 'Target',
      render: (r) => (
        <div>
          <Badge variant="navy">{r.targetType}</Badge>
          <p className="mt-1 text-[11px] text-slate-500">{r.targetId}</p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold">{r.reason}</p>
          {r.details && <p className="text-xs text-slate-500">{r.details}</p>}
        </div>
      ),
    },
    {
      key: 'reporter',
      header: 'Reporter',
      render: (r) => <span className="text-xs">{r.reporterEmail ?? r.reporterId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div>
          <Badge variant={r.status === 'OPEN' ? 'warning' : 'success'}>{r.status}</Badge>
          {r.resolutionNotes && (
            <p className="mt-1 max-w-xs truncate text-[11px] text-slate-500">
              {r.resolutionNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (r) =>
        r.status === 'OPEN' ? (
          <div className="flex flex-wrap justify-end gap-2">
            {r.targetType === 'COMMENT' && (
              <Button
                size="sm"
                variant="danger"
                disabled={submitting}
                onClick={() => {
                  setError(null);
                  setReportReason('');
                  setReportTarget({ report: r, action: 'REMOVE_COMMENT' });
                }}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              >
                Remove Comment
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={submitting}
              onClick={() => {
                setError(null);
                setReportReason('');
                setReportTarget({ report: r, action: 'DISMISSED' });
              }}
            >
              Dismiss
            </Button>
            <Button
              size="sm"
              disabled={submitting}
              onClick={() => {
                setError(null);
                setReportReason('');
                setReportTarget({ report: r, action: 'ACTION_TAKEN' });
              }}
            >
              Mark Actioned
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Closed</span>
        ),
    },
  ];

  const contentStatusOptions =
    activeTab === 'POSTS'
      ? [
          { label: 'All Post Statuses', value: '' },
          { label: 'Published', value: 'PUBLISHED' },
          { label: 'Removed by Admin', value: 'REMOVED_BY_ADMIN' },
        ]
      : activeTab === 'JOBS'
        ? [
            { label: 'All Job Statuses', value: '' },
            { label: 'Open', value: 'OPEN' },
            { label: 'Paused', value: 'PAUSED' },
            { label: 'Closed', value: 'CLOSED' },
            { label: 'Removed by Admin', value: 'REMOVED_BY_ADMIN' },
          ]
        : activeTab === 'STORIES'
          ? [
              { label: 'All Story Statuses', value: '' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Hidden by Admin', value: 'HIDDEN_BY_ADMIN' },
              { label: 'Expired', value: 'EXPIRED' },
            ]
          : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">
            Content Moderation &amp; Safety Queues
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Moderate videos, professional posts, job postings, stories, and user reports with
            immutable audit logs.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadData}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh Queue
        </Button>
      </div>

      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-xs font-medium text-slate-500">Pending Review Videos</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{overview.pendingReviewCount}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Published Videos</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{overview.publishedCount}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Qualified Views</p>
            <p className="mt-1 text-2xl font-bold text-[#356DF3]">
              {formatCompactCount(overview.totalQualifiedViews)}
            </p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Avg Completion Rate</p>
            <p className="mt-1 text-2xl font-bold text-[#8055E8]">
              {overview.avgCompletionRate}%
            </p>
          </Card>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <FilterBar
        searchValue={queueSearch}
        onSearchChange={(v) => {
          setQueueSearch(v);
          setPage(1);
        }}
        searchPlaceholder={
          activeTab === 'REPORTS'
            ? 'Filter reports by reason, target, or reporter...'
            : `Search ${activeTab.toLowerCase()} queue...`
        }
        quickChips={[
          { label: 'Pending Videos', value: 'PENDING_REVIEW' },
          { label: 'Published', value: 'PUBLISHED' },
          { label: 'Rejected', value: 'REJECTED' },
          { label: 'All Videos', value: 'ALL' },
          { label: 'User Posts', value: 'POSTS' },
          { label: 'Job Postings', value: 'JOBS' },
          { label: 'Stories', value: 'STORIES' },
          { label: 'Reports', value: 'REPORTS' },
        ]}
        selectedQuickChip={activeTab}
        onSelectQuickChip={(val) => {
          setActiveTab(val as ModerationTab);
          setContentStatusFilter('');
          setCategoryFilter('');
          setPage(1);
        }}
        activeFilterCount={(categoryFilter ? 1 : 0) + (contentStatusFilter ? 1 : 0)}
        onClearAll={() => {
          setQueueSearch('');
          setCategoryFilter('');
          setContentStatusFilter('');
          setPage(1);
        }}
        onReset={() => {
          setCategoryFilter('');
          setContentStatusFilter('');
          setPage(1);
        }}
        advancedFilters={
          contentStatusOptions.length > 0 ? (
            <Select
              label="Moderation Status"
              value={contentStatusFilter}
              onChange={(e) => {
                setContentStatusFilter(e.target.value);
                setPage(1);
              }}
              options={contentStatusOptions}
            />
          ) : activeTab !== 'REPORTS' ? (
            <Select
              label="Video Category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { label: 'All Categories', value: '' },
                ...Array.from(new Set(videos.map((v) => v.category))).map((c) => ({
                  label: c,
                  value: c,
                })),
              ]}
            />
          ) : undefined
        }
      />

      <Card>
        {loading ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : activeTab === 'POSTS' ? (
          <Table
            columns={postColumns}
            data={posts}
            rowKey={(p) => p.id}
            emptyState={
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title="No user posts found"
                description="Feed posts matching this filter will appear here."
              />
            }
          />
        ) : activeTab === 'JOBS' ? (
          <Table
            columns={jobColumns}
            data={jobs}
            rowKey={(j) => j.id}
            emptyState={
              <EmptyState
                icon={<Briefcase className="h-5 w-5" />}
                title="No job postings found"
                description="Employer job postings matching this filter will appear here."
              />
            }
          />
        ) : activeTab === 'STORIES' ? (
          <Table
            columns={storyColumns}
            data={stories}
            rowKey={(s) => s.id}
            emptyState={
              <EmptyState
                icon={<Layers className="h-5 w-5" />}
                title="No stories found"
                description="User stories matching this filter will appear here."
              />
            }
          />
        ) : activeTab === 'REPORTS' ? (
          <Table
            columns={reportColumns}
            data={reports.filter((r) => {
              const q = queueSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                r.reason.toLowerCase().includes(q) ||
                (r.details ?? '').toLowerCase().includes(q) ||
                (r.reporterEmail ?? '').toLowerCase().includes(q) ||
                r.targetType.toLowerCase().includes(q)
              );
            })}
            rowKey={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" />}
                title="No content reports"
                description="User-submitted reports for videos, comments, posts, or profiles will appear here."
              />
            }
          />
        ) : (
          <Table
            columns={videoColumns}
            data={videos.filter((v) => {
              if (categoryFilter && v.category !== categoryFilter) return false;
              const q = queueSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                v.title.toLowerCase().includes(q) ||
                v.category.toLowerCase().includes(q) ||
                v.originalLanguage.toLowerCase().includes(q) ||
                (v.creator?.fullName ?? '').toLowerCase().includes(q)
              );
            })}
            rowKey={(v) => v.id}
            emptyState={
              <EmptyState
                icon={<VideoIcon className="h-5 w-5" />}
                title="No videos in this queue"
                description="Uploaded business videos awaiting or matching this moderation state will appear here."
              />
            }
          />
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span className="text-xs text-slate-500">
              Page {page} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => !submitting && setReportTarget(null)}
        title={
          reportTarget?.action === 'REMOVE_COMMENT'
            ? 'Remove Reported Comment'
            : reportTarget?.action === 'DISMISSED'
              ? 'Dismiss Content Report'
              : 'Resolve Content Report'
        }
        subtitle={
          reportTarget
            ? `Target: ${reportTarget.report.targetType} (${reportTarget.report.targetId}) · Provide a custom moderator reason (min 5 characters).`
            : undefined
        }
        footer={
          reportTarget && (
            <>
              <Button variant="outline" disabled={submitting} onClick={() => setReportTarget(null)}>
                Cancel
              </Button>
              <Button
                variant={reportTarget.action === 'REMOVE_COMMENT' ? 'danger' : 'primary'}
                isLoading={submitting}
                onClick={() => void handleSubmitReportAction()}
              >
                {reportTarget.action === 'REMOVE_COMMENT'
                  ? 'Confirm Remove Comment'
                  : reportTarget.action === 'DISMISSED'
                    ? 'Confirm Dismiss'
                    : 'Confirm Action Taken'}
              </Button>
            </>
          )
        }
      >
        <Input
          label="Moderator Reason (required, min 5 characters)"
          placeholder="Explain the moderation decision or report resolution rationale..."
          value={reportReason}
          onChange={(e) => setReportReason(e.target.value)}
        />
      </Modal>

      <Modal
        open={Boolean(contentTarget)}
        onClose={() => !submitting && setContentTarget(null)}
        title={
          contentTarget
            ? `${contentTarget.action === 'REMOVE' ? 'Remove / Hide' : 'Restore'} ${contentTarget.kind}`
            : 'Moderate Content'
        }
        subtitle="A moderation reason (min 5 characters) is recorded in the immutable audit log."
        footer={
          contentTarget && (
            <>
              <Button variant="outline" disabled={submitting} onClick={() => setContentTarget(null)}>
                Cancel
              </Button>
              <Button
                variant={contentTarget.action === 'REMOVE' ? 'danger' : 'primary'}
                isLoading={submitting}
                onClick={() => void handleModerateContentSubmit()}
              >
                {contentTarget.action === 'REMOVE' ? 'Confirm Remove / Hide' : 'Confirm Restore'}
              </Button>
            </>
          )
        }
      >
        <Input
          label="Moderation Reason (required, min 5 characters)"
          placeholder="Explain policy compliance or restoration rationale..."
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
      </Modal>

      <Modal
        open={Boolean(selectedVideo)}
        onClose={() => !submitting && setSelectedVideo(null)}
        title={selectedVideo?.title ?? 'Review Video'}
        subtitle={
          selectedVideo
            ? `Creator: ${selectedVideo.creator.fullName} (@${selectedVideo.creator.username}) · Status: ${selectedVideo.status}`
            : undefined
        }
        footer={
          selectedVideo && (
            <>
              <Button variant="outline" disabled={submitting} onClick={() => setSelectedVideo(null)}>
                Close
              </Button>
              {selectedVideo.status === 'PUBLISHED' && (
                <Button
                  variant="danger"
                  isLoading={submitting}
                  onClick={handleRemovePublished}
                  leftIcon={<Trash2 className="h-4 w-4" />}
                >
                  Remove Published
                </Button>
              )}
              {['PENDING_REVIEW', 'APPROVED'].includes(selectedVideo.status) && (
                <>
                  <Button
                    variant="danger"
                    isLoading={submitting}
                    onClick={handleReject}
                    leftIcon={<XCircle className="h-4 w-4" />}
                  >
                    Reject
                  </Button>
                  <Button
                    isLoading={submitting}
                    onClick={handleApprove}
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Approve & Publish
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {selectedVideo && (
          <div className="space-y-4">
            {selectedVideo.videoUrl ? (
              <video
                src={selectedVideo.videoUrl}
                poster={selectedVideo.thumbnailUrl}
                controls
                className="max-h-64 w-full rounded-xl bg-black"
              />
            ) : (
              <div className="flex h-36 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">
                No video file attached yet
              </div>
            )}

            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#172033] dark:text-slate-100">Description</p>
              <p className="text-slate-600 dark:text-slate-300">{selectedVideo.description}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge variant="blue">{selectedVideo.category}</Badge>
                <Badge variant="cyan">{selectedVideo.originalLanguage}</Badge>
                {selectedVideo.hashtags.map((tag) => (
                  <Badge key={tag} variant="neutral">
                    #{tag}
                  </Badge>
                ))}
              </div>
              {selectedVideo.appealMessage && (
                <div className="mt-2 rounded-xl bg-amber-50 p-2.5 text-amber-800">
                  <strong>Creator Appeal:</strong> {selectedVideo.appealMessage}
                </div>
              )}
            </div>

            <div className="grid gap-3">
              <Input
                label="Rejection / Removal Reason (required to reject or remove)"
                placeholder="Explain policy or quality issue..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <Input
                label="Internal Moderation Notes (optional)"
                placeholder="Notes recorded in moderationHistory..."
                value={decisionNotes}
                onChange={(e) => setDecisionNotes(e.target.value)}
              />
            </div>

            {history.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <Eye className="h-3.5 w-3.5 text-[#356DF3]" />
                  Moderation History
                </p>
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-900"
                  >
                    <span className="font-semibold">{h.action}</span> ({h.fromStatus} →{' '}
                    {h.toStatus}) by {h.actorEmail}
                    {h.reason ? ` · "${h.reason}"` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
