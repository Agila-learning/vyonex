import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  CreditCard,
  FileCheck,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  COMMISSION_PAYMENT_TYPES,
  CommissionPaymentType,
  ProjectCommissionAgreementItem,
  ProjectCommissionConfigItem,
  ProjectCommissionLedgerItem,
  ProjectPaymentRefundItem,
  ProjectPaymentTransactionItem,
  RewardPointRule,
} from '@vyonex/shared-types';
import { formatPaiseInr } from '@vyonex/shared-utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  Table,
  TableColumn,
  useToast,
} from '../components/ui';
import { adminApi } from '../lib/api';

type CommTab = 'config' | 'ledger' | 'payments' | 'refunds' | 'rewards' | 'audit';

export const ProjectCommissionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [tab, setTab] = useState<CommTab>('config');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [config, setConfig] = useState<ProjectCommissionConfigItem | null>(null);
  const [ratePercentInput, setRatePercentInput] = useState('5');
  const [enabledInput, setEnabledInput] = useState(true);
  const [requireAcceptanceInput, setRequireAcceptanceInput] = useState(true);
  const [categoriesInput, setCategoriesInput] = useState('');
  const [paymentTypesInput, setPaymentTypesInput] = useState<CommissionPaymentType[]>([
    'MILESTONE',
    'FIXED_BUDGET',
    'HOURLY',
    'MONTHLY',
  ]);
  const [termsInput, setTermsInput] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [ledger, setLedger] = useState<ProjectCommissionLedgerItem[]>([]);
  const [payments, setPayments] = useState<ProjectPaymentTransactionItem[]>([]);
  const [refunds, setRefunds] = useState<ProjectPaymentRefundItem[]>([]);
  const [agreements, setAgreements] = useState<ProjectCommissionAgreementItem[]>([]);
  const [rules, setRules] = useState<RewardPointRule[]>([]);

  const [reviewRefund, setReviewRefund] = useState<ProjectPaymentRefundItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, ledRes, payRes, refRes, agrRes, ruleRes] = await Promise.all([
        adminApi.admin.getProjectCommissionConfig(),
        adminApi.admin.listAdminProjectCommissionLedger({ page: 1, limit: 40 }),
        adminApi.admin.listAdminProjectPayments({ page: 1, limit: 40 }),
        adminApi.admin.listAdminProjectRefunds({ page: 1, limit: 40 }),
        adminApi.admin.listAdminProjectAgreements({ page: 1, limit: 40 }),
        adminApi.admin.listRewardRules(),
      ]);
      setConfig(cfgRes.data);
      setRatePercentInput(String(cfgRes.data.defaultRatePercent));
      setEnabledInput(cfgRes.data.enabled);
      setRequireAcceptanceInput(cfgRes.data.requireAgreementBeforeAcceptance);
      setCategoriesInput(cfgRes.data.applicableCategories.join(', '));
      setPaymentTypesInput(cfgRes.data.applicablePaymentTypes);
      setTermsInput(cfgRes.data.termsSummary);
      setLedger(ledRes.data.items);
      setPayments(payRes.data.items);
      setRefunds(refRes.data.items);
      setAgreements(agrRes.data.items);
      setRules(ruleRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load commission & payment console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    if (changeNote.trim().length < 5) {
      showToast('Audit Note Required', 'Enter at least 5 characters explaining this rate/policy change.', 'error');
      return;
    }
    setSavingConfig(true);
    try {
      const pct = Number(ratePercentInput);
      const res = await adminApi.admin.updateProjectCommissionConfig({
        defaultRatePercent: pct,
        defaultRateBps: Math.round(pct * 100),
        enabled: enabledInput,
        requireAgreementBeforeAcceptance: requireAcceptanceInput,
        applicableCategories: categoriesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        applicablePaymentTypes: paymentTypesInput.length > 0 ? paymentTypesInput : ['MILESTONE'],
        termsSummary: termsInput.trim(),
        changeNote: changeNote.trim(),
      });
      setConfig(res.data);
      setChangeNote('');
      showToast('Policy Saved', `Commission policy v${res.data.policyVersion} saved.`, 'success');
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Unable to update commission config', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSubmitRefundReview = async () => {
    if (!reviewRefund || reviewNotes.trim().length < 3) {
      showToast('Audit Note Required', 'Enter review notes (min 3 chars).', 'error');
      return;
    }
    setSubmittingReview(true);
    try {
      await adminApi.admin.reviewProjectRefund(reviewRefund.id, {
        action: reviewAction,
        adminNotes: reviewNotes.trim(),
      });
      setReviewRefund(null);
      setReviewNotes('');
      showToast('Refund Reviewed', `Refund ${reviewAction === 'APPROVE' ? 'approved' : 'rejected'}.`, 'success');
      await loadAll();
    } catch (err) {
      showToast('Review Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleRunReconciliation = async () => {
    try {
      const res = await adminApi.admin.reconcileRewards();
      showToast(
        'Reconciliation Complete',
        `Checked ${res.data.walletsChecked} wallets · ${res.data.discrepanciesFound} discrepancies.`,
        res.data.reconciledCleanly ? 'success' : 'error',
      );
    } catch (err) {
      showToast('Reconcile Failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const ledgerColumns: TableColumn<ProjectCommissionLedgerItem>[] = [
    {
      key: 'project',
      header: 'Project / Milestone',
      render: (row) => (
        <div>
          <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">
            {row.projectTitle || row.projectId}
          </p>
          <p className="text-xs text-slate-500">
            {row.milestoneTitle || row.milestoneId} · Owner: {row.ownerName || row.payeeId}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Entry Type',
      render: (row) => (
        <Badge variant={row.entryType === 'COMMISSION_CHARGE' ? 'success' : 'warning'}>
          {row.entryType}
        </Badge>
      ),
    },
    {
      key: 'amounts',
      header: 'Gross / Commission / Owner Net',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold">
            Gross: {formatPaiseInr(row.grossEligibleAmountPaise)} ({row.commissionPercentage}%)
          </p>
          <p className="text-[#356DF3]">
            Commission: {formatPaiseInr(row.commissionAmountPaise)} · Net: {formatPaiseInr(row.netOwnerAmountPaise)}
          </p>
          <p className="text-slate-400">
            Policy v{row.commissionPolicyVersion} · Ref: {row.paymentVerificationReference}
          </p>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'Recorded',
      render: (row) => <span className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</span>,
    },
  ];

  const paymentColumns: TableColumn<ProjectPaymentTransactionItem>[] = [
    {
      key: 'ref',
      header: 'Transaction & Project',
      render: (t) => (
        <div>
          <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">
            {t.internalTransactionRef}
          </p>
          <p className="text-xs text-slate-500">
            {t.projectTitle || t.projectId} · {t.milestoneTitle || t.milestoneId}
          </p>
          {t.providerPaymentId && (
            <p className="text-[11px] text-slate-400">Provider ID: {t.providerPaymentId}</p>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Gross / Fee Split',
      render: (t) => (
        <div className="text-xs">
          <p className="font-semibold">{formatPaiseInr(t.grossAmountPaise)}</p>
          <p className="text-slate-500">
            Comm: {formatPaiseInr(t.commissionAmountPaise)} · Owner: {formatPaiseInr(t.netOwnerAmountPaise)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Verification & Settlement',
      render: (t) => (
        <div className="space-y-1">
          <Badge variant={t.status === 'VERIFIED' ? 'success' : t.status === 'FAILED' ? 'danger' : 'warning'}>
            {t.status}
          </Badge>
          <p className="text-[11px] text-slate-500">
            {t.verificationStatus} · {t.settlementStatus}
          </p>
        </div>
      ),
    },
  ];

  const royaltyRules = rules.filter((r) =>
    [
      'PROJECT_COMPLETED',
      'ELIGIBLE_PROJECT_CONTRIBUTION',
      'BUSINESS_COLLABORATION_COMPLETED',
      'CLIENT_REFERRAL_QUALIFIED',
      'VERIFIED_BUSINESS_INTRODUCTION',
    ].includes(r.code),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-[#172033] dark:text-slate-100">
            Project Commission (5%) &amp; Royalty Governance
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
            Manage configurable project commission policies, append-only financial ledgers, verified Razorpay payments, refunds, and project royalty triggers.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadAll()} leftIcon={<RefreshCw className="h-4 w-4" />}>
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'config', label: 'Commission Policy', icon: Percent },
            { key: 'ledger', label: `Commission Ledger (${ledger.length})`, icon: FileCheck },
            { key: 'payments', label: `Payment History (${payments.length})`, icon: CreditCard },
            { key: 'refunds', label: `Refunds & Reversals (${refunds.length})`, icon: RotateCcw },
            { key: 'rewards', label: 'Owner Royalty Rules', icon: Award },
            { key: 'audit', label: `Agreements & Audit (${agreements.length})`, icon: ShieldCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#356DF3] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">{error}</div>
      )}

      {tab === 'config' && (
        <Card
          title={`Global Project Commission Configuration (v${config?.policyVersion ?? 1})`}
          subtitle="Updates apply only to future agreements & transactions. Historical agreements and ledger rows remain immutable."
        >
          {loading || !config ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Commission Rate (%)"
                  type="number"
                  value={ratePercentInput}
                  onChange={(e) => setRatePercentInput(e.target.value)}
                />
                <Input
                  label="Applicable Project Categories (comma-separated; blank = all)"
                  value={categoriesInput}
                  onChange={(e) => setCategoriesInput(e.target.value)}
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Applicable Payment Types
                </p>
                <div className="flex flex-wrap gap-2">
                  {COMMISSION_PAYMENT_TYPES.map((pt) => {
                    const checked = paymentTypesInput.includes(pt);
                    return (
                      <button
                        key={pt}
                        type="button"
                        onClick={() =>
                          setPaymentTypesInput((prev) =>
                            checked ? prev.filter((x) => x !== pt) : [...prev, pt],
                          )
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          checked
                            ? 'border-[#356DF3] bg-[#356DF3]/10 text-[#356DF3]'
                            : 'border-slate-200 text-slate-500'
                        }`}
                      >
                        {pt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={enabledInput}
                    onChange={(e) => setEnabledInput(e.target.checked)}
                  />
                  <span>Commission Policy Enabled</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={requireAcceptanceInput}
                    onChange={(e) => setRequireAcceptanceInput(e.target.checked)}
                  />
                  <span>Require Agreement Before Proposal Acceptance</span>
                </label>
              </div>

              <Input
                label="Commission Terms Snapshot Shown to Users"
                value={termsInput}
                onChange={(e) => setTermsInput(e.target.value)}
              />
              <Input
                label="Mandatory Audit Change Note"
                placeholder="Reason for updating commission policy"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
              />
              <div className="flex justify-end">
                <Button
                  isLoading={savingConfig}
                  onClick={() => void handleSaveConfig()}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  Save New Policy Version
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'ledger' && (
        <Card title="Append-Only Project Commission Ledger">
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              columns={ledgerColumns}
              data={ledger}
              rowKey={(l) => l.id}
              emptyState={<EmptyState title="No verified commission ledger entries yet" description="Ledger rows are appended after verified Razorpay milestone payments or confirmed refunds." />}
            />
          )}
        </Card>
      )}

      {tab === 'payments' && (
        <Card title="Project Milestone Payment Transactions">
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              columns={paymentColumns}
              data={payments}
              rowKey={(t) => t.id}
              emptyState={<EmptyState title="No project payment transactions recorded" description="Verified Razorpay milestone orders and settlement statuses appear here." />}
            />
          )}
        </Card>
      )}

      {tab === 'refunds' && (
        <Card title="Milestone Refunds, Reversals & Admin Approval">
          {refunds.length === 0 ? (
            <EmptyState title="No milestone refund requests" description="Pending and completed refund reversals will appear here." />
          ) : (
            <div className="space-y-3">
              {refunds.map((rf) => (
                <div key={rf.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#172033] dark:text-slate-100">
                        {rf.projectTitle || rf.projectId} · {rf.milestoneTitle || rf.milestoneId}
                      </span>
                      <Badge variant={rf.status === 'COMPLETED' ? 'success' : rf.status === 'FAILED' || rf.status === 'REJECTED' ? 'danger' : 'warning'}>
                        {rf.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      Refund: {formatPaiseInr(rf.refundAmountPaise)} · Commission Reversal:{' '}
                      {formatPaiseInr(rf.commissionAdjustmentPaise)} · Owner Net Reversal:{' '}
                      {formatPaiseInr(rf.netOwnerAdjustmentPaise)}
                    </p>
                    <p className="text-xs text-slate-500">Reason: {rf.reason}</p>
                  </div>
                  {['REQUESTED', 'FAILED'].includes(rf.status) && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          setReviewRefund(rf);
                          setReviewAction('APPROVE');
                          setReviewNotes('');
                        }}
                      >
                        Approve &amp; Refund
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReviewRefund(rf);
                          setReviewAction('REJECT');
                          setReviewNotes('');
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'rewards' && (
        <Card
          title="Owner Royalty Reward Triggers (Non-Cash Points)"
          subtitle="Separate from 5% monetary project commission; points follow Bronze–Diamond rules and wallet-vs-ledger reconciliation."
        >
          <div className="mb-4 flex justify-end">
            <Button variant="outline" onClick={() => void handleRunReconciliation()} leftIcon={<CheckCircle2 className="h-4 w-4" />}>
              Run Reward Wallet Reconciliation
            </Button>
          </div>
          <div className="space-y-2.5">
            {royaltyRules.map((rule) => (
              <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div>
                  <p className="text-sm font-semibold">{rule.title} ({rule.code})</p>
                  <p className="text-xs text-slate-500">
                    {rule.description} · Daily cap: {rule.maxDailyPoints} · Monthly cap: {rule.maxMonthlyPoints}
                  </p>
                </div>
                <Badge variant={rule.isActive ? 'success' : 'neutral'}>+{rule.points} pts</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          <Card title="Accepted Immutable Commission Agreements">
            {agreements.length === 0 ? (
              <EmptyState title="No agreements accepted yet" description="Owner commission disclosure acceptances appear here." />
            ) : (
              <div className="space-y-2.5">
                {agreements.map((agr) => (
                  <div key={agr.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
                    <p className="font-bold">
                      {agr.projectTitle || agr.projectId} · Agreement v{agr.agreementVersion} ({agr.commissionRatePercent}% / {agr.commissionRateBps} bps)
                    </p>
                    <p className="text-slate-500">
                      Accepted by {agr.acceptingUserName || agr.acceptingUserId} on {new Date(agr.acceptedAt).toLocaleString()} · Status: {agr.status}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Commission Policy Audit History">
            {(config?.auditHistory ?? []).length === 0 ? (
              <EmptyState title="Default v1 Policy Active" description="Configuration changes create immutable audit entries here." />
            ) : (
              <div className="space-y-2.5">
                {(config?.auditHistory ?? []).map((entry, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
                    <p className="font-bold">
                      v{entry.policyVersion} · {entry.defaultRatePercent}% ({entry.defaultRateBps} bps) · {entry.enabled ? 'ENABLED' : 'DISABLED'}
                    </p>
                    <p className="text-slate-500">
                      {entry.changeNote} — by {entry.modifiedByEmail || entry.modifiedByAdminId} at {new Date(entry.changedAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(reviewRefund)}
        onClose={() => setReviewRefund(null)}
        title={`${reviewAction === 'APPROVE' ? 'Approve' : 'Reject'} Milestone Refund`}
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewRefund(null)}>Cancel</Button>
            <Button isLoading={submittingReview} onClick={() => void handleSubmitRefundReview()}>
              Confirm {reviewAction}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <p>
            Refund Amount: <strong>{formatPaiseInr(reviewRefund?.refundAmountPaise ?? 0)}</strong>
          </p>
          <Input
            label="Administrator Review Notes"
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            placeholder="Audit notes recorded on refund & adminAuditLogs"
          />
        </div>
      </Modal>
    </div>
  );
};
