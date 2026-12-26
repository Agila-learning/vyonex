import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  AccountRole,
  AccountStatus,
  AdminSubscriptionAnalyticsSummary,
  FeatureEntitlementRule,
  SUBSCRIPTION_PLAN_TIERS,
  SUBSCRIPTION_STATUSES,
  SubscriptionHistoryEntry,
  SubscriptionMandateItem,
  SubscriptionPaymentItem,
  SubscriptionPlanItem,
  SubscriptionPlanTier,
  SubscriptionPlatformConfigItem,
  SubscriptionRefundItem,
  SubscriptionStatus,
  SubscriptionTrialItem,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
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

type SubAdminTab = 'overview' | 'subscribers' | 'payments' | 'refunds' | 'config';

function formatInrFromPaise(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
}

const SUB_STATUS_TONE: Record<
  SubscriptionStatus,
  'neutral' | 'warning' | 'success' | 'blue' | 'danger'
> = {
  CREATED: 'neutral',
  TRIALING: 'blue',
  AUTHENTICATION_PENDING: 'warning',
  ACTIVE: 'success',
  PAST_DUE: 'warning',
  PAYMENT_FAILED: 'danger',
  CANCEL_PENDING: 'warning',
  CANCELLED: 'neutral',
  EXPIRED: 'danger',
  PAUSED: 'neutral',
  SUSPENDED: 'danger',
};

type SubscriberRow = UserSubscriptionItem & { userEmail?: string; userName?: string };

export const SubscriptionsManagementPage: React.FC = () => {
  const [tab, setTab] = useState<SubAdminTab>('overview');
  const [analytics, setAnalytics] = useState<AdminSubscriptionAnalyticsSummary | null>(null);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [payments, setPayments] = useState<SubscriptionPaymentItem[]>([]);
  const [mandates, setMandates] = useState<SubscriptionMandateItem[]>([]);
  const [refunds, setRefunds] = useState<SubscriptionRefundItem[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([]);
  const [entitlements, setEntitlements] = useState<FeatureEntitlementRule[]>([]);
  const [config, setConfig] = useState<SubscriptionPlatformConfigItem | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Detail modal
  const [detail, setDetail] = useState<{
    subscription: UserSubscriptionItem;
    user: { fullName: string; email: string; roles: AccountRole[]; status: AccountStatus } | null;
    trial: SubscriptionTrialItem | null;
    mandates: SubscriptionMandateItem[];
    payments: SubscriptionPaymentItem[];
    history: SubscriptionHistoryEntry[];
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Refund review modal
  const [refundTarget, setRefundTarget] = useState<SubscriptionRefundItem | null>(null);
  const [refundNotes, setRefundNotes] = useState('');

  // Config edit buffers
  const [benefitsText, setBenefitsText] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, sRes, pRes, mRes, rRes, plRes, eRes, cRes] = await Promise.all([
        adminApi.admin.getSubscriptionAnalytics(),
        adminApi.admin.listAdminSubscriptions({
          page: 1,
          limit: 50,
          search: search.trim() || undefined,
          status: (statusFilter as SubscriptionStatus) || undefined,
        }),
        adminApi.admin.listAdminSubscriptionPayments(1, 50),
        adminApi.admin.listAdminSubscriptionMandates(1, 50),
        adminApi.admin.listAdminSubscriptionRefunds(1, 50),
        adminApi.admin.listAdminSubscriptionPlans(),
        adminApi.admin.listAdminEntitlements(),
        adminApi.admin.getSubscriptionConfig(),
      ]);
      setAnalytics(aRes.data);
      setSubscribers(sRes.data.items);
      setPayments(pRes.data.items);
      setMandates(mRes.data.items);
      setRefunds(rRes.data.items);
      setPlans(plRes.data);
      setEntitlements(eRes.data);
      setConfig(cRes.data);
      setBenefitsText((cRes.data.benefitsList ?? []).join('\n'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription governance data');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openDetail = async (subId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.admin.getAdminSubscriptionDetail(subId);
      setDetail(res.data);
      setStatusReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription detail');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSubStatus = async (status: SubscriptionStatus) => {
    if (!detail || statusReason.trim().length < 3) {
      setError('Provide an audit reason (min 3 characters) before changing subscription status.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.updateAdminSubscriptionStatus(
        detail.subscription.id,
        status,
        statusReason.trim(),
      );
      setNotice(`Subscription updated to ${status}.`);
      await openDetail(detail.subscription.id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessRefund = async (action: 'APPROVE' | 'REJECT') => {
    if (!refundTarget || refundNotes.trim().length < 3) {
      setError('Provide admin review notes (min 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.processAdminSubscriptionRefund(
        refundTarget.id,
        action,
        refundNotes.trim(),
      );
      setRefundTarget(null);
      setRefundNotes('');
      setNotice(`Refund ${action === 'APPROVE' ? 'processed via Razorpay' : 'rejected'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund processing failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setBusy(true);
    setError(null);
    try {
      const benefitsList = benefitsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const res = await adminApi.admin.updateSubscriptionConfig({
        ...config,
        benefitsList,
      });
      setConfig(res.data);
      setNotice('Subscription & UPI AutoPay platform configuration saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save platform config');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEntitlement = async (
    rule: FeatureEntitlementRule,
    requiredTier: SubscriptionPlanTier,
    isEnforced: boolean,
  ) => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.updateAdminEntitlement(rule.featureKey, {
        requiredTier,
        isEnforced,
      });
      setNotice(`Entitlement updated for ${rule.featureKey}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update entitlement');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await adminApi.admin.exportSubscriptionReport();
      const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vyonex-subscriptions-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  const subscriberColumns: TableColumn<SubscriberRow>[] = [
    {
      key: 'user',
      header: 'Subscriber',
      render: (row) => (
        <div>
          <p className="font-semibold text-[#172033] dark:text-slate-100">
            {row.userName || row.userId}
          </p>
          <p className="text-xs text-slate-500">{row.userEmail || '—'}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan & Status',
      render: (row) => (
        <div className="space-y-1">
          <Badge variant={SUB_STATUS_TONE[row.status]}>{row.status}</Badge>
          <p className="text-xs text-slate-500">
            {row.planName} · {formatInrFromPaise(row.amountPaise)}
          </p>
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Mandate / Method',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#172033] dark:text-slate-200">
            {row.preferredPaymentMethod || '—'}
          </p>
          <p className="text-slate-500">Mandate: {row.mandateStatus || '—'}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Entitlement Until',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {row.entitlementExpiresAt ? new Date(row.entitlementExpiresAt).toUTCString() : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => void openDetail(row.id)}>
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#14213D] dark:text-white">
            Subscriptions & ₹149/mo Billing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            7-day trials, Razorpay UPI AutoPay mandates, GST invoices, refunds, and central entitlements
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleExportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export CSV Report
          </Button>
          <Button variant="outline" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Overview & Analytics'],
            ['subscribers', `Subscribers (${subscribers.length})`],
            ['payments', `Payments & Mandates (${payments.length})`],
            ['refunds', `Refunds (${refunds.filter((r) => r.status === 'REQUESTED').length} pending)`],
            ['config', 'Plans, Entitlements & Config'],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? 'primary' : 'outline'}
            onClick={() => setTab(k)}
          >
            {label}
          </Button>
        ))}
      </div>

      {error && (
        <Card className="border-red-300 bg-red-50 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </Card>
      )}
      {notice && (
        <Card className="border-emerald-300 bg-emerald-50 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </Card>
      )}

      {/* Overview Tab */}
      {tab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Collected Revenue</p>
              <p className="mt-1 text-2xl font-bold text-[#14213D] dark:text-white">
                {formatInrFromPaise(analytics.totalCollectedRevenuePaise)}
              </p>
              <p className="text-xs text-slate-500">Verified captured Razorpay payments</p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Projected MRR / ARR</p>
              <p className="mt-1 text-2xl font-bold text-[#356DF3]">
                {formatInrFromPaise(analytics.projectedMonthlyRecurringRevenuePaise)}
              </p>
              <p className="text-xs text-slate-500">
                ARR: {formatInrFromPaise(analytics.projectedAnnualRecurringRevenuePaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Refunded & Outstanding
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600">
                {formatInrFromPaise(analytics.totalRefundedPaise)}
              </p>
              <p className="text-xs text-slate-500">
                Outstanding Failed: {formatInrFromPaise(analytics.outstandingFailedPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">
                UPI AutoPay Mandate Success
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {analytics.upiAutopayMandateSuccessRatePercent}%
              </p>
              <p className="text-xs text-slate-500">
                Payment Success: {analytics.paymentSuccessRatePercent}%
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-slate-500">Active Trials / Expired</p>
              <p className="mt-1 text-xl font-bold text-[#172033] dark:text-white">
                {analytics.trialActiveUsers} / {analytics.trialExpiredUsers}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Active / Trialing Subscribers</p>
              <p className="mt-1 text-xl font-bold text-[#172033] dark:text-white">
                {analytics.activeSubscribers} / {analytics.trialingSubscribers}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Trial-to-Paid Conversion</p>
              <p className="mt-1 text-xl font-bold text-[#8055E8]">
                {analytics.trialToPaidConversionPercent}%
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Past Due / Cancellation Rate</p>
              <p className="mt-1 text-xl font-bold text-red-600">
                {analytics.pastDueSubscribers} · {analytics.cancellationRatePercent}%
              </p>
            </Card>
          </div>
        </div>
      )}

      {/* Subscribers Tab */}
      {tab === 'subscribers' && (
        <div className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by Razorpay subscription ID or user..."
            quickChips={[
              { label: 'All Statuses', value: '' },
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Trialing', value: 'TRIALING' },
              { label: 'Past Due', value: 'PAST_DUE' },
              { label: 'Cancelled', value: 'CANCELLED' },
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
                label="Subscription Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Statuses' },
                  ...SUBSCRIPTION_STATUSES.map((st) => ({ value: st, label: st })),
                ]}
              />
            }
          />
          <Card className="space-y-4">
            {loading ? (
              <div className="space-y-3 py-4">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : subscribers.length === 0 ? (
              <EmptyState
                icon={<CreditCard className="h-8 w-8" />}
                title="No subscriptions found"
                description="Accounts creating Razorpay mandates or trials matching this filter appear here."
              />
            ) : (
              <Table columns={subscriberColumns} data={subscribers} rowKey={(r) => r.id} />
            )}
          </Card>
        </div>
      )}

      {/* Payments & Mandates Tab */}
      {tab === 'payments' && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Immutable Payment Ledger
            </h2>
            {payments.length === 0 ? (
              <EmptyState title="No payments recorded" description="Verified Razorpay charges and failures appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                      <th className="py-2 pr-3">Internal Ref</th>
                      <th className="py-2 pr-3">Provider ID</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Method</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Date (UTC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-2 pr-3 font-medium">{p.internalPaymentRef}</td>
                        <td className="py-2 pr-3 font-mono">{p.providerPaymentId || '—'}</td>
                        <td className="py-2 pr-3 font-semibold">
                          {formatInrFromPaise(p.amountPaise)}
                        </td>
                        <td className="py-2 pr-3">{p.paymentMethodCategory}</td>
                        <td className="py-2 pr-3">
                          <Badge
                            variant={
                              p.status === 'CAPTURED'
                                ? 'success'
                                : p.status === 'FAILED'
                                ? 'danger'
                                : 'warning'
                            }
                          >
                            {p.status}
                          </Badge>
                        </td>
                        <td className="py-2 pr-3">
                          {new Date(p.transactionDate).toUTCString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              UPI AutoPay & Recurring Mandates
            </h2>
            {mandates.length === 0 ? (
              <EmptyState title="No mandates yet" description="Mandate registrations from Razorpay appear here." />
            ) : (
              <div className="space-y-2">
                {mandates.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                  >
                    <div>
                      <p className="font-semibold">
                        {m.methodCategory} {m.upiApp ? `(${m.upiApp})` : ''}{' '}
                        {m.upiHandleMasked || ''}
                      </p>
                      <p className="text-slate-500">
                        Max Mandate: {formatInrFromPaise(m.maxAmountPaise)} · Provider Sub:{' '}
                        {m.providerSubscriptionId || '—'}
                      </p>
                    </div>
                    <Badge
                      variant={
                        m.status === 'ACTIVE'
                          ? 'success'
                          : m.status === 'REVOKED' || m.status === 'FAILED'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {m.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Refunds Tab */}
      {tab === 'refunds' && (
        <Card className="space-y-4">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Refund Requests & Razorpay Processing
          </h2>
          {refunds.length === 0 ? (
            <EmptyState
              title="No refund requests"
              description="User refund submissions require explicit Super Admin approval before Razorpay disbursement."
            />
          ) : (
            <div className="space-y-3">
              {refunds.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#14213D] dark:text-white">
                        {formatInrFromPaise(r.amountPaise)}
                      </span>
                      <Badge
                        variant={
                          r.status === 'PROCESSED'
                            ? 'success'
                            : r.status === 'REJECTED' || r.status === 'FAILED'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {r.status}
                      </Badge>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">Reason: {r.reason}</p>
                    <p className="text-slate-400">
                      Payment ID: {r.paymentId} · Provider Refund: {r.providerRefundId || 'Pending'}
                    </p>
                  </div>
                  {(r.status === 'REQUESTED' || r.status === 'UNDER_REVIEW') && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setRefundTarget(r);
                        setRefundNotes('');
                      }}
                    >
                      Review Refund
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Plans, Entitlements & Config Tab */}
      {tab === 'config' && (
        <div className="space-y-6">
          {config && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#14213D] dark:text-white">
                  Platform Billing, Trial, UPI AutoPay & GST Policy
                </h2>
                <Button onClick={handleSaveConfig} disabled={busy}>
                  <Save className="mr-1.5 h-4 w-4" />
                  Save Policy
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Default Trial Days</label>
                  <Input
                    type="number"
                    value={String(config.defaultTrialDays)}
                    onChange={(e) =>
                      setConfig({ ...config, defaultTrialDays: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Grace Period Days</label>
                  <Input
                    type="number"
                    value={String(config.gracePeriodDays)}
                    onChange={(e) =>
                      setConfig({ ...config, gracePeriodDays: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Monthly Price (Paise)</label>
                  <Input
                    type="number"
                    value={String(config.monthlyPricePaise)}
                    onChange={(e) =>
                      setConfig({ ...config, monthlyPricePaise: Number(e.target.value) || 14900 })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.upiAutoPayEnabled}
                    onChange={(e) =>
                      setConfig({ ...config, upiAutoPayEnabled: e.target.checked })
                    }
                  />
                  Enable UPI AutoPay
                </label>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.cardsRecurringEnabled}
                    onChange={(e) =>
                      setConfig({ ...config, cardsRecurringEnabled: e.target.checked })
                    }
                  />
                  Enable Card Recurring Mandate
                </label>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.gstEnabled}
                    onChange={(e) => setConfig({ ...config, gstEnabled: e.target.checked })}
                  />
                  Enable GST on Invoices ({config.gstPercent}%)
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Merchant Legal Name (Invoices)
                  </label>
                  <Input
                    value={config.merchantLegalName}
                    onChange={(e) => setConfig({ ...config, merchantLegalName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Merchant GSTIN (Optional)</label>
                  <Input
                    value={config.merchantGstin || ''}
                    onChange={(e) => setConfig({ ...config, merchantGstin: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Configurable Benefits (one per line)
                </label>
                <textarea
                  rows={4}
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  value={benefitsText}
                  onChange={(e) => setBenefitsText(e.target.value)}
                />
              </div>
            </Card>
          )}

          {/* Entitlement Feature Matrix */}
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Central Entitlement Feature Matrix
            </h2>
            <div className="space-y-2">
              {entitlements.map((rule) => (
                <div
                  key={rule.featureKey}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div className="max-w-lg">
                    <p className="font-bold text-[#14213D] dark:text-white">
                      {rule.name}{' '}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({rule.featureKey})
                      </span>
                    </p>
                    <p className="text-slate-500">
                      Module: {rule.module} · {rule.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Select
                      value={rule.requiredTier}
                      onChange={(e) =>
                        void handleUpdateEntitlement(
                          rule,
                          e.target.value as SubscriptionPlanTier,
                          rule.isEnforced,
                        )
                      }
                      options={SUBSCRIPTION_PLAN_TIERS.map((tier) => ({
                        value: tier,
                        label: tier,
                      }))}
                    />
                    <label className="flex items-center gap-1.5 font-medium">
                      <input
                        type="checkbox"
                        checked={rule.isEnforced}
                        onChange={(e) =>
                          void handleUpdateEntitlement(rule, rule.requiredTier, e.target.checked)
                        }
                      />
                      Enforced
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Configured Plans Summary */}
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Subscription Plans
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{p.name}</span>
                    <Badge variant={p.isActive ? 'success' : 'neutral'}>
                      {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-slate-500">
                    Code: {p.code} · {formatInrFromPaise(p.amountPaise)}/{p.interval} · Trial:{' '}
                    {p.trialDays} days
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Subscriber Inspection & Suspend/Restore Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Subscriber & Mandate Audit"
      >
        {detail && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="text-sm font-bold">{detail.user?.fullName || detail.subscription.userId}</p>
              <p className="text-slate-500">{detail.user?.email}</p>
              <p className="mt-1">
                Status: <Badge variant={SUB_STATUS_TONE[detail.subscription.status]}>{detail.subscription.status}</Badge> ·
                Razorpay Sub ID: <span className="font-mono">{detail.subscription.providerSubscriptionId || '—'}</span>
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <p className="font-semibold">Trial Record: {detail.trial?.status || 'None'}</p>
              <p>Mandates recorded: {detail.mandates.length} · Payments recorded: {detail.payments.length}</p>
              <p>
                Entitlement Expires:{' '}
                {detail.subscription.entitlementExpiresAt
                  ? new Date(detail.subscription.entitlementExpiresAt).toUTCString()
                  : '—'}
              </p>
            </div>
            <div className="space-y-2">
              <Input
                placeholder="Audit reason for administrative status override..."
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void handleUpdateSubStatus('SUSPENDED')}
                >
                  <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                  Suspend Access
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleUpdateSubStatus('ACTIVE')}
                >
                  <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                  Restore Active
                </Button>
              </div>
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-2 dark:border-slate-700">
              <p className="font-semibold">Status History</p>
              {detail.history.map((h) => (
                <div key={h.id} className="text-[11px] text-slate-500">
                  [{h.actorType}] {h.fromStatus ? `${h.fromStatus} -> ` : ''}
                  {h.toStatus}: {h.reason}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Refund Review Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Process Razorpay Refund Request"
      >
        {refundTarget && (
          <div className="space-y-4 text-xs">
            <p>
              Amount: <strong>{formatInrFromPaise(refundTarget.amountPaise)}</strong>
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              User Reason: {refundTarget.reason}
            </p>
            <Input
              placeholder="Admin audit review notes..."
              value={refundNotes}
              onChange={(e) => setRefundNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void handleProcessRefund('REJECT')}
              >
                Reject Request
              </Button>
              <Button disabled={busy} onClick={() => void handleProcessRefund('APPROVE')}>
                Approve & Disburse via Razorpay
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
