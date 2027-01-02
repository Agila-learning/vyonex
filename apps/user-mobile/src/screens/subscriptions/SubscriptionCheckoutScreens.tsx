import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CreateSubscriptionCheckoutResult,
  PaymentMethodCategory,
  SubscriptionPlanItem,
  SubscriptionPlatformConfigItem,
  SubscriptionTrialItem,
  UserSubscriptionItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VHeader } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'Amazon Pay'] as const;

type CheckoutStage = 'SELECT' | 'PENDING_AUTHORIZATION' | 'SUCCESS' | 'FAILURE';

function formatInrFromPaise(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
}

function isSafeHttpsCheckoutUrl(url?: string): url is string {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const SubscriptionCheckoutScreen: React.FC<{
  onBack: () => void;
  onCompleted: () => void;
}> = ({ onBack, onCompleted }) => {
  const { theme } = useTheme();
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([]);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>('PREMIUM_MONTHLY');
  const [config, setConfig] = useState<SubscriptionPlatformConfigItem | null>(null);
  const [trial, setTrial] = useState<SubscriptionTrialItem | null>(null);
  const [existingSub, setExistingSub] = useState<UserSubscriptionItem | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodCategory>('UPI_AUTOPAY');
  const [selectedUpiApp, setSelectedUpiApp] = useState<string>('Google Pay');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [stage, setStage] = useState<CheckoutStage>('SELECT');
  const [checkoutData, setCheckoutData] = useState<CreateSubscriptionCheckoutResult | null>(null);
  const [hostedUrlIssue, setHostedUrlIssue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [plansRes, meRes] = await Promise.all([
        userApi.subscriptions.listPlans(),
        userApi.subscriptions.getMySubscription(),
      ]);
      setPlans(plansRes.data);
      setConfig(meRes.data.config);
      setTrial(meRes.data.trial);
      setExistingSub(meRes.data.subscription);

      const defaultPlan = plansRes.data.find((p) => p.isDefault && p.isActive) ?? plansRes.data[0];
      if (defaultPlan) setSelectedPlanCode(defaultPlan.code);

      if (meRes.data.config && !meRes.data.config.upiAutoPayEnabled) {
        if (meRes.data.config.cardsRecurringEnabled) setPaymentMethod('CARD_RECURRING');
        else if (meRes.data.config.emandateEnabled) setPaymentMethod('EMANDATE');
      }

      if (
        meRes.data.subscription?.status === 'AUTHENTICATION_PENDING' ||
        meRes.data.subscription?.status === 'CREATED'
      ) {
        setStage('PENDING_AUTHORIZATION');
      } else if (
        meRes.data.subscription &&
        ['ACTIVE', 'TRIALING'].includes(meRes.data.subscription.status)
      ) {
        setStage('SUCCESS');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load checkout options');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedPlan = plans.find((p) => p.code === selectedPlanCode) ?? plans[0];

  const availableMethods: Array<{
    key: PaymentMethodCategory;
    label: string;
    subtitle: string;
    enabled: boolean;
  }> = [
    {
      key: 'UPI_AUTOPAY',
      label: 'UPI AutoPay (Recommended)',
      subtitle: 'Approve recurring mandate in GPay, PhonePe, Paytm, or BHIM',
      enabled: config?.upiAutoPayEnabled ?? true,
    },
    {
      key: 'CARD_RECURRING',
      label: 'Debit / Credit Card Recurring Mandate',
      subtitle: 'RBI e-mandate compliant recurring card billing',
      enabled: config?.cardsRecurringEnabled ?? true,
    },
    {
      key: 'EMANDATE',
      label: 'NetBanking e-Mandate',
      subtitle: 'Bank account recurring mandate via Razorpay',
      enabled: config?.emandateEnabled ?? true,
    },
  ];

  const openHostedCheckoutUrl = async (rawUrl?: string) => {
    setHostedUrlIssue(null);
    if (!isSafeHttpsCheckoutUrl(rawUrl)) {
      setHostedUrlIssue(
        'No valid Razorpay Hosted Checkout link was returned for this session. Start a fresh checkout session or retry after confirming Razorpay Hosted Checkout settings.',
      );
      return;
    }
    try {
      const canOpen = await Linking.canOpenURL(rawUrl);
      if (!canOpen) {
        setHostedUrlIssue('This device cannot open the Razorpay hosted checkout link in browser.');
        return;
      }
      await Linking.openURL(rawUrl);
    } catch {
      setHostedUrlIssue('Failed to open Razorpay Hosted Checkout browser window. Retry or start a fresh checkout session.');
    }
  };

  const handleStartCheckout = async (replacePending = false) => {
    if (!consentAccepted && !replacePending) {
      setError('Please accept the recurring mandate disclosure before continuing.');
      return;
    }
    setBusy(true);
    setError(null);
    setHostedUrlIssue(null);
    try {
      const res = await userApi.subscriptions.createSubscription({
        planCode: selectedPlanCode,
        preferredPaymentMethod: paymentMethod,
        upiApp: paymentMethod === 'UPI_AUTOPAY' ? selectedUpiApp : undefined,
        replacePendingCheckout: replacePending,
        consentAccepted: true,
      });
      setCheckoutData(res.data);
      setExistingSub(res.data.subscription);
      setStage('PENDING_AUTHORIZATION');

      const targetUrl = res.data.checkoutUrl ?? res.data.subscription.shortUrl;
      await openHostedCheckoutUrl(targetUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate Razorpay subscription');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckStatus = async () => {
    setBusy(true);
    setError(null);
    try {
      const subId = checkoutData?.subscription.id ?? existingSub?.id;
      if (subId) {
        const refreshRes = await userApi.subscriptions.refreshSubscriptionStatus(subId);
        const sub = refreshRes.data.subscription;
        setExistingSub(sub);
        if (['ACTIVE', 'TRIALING'].includes(sub.status)) {
          setStage('SUCCESS');
        } else if (['PAYMENT_FAILED', 'CANCELLED', 'EXPIRED'].includes(sub.status)) {
          setError(
            refreshRes.data.gatewayStatusReason ||
              `Subscription status is ${sub.status}. You can start a fresh checkout session.`,
          );
          setStage('FAILURE');
        } else {
          setError(
            refreshRes.data.gatewayStatusReason ||
              'Mandate is still awaiting verified confirmation from Razorpay. Complete authorization in your UPI/bank app or start a fresh checkout session.',
          );
        }
        return;
      }

      const meRes = await userApi.subscriptions.getMySubscription();
      const sub = meRes.data.subscription;
      setExistingSub(sub);
      if (sub && ['ACTIVE', 'TRIALING'].includes(sub.status)) {
        setStage('SUCCESS');
      } else if (sub && ['PAYMENT_FAILED', 'CANCELLED', 'EXPIRED'].includes(sub.status)) {
        setStage('FAILURE');
      } else {
        setError(
          'Mandate is still awaiting verified confirmation from Razorpay. Complete authorization in your UPI/bank app and tap refresh again.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh mandate status');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader
          title="Subscribe to FIC VYONEX Premium"
          subtitle="₹149/month · Razorpay Recurring Mandate"
          onBack={onBack}
        />

        {error && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
          </VCard>
        )}

        {stage === 'SELECT' && (
          <>
            {/* Plan Selection */}
            <VCard style={{ gap: 10 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>1. Select Plan</Text>
              {plans.map((plan) => {
                const selected = plan.code === selectedPlanCode;
                return (
                  <TouchableOpacity
                    key={plan.id}
                    disabled={!plan.isActive}
                    onPress={() => setSelectedPlanCode(plan.code)}
                    style={[
                      styles.optionCard,
                      {
                        borderColor: selected ? theme.secondary : theme.border,
                        opacity: plan.isActive ? 1 : 0.55,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '800' }}>
                        {plan.name}
                      </Text>
                      <VBadge
                        label={plan.isActive ? `${formatInrFromPaise(plan.amountPaise)}/${plan.interval}` : 'Coming Soon'}
                        tone={selected ? 'blue' : 'cyan'}
                      />
                    </View>
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                      {plan.description}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </VCard>

            {/* Trial & Billing Disclosure */}
            <VCard style={{ gap: 8 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                2. Trial & First Charge Disclosure
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                {trial?.status === 'ACTIVE' && trial.expiresAt
                  ? `Your 7-day free trial is active until ${new Date(trial.expiresAt).toUTCString()}. If you authorize your mandate now, the first monthly charge of ${formatInrFromPaise(selectedPlan?.amountPaise ?? 14900)} is scheduled after your trial expires.`
                  : trial?.isEligible
                  ? `Eligible accounts receive a ${selectedPlan?.trialDays ?? 7}-day trial before the first ₹149/month recurring debit.`
                  : `Your account has already used its one-time free trial. Authorizing the mandate schedules your ₹149/month FIC VYONEX Premium subscription immediately.`}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                Authorization steps never activate membership on client callbacks alone—only server-verified Razorpay signatures and webhook events update your entitlement.
              </Text>
            </VCard>

            {/* Payment Method Selection */}
            <VCard style={{ gap: 10 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                3. Select Recurring Payment Method
              </Text>
              {availableMethods.map((m) => {
                const selected = paymentMethod === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    disabled={!m.enabled}
                    onPress={() => setPaymentMethod(m.key)}
                    style={[
                      styles.optionCard,
                      {
                        borderColor: selected ? theme.secondary : theme.border,
                        opacity: m.enabled ? 1 : 0.45,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>
                        {m.label}
                      </Text>
                      <VBadge
                        label={m.enabled ? (selected ? 'SELECTED' : 'AVAILABLE') : 'UNAVAILABLE'}
                        tone={selected ? 'blue' : 'cyan'}
                      />
                    </View>
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{m.subtitle}</Text>
                  </TouchableOpacity>
                );
              })}

              {paymentMethod === 'UPI_AUTOPAY' && (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Preferred UPI App
                  </Text>
                  <View style={styles.chipWrap}>
                    {UPI_APPS.map((app) => (
                      <TouchableOpacity key={app} onPress={() => setSelectedUpiApp(app)}>
                        <VBadge
                          label={app}
                          tone={selectedUpiApp === app ? 'blue' : 'violet'}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </VCard>

            {trial?.status === 'ACTIVE' && (
              <VCard style={{ borderColor: theme.secondary, borderWidth: 1, gap: 4 }}>
                <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '800' }}>
                  FREE TRIAL · {trial.remainingDays}{' '}
                  {trial.remainingDays === 1 ? 'DAY' : 'DAYS'} PENDING
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {trial.expiresAt
                    ? `Trial expires on ${new Date(trial.expiresAt).toUTCString()}`
                    : 'Your 7-day free trial is active'}
                </Text>
              </VCard>
            )}

            {/* Explicit Mandate Consent */}
            {Platform.OS === 'ios' ? (
              <VCard style={{ borderColor: theme.secondary, borderWidth: 1, gap: 8 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '800' }}>
                  Apple In-App Purchase (StoreKit) Compliance
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 18 }}>
                  Per Apple App Store Guideline 3.1.1, digital subscriptions inside iOS builds must be completed via Apple In-App Purchase (StoreKit) rather than external Razorpay checkout links. Your active 7-day trial and any existing membership synced from Android or web remain fully available here.
                </Text>
                <VButton title="Back to Membership Overview" variant="outline" onPress={onBack} />
              </VCard>
            ) : (
              <VCard style={{ gap: 12 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1, paddingRight: 10 }}>
                    I authorize a recurring monthly Razorpay mandate of ₹149/month (cancel anytime before next cycle).
                  </Text>
                  <Switch value={consentAccepted} onValueChange={setConsentAccepted} />
                </View>
                <VButton
                  title={
                    paymentMethod === 'UPI_AUTOPAY'
                      ? `Continue with ${selectedUpiApp} AutoPay`
                      : 'Proceed to Razorpay Mandate Authorisation'
                  }
                  loading={busy}
                  onPress={() => void handleStartCheckout(false)}
                />
              </VCard>
            )}
          </>
        )}

        {stage === 'PENDING_AUTHORIZATION' && (
          <VCard style={{ gap: 12 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Mandate Authorisation Pending
              </Text>
              <VBadge label="VERIFYING WITH RAZORPAY" tone="violet" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
              {checkoutData?.authorizationDisclosure ||
                'Complete mandate approval inside your UPI app or Razorpay Hosted Checkout page. Your subscription will only become active after backend verification.'}
            </Text>
            {checkoutData?.firstChargeAt && (
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                Scheduled First Charge: {formatInrFromPaise(checkoutData.firstChargeAmountPaise)} on{' '}
                {new Date(checkoutData.firstChargeAt).toUTCString()}
              </Text>
            )}
            {trial?.status === 'ACTIVE' && (
              <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                Free Trial Remaining: {trial.remainingDays}{' '}
                {trial.remainingDays === 1 ? 'day' : 'days'} left
              </Text>
            )}
            {(checkoutData?.checkoutUrl ?? checkoutData?.subscription.shortUrl ?? existingSub?.shortUrl) && (
              <VButton
                title="Open Razorpay Hosted Checkout"
                variant="outline"
                disabled={busy}
                onPress={() => {
                  const url =
                    checkoutData?.checkoutUrl ??
                    checkoutData?.subscription.shortUrl ??
                    existingSub?.shortUrl;
                  void openHostedCheckoutUrl(url);
                }}
              />
            )}
            {hostedUrlIssue && (
              <VCard style={{ borderColor: '#D97706', borderWidth: 1, gap: 6 }}>
                <Text style={{ color: '#D97706', fontSize: 12, fontWeight: '700' }}>
                  Hosted Checkout Unavailable
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 18 }}>
                  {hostedUrlIssue}
                </Text>
              </VCard>
            )}
            <VButton
              title="Refresh Verified Status from Server"
              loading={busy}
              onPress={() => void handleCheckStatus()}
            />
            <VButton
              title="Start Fresh Checkout Session"
              variant="outline"
              disabled={busy}
              onPress={() => void handleStartCheckout(true)}
            />
            <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 16 }}>
              If Razorpay shows &quot;Hosted page is not available&quot;, tap &quot;Start Fresh Checkout Session&quot; to replace stale unverified attempts, or verify Hosted Pages are enabled for your Razorpay Subscriptions plan. Membership activates only after Razorpay confirms the mandate on the backend.
            </Text>
          </VCard>
        )}

        {stage === 'SUCCESS' && (
          <VCard style={{ gap: 12, borderColor: '#059669', borderWidth: 1 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: '#059669' }]}>
                FIC VYONEX Premium Confirmed
              </Text>
              <VBadge label={existingSub?.status ?? 'ACTIVE'} tone="cyan" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Your mandate and subscription status have been verified by the backend. Enjoy full access to FIC VYONEX Premium features across all your roles.
            </Text>
            <VButton title="Go to Subscription Dashboard" onPress={onCompleted} />
          </VCard>
        )}

        {stage === 'FAILURE' && (
          <VCard style={{ gap: 12, borderColor: '#DC2626', borderWidth: 1 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: '#DC2626' }]}>
                Authorisation Failed
              </Text>
              <VBadge label="FAILED" tone="warning" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              {error ||
                'Your mandate or payment authorisation was not confirmed. No unverified membership was activated.'}
            </Text>
            <VButton
              title="Try Another Payment Method"
              onPress={() => {
                setError(null);
                setStage('SELECT');
              }}
            />
          </VCard>
        )}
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
  title: { fontSize: 15, fontWeight: '700' },
  optionCard: { borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  divider: { borderTopWidth: 1, marginVertical: 4 },
});
