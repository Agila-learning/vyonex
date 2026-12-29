import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  AccountRole,
  EVIDENCE_TYPE_LABELS,
  PaginationMeta,
  ROLE_VERIFICATION_STATUSES,
  RoleVerificationRecordItem,
  RoleVerificationReviewAction,
  RoleVerificationStatus,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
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
import { useAuth } from '../context/AuthContext';
import { adminApi } from '../lib/api';

const STATUS_BADGE_MAP: Record<
  RoleVerificationStatus,
  'neutral' | 'cyan' | 'warning' | 'violet' | 'success' | 'danger'
> = {
  DRAFT: 'cyan',
  SUBMITTED: 'warning',
  UNDER_REVIEW: 'violet',
  VERIFIED: 'success',
  REJECTED: 'danger',
  EXPIRED: 'neutral',
};

export const RoleVerificationsPage: React.FC = () => {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<RoleVerificationRecordItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('SUBMITTED');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<RoleVerificationRecordItem | null>(null);
  const [evidenceLinks, setEvidenceLinks] = useState<
    Array<{ id: string; fileName?: string; downloadUrl: string; expiresAt?: string }>
  >([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.admin.listRoleVerifications({
        page: pagination.page,
        limit: pagination.limit,
        accountRole: roleFilter ? (roleFilter as AccountRole) : undefined,
        status: statusFilter ? (statusFilter as RoleVerificationStatus) : undefined,
        search: search.trim() || undefined,
      });
      setItems(res.data.items);
      setPagination(res.data.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load role verifications');
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, roleFilter, statusFilter, search]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const openDetailModal = async (record: RoleVerificationRecordItem) => {
    setSelected(record);
    setReviewReason('');
    setEvidenceLinks([]);
    setLoadingLinks(true);
    try {
      const [detailRes, linksRes] = await Promise.all([
        adminApi.admin.getRoleVerificationById(record.id),
        adminApi.admin.getRoleVerificationEvidenceLinks(record.id),
      ]);
      setSelected(detailRes.data);
      setEvidenceLinks(linksRes.data);
    } catch {
      // Evidence links fallback to empty on failure
    } finally {
      setLoadingLinks(false);
    }
  };

  const handleReviewAction = async (action: RoleVerificationReviewAction) => {
    if (!selected) return;
    if (
      (action === 'REJECT' || action === 'REQUEST_RESUBMISSION') &&
      reviewReason.trim().length < 5
    ) {
      showToast(
        'Reason Required',
        'Provide at least 5 characters explaining rejection or requested corrections.',
        'error',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminApi.admin.reviewRoleVerification(selected.id, {
        action,
        ...(reviewReason.trim() ? { reason: reviewReason.trim() } : {}),
      });
      setSelected(res.data);
      showToast(
        'Review Saved',
        `${getRoleLabel(res.data.accountRole)} status updated to ${res.data.verificationStatus}.`,
        'success',
      );
      await loadQueue();
    } catch (err) {
      showToast(
        'Review Failed',
        err instanceof Error ? err.message : 'Unable to complete verification review',
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const columns: TableColumn<RoleVerificationRecordItem>[] = [
    {
      key: 'applicant',
      header: 'Applicant',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#172033] dark:text-slate-100">
            {r.userFullName || r.userId}
          </p>
          <p className="text-xs text-[#64748B]">{r.userEmail || '—'}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Target Role',
      render: (r) => (
        <div>
          <Badge variant="blue">{getRoleLabel(r.accountRole)}</Badge>
          <p className="mt-1 text-[11px] text-[#64748B]">v{r.verificationVersion}</p>
        </div>
      ),
    },
    {
      key: 'evidence',
      header: 'Evidence Type',
      render: (r) => (
        <div className="max-w-xs">
          <p className="text-xs font-semibold text-[#172033] dark:text-slate-200">
            {EVIDENCE_TYPE_LABELS[r.evidenceType]}
          </p>
          {r.organizationOrHandle && (
            <p className="text-[11px] text-[#64748B] truncate">{r.organizationOrHandle}</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={STATUS_BADGE_MAP[r.verificationStatus]} dot>
          {r.verificationStatus}
        </Badge>
      ),
    },
    {
      key: 'reviewer',
      header: 'Reviewer & Timestamps',
      render: (r) => (
        <div className="text-xs text-[#64748B]">
          <p>
            Sub:{' '}
            {r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : 'Draft'}
          </p>
          {r.reviewerEmail && (
            <p className="mt-0.5 text-[11px]">By: {r.reviewerEmail}</p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Review',
      render: (r) => (
        <Button size="sm" variant="outline" onClick={() => void openDetailModal(r)}>
          Inspect
        </Button>
      ),
    },
  ];

  const isOwnSubmission = Boolean(
    selected && currentAdmin && selected.userId.toLowerCase() === currentAdmin.id.toLowerCase(),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-[#172033] dark:text-slate-100">
            Professional Role Verification Queue
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
            Independently verify Company Owners, Freelancers, Creators, Sponsors &amp; Agencies
            with private evidence audit trails.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadQueue()}
          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
        >
          Refresh Queue
        </Button>
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPagination((p) => ({ ...p, page: 1 }));
        }}
        searchPlaceholder="Search applicant name, email, org or handle..."
        activeFilterCount={(roleFilter ? 1 : 0) + (statusFilter ? 1 : 0)}
        onClearAll={() => {
          setRoleFilter('');
          setStatusFilter('');
          setSearch('');
          setPagination((p) => ({ ...p, page: 1 }));
        }}
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              className="w-48"
              options={[
                { label: 'All Professional Roles', value: '' },
                ...USER_ASSIGNABLE_ROLES.map((role) => ({
                  label: getRoleLabel(role),
                  value: role,
                })),
              ]}
            />
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPagination((p) => ({ ...p, page: 1 }));
              }}
              className="w-40"
              options={[
                { label: 'All Statuses', value: '' },
                ...ROLE_VERIFICATION_STATUSES.map((st) => ({
                  label: st,
                  value: st,
                })),
              ]}
            />
          </div>
        }
      />

      {error && (
        <div className="rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626]">
          {error}
        </div>
      )}

      {loading ? (
        <Card>
          <Skeleton className="h-64 w-full" />
        </Card>
      ) : (
        <Table
          data={items}
          columns={columns}
          rowKey={(r) => r.id}
          emptyState={
            <EmptyState
              icon={<BadgeCheck className="h-6 w-6" />}
              title="No matching role verification submissions"
              description="Adjust status or role filters to view submitted, under-review, approved, or rejected applications."
            />
          }
        />
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={
          selected
            ? `${getRoleLabel(selected.accountRole)} Verification · v${selected.verificationVersion}`
            : 'Role Verification'
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5EAF3] bg-[#F8FAFF] p-4 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <p className="text-sm font-bold text-[#172033] dark:text-white">
                  {selected.userFullName || selected.userId}
                </p>
                <p className="text-xs text-[#64748B]">
                  {selected.userEmail || '—'} · Org/Handle: {selected.organizationOrHandle || '—'}
                </p>
              </div>
              <Badge variant={STATUS_BADGE_MAP[selected.verificationStatus]} dot>
                {selected.verificationStatus}
              </Badge>
            </div>

            {isOwnSubmission && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Governance lock: Administrators cannot approve or reject their own submission.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Evidence Type &amp; Applicant Summary
              </p>
              <p className="text-xs font-bold text-[#356DF3]">
                {EVIDENCE_TYPE_LABELS[selected.evidenceType]}
              </p>
              <p className="rounded-xl border border-[#E5EAF3] bg-white p-3 text-xs leading-relaxed text-[#172033] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {selected.summary}
              </p>
            </div>

            {/* Private Tokenized Evidence Links */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Submitted Evidence References (Audit Logged)
              </p>
              {loadingLinks ? (
                <Skeleton className="h-12 w-full" />
              ) : evidenceLinks.length === 0 ? (
                <p className="text-xs text-[#64748B]">No external URLs or private files attached.</p>
              ) : (
                <div className="space-y-2">
                  {evidenceLinks.map((lnk) => (
                    <a
                      key={lnk.id}
                      href={lnk.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-xl border border-[#DCE4F2] bg-[#F5F7FC] px-3 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-[#EEF4FF] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <FileCheck2 className="h-4 w-4 shrink-0" />
                        <span className="truncate">{lnk.fileName || lnk.downloadUrl}</span>
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Review Decision Controls */}
            {!isOwnSubmission &&
              (selected.verificationStatus === 'SUBMITTED' ||
                selected.verificationStatus === 'UNDER_REVIEW' ||
                selected.verificationStatus === 'VERIFIED') && (
                <div className="space-y-3 border-t border-[#E5EAF3] pt-3 dark:border-slate-800">
                  <Input
                    label="Review Notes / Rejection Reason (required to reject or request resubmission)"
                    value={reviewReason}
                    onChange={(e) => setReviewReason(e.target.value)}
                    placeholder="Enter clear decision notes or correction guidance..."
                  />
                  <div className="flex flex-wrap gap-2">
                    {selected.verificationStatus === 'SUBMITTED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => void handleReviewAction('MARK_UNDER_REVIEW')}
                      >
                        Mark Under Review
                      </Button>
                    )}
                    {(selected.verificationStatus === 'SUBMITTED' ||
                      selected.verificationStatus === 'UNDER_REVIEW') && (
                      <Button
                        size="sm"
                        disabled={submitting}
                        onClick={() => void handleReviewAction('APPROVE')}
                      >
                        Approve Verification
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void handleReviewAction('REQUEST_RESUBMISSION')}
                    >
                      Request Resubmission
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={submitting}
                      onClick={() => void handleReviewAction('REJECT')}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )}

            {/* Immutable Audit History */}
            <div className="space-y-2 border-t border-[#E5EAF3] pt-3 dark:border-slate-800">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                <Clock className="h-3.5 w-3.5" />
                Verification Status History
              </p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {selected.history.map((h, idx) => (
                  <div
                    key={`${h.changedAt}-${idx}`}
                    className="rounded-lg bg-[#F8FAFF] px-3 py-2 text-xs dark:bg-slate-900/50"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>
                        {h.fromStatus ? `${h.fromStatus} → ` : ''}
                        {h.toStatus}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {new Date(h.changedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B]">
                      {h.actorEmail || h.actorId}
                      {h.note ? ` · ${h.note}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
