import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdminDashboardSummary } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { AdminCard } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminDashboardScreen: React.FC = () => {
  const { theme } = useTheme();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await adminMobileApi.admin.getDashboard();
      setSummary(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch dashboard');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Operations Dashboard</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          Live metrics from central MongoDB
        </Text>

        {error && <Text style={{ color: theme.danger }}>{error}</Text>}

        {summary && (
          <>
            <View style={styles.grid}>
              {[
                { label: 'Total Users', value: summary.users.total },
                { label: 'Active Users', value: summary.users.active },
                { label: 'Verified', value: summary.users.verified },
                { label: 'Active Sessions', value: summary.security.activeSessions },
              ].map((stat) => (
                <AdminCard key={stat.label} style={styles.statCard}>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                    {stat.label}
                  </Text>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>{stat.value}</Text>
                </AdminCard>
              ))}
            </View>

            <AdminCard style={{ gap: 8 }}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Role Distribution</Text>
              {Object.entries(summary.users.byRole).map(([role, count]) => (
                <View key={role} style={styles.roleRow}>
                  <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {getRoleLabel(role as keyof typeof summary.users.byRole)}
                  </Text>
                  <Text style={{ color: theme.secondary, fontWeight: '700' }}>{count}</Text>
                </View>
              ))}
            </AdminCard>

            <AdminCard style={{ gap: 6 }}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Module Rollout Status
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                {summary.upcomingModules.note}
              </Text>
            </AdminCard>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  heading: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: -8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 6 },
  statLabel: { fontSize: 12, fontWeight: '600' },
  statValue: { fontSize: 26, fontWeight: '800' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  roleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
});
