import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  SubscriptionHistoryEntry,
  SubscriptionMandateItem,
  SubscriptionPlanItem,
  SubscriptionPlatformConfigItem,
  SubscriptionTrialItem,
  UserEntitlementSnapshot,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VCardSkeleton, VEmptyState, VHeader, VHeroBanner } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

function formatInrFromPaise(paise?: number): string {
  if (typeof paise !== 'number') return '₹0';
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
}

function formatUtcDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export interface SubscriptionHubScreenProps {
  onBack: () => void;
  onOpenCheckout: () => void;
  onOpenBilling: (initialTab: 'payments' | 'invoices' | 'cancel' | 'recovery') => void;
}

export const SubscriptionHubScreen: React.FC<SubscriptionHubScreenProps> = ({
  onBack,
  onOpenCheckout,
  onOpenBilling,
}) => {
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trial, setTrial] = useState<SubscriptionTrialItem | null>(null);
  const [subscription, setSubscription] = useState<UserSubscriptionItem | null>(null);
  const [mandates, setMandates] = useState<SubscriptionMandateItem[]>([]);
  const [config, setConfig] = useState<SubscriptionPlatformConfigItem | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([]);
  const [history, setHistory] = useState<SubscriptionHistoryEntry[]>([]);
  const [entitlements, setEntitlements] = useState<UserEntitlementSnapshot | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [meRes, plansRes, histRes, entRes] = await Promise.all([
        userApi.subscriptions.getMySubscription(),
        userApi.subscriptions.listPlans(),
        userApi.subscriptions.getMyHistory(),
        userApi.subscriptions.getMyEntitlements(),
      ]);
      setTrial(meRes.data.trial);
      setSubscription(meRes.data.subscription);
      setMandates(meRes.data.mandates);
      setConfig(meRes.data.config);
      setPlans(plansRes.data);
      setHistory(histRes.data);
      setEntitlements(entRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription details');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReactivate = async () => {
    if (!subscription) return;
    setActionBusy(true);
    setError(null);
    try {
      await userApi.subscriptions.reactivateSubscription(subscription.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reactivate subscription');
    } finally {
      setActionBusy(false);
    }
  };

  const activeMandate = mandates[0];
  const primaryPlan = plans.find((p) => p.isDefault && p.isActive) ?? plans[0];
  const benefits = config?.benefitsList?.length
    ? config.benefitsList
    : primaryPlan?.benefits ?? [];

  const isExpiredState =
    entitlements !== null && !entitlements.hasActiveSubscriptionOrTrial;
  const needsRecovery =
    subscription?.status === 'PAST_DUE' || subscription?.status === 'PAYMENT_FAILED';

  const statusTone = (): 'blue' | 'cyan' | 'violet' | 'warning' => {
    if (subscription?.status === 'ACTIVE' || trial?.status === 'ACTIVE') return 'cyan';
    if (
      subscription?.status === 'PAST_DUE' ||
      subscription?.status === 'PAYMENT_FAILED' ||
      subscription?.status === 'EXPIRED'
    ) {
      return 'warning';
    }
    if (subscription?.status === 'CANCEL_PENDING' || subscription?.status === 'AUTHENTICATION_PENDING') {
      return 'violet';
    }
    return 'blue';
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Membership" onBack={onBack} />
        <VHeroBanner
          tone="brand"
          eyebrow="FIC VYONEX PREMIUM MEMBERSHIP"
          title="₹149 / month"
          subtitle="7-day free trial · UPI AutoPay & recurring mandates · Unlock Pro Analytics & AI Audio Dubbing."
          icon="diamond-outline"
          rightBadge={
            subscription ? (
              <VBadge label={subscription.status} tone="cyan" dot />
            ) : trial ? (
              <VBadge
                label={
                  trial.status === 'ACTIVE'
                    ? `${trial.remainingDays}d Trial Left`
                    : `Trial: ${trial.status}`
                }
                tone={trial.status === 'ACTIVE' ? 'cyan' : 'warning'}
                dot
              />
            ) : undefined
          }
        />

        {loading && !subscription && (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {error && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
          </VCard>
        )}

        {/* Expired / Renewal Notice */}
        {isExpiredState && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1, gap: 10 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: '#DC2626' }]}>
                Subscription / Trial Expired
              </Text>
              <VBadge label="RENEWAL REQUIRED" tone="warning" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
              Your FIC VYONEX Premium entitlement period has ended. Your existing profile, videos,
              projects, and messages remain preserved. Renew at ₹149/month to restore full access.
            </Text>
            <VButton title="Renew FIC VYONEX Premium (₹149/mo)" onPress={onOpenCheckout} />
          </VCard>
        )}

        {/* Payment Recovery Notice */}
        {needsRecovery && (
          <VCard style={{ borderColor: '#D97706', borderWidth: 1, gap: 10 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: '#D97706' }]}>
                Payment Attention Needed
              </Text>
              <VBadge label={subscription.status} tone="warning" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              {subscription.lastFailureReason || 'A recurring subscription charge failed.'}
              {subscription.gracePeriodEndsAt
                ? ` Grace period ends: ${formatUtcDate(subscription.gracePeriodEndsAt)}.`
                : ''}
            </Text>
            <VButton
              title="Open Payment Recovery"
              onPress={() => onOpenBilling('recovery')}
            />
          </VCard>
        )}

        {/* Hero / Dashboard Summary */}
        <VCard style={{ gap: 12 }}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroLabel, { color: theme.secondary }]}>
                ACCOUNT MEMBERSHIP
              </Text>
              <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
                {subscription?.planName ?? primaryPlan?.name ?? 'FIC VYONEX Premium'}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {formatInrFromPaise(
                  subscription?.amountPaise ?? config?.monthlyPricePaise ?? 14900,
                )}
                /month · One membership covers all your active roles
              </Text>
            </View>
            <VBadge
              label={
                subscription?.status ??
                (trial?.status === 'ACTIVE' ? '7-DAY TRIAL' : trial?.status ?? 'FREE')
              }
              tone={statusTone()}
            />
          </View>

          <View style={[styles.metaGrid, { borderColor: theme.border }]}>
            <View style={styles.metaRow}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Free Trial Status</Text>
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                {trial?.status ?? '—'}{' '}
                {trial?.status === 'ACTIVE' ? `(${trial.remainingDays}d left)` : ''}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Trial Start (UTC)</Text>
              <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                {formatUtcDate(trial?.startedAt)}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Trial Expiry (UTC)</Text>
              <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                {formatUtcDate(trial?.expiresAt)}
              </Text>
            </View>
            {subscription && (
              <>
                <View style={styles.metaRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Payment Method</Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {subscription.preferredPaymentMethod ?? '—'}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Mandate Status</Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {activeMandate?.status ?? subscription.mandateStatus ?? '—'}
                    {activeMandate?.upiHandleMasked ? ` (${activeMandate.upiHandleMasked})` : ''}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Next Billing Date</Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                    {formatUtcDate(subscription.nextBillingAt)}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Last Payment</Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                    {formatUtcDate(subscription.lastSuccessfulPaymentAt)}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Entitlement Access Until</Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {formatUtcDate(subscription.entitlementExpiresAt)}
                  </Text>
                </View>
              </>
            )}
          </View>

          {(!subscription ||
            subscription.status === 'EXPIRED' ||
            subscription.status === 'CANCELLED' ||
            subscription.status === 'AUTHENTICATION_PENDING') && (
            Platform.OS === 'ios' ? (
              <VCard style={{ borderColor: theme.secondary, borderWidth: 1, gap: 6 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '700' }}>
                  iOS Membership Billing
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 18 }}>
                  External Razorpay checkout links are disabled in iOS builds in accordance with App Store guidelines. StoreKit In-App Purchase support or existing synced memberships apply automatically.
                </Text>
              </VCard>
            ) : (
              <VButton
                title={
                  subscription?.status === 'AUTHENTICATION_PENDING'
                    ? 'Complete UPI AutoPay / Mandate Authorisation'
                    : 'Subscribe with UPI AutoPay (₹149/mo)'
                }
                onPress={onOpenCheckout}
              />
            )
          )}

          {subscription?.status === 'CANCEL_PENDING' && (
            <VButton
              title="Reactivate Auto-Renewal"
              loading={actionBusy}
              onPress={handleReactivate}
            />
          )}

          {subscription &&
            ['ACTIVE', 'TRIALING', 'PAST_DUE'].includes(subscription.status) &&
            !subscription.cancelAtCycleEnd && (
              <VButton
                title="Manage / Cancel Subscription"
                variant="outline"
                onPress={() => onOpenBilling('cancel')}
              />
            )}
        </VCard>

        {/* Quick Navigation */}
        <VCard style={{ gap: 10 }}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Billing & Records</Text>
          <View style={styles.btnGrid}>
            <View style={{ flex: 1 }}>
              <VButton
                title="Payment History"
                variant="outline"
                onPress={() => onOpenBilling('payments')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <VButton
                title="Invoices (PDF)"
                variant="outline"
                onPress={() => onOpenBilling('invoices')}
              />
            </View>
          </View>
        </VCard>

        {/* Configurable Premium Benefits */}
        <VCard style={{ gap: 10 }}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Included FIC VYONEX Premium Benefits
          </Text>
          {benefits.length === 0 ? (
            <VEmptyState
              icon="star-outline"
              title="Standard Business Access"
              description="Benefits configured by Super Admin will appear here."
            />
          ) : (
            benefits.map((b, idx) => (
              <View key={`${idx}-${b}`} style={styles.benefitRow}>
                <Text style={{ color: theme.secondary, fontWeight: '800' }}>✓</Text>
                <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1 }}>{b}</Text>
              </View>
            ))
          )}
        </VCard>

        {/* Central Entitlement Matrix Status */}
        {entitlements && (
          <VCard style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Active Feature Entitlements
              </Text>
              <VBadge label={`Tier: ${entitlements.effectiveTier}`} tone="blue" />
            </View>
            {Object.entries(entitlements.features).map(([key, val]) => (
              <View key={key} style={styles.metaRow}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, flex: 1 }}>{key}</Text>
                <VBadge
                  label={val.allowed ? 'ALLOWED' : `REQUIRES ${val.requiredTier}`}
                  tone={val.allowed ? 'cyan' : 'warning'}
                />
              </View>
            ))}
          </VCard>
        )}

        {/* Subscription History Timeline */}
        <VCard style={{ gap: 10 }}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Subscription History</Text>
          {history.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              No subscription lifecycle transitions recorded yet.
            </Text>
          ) : (
            history.slice(0, 10).map((entry) => (
              <View
                key={entry.id}
                style={[styles.historyRow, { borderColor: theme.border }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {entry.fromStatus ? `${entry.fromStatus} → ` : ''}
                    {entry.toStatus}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {entry.actorType}
                  </Text>
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {entry.reason}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {formatUtcDate(entry.createdAt)}
                </Text>
              </View>
            ))
          )}
        </VCard>
      </ScrollView>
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
  heroLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  metaGrid: { borderTopWidth: 1, paddingTop: 10, gap: 7 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  btnGrid: { flexDirection: 'row', gap: 10 },
  benefitRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  historyRow: { borderBottomWidth: 1, paddingBottom: 8, gap: 3 },
});
