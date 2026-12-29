import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Calendar,
  CheckCircle2,
  CreditCard,
  Eye,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import {
  AdminAnalyticsRange,
  AdminAuditLogEntry,
  AdminDashboardSummary,
  AdminVisualAnalyticsResponse,
  PlatformVideoAnalyticsSummary,
} from '@vyonex/shared-types';
import { formatCompactCount, formatCurrencyInr } from '@vyonex/shared-utils';
import {
  Badge,
  BarComparisonChart,
  Button,
  Card,
  EmptyState,
  GroupedBarChart,
  MetricHeroTile,
  PipelineDonut,
  TrendLineChart,
} from '../components/ui';
import { Skeleton } from '../components/ui/EmptyState';
import { adminApi } from '../lib/api';

const RANGE_OPTIONS: Array<{ key: AdminAnalyticsRange; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'custom', label: 'Custom' },
];

function formatInrFromPaise(paise: number): string {
  const inr = paise / 100;
  return paise % 100 === 0 ? formatCurrencyInr(inr) : `₹${inr.toFixed(2)}`;
}

function formatComparison(current: number, previous: number, unit = ''): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const suffix = unit ? ` ${unit}` : '';
  if (previous > 0) {
    const pct = Math.round(((current - previous) / previous) * 100);
    const sign = pct > 0 ? '+' : '';
    return {
      label: `${sign}${pct}% vs prev (${current.toLocaleString()}${suffix} vs ${previous.toLocaleString()}${suffix})`,
      tone: pct > 0 ? 'success' : pct < 0 ? 'warning' : 'neutral',
    };
  }
  return {
    label: `${current.toLocaleString()}${suffix} in period (prev: 0${suffix})`,
    tone: current > 0 ? 'success' : 'neutral',
  };
}

export const DashboardPage: React.FC = () => {
  const [range, setRange] = useState<AdminAnalyticsRange>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 14 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [videoOverview, setVideoOverview] = useState<PlatformVideoAnalyticsSummary | null>(null);
  const [analytics, setAnalytics] = useState<AdminVisualAnalyticsResponse | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (range === 'custom' && !appliedCustom) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [dashRes, videoRes, analyticsRes, logsRes] = await Promise.all([
        adminApi.admin.getDashboard(),
        adminApi.admin.getVideoAnalyticsOverview(),
        adminApi.admin.getAnalyticsOverview(
          range === 'custom' && appliedCustom
            ? { range: 'custom', startDate: appliedCustom.start, endDate: appliedCustom.end }
            : { range },
        ),
        adminApi.admin.listAuditLogs(1, 6),
      ]);
      setSummary(dashRes.data);
      setVideoOverview(videoRes.data);
      setAnalytics(analyticsRes.data);
      setRecentLogs(logsRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics dashboard');
    } finally {
      setLoading(false);
    }
  }, [range, appliedCustom]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStart || !customEnd) {
      setError('Select both start and end dates for a custom range.');
      return;
    }
    if (customEnd < customStart) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    setError(null);
    setAppliedCustom({ start: customStart, end: customEnd });
  };

  const series = analytics?.series ?? [];
  const labels = series.map((p) => p.label);

  const kpis = analytics?.kpis;
  const dist = analytics?.distributions;

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#14213D] via-[#1E3A8A] to-[#356DF3] p-6 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#35C9D0]/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-20 h-44 w-44 rounded-full bg-[#8055E8]/25 blur-2xl" />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Badge variant="cyan" dot>
                FIC VYONEX Live Analytics
              </Badge>
              {summary && (
                <span className="text-xs font-medium text-blue-100">
                  {summary.security.recentAuditEvents24h} audit events (24h) · {summary.security.activeSessions} active sessions
                </span>
              )}
            </div>
            <h2 className="font-heading text-2xl font-bold tracking-tight">
              FIC VYONEX Executive Analytics
            </h2>
            <p className="max-w-2xl text-sm text-blue-100/90">
              Real-time platform growth, content engagement, projects, opportunities, and net
              captured subscription revenue across FIC VYONEX.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadDashboard()}
            className="border-white/25 bg-white/10 text-white hover:bg-white/20 dark:border-white/25 dark:bg-white/10"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh Metrics
          </Button>
        </div>

        {/* Live Attention Strip */}
        {summary && videoOverview && (
          <div className="relative z-10 mt-5 grid gap-3 border-t border-white/15 pt-4 sm:grid-cols-3">
            <Link
              to="/videos"
              className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 transition-colors hover:bg-white/15"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#35C9D0]">
                  Pending Video Queue
                </p>
                <p className="mt-0.5 text-lg font-bold">{videoOverview.pendingReviewCount} awaiting review</p>
              </div>
              <ArrowRight className="h-4 w-4 text-blue-100" />
            </Link>
            <Link
              to="/users"
              className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 transition-colors hover:bg-white/15"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#35C9D0]">
                  Account Verification
                </p>
                <p className="mt-0.5 text-lg font-bold">{summary.users.verified} verified members</p>
              </div>
              <ArrowRight className="h-4 w-4 text-blue-100" />
            </Link>
            <Link
              to="/subscriptions"
              className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 transition-colors hover:bg-white/15"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#35C9D0]">
                  Governance &amp; Billing
                </p>
                <p className="mt-0.5 text-lg font-bold">
                  {summary.users.suspended + summary.users.blocked} restricted accounts
                </p>
              </div>
              <ArrowRight className="h-4 w-4 text-blue-100" />
            </Link>
          </div>
        )}
      </div>

      {/* Date-Range Controls */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              <Calendar className="h-3.5 w-3.5 text-[#356DF3]" />
              Date Range:
            </span>
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setRange(opt.key);
                    if (opt.key === 'custom' && !appliedCustom) {
                      setAppliedCustom({ start: customStart, end: customEnd });
                    }
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#356DF3] text-white shadow-sm'
                      : 'bg-[#EEF2FA] text-[#172033] hover:bg-[#DCE4F2] dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {analytics && (
            <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              Showing UTC {analytics.period.startDate.slice(0, 10)} →{' '}
              {analytics.period.endDate.slice(0, 10)} · Bucket: {analytics.period.granularity}
            </p>
          )}
        </div>

        {range === 'custom' && (
          <form onSubmit={handleApplyCustomRange} className="mt-3 flex flex-wrap items-end gap-3 border-t border-[#EDF1F8] pt-3 dark:border-slate-800">
            <div>
              <label htmlFor="analytics-start-date" className="block text-[11px] font-semibold text-[#64748B]">
                Start Date (UTC)
              </label>
              <input
                id="analytics-start-date"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="mt-1 rounded-xl border border-[#DCE4F2] bg-[#F5F7FC] px-3 py-1.5 text-xs font-medium text-[#172033] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="analytics-end-date" className="block text-[11px] font-semibold text-[#64748B]">
                End Date (UTC)
              </label>
              <input
                id="analytics-end-date"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="mt-1 rounded-xl border border-[#DCE4F2] bg-[#F5F7FC] px-3 py-1.5 text-xs font-medium text-[#172033] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <Button type="submit" size="sm">
              Apply Range
            </Button>
          </form>
        )}
      </Card>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626] dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* 8 Executive KPI Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <Card key={n}>
              <Skeleton className="h-24 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        kpis && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricHeroTile
              label="Total Registered Users"
              value={kpis.totalUsers.allTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.totalUsers.inPeriod, kpis.totalUsers.previousPeriod, 'new').label}
              deltaTone={formatComparison(kpis.totalUsers.inPeriod, kpis.totalUsers.previousPeriod).tone}
              sublabel={`${summary?.users.verified ?? 0} email/KYC verified accounts`}
              accentBarClass="from-[#356DF3] to-[#35C9D0]"
              iconBgClass="bg-[#356DF3]/10 text-[#356DF3]"
              icon={<Users className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Active Users"
              value={kpis.activeUsers.allTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.activeUsers.inPeriod, kpis.activeUsers.previousPeriod, 'logins').label}
              deltaTone={formatComparison(kpis.activeUsers.inPeriod, kpis.activeUsers.previousPeriod).tone}
              sublabel={`${summary?.users.suspended ?? 0} suspended · ${summary?.users.blocked ?? 0} blocked`}
              accentBarClass="from-[#16A34A] to-[#0D9488]"
              iconBgClass="bg-[#16A34A]/10 text-[#16A34A]"
              icon={<CheckCircle2 className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Total Published Videos"
              value={kpis.publishedVideos.allTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.publishedVideos.inPeriod, kpis.publishedVideos.previousPeriod, 'published').label}
              deltaTone={formatComparison(kpis.publishedVideos.inPeriod, kpis.publishedVideos.previousPeriod).tone}
              sublabel={`${dist?.videoStatus.pendingReview ?? 0} pending moderation review`}
              accentBarClass="from-[#8055E8] to-[#356DF3]"
              iconBgClass="bg-[#8055E8]/10 text-[#8055E8]"
              icon={<Video className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Total Video Views"
              value={formatCompactCount(kpis.videoViews.allTimeQualifiedViews)}
              deltaLabel={`${formatCompactCount(kpis.videoViews.cohortViewsInPeriod)} cohort views (prev: ${formatCompactCount(kpis.videoViews.cohortViewsPrevPeriod)})`}
              deltaTone="neutral"
              sublabel={`${formatCompactCount(kpis.videoViews.allTimeImpressions)} cumulative impressions · ${kpis.videoViews.cohortLabel}`}
              accentBarClass="from-[#0E7490] to-[#35C9D0]"
              iconBgClass="bg-[#35C9D0]/15 text-[#0E7490]"
              icon={<Eye className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Total Projects"
              value={kpis.totalProjects.allTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.totalProjects.inPeriod, kpis.totalProjects.previousPeriod, 'new').label}
              deltaTone={formatComparison(kpis.totalProjects.inPeriod, kpis.totalProjects.previousPeriod).tone}
              sublabel={`${dist?.projectStatus.inProgress ?? 0} in progress · ${dist?.projectStatus.completed ?? 0} completed`}
              accentBarClass="from-[#14213D] to-[#356DF3]"
              iconBgClass="bg-[#14213D]/10 text-[#14213D] dark:text-blue-200"
              icon={<Briefcase className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Active Opportunities"
              value={kpis.activeOpportunities.totalAllTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.activeOpportunities.launchedInPeriod, kpis.activeOpportunities.launchedPrevPeriod, 'launched').label}
              deltaTone={formatComparison(kpis.activeOpportunities.launchedInPeriod, kpis.activeOpportunities.launchedPrevPeriod).tone}
              sublabel={`${kpis.activeOpportunities.openProjectsAllTime} open projects · ${kpis.activeOpportunities.activeCampaignsAllTime} live sponsorships`}
              accentBarClass="from-[#35C9D0] to-[#356DF3]"
              iconBgClass="bg-[#35C9D0]/15 text-[#0E7490]"
              icon={<Sparkles className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Active Subscriptions"
              value={kpis.activeSubscriptions.activePaidAllTime.toLocaleString()}
              deltaLabel={formatComparison(kpis.activeSubscriptions.activatedInPeriod, kpis.activeSubscriptions.activatedPrevPeriod, 'paid').label}
              deltaTone={formatComparison(kpis.activeSubscriptions.activatedInPeriod, kpis.activeSubscriptions.activatedPrevPeriod).tone}
              sublabel={`${kpis.activeSubscriptions.trialingAllTime} users currently on 7-day trial`}
              accentBarClass="from-[#16A34A] to-[#35C9D0]"
              iconBgClass="bg-[#16A34A]/10 text-[#16A34A]"
              icon={<CreditCard className="h-5 w-5" />}
            />

            <MetricHeroTile
              label="Net Subscription Revenue"
              value={formatInrFromPaise(kpis.subscriptionRevenue.netRevenueAllTimePaise)}
              deltaLabel={`${formatInrFromPaise(kpis.subscriptionRevenue.netPeriodPaise)} in period (prev: ${formatInrFromPaise(kpis.subscriptionRevenue.netPrevPeriodPaise)})`}
              deltaTone={kpis.subscriptionRevenue.netPeriodPaise > 0 ? 'success' : 'neutral'}
              sublabel={`Gross ${formatInrFromPaise(kpis.subscriptionRevenue.grossPeriodPaise)} · Refunds ${formatInrFromPaise(kpis.subscriptionRevenue.refundedPeriodPaise)} · Excludes ${kpis.subscriptionRevenue.excludedFailedCount} failed & ${kpis.subscriptionRevenue.excludedPendingOrAuthCount} pending/auth txns`}
              accentBarClass="from-[#F59E0B] to-[#16A34A]"
              iconBgClass="bg-[#16A34A]/10 text-[#16A34A]"
              icon={<IndianRupee className="h-5 w-5" />}
            />
          </div>
        )
      )}

      {/* Charts Grid Row 1: User Growth & Video Engagement */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="User Registration Growth"
          subtitle="Verified user onboarding trend over selected date range"
          action={<Badge variant="blue" dot>Registrations</Badge>}
        >
          {loading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <TrendLineChart
              labels={labels}
              series={[
                {
                  key: 'registrations',
                  label: 'New Registrations',
                  color: '#356DF3',
                  values: series.map((p) => p.registrations),
                },
              ]}
              emptyText="No user registrations recorded in this date window."
            />
          )}
        </Card>

        <Card
          title="Video Views & Engagement Trends"
          subtitle="Published video cohort views & likes/comments/shares by publish bucket"
          action={<Badge variant="violet" dot>Engagement</Badge>}
        >
          {loading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <TrendLineChart
              labels={labels}
              series={[
                {
                  key: 'views',
                  label: 'Views (Cohort)',
                  color: '#356DF3',
                  values: series.map((p) => p.videoViewsOnCohort),
                },
                {
                  key: 'engagement',
                  label: 'Likes + Comments + Shares',
                  color: '#8055E8',
                  values: series.map((p) => p.videoEngagementOnCohort),
                },
              ]}
              emptyText="No video views or engagement recorded for videos published in this period."
            />
          )}
        </Card>
      </div>

      {/* Charts Grid Row 2: Video Publishing & Projects/Opportunities */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Video Publishing Activity"
          subtitle="Published approvals vs total video uploads"
          action={<Badge variant="cyan" dot>Content Pipeline</Badge>}
        >
          {loading ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <GroupedBarChart
              labels={labels}
              series={[
                {
                  key: 'published',
                  label: 'Published',
                  color: '#16A34A',
                  values: series.map((p) => p.publishedVideos),
                },
                {
                  key: 'uploaded',
                  label: 'Uploaded',
                  color: '#35C9D0',
                  values: series.map((p) => p.uploadedVideos),
                },
              ]}
              emptyText="No video publishing activity in this period."
            />
          )}
        </Card>

        <Card
          title="Project & Opportunity Activity"
          subtitle="Marketplace projects created vs brand sponsorship campaigns launched"
          action={<Badge variant="navy" dot>Opportunities</Badge>}
        >
          {loading ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <GroupedBarChart
              labels={labels}
              series={[
                {
                  key: 'projects',
                  label: 'Projects',
                  color: '#356DF3',
                  values: series.map((p) => p.projectsCreated),
                },
                {
                  key: 'campaigns',
                  label: 'Sponsorships',
                  color: '#8055E8',
                  values: series.map((p) => p.campaignsLaunched),
                },
              ]}
              emptyText="No project or sponsorship launches in this date window."
            />
          )}
        </Card>
      </div>

      {/* Charts Grid Row 3: Subscription Growth & Verified Net Revenue */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Subscription & Trial Growth"
          subtitle="First-time paid conversions vs new 7-day trials started"
          action={<Badge variant="success" dot>Subscriptions</Badge>}
        >
          {loading ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <GroupedBarChart
              labels={labels}
              series={[
                {
                  key: 'paid',
                  label: 'Paid Activations',
                  color: '#16A34A',
                  values: series.map((p) => p.newSubscriptions),
                },
                {
                  key: 'trials',
                  label: '7-Day Trials',
                  color: '#356DF3',
                  values: series.map((p) => p.newTrials),
                },
              ]}
              emptyText="No subscription or trial starts in this period."
            />
          )}
        </Card>

        <Card
          title="Subscription Revenue Trends (Net of Refunds)"
          subtitle="Captured INR revenue excluding failed, pending, and authorization holds"
          action={<Badge variant="success" dot>Captured INR</Badge>}
        >
          {loading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <TrendLineChart
              labels={labels}
              formatValue={(paise) => formatInrFromPaise(paise)}
              series={[
                {
                  key: 'net',
                  label: 'Net Revenue (₹)',
                  color: '#16A34A',
                  values: series.map((p) => p.netRevenuePaise),
                },
                {
                  key: 'gross',
                  label: 'Gross Captured (₹)',
                  color: '#356DF3',
                  values: series.map((p) => p.grossRevenuePaise),
                },
                {
                  key: 'refunded',
                  label: 'Refunded (₹)',
                  color: '#DC2626',
                  values: series.map((p) => p.refundedPaise),
                },
              ]}
              emptyText="No captured subscription transactions recorded in this date window."
            />
          )}
        </Card>
      </div>

      {/* Charts Grid Row 4: Professional Role Distribution + Status Donuts & Top Categories */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          title="Professional Role Distribution"
          subtitle="Live distribution across registered FIC VYONEX business roles"
          className="lg:col-span-5"
        >
          {loading || !dist ? (
            <Skeleton className="h-56 w-full" />
          ) : dist.roles.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No assigned roles yet"
              description="Role distribution populates as accounts select professional roles."
            />
          ) : (
            <div className="space-y-5">
              <PipelineDonut
                centerLabel="Roles"
                centerValue={dist.roles.reduce((sum, r) => sum + r.count, 0)}
                segments={dist.roles.slice(0, 5).map((r, idx) => ({
                  label: r.label,
                  value: r.count,
                  color: ['#356DF3', '#8055E8', '#35C9D0', '#16A34A', '#F59E0B'][idx % 5],
                }))}
              />
              <div className="border-t border-[#EDF1F8] pt-4 dark:border-slate-800">
                <BarComparisonChart
                  data={dist.roles.map((r) => ({
                    label: r.label,
                    value: r.count,
                    color:
                      r.role === 'SUPER_ADMIN'
                        ? 'linear-gradient(90deg, #8055E8 0%, #356DF3 100%)'
                        : undefined,
                  }))}
                />
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Moderation & Category Breakdown"
          subtitle="Video moderation status, subscription mix & top published categories"
          action={
            <Badge variant="blue" dot>
              Live Aggregates
            </Badge>
          }
          className="lg:col-span-7"
        >
          {loading || !dist ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[#E5EAF3] bg-[#F5F7FC]/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                  <PipelineDonut
                    centerLabel="Videos"
                    centerValue={
                      dist.videoStatus.published +
                      dist.videoStatus.pendingReview +
                      dist.videoStatus.rejected +
                      dist.videoStatus.removed
                    }
                    segments={[
                      { label: 'Published', value: dist.videoStatus.published, color: '#16A34A' },
                      { label: 'Pending Review', value: dist.videoStatus.pendingReview, color: '#F59E0B' },
                      { label: 'Rejected / Removed', value: dist.videoStatus.rejected + dist.videoStatus.removed, color: '#DC2626' },
                    ]}
                  />
                </div>

                <div className="rounded-2xl border border-[#E5EAF3] bg-[#F5F7FC]/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                  <PipelineDonut
                    centerLabel="Subs"
                    centerValue={
                      dist.subscriptionStatus.active +
                      dist.subscriptionStatus.trialing +
                      dist.subscriptionStatus.cancelPending +
                      dist.subscriptionStatus.cancelled +
                      dist.subscriptionStatus.pastDue +
                      dist.subscriptionStatus.expired
                    }
                    segments={[
                      { label: 'Active Paid', value: dist.subscriptionStatus.active, color: '#16A34A' },
                      { label: 'Trialing (7d)', value: dist.subscriptionStatus.trialing, color: '#356DF3' },
                      { label: 'Past Due / Failed', value: dist.subscriptionStatus.pastDue, color: '#F59E0B' },
                      { label: 'Cancelled / Expired', value: dist.subscriptionStatus.cancelled + dist.subscriptionStatus.expired + dist.subscriptionStatus.cancelPending, color: '#64748B' },
                    ]}
                  />
                </div>
              </div>

              {dist.topVideoCategories.length > 0 ? (
                <div className="space-y-2 border-t border-[#EDF1F8] pt-4 dark:border-slate-800">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                    Top Video Categories by Views &amp; Uploads
                  </p>
                  <BarComparisonChart
                    data={dist.topVideoCategories.map((cat) => ({
                      label: cat.category,
                      value: cat.count,
                      hint: `${formatCompactCount(cat.views)} views`,
                      color: 'linear-gradient(90deg, #35C9D0 0%, #356DF3 100%)',
                    }))}
                  />
                </div>
              ) : (
                <EmptyState
                  icon={<BarChart3 className="h-5 w-5" />}
                  title="No published videos yet"
                  description="Approve uploaded videos in the Video Moderation queue to see live category performance."
                />
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Admin Activity */}
      <Card
        title="Recent Administrative Activity"
        subtitle="Immutable security & moderation audit trail"
        action={<Badge variant="navy" dot>Last {recentLogs.length} events</Badge>}
      >
        {loading ? (
          <Skeleton className="h-32 w-full" />
        ) : recentLogs.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No audit events recorded yet"
            description="Administrative logins, user moderations, and role permission updates will appear here."
          />
        ) : (
          <div className="divide-y divide-[#EDF1F8] dark:divide-slate-800">
            {recentLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-3">
                  <Badge variant="blue" dot>
                    {log.action}
                  </Badge>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    {log.actorEmail} · {log.targetType}
                    {log.targetId ? ` (${log.targetId})` : ''}
                  </p>
                </div>
                <span className="text-xs text-[#64748B]">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
