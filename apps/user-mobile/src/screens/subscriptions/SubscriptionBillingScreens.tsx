import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  SubscriptionInvoiceItem,
  SubscriptionPaymentItem,
  SubscriptionPlatformConfigItem,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

type BillingTab = 'payments' | 'invoices' | 'cancel' | 'recovery';

function formatInrFromPaise(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
}

export const SubscriptionBillingScreen: React.FC<{
  initialTab?: BillingTab;
  onBack: () => void;
  onOpenCheckout: () => void;
}> = ({ initialTab = 'payments', onBack, onOpenCheckout }) => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<BillingTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [subscription, setSubscription] = useState<UserSubscriptionItem | null>(null);
  const [config, setConfig] = useState<SubscriptionPlatformConfigItem | null>(null);
  const [payments, setPayments] = useState<SubscriptionPaymentItem[]>([]);
  const [invoices, setInvoices] = useState<SubscriptionInvoiceItem[]>([]);

  // Refund Modal State
  const [refundTarget, setRefundTarget] = useState<SubscriptionPaymentItem | null>(null);
  const [refundReason, setRefundReason] = useState('');

  // Cancellation State
  const [cancelReason, setCancelReason] = useState('');
  const [cancelAtCycleEnd, setCancelAtCycleEnd] = useState(true);
  const [confirmCancellation, setConfirmCancellation] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, payRes, invRes] = await Promise.all([
        userApi.subscriptions.getMySubscription(),
        userApi.subscriptions.listMyPayments(),
        userApi.subscriptions.listMyInvoices(),
      ]);
      setSubscription(meRes.data.subscription);
      setConfig(meRes.data.config);
      setPayments(payRes.data);
      setInvoices(invRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load billing records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRequestRefund = async () => {
    if (!refundTarget || refundReason.trim().length < 5) {
      setError('Please describe why you are requesting a refund (at least 5 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await userApi.subscriptions.requestRefund(refundTarget.id, refundReason.trim());
      setRefundTarget(null);
      setRefundReason('');
      setNotice('Refund request submitted for Super Admin review.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit refund request');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!subscription) return;
    if (!confirmCancellation) {
      setError('Please check the explicit cancellation confirmation toggle.');
      return;
    }
    if (cancelReason.trim().length < 3) {
      setError('Please provide a brief reason for cancelling.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await userApi.subscriptions.cancelSubscription(subscription.id, {
        cancelAtCycleEnd,
        reason: cancelReason.trim(),
        confirmCancellation: true,
      });
      setSubscription(res.data);
      setNotice(
        res.data.cancelAtCycleEnd
          ? 'Auto-renewal cancelled. Your paid access remains active until your current billing cycle expires.'
          : 'Subscription cancelled immediately via Razorpay.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryPayment = async (paymentId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await userApi.subscriptions.retryPayment(paymentId);
      setNotice(res.data.retryGuidance);
      if (res.data.subscription.shortUrl) {
        const canOpen = await Linking.canOpenURL(res.data.subscription.shortUrl);
        if (canOpen) {
          await Linking.openURL(res.data.subscription.shortUrl);
        }
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment recovery');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenInvoicePdf = async (invoice: SubscriptionInvoiceItem) => {
    const url = userApi.subscriptions.getInvoicePdfUrl(invoice.id);
    await Clipboard.setStringAsync(url);
    setNotice(
      `Invoice PDF URL copied (${invoice.invoiceNumber}). Authenticated download endpoint ready.`,
    );
  };

  const failedPayments = payments.filter((p) => p.status === 'FAILED');

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Subscription Billing"
          subtitle="Payments, Invoices, Recovery & Cancellation"
          onBack={onBack}
        />

        {/* Tab Selector */}
        <View style={styles.tabRow}>
          {(
            [
              ['payments', 'Payments'],
              ['invoices', 'Invoices'],
              ['recovery', 'Recovery'],
              ['cancel', 'Cancel'],
            ] as const
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => {
                setTab(key);
                setError(null);
                setNotice(null);
              }}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: tab === key ? theme.secondary : theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: tab === key ? '#FFFFFF' : theme.textPrimary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {error && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
          </VCard>
        )}

        {notice && (
          <VCard style={{ borderColor: '#059669', borderWidth: 1 }}>
            <Text style={{ color: '#059669', fontSize: 13 }}>{notice}</Text>
          </VCard>
        )}

        {/* Payment History Tab */}
        {tab === 'payments' && (
          <>
            {payments.length === 0 ? (
              <VEmptyState
                icon="card-outline"
                title="No Payment Records Yet"
                description="Your Razorpay subscription mandates and monthly charges will appear here."
              />
            ) : (
              payments.map((p) => (
                <VCard key={p.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 16, fontWeight: '800' }}>
                      {formatInrFromPaise(p.amountPaise)}
                    </Text>
                    <VBadge
                      label={p.status}
                      tone={
                        p.status === 'CAPTURED'
                          ? 'cyan'
                          : p.status === 'FAILED'
                          ? 'warning'
                          : 'violet'
                      }
                    />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Ref: {p.internalPaymentRef} · Method: {p.paymentMethodCategory}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Date: {new Date(p.transactionDate).toUTCString()}
                  </Text>
                  {p.isAuthorizationCharge && (
                    <Text style={{ color: theme.secondary, fontSize: 11 }}>
                      Mandate Authorization Charge: {p.disclosedPurpose}
                    </Text>
                  )}
                  {p.failureReason && (
                    <Text style={{ color: '#DC2626', fontSize: 12 }}>
                      Reason: {p.failureReason}
                    </Text>
                  )}
                  {p.status === 'CAPTURED' && p.refundedAmountPaise < p.amountPaise && (
                    <VButton
                      title="Request Refund Review"
                      variant="outline"
                      onPress={() => setRefundTarget(p)}
                    />
                  )}
                </VCard>
              ))
            )}
          </>
        )}

        {/* Invoice History Tab */}
        {tab === 'invoices' && (
          <>
            {invoices.length === 0 ? (
              <VEmptyState
                icon="document-text-outline"
                title="No Invoices Generated"
                description="Invoices are automatically created for verified captured payments."
              />
            ) : (
              invoices.map((inv) => (
                <VCard key={inv.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '800' }}>
                      {inv.invoiceNumber}
                    </Text>
                    <VBadge label={formatInrFromPaise(inv.totalAmountPaise)} tone="blue" />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    {inv.planName} · Payment Ref: {inv.paymentReference}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Subtotal: {formatInrFromPaise(inv.subtotalPaise)} · Tax ({inv.taxPercent}%):{' '}
                    {formatInrFromPaise(inv.taxAmountPaise)} · Issued:{' '}
                    {new Date(inv.issuedAt).toUTCString()}
                  </Text>
                  <VButton
                    title="Copy PDF Invoice Link"
                    variant="outline"
                    onPress={() => void handleOpenInvoicePdf(inv)}
                  />
                </VCard>
              ))
            )}
          </>
        )}

        {/* Payment Recovery Tab */}
        {tab === 'recovery' && (
          <VCard style={{ gap: 12 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Payment Recovery & Grace Period
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              {subscription?.status === 'PAST_DUE' || subscription?.status === 'PAYMENT_FAILED'
                ? `Your subscription is currently ${subscription.status}. Grace period ends: ${subscription.gracePeriodEndsAt ? new Date(subscription.gracePeriodEndsAt).toUTCString() : 'Not set'}.`
                : 'No overdue subscription payments detected on your account.'}
            </Text>
            {failedPayments.map((fp) => (
              <View
                key={fp.id}
                style={[styles.innerBox, { borderColor: theme.border }]}
              >
                <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '700' }}>
                  Failed Charge: {formatInrFromPaise(fp.amountPaise)}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {fp.failureReason || 'Mandate / bank debit failed'}
                </Text>
                <VButton
                  title="Retry Failed Payment"
                  loading={busy}
                  onPress={() => void handleRetryPayment(fp.id)}
                />
              </View>
            ))}
            <VButton
              title="Set Up Fresh Mandate / Payment Method"
              variant="outline"
              onPress={onOpenCheckout}
            />
          </VCard>
        )}

        {/* Cancellation Tab */}
        {tab === 'cancel' && (
          <VCard style={{ gap: 12 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Cancel Subscription Auto-Renewal
            </Text>
            {!subscription ? (
              <VEmptyState
                icon="close-circle-outline"
                title="No Paid Subscription"
                description="You do not currently have a recurring Razorpay subscription to cancel."
              />
            ) : subscription.status === 'CANCEL_PENDING' ? (
              <>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  Your auto-renewal is already cancelled. Paid access continues until{' '}
                  {subscription.entitlementExpiresAt
                    ? new Date(subscription.entitlementExpiresAt).toUTCString()
                    : 'cycle end'}.
                </Text>
                <VButton
                  title="Reactivate Auto-Renewal"
                  loading={busy}
                  onPress={async () => {
                    setBusy(true);
                    await userApi.subscriptions.reactivateSubscription(subscription.id);
                    setBusy(false);
                    await load();
                  }}
                />
              </>
            ) : (
              <>
                <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {config?.cancellationPolicySummary}
                </Text>
                {subscription.status === 'TRIALING' && (
                  <Text style={{ color: '#D97706', fontSize: 12 }}>
                    Trial policy:{' '}
                    {config?.trialCancellationEndsImmediately
                      ? 'Cancelling during trial ends trial benefits immediately.'
                      : 'Trial benefits continue until the scheduled trial expiry UTC timestamp.'}
                  </Text>
                )}
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1 }}>
                    Cancel at end of current billing period (keep paid access until expiry)
                  </Text>
                  <Switch value={cancelAtCycleEnd} onValueChange={setCancelAtCycleEnd} />
                </View>
                <VInput
                  label="Cancellation Reason"
                  placeholder="Tell us why you are cancelling..."
                  value={cancelReason}
                  onChangeText={setCancelReason}
                />
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1 }}>
                    I understand future ₹149/month mandates will stop and refunds are reviewed separately.
                  </Text>
                  <Switch
                    value={confirmCancellation}
                    onValueChange={setConfirmCancellation}
                  />
                </View>
                <VButton
                  title="Confirm Subscription Cancellation"
                  variant="danger"
                  loading={busy}
                  onPress={handleCancelSubscription}
                />
              </>
            )}
          </VCard>
        )}
      </ScrollView>

      {/* Refund Request Modal */}
      <Modal visible={Boolean(refundTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '92%', gap: 12 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Request Refund Review
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Payment {refundTarget?.internalPaymentRef} ·{' '}
              {refundTarget ? formatInrFromPaise(refundTarget.amountPaise) : ''}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Refunds are not automatic and require Super Admin review before Razorpay processing.
            </Text>
            <VInput
              label="Reason for Refund"
              placeholder="Explain why a refund should be reviewed..."
              value={refundReason}
              onChangeText={setRefundReason}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <VButton
                  title="Close"
                  variant="outline"
                  onPress={() => setRefundTarget(null)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <VButton
                  title="Submit Request"
                  loading={busy}
                  onPress={handleRequestRefund}
                />
              </View>
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 15, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  innerBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
