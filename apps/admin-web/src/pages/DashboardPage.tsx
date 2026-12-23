import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AdminAuditLogEntry,
  AdminDashboardSummary,
  PlatformVideoAnalyticsSummary,
} from '@vyonex/shared-types';
import { formatCompactCount, getRoleLabel } from '@vyonex/shared-utils';
import { Badge, Button, Card, EmptyState } from '../components/ui';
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
        adminApi.admin.listAuditLogs(1, 5),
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

  const statCards = summary
    ? [
        {
          label: 'Total Users',
          value: summary.users.total,
          icon: Users,
          tone: 'text-[#356DF3] bg-[#356DF3]/10',
        },
        {
          label: 'Active Users',
          value: summary.users.active,
          icon: CheckCircle2,
          tone: 'text-emerald-600 bg-emerald-500/10',
        },
        {
          label: 'New (7 Days)',
          value: summary.users.newLast7Days,
          icon: UserPlus,
          tone: 'text-[#8055E8] bg-[#8055E8]/10',
        },
        {
          label: 'Active Sessions',
          value: summary.security.activeSessions,
          icon: Activity,
          tone: 'text-[#0E7490] bg-[#35C9D0]/15',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">
            Executive Overview
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live database metrics from MongoDB. Upcoming module charts remain explicit placeholders.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadDashboard}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh Metrics
        </Button>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Live Metrics */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n}>
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        summary && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.label}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {item.label}
                      </p>
                      <p className="mt-2 text-3xl font-bold text-[#172033] dark:text-slate-100">
                        {item.value}
                      </p>
                    </div>
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl ${item.tone}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Role Distribution (Live) */}
        <Card
          title="Users by Account Role"
          subtitle="Live aggregation across multi-role accounts"
          className="lg:col-span-1"
        >
          {loading || !summary ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="space-y-3">
              {Object.entries(summary.users.byRole).map(([roleKey, count]) => (
                <div key={roleKey} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {getRoleLabel(roleKey as keyof typeof summary.users.byRole)}
                  </span>
                  <Badge variant={roleKey === 'SUPER_ADMIN' ? 'violet' : 'blue'}>{count}</Badge>
                </div>
              ))}
              <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Verified: {summary.users.verified} · Suspended: {summary.users.suspended} · Blocked:{' '}
                {summary.users.blocked}
              </div>
            </div>
          )}
        </Card>

        {/* Video Performance Summary (Live Phase 2 Data) */}
        <Card
          title="Video Ecosystem Performance"
          subtitle="Live aggregation from videos & videoAnalytics"
          action={<Badge variant="blue">Phase 2 Live</Badge>}
          className="lg:col-span-2"
        >
          {loading || !videoOverview ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <p className="text-[11px] text-slate-500">Pending Review</p>
                  <p className="mt-1 text-xl font-bold text-amber-600">
                    {videoOverview.pendingReviewCount}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <p className="text-[11px] text-slate-500">Published</p>
                  <p className="mt-1 text-xl font-bold text-emerald-600">
                    {videoOverview.publishedCount}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <p className="text-[11px] text-slate-500">Qualified Views</p>
                  <p className="mt-1 text-xl font-bold text-[#356DF3]">
                    {formatCompactCount(videoOverview.totalQualifiedViews)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <p className="text-[11px] text-slate-500">Completion Rate</p>
                  <p className="mt-1 text-xl font-bold text-[#8055E8]">
                    {videoOverview.avgCompletionRate}%
                  </p>
                </div>
              </div>
              {videoOverview.topCategories.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Top Video Categories</p>
                  <div className="flex flex-wrap gap-2">
                    {videoOverview.topCategories.map((cat) => (
                      <Badge key={cat.category} variant="navy">
                        {cat.category}: {cat.count} ({formatCompactCount(cat.views)} views)
                      </Badge>
                    ))}
                  </div>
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

      {/* Recent Admin Activity (Live Audit Logs) */}
      <Card
        title="Recent Administrative Activity"
        subtitle="Live audit trail from adminAuditLogs collection"
        action={<Badge variant="navy">24h events: {summary?.security.recentAuditEvents24h ?? 0}</Badge>}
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
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium text-[#172033] dark:text-slate-100">
                    {log.action}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Actor: {log.actorEmail} · Target: {log.targetType}
                    {log.targetId ? ` (${log.targetId})` : ''}
                  </p>
                </div>
                <span className="text-xs text-slate-400">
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
