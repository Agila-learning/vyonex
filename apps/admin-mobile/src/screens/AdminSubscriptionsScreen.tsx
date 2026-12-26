import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminSubscriptionAnalyticsSummary,
  SubscriptionPaymentItem,
  SubscriptionPlatformConfigItem,
  SubscriptionRefundItem,
  SubscriptionStatus,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { AdminButton, AdminCard, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

function formatInrFromPaise(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
}

type SubscriberRow = UserSubscriptionItem & { userEmail?: string; userName?: string };

export const AdminSubscriptionsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [analytics, setAnalytics] = useState<AdminSubscriptionAnalyticsSummary | null>(null);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [failedPayments, setFailedPayments] = useState<SubscriptionPaymentItem[]>([]);
  const [refunds, setRefunds] = useState<SubscriptionRefundItem[]>([]);
  const [config, setConfig] = useState<SubscriptionPlatformConfigItem | null>(null);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [subTarget, setSubTarget] = useState<SubscriberRow | null>(null);
  const [statusReason, setStatusReason] = useState('');

  const [refundTarget, setRefundTarget] = useState<SubscriptionRefundItem | null>(null);
  const [refundNotes, setRefundNotes] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, sRes, pRes, rRes, cRes] = await Promise.all([
        adminMobileApi.admin.getSubscriptionAnalytics(),
        adminMobileApi.admin.listAdminSubscriptions({
          page: 1,
          limit: 20,
          search: search.trim() || undefined,
        }),
        adminMobileApi.admin.listAdminSubscriptionPayments(1, 30),
        adminMobileApi.admin.listAdminSubscriptionRefunds(1, 20),
        adminMobileApi.admin.getSubscriptionConfig(),
      ]);
      setAnalytics(aRes.data);
      setSubscribers(sRes.data.items);
      setFailedPayments(pRes.data.items.filter((p) => p.status === 'FAILED'));
      setRefunds(rRes.data.items);
      setConfig(cRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription billing');
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpdateSubStatus = async (status: SubscriptionStatus) => {
    if (!subTarget || statusReason.trim().length < 3) {
      setError('Provide an audit reason (min 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminMobileApi.admin.updateAdminSubscriptionStatus(
        subTarget.id,
        status,
        statusReason.trim(),
      );
      setSubTarget(null);
      setStatusReason('');
      setNotice(`Subscription status changed to ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subscription status');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessRefund = async (action: 'APPROVE' | 'REJECT') => {
    if (!refundTarget || refundNotes.trim().length < 3) {
      setError('Provide admin review notes (min 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminMobileApi.admin.processAdminSubscriptionRefund(
        refundTarget.id,
        action,
        refundNotes.trim(),
      );
      setRefundTarget(null);
      setRefundNotes('');
      setNotice(`Refund ${action === 'APPROVE' ? 'disbursed via Razorpay' : 'rejected'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process refund');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUpi = async (enabled: boolean) => {
    if (!config) return;
    setBusy(true);
    try {
      const res = await adminMobileApi.admin.updateSubscriptionConfig({
        upiAutoPayEnabled: enabled,
      });
      setConfig(res.data);
      setNotice(`UPI AutoPay ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update config');
    } finally {
      setBusy(false);
    }
  };

  const pendingRefunds = refunds.filter(
    (r) => r.status === 'REQUESTED' || r.status === 'UNDER_REVIEW',
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          Subscriptions & UPI AutoPay
        </Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {error && (
          <AdminCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 12 }}>{error}</Text>
          </AdminCard>
        )}
        {notice && (
          <AdminCard style={{ borderColor: '#059669', borderWidth: 1 }}>
            <Text style={{ color: '#059669', fontSize: 12 }}>{notice}</Text>
          </AdminCard>
        )}

        {analytics && (
          <View style={styles.grid}>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#059669' }]}>
                {formatInrFromPaise(analytics.totalCollectedRevenuePaise)}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Collected Revenue</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: theme.secondary }]}>
                {formatInrFromPaise(analytics.projectedMonthlyRecurringRevenuePaise)}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Projected MRR</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#8055E8' }]}>
                {analytics.activeSubscribers} / {analytics.trialActiveUsers}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>Active / Trials</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#D97706' }]}>
                {analytics.upiAutopayMandateSuccessRatePercent}%
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>UPI AutoPay Rate</Text>
            </AdminCard>
          </View>
        )}

        {config && (
          <AdminCard style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  UPI AutoPay Checkout Availability
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Trial: {config.defaultTrialDays}d · Grace: {config.gracePeriodDays}d ·{' '}
                  {formatInrFromPaise(config.monthlyPricePaise)}/mo
                </Text>
              </View>
              <Switch
                value={config.upiAutoPayEnabled}
                disabled={busy}
                onValueChange={handleToggleUpi}
              />
            </View>
          </AdminCard>
        )}

        {/* Refund Review Queue */}
        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Pending Refund Requests ({pendingRefunds.length})
          </Text>
          {pendingRefunds.length === 0 ? (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              No refund requests awaiting review.
            </Text>
          ) : (
            pendingRefunds.map((r) => (
              <View key={r.id} style={[styles.itemBox, { borderColor: theme.border }]}>
                <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 13 }}>
                  {formatInrFromPaise(r.amountPaise)} · {r.status}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{r.reason}</Text>
                <AdminButton
                  title="Review Refund"
                  variant="outline"
                  onPress={() => {
                    setRefundTarget(r);
                    setRefundNotes('');
                  }}
                />
              </View>
            ))
          )}
        </AdminCard>

        {/* Failed Payments Monitor */}
        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Recent Failed Charges ({failedPayments.length})
          </Text>
          {failedPayments.length === 0 ? (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              No failed subscription charges recorded.
            </Text>
          ) : (
            failedPayments.slice(0, 6).map((fp) => (
              <View key={fp.id} style={[styles.itemBox, { borderColor: theme.border }]}>
                <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 12 }}>
                  {fp.internalPaymentRef} · {formatInrFromPaise(fp.amountPaise)}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                  {fp.failureReason || 'Bank/mandate debit failure'}
                </Text>
              </View>
            ))
          )}
        </AdminCard>

        {/* Subscribers */}
        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Subscriber Governance ({subscribers.length})
          </Text>
          <AdminInput
            placeholder="Search by user or Razorpay subscription ID..."
            value={search}
            onChangeText={setSearch}
          />
          {subscribers.map((sub) => (
            <View key={sub.id} style={[styles.itemBox, { borderColor: theme.border }]}>
              <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 13 }}>
                {sub.userName || sub.userId} · {sub.status}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                {sub.userEmail || '—'} · {sub.preferredPaymentMethod || '—'} ({sub.mandateStatus || '—'})
              </Text>
              <AdminButton
                title="Override Status"
                variant="outline"
                onPress={() => {
                  setSubTarget(sub);
                  setStatusReason('');
                }}
              />
            </View>
          ))}
        </AdminCard>
      </ScrollView>

      {/* Subscriber Override Modal */}
      <Modal visible={Boolean(subTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '92%', gap: 12 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Update Subscription Status
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {subTarget?.userName || subTarget?.userId} ({subTarget?.status})
            </Text>
            <AdminInput
              label="Audit Reason"
              placeholder="Explain status change..."
              value={statusReason}
              onChangeText={setStatusReason}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <AdminButton
                  title="Suspend"
                  variant="danger"
                  loading={busy}
                  onPress={() => void handleUpdateSubStatus('SUSPENDED')}
                />
              </View>
              <View style={{ flex: 1 }}>
                <AdminButton
                  title="Restore Active"
                  loading={busy}
                  onPress={() => void handleUpdateSubStatus('ACTIVE')}
                />
              </View>
            </View>
            <AdminButton
              title="Close"
              variant="outline"
              onPress={() => setSubTarget(null)}
            />
          </AdminCard>
        </View>
      </Modal>

      {/* Refund Review Modal */}
      <Modal visible={Boolean(refundTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '92%', gap: 12 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Review Refund Request
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {refundTarget ? formatInrFromPaise(refundTarget.amountPaise) : ''} · {refundTarget?.reason}
            </Text>
            <AdminInput
              label="Admin Review Notes"
              placeholder="Record verification notes..."
              value={refundNotes}
              onChangeText={setRefundNotes}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <AdminButton
                  title="Reject"
                  variant="danger"
                  loading={busy}
                  onPress={() => void handleProcessRefund('REJECT')}
                />
              </View>
              <View style={{ flex: 1 }}>
                <AdminButton
                  title="Approve & Refund"
                  loading={busy}
                  onPress={() => void handleProcessRefund('APPROVE')}
                />
              </View>
            </View>
            <AdminButton
              title="Close"
              variant="outline"
              onPress={() => setRefundTarget(null)}
            />
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  heading: { fontSize: 20, fontWeight: '800' },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statVal: { fontSize: 18, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  itemBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
