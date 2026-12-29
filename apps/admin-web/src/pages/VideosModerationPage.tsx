import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Play,
  RefreshCw,
  Trash2,
  Video as VideoIcon,
  XCircle,
} from 'lucide-react';
import {
  ContentReportItem,
  ModerationHistoryEntry,
  PlatformVideoAnalyticsSummary,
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

export const VideosModerationPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ALL' | 'REPORTS'>('PENDING_REVIEW');
  const [queueSearch, setQueueSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [reports, setReports] = useState<ContentReportItem[]>([]);
  const [overview, setOverview] = useState<PlatformVideoAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
  const [history, setHistory] = useState<ModerationHistoryEntry[]>([]);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, videosRes, reportsRes] = await Promise.all([
        adminApi.admin.getVideoAnalyticsOverview(),
        activeTab === 'REPORTS'
          ? Promise.resolve(null)
          : adminApi.admin.listVideos(
              activeTab === 'ALL' ? undefined : activeTab,
              1,
              30,
            ),
        activeTab === 'REPORTS'
          ? adminApi.admin.listReports(undefined, 1, 30)
          : Promise.resolve(null),
      ]);
      setOverview(overviewRes.data);
      if (videosRes) setVideos(videosRes.data.items);
      if (reportsRes) setReports(reportsRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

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
    if (!selectedVideo) return;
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
    if (!selectedVideo) return;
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
    if (!selectedVideo) return;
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

  const handleResolveReport = async (
    reportId: string,
    status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN',
  ) => {
    try {
      await adminApi.admin.resolveReport(reportId, status, `Marked ${status} by Super Admin`);
      showToast('Report Updated', `Report marked ${status}.`, 'success');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve report');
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
        <Badge variant={r.status === 'OPEN' ? 'warning' : 'success'}>{r.status}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (r) =>
        r.status === 'OPEN' ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => void handleResolveReport(r.id, 'DISMISSED')}>
              Dismiss
            </Button>
            <Button size="sm" onClick={() => void handleResolveReport(r.id, 'ACTION_TAKEN')}>
              Mark Actioned
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Closed</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">
            Video Moderation & Analytics
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Every uploaded video remains unpublished until approved by a Super Admin.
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
            <p className="text-xs font-medium text-slate-500">Pending Review</p>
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
        onSearchChange={setQueueSearch}
        searchPlaceholder={
          activeTab === 'REPORTS'
            ? 'Filter reports by reason, target, or reporter...'
            : 'Filter moderation queue by title, creator, category, or language...'
        }
        quickChips={[
          { label: 'Pending Queue', value: 'PENDING_REVIEW' },
          { label: 'Published', value: 'PUBLISHED' },
          { label: 'Rejected', value: 'REJECTED' },
          { label: 'All Videos', value: 'ALL' },
          { label: 'Content Reports', value: 'REPORTS' },
        ]}
        selectedQuickChip={activeTab}
        onSelectQuickChip={(val) =>
          setActiveTab(val as 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ALL' | 'REPORTS')
        }
        activeFilterCount={categoryFilter ? 1 : 0}
        onClearAll={() => {
          setQueueSearch('');
          setCategoryFilter('');
        }}
        onReset={() => setCategoryFilter('')}
        advancedFilters={
          activeTab !== 'REPORTS' ? (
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
                description="User-submitted reports for videos, comments, or profiles will appear here."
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
      </Card>

      <Modal
        open={Boolean(selectedVideo)}
        onClose={() => setSelectedVideo(null)}
        title={selectedVideo?.title ?? 'Review Video'}
        subtitle={
          selectedVideo
            ? `Creator: ${selectedVideo.creator.fullName} (@${selectedVideo.creator.username}) · Status: ${selectedVideo.status}`
            : undefined
        }
        footer={
          selectedVideo && (
            <>
              <Button variant="outline" onClick={() => setSelectedVideo(null)}>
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
