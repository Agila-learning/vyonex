import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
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
import { VBadge, VButton, VCard, VHeader, VInput } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'Amazon Pay'] as const;

type CheckoutStage = 'SELECT' | 'PENDING_AUTHORIZATION' | 'SUCCESS' | 'FAILURE';

function formatInrFromPaise(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? formatCurrencyInr(whole) : `₹${(paise / 100).toFixed(2)}`;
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
  const [razorpayPaymentId, setRazorpayPaymentId] = useState('');
  const [razorpaySignature, setRazorpaySignature] = useState('');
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

      if (meRes.data.subscription?.status === 'AUTHENTICATION_PENDING') {
        setStage('PENDING_AUTHORIZATION');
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

  const handleStartCheckout = async () => {
    if (!consentAccepted) {
      setError('Please accept the recurring mandate disclosure before continuing.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await userApi.subscriptions.createSubscription({
        planCode: selectedPlanCode,
        preferredPaymentMethod: paymentMethod,
        upiApp: paymentMethod === 'UPI_AUTOPAY' ? selectedUpiApp : undefined,
        consentAccepted: true,
      });
      setCheckoutData(res.data);
      setExistingSub(res.data.subscription);
      setStage('PENDING_AUTHORIZATION');

      if (res.data.subscription.shortUrl) {
        const canOpen = await Linking.canOpenURL(res.data.subscription.shortUrl);
        if (canOpen) {
          await Linking.openURL(res.data.subscription.shortUrl);
        }
      }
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

  const handleVerifyCheckout = async () => {
    const subId = checkoutData?.subscription.id ?? existingSub?.id;
    if (!subId) return;
    if (!razorpayPaymentId.trim() || !razorpaySignature.trim()) {
      setError('Enter the verified Razorpay payment ID and signature returned by Checkout.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await userApi.subscriptions.verifyCheckout(subId, {
        razorpayPaymentId: razorpayPaymentId.trim(),
        razorpaySignature: razorpaySignature.trim(),
        razorpaySubscriptionId:
          checkoutData?.razorpaySubscriptionId ?? existingSub?.providerSubscriptionId,
        paymentMethodCategory: paymentMethod,
        upiApp: paymentMethod === 'UPI_AUTOPAY' ? selectedUpiApp : undefined,
      });
      setExistingSub(res.data);
      setStage('SUCCESS');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signature verification failed');
      setStage('FAILURE');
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

            {/* Explicit Mandate Consent */}
            <VCard style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textPrimary, fontSize: 13, flex: 1, paddingRight: 10 }}>
                  I authorize a recurring monthly Razorpay mandate of ₹149/month (cancel anytime before next cycle).
                </Text>
                <Switch value={consentAccepted} onValueChange={setConsentAccepted} />
              </View>
              <VButton
                title="Proceed to Razorpay Mandate Authorisation"
                loading={busy}
                onPress={handleStartCheckout}
              />
            </VCard>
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
            {(checkoutData?.subscription.shortUrl ?? existingSub?.shortUrl) && (
              <VButton
                title="Open Razorpay Hosted Checkout"
                variant="outline"
                onPress={() => {
                  const url = checkoutData?.subscription.shortUrl ?? existingSub?.shortUrl;
                  if (url) void Linking.openURL(url);
                }}
              />
            )}
            <VButton
              title="Refresh Verified Status from Server"
              loading={busy}
              onPress={handleCheckStatus}
            />

            <View style={[styles.divider, { borderColor: theme.border }]} />
            <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Manual / SDK Signature Verification
            </Text>
            <VInput
              label="Razorpay Payment ID"
              placeholder="pay_..."
              value={razorpayPaymentId}
              onChangeText={setRazorpayPaymentId}
            />
            <VInput
              label="Razorpay Checkout Signature"
              placeholder="HMAC SHA256 signature"
              value={razorpaySignature}
              onChangeText={setRazorpaySignature}
            />
            <VButton
              title="Verify Checkout Signature"
              loading={busy}
              onPress={handleVerifyCheckout}
            />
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
