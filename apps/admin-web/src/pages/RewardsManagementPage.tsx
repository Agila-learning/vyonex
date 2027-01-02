import React, { useCallback, useEffect, useState } from 'react';
import { Award, Download, Plus, RefreshCw, Save, ShieldAlert } from 'lucide-react';
import {
  AdminRewardAnalyticsSummary,
  EXPERIENCE_APP_STATUSES,
  ExperienceAppStatus,
  REDEMPTION_METHODS,
  REWARD_CATALOG_CATEGORIES,
  REWARD_LEVEL_KEYS,
  RedemptionMethod,
  ReferralCampaign,
  ReferralRecord,
  RewardCatalogCategory,
  RewardCatalogItem,
  RewardCoupon,
  RewardExperienceApplication,
  RewardFraudCase,
  RewardLevelConfig,
  RewardLevelKey,
  RewardPlatformConfig,
  RewardPointRule,
  RewardRedemption,
  RewardTransaction,
  RewardWallet,
} from '@vyonex/shared-types';
import { AdminScratchCardsPanel } from '../components/AdminScratchCardsPanel';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Skeleton } from '../components/ui';
import { adminApi } from '../lib/api';

type RwTab =
  | 'overview'
  | 'rules'
  | 'wallets'
  | 'store'
  | 'redemptions'
  | 'referrals'
  | 'scratch'
  | 'fraud';

export const RewardsManagementPage: React.FC = () => {
  const [tab, setTab] = useState<RwTab>('overview');
  const [analytics, setAnalytics] = useState<AdminRewardAnalyticsSummary | null>(null);
  const [levels, setLevels] = useState<RewardLevelConfig[]>([]);
  const [rules, setRules] = useState<RewardPointRule[]>([]);
  const [wallets, setWallets] = useState<Array<RewardWallet & { userName?: string; userEmail?: string }>>([]);
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [catalog, setCatalog] = useState<RewardCatalogItem[]>([]);
  const [coupons, setCoupons] = useState<RewardCoupon[]>([]);
  const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
  const [expApps, setExpApps] = useState<RewardExperienceApplication[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [refCampaigns, setRefCampaigns] = useState<ReferralCampaign[]>([]);
  const [fraudCases, setFraudCases] = useState<RewardFraudCase[]>([]);
  const [config, setConfig] = useState<RewardPlatformConfig | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Adjust Points Modal
  const [adjustTarget, setAdjustTarget] = useState<(RewardWallet & { userName?: string }) | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('50');
  const [adjustType, setAdjustType] = useState<'ADMIN_ADJUSTMENT' | 'BONUS' | 'REVERSED'>('BONUS');
  const [adjustReason, setAdjustReason] = useState('');

  // Catalog Create Modal
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catCategory, setCatCategory] = useState<RewardCatalogCategory>('BUSINESS_COUPONS');
  const [catPoints, setCatPoints] = useState('250');
  const [catMinLvl, setCatMinLvl] = useState<RewardLevelKey>('BRONZE');
  const [catQty, setCatQty] = useState('25');
  const [catMethod, setCatMethod] = useState<RedemptionMethod>('VOUCHER');
  const [catIsExp, setCatIsExp] = useState(false);
  const [catApproval, setCatApproval] = useState(true);

  // Fraud resolve modal
  const [fraudTarget, setFraudTarget] = useState<RewardFraudCase | null>(null);
  const [fraudNotes, setFraudNotes] = useState('');
  const [fraudReverse, setFraudReverse] = useState(true);
  const [fraudSuspend, setFraudSuspend] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        aRes,
        lRes,
        ruRes,
        wRes,
        tRes,
        cRes,
        cpRes,
        rdRes,
        exRes,
        rfRes,
        rcRes,
        fcRes,
        cfgRes,
      ] = await Promise.all([
        adminApi.admin.getRewardsAnalytics(),
        adminApi.admin.listRewardLevels(),
        adminApi.admin.listRewardRules(),
        adminApi.admin.listRewardUsers(1, 30),
        adminApi.admin.listAdminRewardTransactions(1, 40),
        adminApi.admin.listAdminRewardCatalog(),
        adminApi.admin.listAdminCoupons(),
        adminApi.admin.listAdminRewardRedemptions(undefined, 1, 30),
        adminApi.admin.listAdminExperienceApplications(undefined, 1, 30),
        adminApi.admin.listAdminReferrals(1, 30),
        adminApi.admin.listAdminReferralCampaigns(),
        adminApi.admin.listRewardFraudCases(undefined, 1, 30),
        adminApi.admin.getRewardPlatformConfig(),
      ]);
      setAnalytics(aRes.data);
      setLevels(lRes.data);
      setRules(ruRes.data);
      setWallets(wRes.data.items);
      setTransactions(tRes.data.items);
      setCatalog(cRes.data);
      setCoupons(cpRes.data);
      setRedemptions(rdRes.data.items);
      setExpApps(exRes.data.items);
      setReferrals(rfRes.data.items);
      setRefCampaigns(rcRes.data);
      setFraudCases(fcRes.data.items);
      setConfig(cfgRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rewards governance');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAdjustPoints = async () => {
    if (!adjustTarget || adjustReason.trim().length < 5) {
      setError('Audit reason (min 5 chars) is mandatory.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.adjustUserRewardPoints(adjustTarget.userId, {
        pointsDelta: Number(adjustDelta),
        transactionType: adjustType,
        reason: adjustReason.trim(),
      });
      setAdjustTarget(null);
      setAdjustReason('');
      setNotice('Reward wallet adjusted & audit logged.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Point adjustment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCatalogItem = async () => {
    if (catName.trim().length < 3 || catDesc.trim().length < 5) {
      setError('Enter reward name and description.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminApi.admin.createRewardCatalogItem({
        name: catName.trim(),
        description: catDesc.trim(),
        category: catCategory,
        pointsRequired: Number(catPoints) || 100,
        minLevel: catMinLvl,
        totalQuantity: Number(catQty) || 10,
        perUserLimit: 1,
        termsAndConditions: 'Subject to verified VYONEX availability and partner terms.',
        redemptionMethod: catMethod,
        requiresAdminApproval: catApproval,
        requiresActiveSubscription: false,
        isExperience: catIsExp,
        isFeatured: true,
        status: 'ACTIVE',
      });
      setCatalogModalOpen(false);
      setCatName('');
      setCatDesc('');
      setNotice('Reward store item published.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create catalog reward');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveFraud = async (status: 'DISMISSED' | 'POINTS_REVERSED' | 'USER_SUSPENDED') => {
    if (!fraudTarget || fraudNotes.trim().length < 5) {
      setError('Provide resolution notes (min 5 chars).');
      return;
    }
    setBusy(true);
    try {
      await adminApi.admin.resolveRewardFraudCase(fraudTarget.id, {
        status,
        resolutionNotes: fraudNotes.trim(),
        reverseTransaction: status !== 'DISMISSED' && fraudReverse,
        suspendUserRewards: status === 'USER_SUSPENDED' || fraudSuspend,
      });
      setFraudTarget(null);
      setFraudNotes('');
      setNotice(`Fraud case resolved (${status}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve fraud case');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    const res = await adminApi.admin.exportRewardReport();
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyonex-rewards-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReconcileWallets = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.admin.reconcileRewards();
      setNotice(
        `Reconciliation checked ${res.data.walletsChecked} wallets (${res.data.discrepanciesFound} discrepancies).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run wallet reconciliation');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#14213D] dark:text-white">
            Rewards, Loyalty & Business Benefits
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Bronze–Diamond tiers, configurable point rules, Reward Store, coupons, referrals & anti-abuse governance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => void handleReconcileWallets()} disabled={busy}>
            Reconcile Wallets
          </Button>
          <Button variant="outline" onClick={handleExportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export CSV
          </Button>
          <Button variant="outline" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Overview & Levels'],
            ['rules', 'Point Rules & Policy'],
            ['wallets', `Wallets (${wallets.length})`],
            ['store', `Store & Coupons (${catalog.length})`],
            ['redemptions', `Redemptions & Events (${redemptions.length + expApps.length})`],
            ['referrals', `Referrals (${referrals.length})`],
            ['scratch', 'Scratch & Ref Campaigns'],
            ['fraud', `Fraud Queue (${fraudCases.filter((f) => f.status === 'OPEN').length})`],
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

      {loading && !analytics && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n}>
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
      )}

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

      {/* OVERVIEW */}
      {tab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Total Points Issued</p>
              <p className="mt-1 text-2xl font-bold text-[#14213D] dark:text-white">
                {analytics.totalPointsIssued.toLocaleString()}
              </p>
              <p className="text-xs text-slate-500">
                Available: {analytics.totalRedeemablePoints.toLocaleString()} · Active Users: {analytics.activeRewardUsers}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Redeemed & Fulfilled</p>
              <p className="mt-1 text-2xl font-bold text-[#356DF3]">
                {analytics.totalPointsRedeemed.toLocaleString()}
              </p>
              <p className="text-xs text-slate-500">
                Redemption rate: {analytics.redemptionRatePercent}% · Pending: {analytics.pendingRedemptionsCount}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Qualified Referrals</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {analytics.qualifiedReferralsCount}
              </p>
              <p className="text-xs text-slate-500">
                Experience Apps Pending: {analytics.pendingExperienceAppsCount}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase text-slate-500">Expired / Fraud</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">
                {analytics.openFraudCasesCount} open
              </p>
              <p className="text-xs text-slate-500">
                Expired: {analytics.totalPointsExpired} · Reversed: {analytics.totalPointsReversed}
              </p>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Reward Levels & Member Distribution
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              {levels.map((lvl) => (
                <div
                  key={lvl.id}
                  className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold" style={{ color: lvl.metallicHex }}>
                      {lvl.key}
                    </span>
                    <Badge variant="neutral">{analytics.usersByLevel[lvl.key]} users</Badge>
                  </div>
                  <p className="mt-1 font-semibold">{lvl.name}</p>
                  <p className="text-slate-500">
                    {lvl.minLifetimePoints}
                    {lvl.maxLifetimePoints ? ` – ${lvl.maxLifetimePoints}` : '+'} pts
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* POINT RULES & POLICY */}
      {tab === 'rules' && (
        <div className="space-y-6">
          {config && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#14213D] dark:text-white">
                  Platform Loyalty Policy
                </h2>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await adminApi.admin.updateRewardPlatformConfig(config);
                    setConfig(res.data);
                    setNotice('Loyalty platform config saved.');
                    setBusy(false);
                  }}
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  Save Policy
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Default Expiry (Days)</label>
                  <Input
                    type="number"
                    value={String(config.defaultPointsExpiryDays)}
                    onChange={(e) =>
                      setConfig({ ...config, defaultPointsExpiryDays: Number(e.target.value) || 365 })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Suspicious Risk Threshold</label>
                  <Input
                    type="number"
                    value={String(config.suspiciousRiskThreshold)}
                    onChange={(e) =>
                      setConfig({ ...config, suspiciousRiskThreshold: Number(e.target.value) || 65 })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Reservation Expiry (Hrs)</label>
                  <Input
                    type="number"
                    value={String(config.reservationExpiryHours)}
                    onChange={(e) =>
                      setConfig({ ...config, reservationExpiryHours: Number(e.target.value) || 72 })
                    }
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={config.rewardsEnabled}
                    onChange={(e) => setConfig({ ...config, rewardsEnabled: e.target.checked })}
                  />
                  Rewards Engine Active
                </label>
              </div>
            </Card>
          )}

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Configurable Activity Point Rules
            </h2>
            <div className="space-y-2">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
                >
                  <div>
                    <p className="font-bold">
                      {r.title} <span className="font-mono text-slate-400">({r.code})</span>
                    </p>
                    <p className="text-slate-500">
                      {r.points} pts · Max/day: {r.maxDailyPoints} · Max/mo: {r.maxMonthlyPoints}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await adminApi.admin.updateRewardRule(r.id, { points: r.points + 5 });
                        await loadAll();
                      }}
                    >
                      +5 pts
                    </Button>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={r.isActive}
                        onChange={async (e) => {
                          await adminApi.admin.updateRewardRule(r.id, { isActive: e.target.checked });
                          await loadAll();
                        }}
                      />
                      Active
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* WALLETS & TRANSACTIONS */}
      {tab === 'wallets' && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              User Reward Wallets & Point Adjustments
            </h2>
            {wallets.map((w) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"
              >
                <div>
                  <p className="font-bold">
                    {w.userName || w.userId} ({w.userEmail || '—'})
                  </p>
                  <p className="text-slate-500">
                    Level: <strong>{w.currentLevel}</strong> · Lifetime: {w.lifetimeEarnedPoints} ·
                    Available: {w.availablePoints} · Pending: {w.pendingPoints}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAdjustTarget(w);
                      setAdjustReason('');
                    }}
                  >
                    Adjust Points
                  </Button>
                  <Button
                    size="sm"
                    variant={w.rewardSuspended ? 'primary' : 'danger'}
                    onClick={async () => {
                      await adminApi.admin.setUserRewardPrivilege(
                        w.userId,
                        !w.rewardSuspended,
                        w.rewardSuspended ? 'Restored by Super Admin' : 'Suspended by Super Admin',
                      );
                      await loadAll();
                    }}
                  >
                    {w.rewardSuspended ? 'Restore' : 'Suspend'}
                  </Button>
                </div>
              </div>
            ))}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Immutable Point Ledger ({transactions.length})
            </h2>
            {transactions.slice(0, 20).map((t) => (
              <div key={t.id} className="flex justify-between border-b border-slate-100 pb-2 text-xs dark:border-slate-800">
                <div>
                  <p className="font-semibold">{t.description}</p>
                  <p className="text-slate-400">
                    {t.transactionType} · {t.activitySource} · {t.status}
                  </p>
                </div>
                <span className={t.amount >= 0 ? 'font-bold text-emerald-600' : 'font-bold text-red-600'}>
                  {t.amount >= 0 ? `+${t.amount}` : t.amount}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* STORE & COUPONS */}
      {tab === 'store' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#14213D] dark:text-white">
                Reward Store Catalog ({catalog.length})
              </h2>
              <Button size="sm" onClick={() => setCatalogModalOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add Store / Experience Reward
              </Button>
            </div>
            {catalog.length === 0 ? (
              <EmptyState icon={<Award className="h-8 w-8" />} title="No store rewards created" description="Publish verified coupons, workshops, or experiences when funded & approved." />
            ) : (
              <div className="space-y-2">
                {catalog.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                    <div>
                      <p className="font-bold">
                        {item.name} {item.isExperience ? '[EXPERIENCE]' : ''}
                      </p>
                      <p className="text-slate-500">
                        {item.pointsRequired} pts · Min: {item.minLevel} · Stock: {item.remainingQuantity}/{item.totalQuantity} · {item.status}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await adminApi.admin.updateRewardCatalogItem(item.id, {
                          status: item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
                        });
                        await loadAll();
                      }}
                    >
                      {item.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-2">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Partner Coupons ({coupons.length})
            </h2>
            {coupons.map((c) => (
              <div key={c.id} className="flex justify-between rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-700">
                <span>
                  <strong>{c.code}</strong> · {c.title} ({c.discountLabel})
                </span>
                <span>
                  {c.usedCount}/{c.maxRedemptions} used
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* REDEMPTIONS & EXPERIENCE APPLICATIONS */}
      {tab === 'redemptions' && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Redemption Fulfilment Queue ({redemptions.length})
            </h2>
            {redemptions.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div>
                  <p className="font-bold">{r.rewardName} ({r.voucherReference})</p>
                  <p className="text-slate-500">{r.pointsSpent} pts · {r.status}</p>
                </div>
                {['RESERVED', 'PENDING_APPROVAL'].includes(r.status) && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={async () => {
                        await adminApi.admin.approveRedemption(r.id, { notes: 'Verified & fulfilled' });
                        await loadAll();
                      }}
                    >
                      Approve & Fulfil
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        await adminApi.admin.rejectRedemption(r.id, { notes: 'Unavailable; points refunded' });
                        await loadAll();
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Travel & Experience Applications ({expApps.length})
            </h2>
            {expApps.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div>
                  <p className="font-bold">{ex.userName || ex.userId} → {ex.rewardName} ({ex.userLevelAtApply})</p>
                  <p className="text-slate-500">{ex.statement}</p>
                </div>
                <Select
                  value={ex.status}
                  onChange={async (e) => {
                    await adminApi.admin.reviewExperienceApplication(ex.id, {
                      status: e.target.value as ExperienceAppStatus,
                      adminNotes: `Status updated to ${e.target.value}`,
                    });
                    await loadAll();
                  }}
                  options={EXPERIENCE_APP_STATUSES.map((s) => ({ value: s, label: s }))}
                />
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* REFERRALS */}
      {tab === 'referrals' && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#14213D] dark:text-white">
              Referral Campaigns ({refCampaigns.length}) & Registrations ({referrals.length})
            </h2>
            {referrals.map((r) => (
              <div key={r.id} className="flex justify-between rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <span>
                  Code: <strong>{r.referralCodeUsed}</strong> · Status: {r.status}
                </span>
                <span>+{r.pointsAwarded} pts</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* FRAUD CASES */}
      {tab === 'fraud' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Anti-Abuse & Fraud Review Queue ({fraudCases.length})
          </h2>
          {fraudCases.length === 0 ? (
            <EmptyState icon={<ShieldAlert className="h-8 w-8" />} title="No suspicious reward cases" description="Velocity anomalies and suspicious referral patterns appear here." />
          ) : (
            fraudCases.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div>
                  <p className="font-bold">
                    {f.userName || f.userId} · Risk Score: {f.riskScore}/100 ({f.status})
                  </p>
                  <p className="text-slate-500">{f.riskReasons.join(' · ')}</p>
                </div>
                {f.status === 'OPEN' && (
                  <Button size="sm" onClick={() => setFraudTarget(f)}>
                    Investigate
                  </Button>
                )}
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'scratch' && (
        <AdminScratchCardsPanel
          onNotice={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg)}
        />
      )}

      {/* Adjust Points Modal */}
      <Modal open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)} title="Manual Point Adjustment">
        <div className="space-y-3 text-xs">
          <Input label="Points Delta (+ or -)" type="number" value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} />
          <Select
            value={adjustType}
            onChange={(e) => setAdjustType(e.target.value as 'ADMIN_ADJUSTMENT' | 'BONUS' | 'REVERSED')}
            options={[
              { value: 'BONUS', label: 'BONUS' },
              { value: 'ADMIN_ADJUSTMENT', label: 'ADMIN_ADJUSTMENT' },
              { value: 'REVERSED', label: 'REVERSED (Deducts & Syncs Level)' },
            ]}
          />
          <Input label="Mandatory Audit Reason" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} />
          <Button disabled={busy} onClick={() => void handleAdjustPoints()}>
            Apply Ledger Entry
          </Button>
        </div>
      </Modal>

      {/* Catalog Create Modal */}
      <Modal open={catalogModalOpen} onClose={() => setCatalogModalOpen(false)} title="Create Store Reward">
        <div className="space-y-3 text-xs">
          <Input label="Reward Name" value={catName} onChange={(e) => setCatName(e.target.value)} />
          <Input label="Description" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
          <Select
            value={catCategory}
            onChange={(e) => setCatCategory(e.target.value as RewardCatalogCategory)}
            options={REWARD_CATALOG_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Points" type="number" value={catPoints} onChange={(e) => setCatPoints(e.target.value)} />
            <Input label="Quantity" type="number" value={catQty} onChange={(e) => setCatQty(e.target.value)} />
            <Select
              value={catMinLvl}
              onChange={(e) => setCatMinLvl(e.target.value as RewardLevelKey)}
              options={REWARD_LEVEL_KEYS.map((l) => ({ value: l, label: l }))}
            />
          </div>
          <Select
            value={catMethod}
            onChange={(e) => setCatMethod(e.target.value as RedemptionMethod)}
            options={REDEMPTION_METHODS.map((m) => ({ value: m, label: m }))}
          />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={catIsExp} onChange={(e) => setCatIsExp(e.target.checked)} />
            Experience / Travel Application Workflow
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={catApproval} onChange={(e) => setCatApproval(e.target.checked)} />
            Require Admin Approval on Redemption
          </label>
          <Button disabled={busy} onClick={() => void handleCreateCatalogItem()}>
            Publish to Store
          </Button>
        </div>
      </Modal>

      {/* Fraud Case Modal */}
      <Modal open={Boolean(fraudTarget)} onClose={() => setFraudTarget(null)} title="Resolve Fraud Case">
        <div className="space-y-3 text-xs">
          <p>{fraudTarget?.riskReasons.join(' | ')}</p>
          <Input label="Resolution Notes" value={fraudNotes} onChange={(e) => setFraudNotes(e.target.value)} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fraudReverse} onChange={(e) => setFraudReverse(e.target.checked)} />
            Reverse flagged points
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fraudSuspend} onChange={(e) => setFraudSuspend(e.target.checked)} />
            Suspend user rewards participation
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void handleResolveFraud('DISMISSED')}>
              Dismiss & Approve Points
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleResolveFraud('POINTS_REVERSED')}>
              Reverse Points
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
