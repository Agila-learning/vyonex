import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { forgotPasswordSchema, resetPasswordSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput, VSuccessBanner } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type RecoveryStep = 'REQUEST' | 'RESET';

export const ForgotPasswordScreen: React.FC<{
  onBack: () => void;
  initialResetToken?: string | null;
}> = ({ onBack, initialResetToken }) => {
  const { theme } = useTheme();
  const [step, setStep] = useState<RecoveryStep>(initialResetToken?.trim() ? 'RESET' : 'REQUEST');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialResetToken?.trim() ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestMsg, setRequestMsg] = useState<string | null>(null);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const incoming = initialResetToken?.trim();
    if (incoming) {
      setToken(incoming);
      setStep('RESET');
      setError(null);
    }
  }, [initialResetToken]);

  const handleRequestSubmit = async () => {
    if (loading) return;
    setError(null);
    setRequestMsg(null);
    const parsed = forgotPasswordSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const res = await userApi.auth.forgotPassword(parsed.data.email);
      setRequestMsg(
        res.message ||
          'If an account exists for that email, check your inbox or spam folder for the single-use reset token.',
      );
      setStep('RESET');
    } catch (err) {
      if (err instanceof VyonexApiError) {
        if (err.status === 408 || err.status === 502 || err.status === 503 || err.code === 'REQUEST_TIMEOUT') {
          setError('The server is taking longer than expected to respond. Please wait a moment and try again.');
        } else if (err.status === 0 || err.code === 'NETWORK_ERROR') {
          setError('Unable to connect right now. Check your internet connection and try again.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Unable to connect right now. Check your internet connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async () => {
    if (loading) return;
    setError(null);
    setResetSuccessMsg(null);

    const trimmedToken = token.trim();
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    const parsed = resetPasswordSchema.safeParse({
      token: trimmedToken,
      newPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid reset token and strong password (min 8 chars).');
      return;
    }

    setLoading(true);
    try {
      await userApi.auth.resetPassword(parsed.data.token, parsed.data.newPassword);
      setResetSuccessMsg(
        'Your password has been updated and previous device sessions were signed out. Sign in with your new password.',
      );
    } catch (err) {
      if (err instanceof VyonexApiError) {
        if (err.code === 'INVALID_RESET_TOKEN') {
          setError('This reset token is invalid or has expired (valid for 1 hour). Request a new reset token and try again.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Unable to connect right now. Check your internet connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <VHeader
            title="Account Recovery"
            subtitle={
              step === 'REQUEST'
                ? 'Request a password reset email'
                : 'Enter reset token & set new password'
            }
            onBack={() => (step === 'RESET' && !resetSuccessMsg && !initialResetToken ? setStep('REQUEST') : onBack())}
          />

          <LinearGradient colors={['#14213D', '#356DF3']} style={[styles.banner, SHADOWS.md]}>
            <View style={styles.iconBadge}>
              <Ionicons name="key-outline" size={22} color="#35C9D0" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>
                {step === 'REQUEST' ? 'Password Reset Request' : 'Set New Password'}
              </Text>
              <Text style={styles.bannerSub}>
                {step === 'REQUEST'
                  ? 'We will verify your email and send a single-use recovery token (valid 1 hour).'
                  : 'Paste the recovery token from your email and choose a strong password.'}
              </Text>
            </View>
          </LinearGradient>

          {step === 'REQUEST' ? (
            <VCard style={styles.card}>
              <VInput
                label="Registered Email Address"
                placeholder="you@vyonex.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                leftIcon="mail-outline"
                value={email}
                error={error ?? undefined}
                onChangeText={(v) => {
                  setEmail(v);
                  if (error) setError(null);
                }}
              />

              <VButton
                title={loading ? 'Sending Request...' : 'Send Reset Token'}
                onPress={() => void handleRequestSubmit()}
                loading={loading}
                leftIcon={<Ionicons name="send-outline" size={17} color="#FFFFFF" />}
              />

              <TouchableOpacity
                onPress={() => {
                  setError(null);
                  setStep('RESET');
                }}
                style={styles.switchLinkBtn}
              >
                <Text style={[styles.switchLinkText, { color: theme.secondary }]}>
                  Already have a reset token? Enter Token &amp; New Password →
                </Text>
              </TouchableOpacity>
            </VCard>
          ) : (
            <VCard style={styles.card}>
              {requestMsg && !resetSuccessMsg && (
                <VSuccessBanner title="Recovery Instructions Prepared" subtitle={requestMsg} />
              )}

              {resetSuccessMsg ? (
                <>
                  <VSuccessBanner title="Password Reset Complete" subtitle={resetSuccessMsg} />
                  <VButton
                    title="Return to Sign In"
                    onPress={onBack}
                    leftIcon={<Ionicons name="log-in-outline" size={17} color="#FFFFFF" />}
                  />
                </>
              ) : (
                <>
                  <VInput
                    label="Single-Use Reset Token"
                    placeholder="Paste reset token from your email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    leftIcon="key-outline"
                    value={token}
                    onChangeText={(v) => {
                      setToken(v);
                      if (error) setError(null);
                    }}
                  />
                  <VInput
                    label="New Password (minimum 8 characters)"
                    placeholder="Enter new strong password"
                    secureTextEntry
                    showPasswordToggle
                    autoCapitalize="none"
                    autoCorrect={false}
                    leftIcon="lock-closed-outline"
                    value={newPassword}
                    onChangeText={(v) => {
                      setNewPassword(v);
                      if (error) setError(null);
                    }}
                  />
                  <VInput
                    label="Confirm New Password"
                    placeholder="Re-enter new password"
                    secureTextEntry
                    showPasswordToggle
                    autoCapitalize="none"
                    autoCorrect={false}
                    leftIcon="shield-checkmark-outline"
                    value={confirmPassword}
                    error={error ?? undefined}
                    onChangeText={(v) => {
                      setConfirmPassword(v);
                      if (error) setError(null);
                    }}
                  />

                  <VButton
                    title={loading ? 'Updating Password...' : 'Reset Password'}
                    onPress={() => void handleResetSubmit()}
                    loading={loading}
                    leftIcon={<Ionicons name="checkmark-done-outline" size={17} color="#FFFFFF" />}
                  />

                  <TouchableOpacity
                    onPress={() => {
                      setError(null);
                      setRequestMsg(null);
                      setStep('REQUEST');
                    }}
                    style={styles.switchLinkBtn}
                  >
                    <Text style={[styles.switchLinkText, { color: theme.secondary }]}>
                      ← Request a new reset token
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </VCard>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  banner: {
    borderRadius: RADII.xl,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  bannerSub: { color: '#E2E8F0', fontSize: 12, marginTop: 2, lineHeight: 17 },
  card: { gap: 14, padding: 20 },
  switchLinkBtn: { paddingVertical: 6, alignItems: 'center' },
  switchLinkText: { fontSize: 13, fontWeight: '700' },
});
