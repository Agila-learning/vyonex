import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import {
  AdminAuditLogEntry,
  AdminDashboardSummary,
  PlatformVideoAnalyticsSummary,
} from '@vyonex/shared-types';
import { formatCompactCount, getRoleLabel } from '@vyonex/shared-utils';
import {
  Badge,
  BarComparisonChart,
  Button,
  Card,
  EmptyState,
  MetricHeroTile,
  PipelineDonut,
} from '../components/ui';
import { Skeleton } from '../components/ui/EmptyState';
import { adminApi } from '../lib/api';

export const DashboardPage: React.FC = () => {
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [videoOverview, setVideoOverview] = useState<PlatformVideoAnalyticsSummary | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, videoRes, logsRes] = await Promise.all([
        adminApi.admin.getDashboard(),
        adminApi.admin.getVideoAnalyticsOverview(),
        adminApi.admin.listAuditLogs(1, 6),
      ]);
      setSummary(dashRes.data);
      setVideoOverview(videoRes.data);
      setRecentLogs(logsRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  return (
    <div className="space-y-6">
      {/* Executive Welcome Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#14213D] via-[#1E3A8A] to-[#356DF3] p-6 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#35C9D0]/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-20 h-44 w-44 rounded-full bg-[#8055E8]/25 blur-2xl" />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Badge variant="cyan" dot>
                Live MongoDB Telemetry
              </Badge>
              {summary && (
                <span className="text-xs font-medium text-blue-100">
                  {summary.security.recentAuditEvents24h} audit events (24h)
                </span>
              )}
            </div>
            <h2 className="font-heading text-2xl font-bold tracking-tight">
              Executive Operations Overview
            </h2>
            <p className="max-w-2xl text-sm text-blue-100/90">
              Monitor network growth, multi-role activity, content moderation pipelines, and real
              platform engagement metrics across VYONEX.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadDashboard}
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
              to="/settings"
              className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 transition-colors hover:bg-white/15"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#35C9D0]">
                  Governance Status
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

      {error && (
        <div className="rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#DC2626] dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Executive KPI Row */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n}>
              <Skeleton className="h-20 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        summary && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricHeroTile
              label="Total Users"
              value={summary.users.total.toLocaleString()}
              sublabel={`${summary.users.verified} verified profiles`}
              accentBarClass="from-[#356DF3] to-[#35C9D0]"
              iconBgClass="bg-[#356DF3]/10 text-[#356DF3]"
              icon={<Users className="h-5 w-5" />}
            />
            <MetricHeroTile
              label="Active Accounts"
              value={summary.users.active.toLocaleString()}
              sublabel={`${summary.users.suspended} suspended · ${summary.users.blocked} blocked`}
              accentBarClass="from-[#16A34A] to-[#0D9488]"
              iconBgClass="bg-[#16A34A]/10 text-[#16A34A]"
              icon={<CheckCircle2 className="h-5 w-5" />}
            />
            <MetricHeroTile
              label="New (Last 7 Days)"
              value={summary.users.newLast7Days.toLocaleString()}
              sublabel="Verified onboarding flow"
              accentBarClass="from-[#8055E8] to-[#356DF3]"
              iconBgClass="bg-[#8055E8]/10 text-[#8055E8]"
              icon={<UserPlus className="h-5 w-5" />}
            />
            <MetricHeroTile
              label="Active Sessions"
              value={summary.security.activeSessions.toLocaleString()}
              sublabel={`${summary.security.recentAuditEvents24h} admin audit logs (24h)`}
              accentBarClass="from-[#14213D] to-[#35C9D0]"
              iconBgClass="bg-[#35C9D0]/15 text-[#0E7490]"
              icon={<Activity className="h-5 w-5" />}
            />
          </div>
        )
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Role Distribution Chart */}
        <Card
          title="Multi-Role Network Mix"
          subtitle="Live aggregation across assigned business roles"
          className="lg:col-span-5"
        >
          {loading || !summary ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <BarComparisonChart
              data={Object.entries(summary.users.byRole).map(([roleKey, count]) => ({
                label: getRoleLabel(roleKey as keyof typeof summary.users.byRole),
                value: count,
                color:
                  roleKey === 'SUPER_ADMIN'
                    ? 'linear-gradient(90deg, #8055E8 0%, #356DF3 100%)'
                    : undefined,
              }))}
            />
          )}
        </Card>

        {/* Video Ecosystem Funnel & Category Chart */}
        <Card
          title="Video Moderation & Engagement"
          subtitle="Live funnel & top business categories"
          action={
            <Badge variant="blue" dot>
              Videos Live
            </Badge>
          }
          className="lg:col-span-7"
        >
          {loading || !videoOverview ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[#E5EAF3] bg-[#F5F7FC]/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                  <PipelineDonut
                    centerLabel="Videos"
                    centerValue={videoOverview.publishedCount + videoOverview.pendingReviewCount}
                    segments={[
                      {
                        label: 'Published',
                        value: videoOverview.publishedCount,
                        color: '#16A34A',
                      },
                      {
                        label: 'Pending Review',
                        value: videoOverview.pendingReviewCount,
                        color: '#F59E0B',
                      },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[#E5EAF3] bg-[#EEF4FF]/60 p-3.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#356DF3]">
                      <Video className="h-3.5 w-3.5" />
                      Qualified Views
                    </div>
                    <p className="mt-2 font-heading text-2xl font-bold text-[#172033] dark:text-white">
                      {formatCompactCount(videoOverview.totalQualifiedViews)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E5EAF3] bg-[#F4F0FF]/70 p-3.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#8055E8]">
                      <BarChart3 className="h-3.5 w-3.5" />
                      Completion Rate
                    </div>
                    <p className="mt-2 font-heading text-2xl font-bold text-[#172033] dark:text-white">
                      {videoOverview.avgCompletionRate}%
                    </p>
                  </div>
                </div>
              </div>

              {videoOverview.topCategories.length > 0 ? (
                <div className="space-y-2 border-t border-[#EDF1F8] pt-4 dark:border-slate-800">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                    Top Video Categories by Uploads
                  </p>
                  <BarComparisonChart
                    data={videoOverview.topCategories.map((cat) => ({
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
