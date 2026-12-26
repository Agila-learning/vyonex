import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminProjectAnalyticsSummary,
  ProjectCommissionConfigItem,
  ProjectItem,
  ProjectPaymentRefundItem,
  ProjectReportItem,
} from '@vyonex/shared-types';
import { formatPaiseInr } from '@vyonex/shared-utils';
import { AdminBadge, AdminButton, AdminCard, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminProjectsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [reports, setReports] = useState<ProjectReportItem[]>([]);
  const [analytics, setAnalytics] = useState<AdminProjectAnalyticsSummary | null>(null);
  const [commissionConfig, setCommissionConfig] = useState<ProjectCommissionConfigItem | null>(null);
  const [pendingRefunds, setPendingRefunds] = useState<ProjectPaymentRefundItem[]>([]);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = useState<ProjectItem | null>(null);
  const [removeReason, setRemoveReason] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, pRes, rRes, cRes, rfRes] = await Promise.all([
        adminMobileApi.admin.getProjectAnalytics(),
        adminMobileApi.admin.listProjects({
          page: 1,
          limit: 20,
          search: search.trim() || undefined,
        }),
        adminMobileApi.admin.listProjectReports('OPEN', 1, 20),
        adminMobileApi.admin.getProjectCommissionConfig().catch(() => null),
        adminMobileApi.admin.listAdminProjectRefunds({ page: 1, limit: 10 }).catch(() => null),
      ]);
      setAnalytics(aRes.data);
      setProjects(pRes.data.items);
      setReports(rRes.data.items);
      if (cRes) setCommissionConfig(cRes.data);
      if (rfRes) setPendingRefunds(rfRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project monitoring data');
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirmRemove = async () => {
    if (!removeTarget || removeReason.trim().length < 5) {
      setError('Enter a removal reason (min 5 chars)');
      return;
    }
    await adminMobileApi.admin.removeProject(removeTarget.id, removeReason.trim());
    setRemoveTarget(null);
    setRemoveReason('');
    await load();
  };

  const handleSuspendOwner = async (ownerId: string) => {
    await adminMobileApi.admin.setProjectPublishingPrivilege(
      ownerId,
      true,
      'Suspended via Admin Mobile',
    );
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Project Monitoring</Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {analytics && (
          <View style={styles.grid}>
            <AdminCard style={styles.statCard}>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Total Projects</Text>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {analytics.totalProjects}
              </Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Applications</Text>
              <Text style={[styles.statVal, { color: theme.secondary }]}>
                {analytics.totalApplications}
              </Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Collaborators</Text>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {analytics.totalCollaborators}
              </Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>Open Reports</Text>
              <Text style={[styles.statVal, { color: theme.warning }]}>
                {analytics.openReports}
              </Text>
            </AdminCard>
          </View>
        )}

        <AdminInput
          placeholder="Search projects..."
          value={search}
          onChangeText={setSearch}
        />

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

        {reports.length > 0 && (
          <AdminCard style={{ gap: 8 }}>
            <Text style={[styles.cardTitle, { color: theme.warning }]}>
              Open Project Reports ({reports.length})
            </Text>
            {reports.map((r) => (
              <View key={r.id} style={{ gap: 4 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  {r.projectTitle ?? r.projectId}: {r.reason}
                </Text>
                <AdminButton
                  title="Mark Action Taken"
                  variant="outline"
                  onPress={async () => {
                    await adminMobileApi.admin.resolveProjectReport(r.id, 'ACTION_TAKEN');
                    await load();
                  }}
                  style={{ height: 36 }}
                />
              </View>
            ))}
          </AdminCard>
        )}

        {commissionConfig && (
          <AdminCard style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Commission Policy (v{commissionConfig.policyVersion})
              </Text>
              <AdminBadge
                label={`${commissionConfig.defaultRatePercent}% · ${commissionConfig.enabled ? 'ACTIVE' : 'PAUSED'}`}
                tone={commissionConfig.enabled ? 'success' : 'warning'}
              />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Applies only to verified project milestone payments ({commissionConfig.defaultRateBps} bps).
            </Text>
          </AdminCard>
        )}

        {pendingRefunds.filter((r) => ['REQUESTED', 'FAILED'].includes(r.status)).length > 0 && (
          <AdminCard style={{ gap: 8 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Pending Milestone Refunds
            </Text>
            {pendingRefunds
              .filter((r) => ['REQUESTED', 'FAILED'].includes(r.status))
              .slice(0, 5)
              .map((rf) => (
                <View key={rf.id} style={{ gap: 4, borderTopWidth: 1, borderColor: theme.border, paddingTop: 6 }}>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {rf.projectTitle || rf.projectId} · {formatPaiseInr(rf.refundAmountPaise)}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>{rf.reason}</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <AdminButton
                      title="Approve Refund"
                      onPress={async () => {
                        await adminMobileApi.admin.reviewProjectRefund(rf.id, {
                          action: 'APPROVE',
                          adminNotes: 'Approved via Admin Mobile',
                        });
                        await load();
                      }}
                      style={{ flex: 1, height: 34 }}
                    />
                    <AdminButton
                      title="Reject"
                      variant="outline"
                      onPress={async () => {
                        await adminMobileApi.admin.reviewProjectRefund(rf.id, {
                          action: 'REJECT',
                          adminNotes: 'Rejected via Admin Mobile',
                        });
                        await load();
                      }}
                      style={{ flex: 1, height: 34 }}
                    />
                  </View>
                </View>
              ))}
          </AdminCard>
        )}

        {projects.map((p) => (
          <AdminCard key={p.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                {p.title}
              </Text>
              <Text style={{ color: theme.secondary, fontSize: 11, fontWeight: '700' }}>
                {p.status}
              </Text>
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Owner: {p.owner.fullName} · {p.category} · {p.applicantsCount} proposals
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AdminButton
                title="Suspend Owner"
                variant="outline"
                onPress={() => void handleSuspendOwner(p.ownerId)}
                style={{ flex: 1, height: 38 }}
              />
              {p.status !== 'REMOVED' && (
                <AdminButton
                  title="Remove"
                  variant="danger"
                  onPress={() => {
                    setRemoveTarget(p);
                    setRemoveReason('');
                  }}
                  style={{ flex: 1, height: 38 }}
                />
              )}
            </View>
          </AdminCard>
        ))}
      </ScrollView>

      <Modal visible={Boolean(removeTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', gap: 12 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Remove Project: {removeTarget?.title}
            </Text>
            <AdminInput
              label="Removal Reason"
              value={removeReason}
              onChangeText={setRemoveReason}
              placeholder="Explain fraud or policy violation..."
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AdminButton
                title="Cancel"
                variant="outline"
                onPress={() => setRemoveTarget(null)}
                style={{ flex: 1 }}
              />
              <AdminButton
                title="Confirm Remove"
                variant="danger"
                onPress={() => void handleConfirmRemove()}
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statVal: { fontSize: 22, fontWeight: '800' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
