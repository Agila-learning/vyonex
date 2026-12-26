import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import {
  AdminMessagingAnalyticsSummary,
  ContentReportStatus,
  MessageItem,
  MessageReportItem,
} from '@vyonex/shared-types';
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
} from '../components/ui';
import { adminApi } from '../lib/api';

const REPORT_BADGE: Record<ContentReportStatus, 'warning' | 'blue' | 'neutral' | 'danger'> = {
  OPEN: 'warning',
  REVIEWED: 'blue',
  DISMISSED: 'neutral',
  ACTION_TAKEN: 'danger',
};

export const MessagingGovernancePage: React.FC = () => {
  const [analytics, setAnalytics] = useState<AdminMessagingAnalyticsSummary | null>(null);
  const [reports, setReports] = useState<MessageReportItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Privileged context inspection modal state
  const [inspectedReport, setInspectedReport] = useState<MessageReportItem | null>(null);
  const [contextMessages, setContextMessages] = useState<MessageItem[]>([]);
  const [inspectionReason, setInspectionReason] = useState('Moderation safety review');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, rRes] = await Promise.all([
        adminApi.admin.getMessagingAnalytics(),
        adminApi.admin.listMessageReports(
          statusFilter ? (statusFilter as ContentReportStatus) : undefined,
          1,
          30,
        ),
      ]);
      setAnalytics(aRes.data);
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load messaging governance data');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInspectContext = async (report: MessageReportItem) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await adminApi.admin.inspectReportedConversation(
        report.id,
        inspectionReason.trim() || undefined,
      );
      setInspectedReport(res.data.report);
      setContextMessages(res.data.contextMessages);
      setResolutionNotes(res.data.report.resolutionNotes ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect reported context');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveReport = async (status: ContentReportStatus) => {
    if (!inspectedReport) return;
    setSubmitting(true);
    try {
      await adminApi.admin.resolveMessageReport(
        inspectedReport.id,
        status,
        resolutionNotes.trim() || undefined,
      );
      setInspectedReport(null);
      setContextMessages([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspendSender = async (suspended: boolean) => {
    const reportedUserId = inspectedReport?.reportedUserId;
    if (!reportedUserId) return;
    setSubmitting(true);
    try {
      await adminApi.admin.setMessagingPrivilege(
        reportedUserId,
        suspended,
        resolutionNotes.trim() || 'Abuse report enforcement via Admin Web',
      );
      if (suspended && inspectedReport) {
        await adminApi.admin.resolveMessageReport(
          inspectedReport.id,
          'ACTION_TAKEN',
          resolutionNotes.trim() || 'Sender messaging privileges suspended.',
        );
      }
      setInspectedReport(null);
      setContextMessages([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update messaging privileges');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: TableColumn<MessageReportItem>[] = [
    {
      key: 'reason',
      header: 'Reason & Snippet',
      render: (r) => (
        <div className="max-w-md space-y-1">
          <div className="font-semibold text-slate-800 dark:text-slate-100">{r.reason}</div>
          {r.messageSnippet && (
            <div className="truncate text-xs text-slate-500">"{r.messageSnippet}"</div>
          )}
          {r.details && <div className="text-xs text-slate-400">{r.details}</div>}
        </div>
      ),
    },
    {
      key: 'reporter',
      header: 'Reporter',
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.reporterEmail ?? r.reporterId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <Badge variant={REPORT_BADGE[r.status]}>{r.status}</Badge>,
    },
    {
      key: 'created',
      header: 'Reported At',
      render: (r) => (
        <span className="text-xs text-slate-500">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Governance',
      render: (r) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void handleInspectContext(r)}
          leftIcon={<Eye className="h-3.5 w-3.5" />}
        >
          Audit & Review
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#14213D] dark:text-white">
            Messaging Governance & Safety
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Moderation queue for reported messages, real-time analytics, and strict audit-logged context review.
          </p>
        </div>
        <Button
          variant="outline"
          isLoading={loading}
          onClick={() => void loadData()}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </div>

      {/* Privacy Notice */}
      <Card className="border-l-4 border-l-[#356DF3] bg-[#356DF3]/5 p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#356DF3]" />
          <div className="text-xs text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-[#14213D] dark:text-white">
              Privacy & Audit Policy:
            </span>{' '}
            Unrestricted browsing of private user conversations is disabled by design. Opening{' '}
            <span className="font-semibold">Audit &amp; Review</span> grants scoped context around the
            reported timestamp only and automatically logs{' '}
            <code className="rounded bg-slate-200 px-1 py-0.5 dark:bg-slate-800">
              ADMIN_PRIVILEGED_MESSAGE_ACCESS
            </code>{' '}
            to the Admin Audit Log.
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <Input
          label="Documented Moderation Purpose (Recorded in Audit Log when opening Context Review)"
          value={inspectionReason}
          onChange={(e) => setInspectionReason(e.target.value)}
          placeholder="e.g., Harassment or spam complaint verification"
        />
      </Card>

      {/* Analytics KPIs */}
      {analytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs font-medium text-slate-500">Conversations</div>
            <div className="mt-1 text-2xl font-bold text-[#14213D] dark:text-white">
              {analytics.totalConversations}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {analytics.directConversations} Direct · {analytics.projectGroupConversations} Project · {analytics.leadConversations} CRM Lead
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-medium text-slate-500">Total Messages</div>
            <div className="mt-1 text-2xl font-bold text-[#356DF3]">
              {analytics.totalMessages}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {analytics.messagesLast24h} sent in last 24h
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-medium text-slate-500">Open Message Reports</div>
            <div className="mt-1 text-2xl font-bold text-amber-600">
              {analytics.openMessageReports}
            </div>
            <div className="mt-1 text-xs text-slate-400">Awaiting moderation action</div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-medium text-slate-500">Presence & Restrictions</div>
            <div className="mt-1 text-2xl font-bold text-[#8055E8]">
              {analytics.onlineUsersNow} Online
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {analytics.suspendedMessagingUsers} accounts messaging-suspended
            </div>
          </Card>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <FilterBar
        searchValue=""
        onSearchChange={() => undefined}
        searchPlaceholder="Filter reports by status below..."
        quickChips={[
          { label: 'Open Only', value: 'OPEN' },
          { label: 'Reviewed', value: 'REVIEWED' },
          { label: 'Action Taken', value: 'ACTION_TAKEN' },
          { label: 'Dismissed', value: 'DISMISSED' },
          { label: 'All Statuses', value: '' },
        ]}
        selectedQuickChip={statusFilter}
        onSelectQuickChip={setStatusFilter}
        activeFilterCount={statusFilter ? 1 : 0}
        onClearAll={() => setStatusFilter('')}
        onReset={() => setStatusFilter('OPEN')}
      />

      {/* Filter & Reports Table */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#356DF3]" />
            <h2 className="font-heading text-base font-bold text-[#14213D] dark:text-white">
              Reported Messages Queue
            </h2>
          </div>
          <div className="w-48">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'OPEN', label: 'Open Only' },
                { value: 'REVIEWED', label: 'Reviewed' },
                { value: 'ACTION_TAKEN', label: 'Action Taken' },
                { value: 'DISMISSED', label: 'Dismissed' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <Table
            columns={columns}
            data={reports}
            rowKey={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" />}
                title="No reported messages in this view"
                description="Reported user messages requiring moderation review appear here."
              />
            }
          />
        )}
      </Card>

      {/* Privileged Context Inspection Modal */}
      <Modal
        open={Boolean(inspectedReport)}
        onClose={() => setInspectedReport(null)}
        title="Audit-Logged Report Context"
        subtitle={
          inspectedReport
            ? `Report ID: ${inspectedReport.id} · Reason: ${inspectedReport.reason}`
            : undefined
        }
        footer={
          inspectedReport && (
            <>
              <Button variant="outline" onClick={() => setInspectedReport(null)}>
                Close
              </Button>
              <Button
                variant="outline"
                isLoading={submitting}
                onClick={() => void handleResolveReport('DISMISSED')}
              >
                Dismiss
              </Button>
              <Button
                variant="secondary"
                isLoading={submitting}
                onClick={() => void handleResolveReport('REVIEWED')}
              >
                Mark Reviewed
              </Button>
              {inspectedReport.reportedUserId && (
                <Button
                  variant="danger"
                  isLoading={submitting}
                  onClick={() => void handleSuspendSender(true)}
                  leftIcon={<ShieldOff className="h-4 w-4" />}
                >
                  Suspend Sender Messaging
                </Button>
              )}
            </>
          )
        }
      >
        {inspectedReport && (
          <div className="space-y-4">
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900">
              {contextMessages.map((msg) => {
                const isTarget = msg.id === inspectedReport.messageId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-2.5 text-xs ${
                      isTarget
                        ? 'border border-rose-300 bg-rose-50 dark:border-rose-700 dark:bg-rose-950/40'
                        : 'bg-white dark:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {msg.senderName} {isTarget ? '(REPORTED)' : ''}
                      </span>
                      <span>{new Date(msg.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{msg.content}</p>
                  </div>
                );
              })}
            </div>

            <Input
              label="Resolution / Audit Notes"
              placeholder="Document moderation rationale or action taken..."
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};
