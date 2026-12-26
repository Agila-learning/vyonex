import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminLeadAnalyticsSummary,
  AdminLeadSummaryItem,
  LEAD_SOURCE_LABELS,
  LeadReportItem,
} from '@vyonex/shared-types';
import { AdminBadge, AdminButton, AdminCard, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminLeadsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [analytics, setAnalytics] = useState<AdminLeadAnalyticsSummary | null>(null);
  const [leads, setLeads] = useState<AdminLeadSummaryItem[]>([]);
  const [reports, setReports] = useState<LeadReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, lRes, rRes] = await Promise.all([
        adminMobileApi.admin.getLeadAnalytics(),
        adminMobileApi.admin.listAdminLeads({ page: 1, limit: 15 }),
        adminMobileApi.admin.listLeadReports('OPEN', 1, 10),
      ]);
      setAnalytics(aRes.data);
      setLeads(lRes.data.items);
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load leads governance');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <Text style={[styles.title, { color: theme.textPrimary }]}>Leads &amp; CRM Oversight</Text>
        <Text style={{ fontSize: 12, color: theme.textSecondary }}>
          Privacy-masked enquiry analytics &amp; spam moderation
        </Text>

        {error && <Text style={{ color: '#DC2626', fontSize: 12 }}>{error}</Text>}

        {loading && !analytics ? (
          <AdminSkeleton height={110} />
        ) : analytics ? (
          <View style={styles.kpiRow}>
            <AdminCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: theme.secondary }]}>{analytics.totalLeads}</Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Total Leads</Text>
            </AdminCard>
            <AdminCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#16A34A' }]}>
                {analytics.overallConversionRatePercent}%
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Converted</Text>
            </AdminCard>
            <AdminCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#D97706' }]}>{analytics.openSpamReports}</Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Spam Reports</Text>
            </AdminCard>
          </View>
        ) : null}

        {reports.length > 0 && (
          <AdminCard style={{ gap: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
              Open Lead Spam Reports ({reports.length})
            </Text>
            {reports.map((rep) => (
              <View key={rep.id} style={[styles.rowBorder, { borderColor: theme.border }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  {rep.leadReference || rep.leadId} — {rep.reason}
                </Text>
                <View style={styles.btnRow}>
                  <AdminButton
                    title="Mark Spam"
                    variant="danger"
                    onPress={async () => {
                      await adminMobileApi.admin.resolveLeadReport(rep.id, {
                        status: 'ACTION_TAKEN',
                        resolutionNotes: 'Confirmed spam via Admin Mobile',
                        markLeadAsSpam: true,
                      });
                      await load();
                    }}
                    style={{ flex: 1 }}
                  />
                  <AdminButton
                    title="Dismiss"
                    variant="outline"
                    onPress={async () => {
                      await adminMobileApi.admin.resolveLeadReport(rep.id, {
                        status: 'DISMISSED',
                        resolutionNotes: 'Dismissed via Admin Mobile',
                      });
                      await load();
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ))}
          </AdminCard>
        )}

        <AdminCard style={{ gap: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
            Recent Enquiries (Masked Contacts)
          </Text>
          {leads.map((item) => (
            <View key={item.id} style={[styles.rowBorder, { borderColor: theme.border }]}>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  {item.customerName} ({item.maskedPhone})
                </Text>
                <AdminBadge label={item.status} tone={item.status === 'CONVERTED' ? 'success' : 'blue'} />
              </View>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                {item.referenceNumber} · {item.businessName} · {LEAD_SOURCE_LABELS[item.source]}
              </Text>
            </View>
          ))}
        </AdminCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { fontSize: 20, fontWeight: '800' },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiCard: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  kpiVal: { fontSize: 18, fontWeight: '800' },
  rowBorder: { paddingTop: 10, borderTopWidth: 1, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
