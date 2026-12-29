import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CreditCard,
  Megaphone,
  RefreshCw,
  Save,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import {
  AdminSponsorshipAnalyticsSummary,
  AffiliateCommissionItem,
  BrandProfileItem,
  CAMPAIGN_STATUSES,
  CampaignPaymentItem,
  CampaignReportItem,
  CampaignStatus,
  CampaignSubmissionItem,
  CommissionStatus,
  CreatorProfileItem,
  SponsorshipCampaignItem,
  SponsorshipPlatformConfigItem,
} from '@vyonex/shared-types';
import { formatCompactCount, formatCurrencyInr } from '@vyonex/shared-utils';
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

type AdminTab = 'campaigns' | 'submissions' | 'verification' | 'payments' | 'reports' | 'config';

const STATUS_TONE: Record<CampaignStatus, 'neutral' | 'warning' | 'success' | 'blue' | 'danger'> = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  APPROVED: 'blue',
  ACTIVE: 'success',
  PAUSED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
  REJECTED: 'danger',
};

export const SponsorshipsManagementPage: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('campaigns');
  const [analytics, setAnalytics] = useState<AdminSponsorshipAnalyticsSummary | null>(null);
  const [campaigns, setCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [creators, setCreators] = useState<CreatorProfileItem[]>([]);
  const [brands, setBrands] = useState<BrandProfileItem[]>([]);
  const [payments, setPayments] = useState<CampaignPaymentItem[]>([]);
  const [commissions, setCommissions] = useState<AffiliateCommissionItem[]>([]);
  const [reports, setReports] = useState<CampaignReportItem[]>([]);
  const [submissions, setSubmissions] = useState<CampaignSubmissionItem[]>([]);
  const [config, setConfig] = useState<SponsorshipPlatformConfigItem | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [selectedCampaign, setSelectedCampaign] = useState<SponsorshipCampaignItem | null>(null);
  const [modReason, setModReason] = useState('');
  const [verifyCreatorTarget, setVerifyCreatorTarget] = useState<CreatorProfileItem | null>(null);
  const [verifiedFollowers, setVerifiedFollowers] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [reconcileTarget, setReconcileTarget] = useState<CampaignPaymentItem | null>(null);
  const [reconcileRef, setReconcileRef] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [subModTarget, setSubModTarget] = useState<CampaignSubmissionItem | null>(null);
  const [subModNotes, setSubModNotes] = useState('');
  const [refundTarget, setRefundTarget] = useState<CampaignPaymentItem | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Config form
  const [catsText, setCatsText] = useState('');
  const [commPct, setCommPct] = useState('10');
  const [minBudget, setMinBudget] = useState('1000');
  const [requireBrandVerify, setRequireBrandVerify] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, cRes, crRes, brRes, pRes, cmRes, rRes, sRes, cfgRes] = await Promise.all([
        adminApi.admin.getSponsorshipAnalytics(),
        adminApi.admin.listAdminCampaigns({
          page: 1,
          limit: 30,
          search: search.trim() || undefined,
          status: (statusFilter as CampaignStatus) || undefined,
        }),
        adminApi.admin.listAdminCreators(1, 25),
        adminApi.admin.listAdminBrands(1, 25),
        adminApi.admin.listAdminCampaignPayments(1, 25),
        adminApi.admin.listAdminAffiliateCommissions(1, 25),
        adminApi.admin.listAdminCampaignReports(undefined, 1, 25),
        adminApi.admin.listAdminSubmissions(1, 25),
        adminApi.admin.getSponsorshipConfig(),
      ]);
      setAnalytics(aRes.data);
      setCampaigns(cRes.data.items);
      setCreators(crRes.data.items);
      setBrands(brRes.data.items);
      setPayments(pRes.data.items);
      setCommissions(cmRes.data.items);
      setReports(rRes.data.items);
      setSubmissions(sRes.data.items);
      setConfig(cfgRes.data);
      setCatsText(cfgRes.data.categories.join(', '));
      setCommPct(String(cfgRes.data.platformCommissionPercent));
      setMinBudget(String(cfgRes.data.minCampaignBudgetInr));
      setRequireBrandVerify(cfgRes.data.requireBrandVerificationToPublish);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sponsorship governance data');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleModerate = async (
    action: 'APPROVE' | 'REJECT' | 'REMOVE' | 'FEATURE' | 'UNFEATURE',
  ) => {
    if (!selectedCampaign) return;
    setSubmitting(true);
    try {
      await adminApi.admin.moderateCampaign(
        selectedCampaign.id,
        action,
        modReason.trim() || undefined,
      );
      setSelectedCampaign(null);
      setModReason('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspendBrand = async () => {
    if (!selectedCampaign) return;
    setSubmitting(true);
    try {
      await adminApi.admin.setCampaignPublishingPrivilege(
        selectedCampaign.brandUserId,
        true,
        modReason.trim() || 'Suspended via Super Admin Sponsorship Governance',
      );
      setSelectedCampaign(null);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmVerifyCreator = async (verified: boolean) => {
    if (!verifyCreatorTarget) return;
    setSubmitting(true);
    try {
      await adminApi.admin.verifyCreator(verifyCreatorTarget.userId, {
        verified,
        verifiedFollowers: verifiedFollowers ? Number(verifiedFollowers) : undefined,
        notes: verifyNotes.trim() || undefined,
      });
      setVerifyCreatorTarget(null);
      setVerifiedFollowers('');
      setVerifyNotes('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleReconcilePaid = async () => {
    if (!reconcileTarget || reconcileNote.trim().length < 3) return;
    setSubmitting(true);
    try {
      await adminApi.admin.reconcileCampaignPayment(reconcileTarget.id, {
        status: 'PAID',
        paymentProvider: 'MANUAL_EXTERNAL',
        verificationSource: 'ADMIN_RECONCILED',
        externalReference: reconcileRef.trim() || undefined,
        note: reconcileNote.trim(),
      });
      setReconcileTarget(null);
      setReconcileRef('');
      setReconcileNote('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleModerateSubmission = async (status: 'APPROVED' | 'FLAGGED' | 'REMOVED') => {
    if (!subModTarget || subModNotes.trim().length < 3) return;
    setSubmitting(true);
    try {
      await adminApi.admin.moderateSubmission(subModTarget.id, {
        adminModerationStatus: status,
        adminNotes: subModNotes.trim(),
      });
      setSubModTarget(null);
      setSubModNotes('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleRefund = async () => {
    if (!refundTarget || refundReason.trim().length < 3) return;
    setSubmitting(true);
    try {
      await adminApi.admin.reconcileCampaignRefund(refundTarget.id, {
        status: 'REFUNDED',
        refundedAmount: Number(refundAmount) || refundTarget.agreedAmount,
        refundReason: refundReason.trim(),
        note: `Admin reconciled refund: ${refundReason.trim()}`,
      });
      setRefundTarget(null);
      setRefundAmount('');
      setRefundReason('');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveConfig = async () => {
    setSubmitting(true);
    setConfigMsg(null);
    try {
      await adminApi.admin.updateSponsorshipConfig({
        categories: catsText.split(',').map((s) => s.trim()).filter(Boolean),
        platformCommissionPercent: Number(commPct) || 10,
        minCampaignBudgetInr: Number(minBudget) || 0,
        requireBrandVerificationToPublish: requireBrandVerify,
      });
      setConfigMsg('Sponsorship platform configuration updated.');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const campaignCols: TableColumn<SponsorshipCampaignItem>[] = [
    {
      key: 'title',
      header: 'Campaign',
      render: (c) => (
        <div className="space-y-0.5">
          <div className="font-semibold text-slate-800 dark:text-slate-100">{c.title}</div>
          <div className="text-xs text-slate-500">
            {c.brand.companyName} · {c.category}
          </div>
        </div>
      ),
    },
    {
      key: 'budget',
      header: 'Budget',
      render: (c) => (
        <span className="font-semibold text-[#356DF3]">{formatCurrencyInr(c.budgetAmount)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <Badge variant={STATUS_TONE[c.status]}>{c.status}</Badge>
          {c.isFeatured && <Badge variant="blue">Featured</Badge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Moderation',
      render: (c) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedCampaign(c)}>
          Review
        </Button>
      ),
    },
  ];

  const reportCols: TableColumn<CampaignReportItem>[] = [
    {
      key: 'target',
      header: 'Target & Reason',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            {r.targetType}: {r.reason}
          </div>
          {r.details && <div className="text-xs text-slate-500">{r.details}</div>}
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <Badge variant="warning">{r.status}</Badge> },
    {
      key: 'resolve',
      header: 'Action',
      render: (r) =>
        r.status === 'OPEN' ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void adminApi.admin
                  .resolveAdminCampaignReport(r.id, 'ACTION_TAKEN', 'Action applied')
                  .then(() => loadData())
              }
            >
              Resolve
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void adminApi.admin
                  .resolveAdminCampaignReport(r.id, 'DISMISSED', 'Dismissed')
                  .then(() => loadData())
              }
            >
              Dismiss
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
          <h1 className="text-2xl font-bold text-[#14213D] dark:text-white">
            Sponsorship &amp; Influencer Marketplace
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Approve sponsorship campaigns, verify creator/brand metrics, reconcile ledgers, and manage disputes.
          </p>
        </div>
        <Button variant="outline" isLoading={loading} onClick={() => void loadData()} leftIcon={<RefreshCw className="h-4 w-4" />}>
          Refresh
        </Button>
      </div>

      {analytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs text-slate-500">Campaigns</div>
            <div className="mt-1 text-2xl font-bold text-[#14213D] dark:text-white">
              {analytics.totalCampaigns}
            </div>
            <div className="text-xs text-amber-600">
              {analytics.pendingReviewCampaigns} Pending Approval · {analytics.activeCampaigns} Active
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Creators &amp; Brands</div>
            <div className="mt-1 text-2xl font-bold text-[#356DF3]">
              {analytics.totalCreators} / {analytics.totalBrands}
            </div>
            <div className="text-xs text-slate-400">
              Verified: {analytics.verifiedCreators} Creators · {analytics.verifiedBrands} Brands
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Recorded Deal Volume</div>
            <div className="mt-1 text-2xl font-bold text-[#8055E8]">
              {formatCurrencyInr(analytics.totalRecordedCampaignVolume)}
            </div>
            <div className="text-xs text-slate-400">{analytics.activeCollaborations} active collaborations</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Reports &amp; Disputes</div>
            <div className="mt-1 text-2xl font-bold text-rose-600">
              {analytics.openReports + analytics.disputedPayments + analytics.disputedCommissions}
            </div>
            <div className="text-xs text-slate-400">
              {analytics.openReports} reports · {analytics.disputedPayments} payments · {analytics.disputedCommissions} commissions
            </div>
          </Card>
        </div>
      )}

      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'campaigns', label: 'Campaign Approvals' },
            { key: 'submissions', label: `Submissions (${submissions.length})` },
            { key: 'verification', label: 'Creator & Brand Verification' },
            { key: 'payments', label: 'Payments & Affiliates' },
            { key: 'reports', label: 'Reports & Disputes' },
            { key: 'config', label: 'Marketplace Config' },
          ] as const
        ).map((t) => (
          <Button
            key={t.key}
            size="sm"
            variant={tab === t.key ? 'primary' : 'outline'}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === 'campaigns' && (
        <div className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search campaign title or category..."
            quickChips={[
              { label: 'All Statuses', value: '' },
              { label: 'Pending Review', value: 'PENDING_REVIEW' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Completed', value: 'COMPLETED' },
              { label: 'Rejected', value: 'REJECTED' },
            ]}
            selectedQuickChip={statusFilter}
            onSelectQuickChip={setStatusFilter}
            activeFilterCount={statusFilter ? 1 : 0}
            onClearAll={() => {
              setSearch('');
              setStatusFilter('');
            }}
            onReset={() => setStatusFilter('')}
            advancedFilters={
              <Select
                label="Campaign Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Statuses' },
                  ...CAMPAIGN_STATUSES.map((s) => ({ value: s, label: s })),
                ]}
              />
            }
          />
          <Card className="p-5">
            {loading ? (
              <div className="space-y-3 py-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <Table
                columns={campaignCols}
                data={campaigns}
                rowKey={(c) => c.id}
                emptyState={<EmptyState icon={<Megaphone className="h-5 w-5" />} title="No campaigns" description="Submitted brand campaigns will appear here." />}
              />
            )}
          </Card>
        </div>
      )}

      {tab === 'submissions' && (
        <Card className="space-y-3 p-5">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Creator Deliverable Submissions &amp; Video Moderation Audit ({submissions.length})
          </h2>
          {submissions.length === 0 ? (
            <EmptyState icon={<Megaphone className="h-5 w-5" />} title="No deliverables submitted yet" description="Sponsored content versions appear here for governance review." />
          ) : (
            submissions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    <span>Version #{s.version} · {s.submissionType}</span>
                    <Badge variant={s.reviewStatus === 'APPROVED' ? 'success' : 'warning'}>{s.reviewStatus}</Badge>
                    <Badge variant={s.adminModerationStatus === 'REMOVED' ? 'danger' : s.adminModerationStatus === 'APPROVED' ? 'success' : 'neutral'}>
                      Admin: {s.adminModerationStatus ?? 'PENDING'}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-500">
                    URL: {s.mediaUrl} {s.linkedVideoId ? `· FIC VYONEX Video ${s.linkedVideoId} (${s.linkedVideoStatus ?? 'PENDING'})` : ''}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => { setSubModTarget(s); setSubModNotes(s.adminNotes ?? ''); }}>
                  Moderate
                </Button>
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'verification' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#14213D] dark:text-white">
              <Award className="h-4 w-4 text-[#8055E8]" /> Creator Profiles ({creators.length})
            </h2>
            {creators.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <div className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                    {c.displayName} (@{c.username})
                  </div>
                  <div className="text-xs text-slate-500">
                    Self-reported: {formatCompactCount(c.selfReportedTotalFollowers)} · Verified:{' '}
                    {c.verifiedMetrics.verifiedFollowers !== undefined ? formatCompactCount(c.verifiedMetrics.verifiedFollowers) : 'None'}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setVerifyCreatorTarget(c);
                    setVerifiedFollowers(String(c.verifiedMetrics.verifiedFollowers ?? c.selfReportedTotalFollowers));
                  }}
                >
                  {c.isVerified ? 'Update Verify' : 'Verify'}
                </Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#14213D] dark:text-white">
              <ShieldCheck className="h-4 w-4 text-[#356DF3]" /> Brand Profiles ({brands.length})
            </h2>
            {brands.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <div className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                    {b.companyName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {b.industry || 'General'} · Campaigns: {b.totalCampaignsCount}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={b.isVerified ? 'outline' : 'primary'}
                  onClick={() =>
                    void adminApi.admin
                      .verifyBrand(b.userId, { verified: !b.isVerified, notes: 'Admin verification toggle' })
                      .then(() => loadData())
                  }
                >
                  {b.isVerified ? 'Verified ✓' : 'Verify Brand'}
                </Button>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'payments' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#14213D] dark:text-white">
              <CreditCard className="h-4 w-4 text-[#356DF3]" /> Campaign Payments ({payments.length})
            </h2>
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <div className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                    {formatCurrencyInr(p.agreedAmount)} · {p.status}
                  </div>
                  <div className="text-xs text-slate-500">
                    Source: {p.verificationSource} {p.externalReference ? `(${p.externalReference})` : ''}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {p.status !== 'PAID' && p.status !== 'REFUNDED' && (
                    <Button size="sm" variant="outline" onClick={() => setReconcileTarget(p)}>
                      Reconcile Paid
                    </Button>
                  )}
                  {['PAID', 'DISPUTED', 'PROCESSING'].includes(p.status) && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setRefundTarget(p);
                        setRefundAmount(String(p.refundedAmount || p.agreedAmount));
                        setRefundReason(p.refundReason ?? '');
                      }}
                    >
                      Settle Refund
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Affiliate Commissions ({commissions.length})
            </h2>
            {commissions.map((cm) => (
              <div key={cm.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <div className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                    {formatCurrencyInr(cm.amount)} · {cm.status}
                  </div>
                  {cm.fraudFlagged && <div className="text-xs text-rose-600">{cm.fraudReason}</div>}
                </div>
                {(['PENDING', 'DISPUTED'] as CommissionStatus[]).includes(cm.status) && (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void adminApi.admin
                          .resolveAffiliateCommission(cm.id, 'APPROVED', 'Verified conversion')
                          .then(() => loadData())
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        void adminApi.admin
                          .resolveAffiliateCommission(cm.id, 'REJECTED', 'Rejected by fraud review')
                          .then(() => loadData())
                      }
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'reports' && (
        <Card className="p-5">
          <Table
            columns={reportCols}
            data={reports}
            rowKey={(r) => r.id}
            emptyState={<EmptyState icon={<AlertTriangle className="h-5 w-5" />} title="No open reports" description="Campaign, creator, brand, and submission reports appear here." />}
          />
        </Card>
      )}

      {tab === 'config' && config && (
        <Card className="space-y-4 p-5">
          {configMsg && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">{configMsg}</div>}
          <Input label="Campaign Categories (comma-separated)" value={catsText} onChange={(e) => setCatsText(e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Platform Commission (%)" type="number" value={commPct} onChange={(e) => setCommPct(e.target.value)} />
            <Input label="Minimum Campaign Budget (INR)" type="number" value={minBudget} onChange={(e) => setMinBudget(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={requireBrandVerify} onChange={(e) => setRequireBrandVerify(e.target.checked)} />
            <span>Require Super Admin brand verification before campaign submission</span>
          </label>
          <Button isLoading={submitting} onClick={() => void handleSaveConfig()} leftIcon={<Save className="h-4 w-4" />}>
            Save Sponsorship Config
          </Button>
        </Card>
      )}

      {/* Campaign Moderation Modal */}
      <Modal
        open={Boolean(selectedCampaign)}
        onClose={() => setSelectedCampaign(null)}
        title={selectedCampaign?.title ?? 'Moderate Campaign'}
        subtitle={selectedCampaign ? `${selectedCampaign.brand.companyName} · ${selectedCampaign.status}` : undefined}
        footer={
          selectedCampaign && (
            <>
              <Button variant="outline" onClick={() => setSelectedCampaign(null)}>Close</Button>
              <Button variant="outline" isLoading={submitting} onClick={() => void handleSuspendBrand()} leftIcon={<ShieldOff className="h-4 w-4" />}>
                Suspend Brand
              </Button>
              <Button variant="outline" isLoading={submitting} onClick={() => void handleModerate(selectedCampaign.isFeatured ? 'UNFEATURE' : 'FEATURE')}>
                {selectedCampaign.isFeatured ? 'Unfeature' : 'Feature'}
              </Button>
              <Button variant="danger" isLoading={submitting} onClick={() => void handleModerate('REJECT')} leftIcon={<Trash2 className="h-4 w-4" />}>
                Reject
              </Button>
              <Button isLoading={submitting} onClick={() => void handleModerate('APPROVE')} leftIcon={<CheckCircle2 className="h-4 w-4" />}>
                Approve &amp; Activate
              </Button>
            </>
          )
        }
      >
        {selectedCampaign && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">{selectedCampaign.description}</p>
            <Input label="Moderation Note / Reason" value={modReason} onChange={(e) => setModReason(e.target.value)} />
          </div>
        )}
      </Modal>

      {/* Creator Verify Modal */}
      <Modal
        open={Boolean(verifyCreatorTarget)}
        onClose={() => setVerifyCreatorTarget(null)}
        title={`Verify Creator: ${verifyCreatorTarget?.displayName ?? ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setVerifyCreatorTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={submitting} onClick={() => void handleConfirmVerifyCreator(false)}>
              Remove Verification
            </Button>
            <Button isLoading={submitting} onClick={() => void handleConfirmVerifyCreator(true)}>
              Verify &amp; Save Stats
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Admin-Verified Followers Count" type="number" value={verifiedFollowers} onChange={(e) => setVerifiedFollowers(e.target.value)} />
          <Input label="Verification Audit Note" value={verifyNotes} onChange={(e) => setVerifyNotes(e.target.value)} />
        </div>
      </Modal>

      {/* Moderate Submission Modal */}
      <Modal
        open={Boolean(subModTarget)}
        onClose={() => setSubModTarget(null)}
        title={`Moderate Submission v${subModTarget?.version ?? ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setSubModTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={submitting} onClick={() => void handleModerateSubmission('REMOVED')}>Remove</Button>
            <Button variant="outline" isLoading={submitting} onClick={() => void handleModerateSubmission('FLAGGED')}>Flag</Button>
            <Button isLoading={submitting} onClick={() => void handleModerateSubmission('APPROVED')}>Approve</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="text-xs text-slate-500">URL: {subModTarget?.mediaUrl}</div>
          <Input label="Moderation Audit Note *" value={subModNotes} onChange={(e) => setSubModNotes(e.target.value)} />
        </div>
      </Modal>

      {/* Refund Settlement Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Settle Campaign Payment Refund"
        footer={
          <>
            <Button variant="outline" onClick={() => setRefundTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={submitting} onClick={() => void handleSettleRefund()}>Confirm REFUNDED</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Refund Amount (INR)" type="number" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
          <Input label="Refund Audit Reason *" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
        </div>
      </Modal>

      {/* Reconcile Payment Modal */}
      <Modal
        open={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        title="Reconcile Campaign Payment"
        footer={
          <>
            <Button variant="outline" onClick={() => setReconcileTarget(null)}>Cancel</Button>
            <Button isLoading={submitting} onClick={() => void handleReconcilePaid()}>Confirm Reconciled PAID</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="External Reference / Gateway ID" value={reconcileRef} onChange={(e) => setReconcileRef(e.target.value)} />
          <Input label="Reconciliation Audit Note *" value={reconcileNote} onChange={(e) => setReconcileNote(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
};
