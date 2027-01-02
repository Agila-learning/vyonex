import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserAnalyticsOverviewResponse } from '@vyonex/shared-types';
import { formatCompactCount } from '@vyonex/shared-utils';
import {
  AnimatedColumnChart,
  AnimatedHorizontalBreakdown,
  AnimatedKpiTile,
} from '../components/charts/AnimatedCharts';
import {
  VBadge,
  VButton,
  VCard,
  VHeader,
  VSegmentedControl,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

const PALETTES: Array<[string, string]> = [
  ['#356DF3', '#8055E8'],
  ['#10B981', '#06B6D4'],
  ['#F59E0B', '#EF4444'],
  ['#EC4899', '#8B5CF6'],
  ['#0EA5E9', '#2563EB'],
];

export const UserAnalyticsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [periodDays, setPeriodDays] = useState<'7' | '14' | '30'>('14');
  const [data, setData] = useState<UserAnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.userAnalytics.getMyOverview(Number(periodDays));
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load creator analytics');
    } finally {
      setLoading(false);
    }
  }, [periodDays]);

  useEffect(() => {
    void load();
  }, [load]);

  const dailyBars = (data?.dailyTrend ?? []).slice(-7).map((pt) => ({
    label: pt.date.slice(5),
    value: pt.views,
    secondaryValue: pt.impressions,
  }));

  const engagementBars = (data?.dailyTrend ?? []).slice(-7).map((pt) => ({
    label: pt.date.slice(5),
    value: pt.likes,
    secondaryValue: pt.comments,
  }));

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Performance Analytics"
          subtitle="Live views, stories, engagement, leads & rewards"
          onBack={onBack}
        />

        <VSegmentedControl
          options={[
            { key: '7', label: '7 Days' },
            { key: '14', label: '14 Days' },
            { key: '30', label: '30 Days' },
          ]}
          selectedKey={periodDays}
          onSelect={(val) => setPeriodDays(val as '7' | '14' | '30')}
        />

        {error && (
          <VCard style={{ gap: 8 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
            <VButton title="Retry" variant="outline" onPress={() => void load()} />
          </VCard>
        )}

        {loading && !data ? (
          <ActivityIndicator color={theme.secondary} style={{ paddingVertical: 32 }} />
        ) : data ? (
          <>
            {/* KPI Grid (Cumulative All-Time Totals) */}
            <View style={styles.kpiGrid}>
              <AnimatedKpiTile
                label="Qualified Views (Total)"
                value={formatCompactCount(data.totals.qualifiedViews)}
                caption={`${formatCompactCount(data.totals.impressions)} all-time impressions`}
                colors={['#356DF3', '#8055E8']}
              />
              <AnimatedKpiTile
                label="Engagement Rate (Total)"
                value={`${data.totals.engagementRatePercent}%`}
                caption={`${formatCompactCount(data.totals.likes)} likes · ${formatCompactCount(data.totals.comments)} comments`}
                colors={['#EC4899', '#8B5CF6']}
              />
              <AnimatedKpiTile
                label="Story Reach (Total)"
                value={formatCompactCount(data.totals.storyViews)}
                caption={`${data.totals.totalStories} stories · ${data.totals.storyLikes} likes`}
                colors={['#F59E0B', '#EF4444']}
              />
              <AnimatedKpiTile
                label="Business Pipeline"
                value={formatCompactCount(data.totals.leadsReceived + data.totals.projectsPublished)}
                caption={`${data.totals.leadsReceived} leads · ${data.totals.projectsPublished} projects`}
                colors={['#10B981', '#06B6D4']}
              />
            </View>

            {/* Primary Trend Chart */}
            <AnimatedColumnChart
              title="Daily Views vs Impressions (UTC)"
              subtitle={`Last 7 UTC days · Avg watch ${data.totals.avgWatchDurationSeconds}s across ${data.totals.publishedVideos} videos`}
              data={dailyBars}
              primaryLabel="Views"
              secondaryLabel="Impressions"
              primaryColors={['#356DF3', '#8055E8']}
              secondaryColors={['#06B6D4', '#38BDF8']}
            />

            {/* Engagement Chart */}
            <AnimatedColumnChart
              title="Daily Likes & Comments (UTC)"
              subtitle={`All-time: ${formatCompactCount(data.totals.shares)} shares · ${formatCompactCount(data.totals.saves)} saves`}
              data={engagementBars}
              primaryLabel="Likes"
              secondaryLabel="Comments"
              primaryColors={['#F43F5E', '#EC4899']}
              secondaryColors={['#F59E0B', '#FB923C']}
            />

            {/* Category Breakdown */}
            <AnimatedHorizontalBreakdown
              title="Category Performance"
              items={data.categoryBreakdown.slice(0, 5).map((c, idx) => ({
                label: c.category,
                value: Math.max(c.viewsCount, c.videoCount),
                meta: `${formatCompactCount(c.viewsCount)} views (${c.videoCount})`,
                colors: PALETTES[idx % PALETTES.length],
              }))}
            />

            {/* Language Breakdown */}
            <AnimatedHorizontalBreakdown
              title="Audience by Video Language"
              items={data.languageBreakdown.slice(0, 5).map((l, idx) => ({
                label: l.language.toUpperCase(),
                value: Math.max(l.viewsCount, l.videoCount),
                meta: `${formatCompactCount(l.viewsCount)} views · ${l.videoCount} videos`,
                colors: PALETTES[(idx + 2) % PALETTES.length],
              }))}
            />

            {/* Top Performing Videos */}
            <VCard style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Top Performing Videos
              </Text>
              {data.topVideos.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  Upload your first video to see ranked video insights.
                </Text>
              ) : (
                data.topVideos.map((v, idx) => (
                  <View
                    key={v.id}
                    style={[styles.videoRow, { borderColor: theme.divider }]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }} numberOfLines={1}>
                        #{idx + 1} · {v.title}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {v.category} · {v.originalLanguage.toUpperCase()} · {v.completionRate}% completion
                      </Text>
                    </View>
                    <VBadge label={`${formatCompactCount(v.viewsCount)} views`} tone="cyan" />
                  </View>
                ))
              )}
            </VCard>

            {/* Rewards & Followers Footnote */}
            <VCard style={{ gap: 6 }}>
              <View style={styles.footerRow}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Followers</Text>
                <Text style={{ color: theme.textPrimary, fontWeight: '800', fontSize: 13 }}>
                  {formatCompactCount(data.totals.followersCount)}
                </Text>
              </View>
              <View style={styles.footerRow}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Completed Sponsorships</Text>
                <Text style={{ color: theme.textPrimary, fontWeight: '800', fontSize: 13 }}>
                  {data.totals.sponsorshipsCompleted}
                </Text>
              </View>
              <View style={styles.footerRow}>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Reward Points (Available / Lifetime)</Text>
                <Text style={{ color: theme.secondary, fontWeight: '800', fontSize: 13 }}>
                  {data.totals.rewardPointsAvailable} / {data.totals.rewardPointsLifetime} pts
                </Text>
              </View>
            </VCard>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
