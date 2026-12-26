import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { AdminDashboardSummary } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { AdminBadge, AdminCard, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminDashboardScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<{ navigate: (screen: string) => void }>();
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

  const maxRoleCount = summary ? Math.max(1, ...Object.values(summary.users.byRole)) : 1;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <LinearGradient colors={['#14213D', '#234287', '#356DF3']} style={[styles.heroBanner, SHADOWS.md]}>
          <View style={styles.heroTop}>
            <Text style={styles.heroTitle}>Operations Centre</Text>
            <AdminBadge label="Live MongoDB" tone="cyan" />
          </View>
          <Text style={styles.heroSub}>
            Real-time user governance, security sessions, and platform moderation shortcuts.
          </Text>

          <View style={styles.shortcutRow}>
            {[
              { label: 'Approvals', icon: 'videocam-outline' as const, tab: 'Approvals' },
              { label: 'Users', icon: 'people-outline' as const, tab: 'Users' },
              { label: 'Sponsors', icon: 'megaphone-outline' as const, tab: 'Sponsors' },
              { label: 'Subs', icon: 'card-outline' as const, tab: 'Subs' },
            ].map((sc) => (
              <TouchableOpacity
                key={sc.tab}
                onPress={() => navigation.navigate(sc.tab)}
                style={styles.shortcutPill}
              >
                <Ionicons name={sc.icon} size={15} color="#35C9D0" />
                <Text style={styles.shortcutText}>{sc.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </LinearGradient>

        {error && (
          <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
            <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>{error}</Text>
          </View>
        )}

        {refreshing && !summary && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={96} />
            <AdminSkeleton height={160} />
          </View>
        )}

        {summary && (
          <>
            <View style={styles.grid}>
              {[
                { label: 'Total Users', value: summary.users.total, tone: theme.secondary, icon: 'people' as const },
                { label: 'Active Users', value: summary.users.active, tone: theme.success, icon: 'checkmark-circle' as const },
                { label: 'Verified', value: summary.users.verified, tone: theme.accent, icon: 'shield-checkmark' as const },
                { label: 'Sessions', value: summary.security.activeSessions, tone: '#0E7490', icon: 'pulse' as const },
              ].map((stat) => (
                <AdminCard key={stat.label} style={styles.statCard}>
                  <View style={styles.statHeader}>
                    <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                      {stat.label}
                    </Text>
                    <Ionicons name={stat.icon} size={16} color={stat.tone} />
                  </View>
                  <Text style={[styles.statValue, { color: stat.tone }]}>{stat.value}</Text>
                </AdminCard>
              ))}
            </View>

            <AdminCard style={{ gap: 10 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Role Distribution</Text>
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

            <AdminCard style={{ gap: 6 }}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Platform Governance Status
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
  errorBox: { borderRadius: RADII.md, borderWidth: 1, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statLabel: { fontSize: 12, fontWeight: '600' },
  statValue: { fontSize: 26, fontWeight: '800' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  roleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  barTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
});
