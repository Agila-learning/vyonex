import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import {
  AdminAnalyticsRange,
  AdminDashboardSummary,
  AdminVisualAnalyticsResponse,
} from '@vyonex/shared-types';
import { formatCompactCount, formatCurrencyInr, getRoleLabel } from '@vyonex/shared-utils';
import { AdminBadge, AdminCard, AdminSkeleton } from '../components/ui';
import { CompactTrendBars, SegmentedMixBar } from '../components/VisualCharts';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';
import { ADMIN_DASHBOARD_SHORTCUTS } from '../lib/notificationRouting';

const MOBILE_RANGE_CHIPS: Array<{ key: Exclude<AdminAnalyticsRange, 'custom'>; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
];

function formatInrPaise(paise: number): string {
  const inr = paise / 100;
  return paise % 100 === 0 ? formatCurrencyInr(inr) : `₹${inr.toFixed(2)}`;
}

export const AdminDashboardScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<{
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  }>();
  const [range, setRange] = useState<Exclude<AdminAnalyticsRange, 'custom'>>('30d');
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<AdminVisualAnalyticsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [dashRes, analyticsRes] = await Promise.all([
        adminMobileApi.admin.getDashboard(),
        adminMobileApi.admin.getAnalyticsOverview({ range }),
      ]);
      setSummary(dashRes.data);
      setAnalytics(analyticsRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch analytics dashboard');
    } finally {
      setRefreshing(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = analytics?.kpis;
  const series = analytics?.series ?? [];
  const dist = analytics?.distributions;
  const maxRoleCount = summary ? Math.max(1, ...Object.values(summary.users.byRole)) : 1;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        {/* Hero Banner + Shortcuts */}
        <LinearGradient colors={['#14213D', '#234287', '#356DF3']} style={[styles.heroBanner, SHADOWS.md]}>
          <View style={styles.heroTop}>
            <Text style={styles.heroTitle}>FIC VYONEX Analytics</Text>
            <AdminBadge label="Live Telemetry" tone="cyan" />
          </View>
          <Text style={styles.heroSub}>
            Real-time users, video engagement, opportunities, and net captured subscription metrics.
          </Text>

          <View style={styles.shortcutRow}>
            {ADMIN_DASHBOARD_SHORTCUTS.map((sc) => (
              <TouchableOpacity
                key={sc.label}
                onPress={() =>
                  navigation.navigate(sc.tab, sc.screen ? { screen: sc.screen } : undefined)
                }
                style={styles.shortcutPill}
              >
                <Ionicons name={sc.icon} size={15} color="#35C9D0" />
                <Text style={styles.shortcutText}>{sc.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </LinearGradient>

        {/* Date-Range Filter Pills */}
        <View style={styles.rangeRow}>
          {MOBILE_RANGE_CHIPS.map((chip) => {
            const active = range === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                onPress={() => setRange(chip.key)}
                style={[
                  styles.rangePill,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : theme.textPrimary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {error && (
          <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
            <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>{error}</Text>
          </View>
        )}

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={96} />
            <AdminSkeleton height={160} />
            <AdminSkeleton height={140} />
          </View>
        )}

        {kpis && (
          <>
            {/* Responsive 2-column KPI Cards */}
            <View style={styles.grid}>
              {[
                {
                  label: 'Total Users',
                  value: kpis.totalUsers.allTime.toLocaleString(),
                  sub: `+${kpis.totalUsers.inPeriod} in period`,
                  tone: theme.secondary,
                  icon: 'people' as const,
                },
                {
                  label: 'Active Users',
                  value: kpis.activeUsers.allTime.toLocaleString(),
                  sub: `${kpis.activeUsers.inPeriod} logins in period`,
                  tone: theme.success,
                  icon: 'checkmark-circle' as const,
                },
                {
                  label: 'Published Videos',
                  value: kpis.publishedVideos.allTime.toLocaleString(),
                  sub: `+${kpis.publishedVideos.inPeriod} published`,
                  tone: theme.accent,
                  icon: 'videocam' as const,
                },
                {
                  label: 'Video Views',
                  value: formatCompactCount(kpis.videoViews.allTimeQualifiedViews),
                  sub: `${formatCompactCount(kpis.videoViews.cohortViewsInPeriod)} cohort views`,
                  tone: '#0E7490',
                  icon: 'eye' as const,
                },
                {
                  label: 'Total Projects',
                  value: kpis.totalProjects.allTime.toLocaleString(),
                  sub: `+${kpis.totalProjects.inPeriod} created`,
                  tone: theme.primary,
                  icon: 'briefcase' as const,
                },
                {
                  label: 'Opportunities',
                  value: kpis.activeOpportunities.totalAllTime.toLocaleString(),
                  sub: `${kpis.activeOpportunities.openProjectsAllTime} proj · ${kpis.activeOpportunities.activeCampaignsAllTime} camp`,
                  tone: '#0E7490',
                  icon: 'sparkles' as const,
                },
                {
                  label: 'Paid Subs',
                  value: kpis.activeSubscriptions.activePaidAllTime.toLocaleString(),
                  sub: `${kpis.activeSubscriptions.trialingAllTime} trialing`,
                  tone: theme.success,
                  icon: 'card' as const,
                },
                {
                  label: 'Net Revenue',
                  value: formatInrPaise(kpis.subscriptionRevenue.netRevenueAllTimePaise),
                  sub: `${formatInrPaise(kpis.subscriptionRevenue.netPeriodPaise)} in period`,
                  tone: '#15803D',
                  icon: 'cash' as const,
                },
              ].map((stat) => (
                <AdminCard key={stat.label} style={styles.statCard}>
                  <View style={styles.statHeader}>
                    <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                      {stat.label}
                    </Text>
                    <Ionicons name={stat.icon} size={16} color={stat.tone} />
                  </View>
                  <Text style={[styles.statValue, { color: stat.tone }]}>{stat.value}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '600' }}>
                    {stat.sub}
                  </Text>
                </AdminCard>
              ))}
            </View>

            {/* User Registrations Trend */}
            <AdminCard style={{ gap: 10 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  User Registration Growth
                </Text>
                <AdminBadge label={range.toUpperCase()} tone="blue" />
              </View>
              <CompactTrendBars
                points={series.map((p) => ({ label: p.label, value: p.registrations }))}
                primaryLabel="Registrations"
                primaryColor="#356DF3"
                emptyText="No user registrations recorded in this period."
              />
            </AdminCard>

            {/* Video Publishing & Views Trend */}
            <AdminCard style={{ gap: 10 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Videos &amp; Opportunities
                </Text>
                <AdminBadge label="Cohort" tone="cyan" />
              </View>
              <CompactTrendBars
                points={series.map((p) => ({
                  label: p.label,
                  value: p.publishedVideos,
                  secondaryValue: p.projectsCreated + p.campaignsLaunched,
                }))}
                primaryLabel="Published Videos"
                secondaryLabel="Opportunities"
                primaryColor="#8055E8"
                secondaryColor="#35C9D0"
                emptyText="No video or opportunity launches recorded in this period."
              />
            </AdminCard>

            {/* Captured Net Revenue Trend */}
            <AdminCard style={{ gap: 10 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Net Subscription Revenue (₹)
                </Text>
                <AdminBadge label="Captured" tone="success" />
              </View>
              <CompactTrendBars
                points={series.map((p) => ({
                  label: p.label,
                  value: Math.round(p.netRevenuePaise / 100),
                }))}
                primaryLabel="Net INR"
                primaryColor="#16A34A"
                formatValue={(v) => formatCurrencyInr(v)}
                emptyText="No captured subscription payments recorded in this period."
              />
              <Text style={{ color: theme.textMuted, fontSize: 10, lineHeight: 15 }}>
                Excludes {kpis.subscriptionRevenue.excludedFailedCount} failed &amp;{' '}
                {kpis.subscriptionRevenue.excludedPendingOrAuthCount} pending/authorization
                transactions. Gross in period: {formatInrPaise(kpis.subscriptionRevenue.grossPeriodPaise)} ·
                Refunds: {formatInrPaise(kpis.subscriptionRevenue.refundedPeriodPaise)}.
              </Text>
            </AdminCard>

            {/* Video & Subscription Status Segmented Bars */}
            {dist && (
              <AdminCard style={{ gap: 12 }}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Content &amp; Subscription Mix
                </Text>
                <SegmentedMixBar
                  segments={[
                    { label: 'Published', value: dist.videoStatus.published, color: '#16A34A' },
                    { label: 'Pending Review', value: dist.videoStatus.pendingReview, color: '#F59E0B' },
                    { label: 'Rejected/Removed', value: dist.videoStatus.rejected + dist.videoStatus.removed, color: '#DC2626' },
                  ]}
                  emptyText="No uploaded videos recorded yet."
                />
                <SegmentedMixBar
                  segments={[
                    { label: 'Active Paid', value: dist.subscriptionStatus.active, color: '#16A34A' },
                    { label: 'Trialing', value: dist.subscriptionStatus.trialing, color: '#356DF3' },
                    { label: 'Cancelled/Expired', value: dist.subscriptionStatus.cancelled + dist.subscriptionStatus.expired + dist.subscriptionStatus.cancelPending, color: '#64748B' },
                  ]}
                  emptyText="No subscriptions created yet."
                />
              </AdminCard>
            )}
          </>
        )}

        {summary && (
          <AdminCard style={{ gap: 10 }}>
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Role Distribution
              </Text>
              <AdminBadge label={`${summary.users.total} accounts`} tone="navy" />
            </View>
            {Object.entries(summary.users.byRole).map(([role, count]) => {
              const widthPct = Math.max(4, Math.round((count / maxRoleCount) * 100));
              return (
                <View key={role} style={{ gap: 4 }}>
                  <View style={styles.roleRow}>
                    <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {getRoleLabel(role as keyof typeof summary.users.byRole)}
                    </Text>
                    <Text style={{ color: theme.secondary, fontWeight: '700', fontSize: 12 }}>
                      {count}
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: theme.shimmerBase }]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${widthPct}%`, backgroundColor: theme.secondary },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </AdminCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 28 },
  heroBanner: { borderRadius: RADII.xl, padding: 18, gap: 10 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  heroSub: { color: '#CBD5E1', fontSize: 12, lineHeight: 18 },
  shortcutRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  shortcutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  shortcutText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  rangeRow: { flexDirection: 'row', gap: 8 },
  rangePill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  errorBox: { borderRadius: RADII.md, borderWidth: 1, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statLabel: { fontSize: 11, fontWeight: '600' },
  statValue: { fontSize: 22, fontWeight: '800' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  roleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  barTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
});
