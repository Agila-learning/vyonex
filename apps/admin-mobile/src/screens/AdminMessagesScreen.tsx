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
  AdminMessagingAnalyticsSummary,
  ContentReportStatus,
  MessageItem,
  MessageReportItem,
} from '@vyonex/shared-types';
import { AdminButton, AdminCard, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminMessagesScreen: React.FC = () => {
  const { theme } = useTheme();
  const [analytics, setAnalytics] = useState<AdminMessagingAnalyticsSummary | null>(null);
  const [reports, setReports] = useState<MessageReportItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inspectedReport, setInspectedReport] = useState<MessageReportItem | null>(null);
  const [contextMsgs, setContextMsgs] = useState<MessageItem[]>([]);
  const [inspectionReason, setInspectionReason] = useState('Mobile safety review');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, rRes] = await Promise.all([
        adminMobileApi.admin.getMessagingAnalytics(),
        adminMobileApi.admin.listMessageReports('OPEN', 1, 20),
      ]);
      setAnalytics(aRes.data);
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load messaging governance data');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInspect = async (report: MessageReportItem) => {
    try {
      const res = await adminMobileApi.admin.inspectReportedConversation(
        report.id,
        inspectionReason.trim() || undefined,
      );
      setInspectedReport(res.data.report);
      setContextMsgs(res.data.contextMessages);
      setNotes(res.data.report.resolutionNotes ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect context');
    }
  };

  const handleResolve = async (status: ContentReportStatus) => {
    if (!inspectedReport) return;
    await adminMobileApi.admin.resolveMessageReport(
      inspectedReport.id,
      status,
      notes.trim() || undefined,
    );
    setInspectedReport(null);
    setContextMsgs([]);
    await load();
  };

  const handleSuspendSender = async () => {
    if (!inspectedReport?.reportedUserId) return;
    await adminMobileApi.admin.setMessagingPrivilege(
      inspectedReport.reportedUserId,
      true,
      notes.trim() || 'Suspended via Admin Mobile',
    );
    await adminMobileApi.admin.resolveMessageReport(
      inspectedReport.id,
      'ACTION_TAKEN',
      notes.trim() || 'Sender messaging suspended via Admin Mobile.',
    );
    setInspectedReport(null);
    setContextMsgs([]);
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          Messaging Governance
        </Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {analytics && (
          <View style={styles.grid}>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: theme.secondary }]}>
                {analytics.totalMessages}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Total Messages ({analytics.messagesLast24h} 24h)
              </Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#D97706' }]}>
                {analytics.openMessageReports}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Open Reports</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#8055E8' }]}>
                {analytics.totalConversations}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Rooms ({analytics.projectGroupConversations} Project · {analytics.leadConversations} CRM)
              </Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#DC2626' }]}>
                {analytics.suspendedMessagingUsers}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Suspended Users</Text>
            </AdminCard>
          </View>
        )}

        {error && (
          <AdminCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 12 }}>{error}</Text>
          </AdminCard>
        )}

        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Open Message Reports ({reports.length})
        </Text>
        <AdminInput
          label="Moderation Audit Reason"
          value={inspectionReason}
          onChangeText={setInspectionReason}
          placeholder="Document moderation reason..."
        />

        {reports.length === 0 && !refreshing && (
          <AdminCard>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              No open message reports awaiting review.
            </Text>
          </AdminCard>
        )}

        {reports.map((r) => (
          <AdminCard key={r.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                {r.reason}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#D97706' }}>
                {r.status}
              </Text>
            </View>
            {r.messageSnippet && (
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                "{r.messageSnippet}"
              </Text>
            )}
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Reporter: {r.reporterEmail ?? r.reporterId}
            </Text>
            <AdminButton
              title="Audit-Logged Context Review"
              onPress={() => void handleInspect(r)}
              style={{ height: 38 }}
            />
          </AdminCard>
        ))}
      </ScrollView>

      <Modal visible={Boolean(inspectedReport)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', maxHeight: '85%', gap: 10 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Privileged Context Inspection (Audit-Logged)
            </Text>
            <ScrollView style={{ maxHeight: 240 }}>
              <View style={{ gap: 6 }}>
                {contextMsgs.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      backgroundColor:
                        m.id === inspectedReport?.messageId
                          ? 'rgba(220, 38, 38, 0.12)'
                          : theme.background,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textPrimary }}>
                      {m.senderName} {m.id === inspectedReport?.messageId ? '[REPORTED]' : ''}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>{m.content}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            <AdminInput
              label="Moderation Notes"
              value={notes}
              onChangeText={setNotes}
              placeholder="Document action taken..."
            />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AdminButton
                title="Dismiss"
                variant="outline"
                onPress={() => void handleResolve('DISMISSED')}
                style={{ flex: 1, height: 38 }}
              />
              <AdminButton
                title="Reviewed"
                onPress={() => void handleResolve('REVIEWED')}
                style={{ flex: 1, height: 38 }}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AdminButton
                title="Close"
                variant="outline"
                onPress={() => setInspectedReport(null)}
                style={{ flex: 1, height: 38 }}
              />
              {inspectedReport?.reportedUserId && (
                <AdminButton
                  title="Suspend Sender"
                  variant="danger"
                  onPress={() => void handleSuspendSender()}
                  style={{ flex: 1, height: 38 }}
                />
              )}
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
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statVal: { fontSize: 22, fontWeight: '800' },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
