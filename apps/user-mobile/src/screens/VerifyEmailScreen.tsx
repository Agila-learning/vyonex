import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { verifyEmailOtpSchema, verifyEmailSchema } from '@vyonex/validation';
import { VBadge, VButton, VCard, VHeader, VInput, VSuccessBanner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface VerifyEmailScreenProps {
  onBack: () => void;
  initialToken?: string | null;
}

export const VerifyEmailScreen: React.FC<VerifyEmailScreenProps> = ({
  onBack,
  initialToken,
}) => {
  const { user, isAuthenticated, refreshSession } = useAuth();
  const { theme } = useTheme();
  const [otp, setOtp] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [token, setToken] = useState(initialToken?.trim() ?? '');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<{ title: string; text: string } | null>(null);
  const autoSubmittedTokenRef = useRef<string | null>(null);

  const handleRequestOtp = async () => {
    if (!isAuthenticated || otpSending) return;
    setError(null);
    setResendInfo(null);
    setOtpSending(true);
    try {
      const res = await userApi.auth.requestEmailOtp();
      if (res.data.alreadyVerified) {
        await refreshSession().catch(() => {});
        setSuccessMsg('Your email address is already verified.');
      } else if (res.data.cooldownActive) {
        setResendInfo({
          title: 'OTP Cooldown Active',
          text: 'An OTP was just sent. Check your inbox/spam or wait 60 seconds before requesting another.',
        });
      } else {
        setResendInfo({
          title: 'OTP Sent',
          text: 'A 6-digit verification OTP has been sent to your email.',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send email OTP right now.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!isAuthenticated || otpBusy) return;
    setError(null);
    setSuccessMsg(null);
    const parsed = verifyEmailOtpSchema.safeParse({ otp: otp.trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid 6-digit OTP.');
      return;
    }
    setOtpBusy(true);
    try {
      await userApi.auth.verifyEmailOtp(parsed.data.otp);
      await refreshSession().catch(() => {});
      setSuccessMsg('Your email has been verified via OTP!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired email OTP.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerify = useCallback(
    async (candidateToken?: string) => {
      const value = (candidateToken ?? token).trim();
      setError(null);
      setSuccessMsg(null);

      const parsed = verifyEmailSchema.safeParse({ token: value });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Enter a valid email verification token.');
        return;
      }

      setLoading(true);
      try {
        await userApi.auth.verifyEmail(parsed.data.token);
        if (isAuthenticated) {
          await refreshSession().catch(() => {});
        }
        setSuccessMsg('Your email address has been verified successfully.');
      } catch (err) {
        if (err instanceof VyonexApiError) {
          if (err.code === 'INVALID_VERIFICATION_TOKEN') {
            setError(
              'This verification token is invalid, expired, or has already been used. Request a fresh verification email if needed.',
            );
          } else {
            setError(err.message);
          }
        } else {
          setError('Unable to reach backend server to verify email.');
        }
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated, refreshSession, token],
  );

  useEffect(() => {
    const incoming = initialToken?.trim();
    if (!incoming || user?.isEmailVerified) return;
    setToken(incoming);
    if (autoSubmittedTokenRef.current !== incoming) {
      autoSubmittedTokenRef.current = incoming;
      void handleVerify(incoming);
    }
  }, [initialToken, user?.isEmailVerified, handleVerify]);

  const handleResend = async () => {
    if (!isAuthenticated || resending) return;
    setError(null);
    setResendInfo(null);
    setResending(true);
    try {
      const res = await userApi.auth.resendVerification();
      if (res.data.alreadyVerified) {
        await refreshSession().catch(() => {});
        setSuccessMsg('Your email address is already verified.');
      } else if (res.data.cooldownActive) {
        setResendInfo({
          title: 'Please Wait 60 Seconds',
          text: 'A verification link was sent recently. Check your inbox/spam or wait 60 seconds before requesting another.',
        });
      } else {
        setResendInfo({
          title: 'Verification Email Sent',
          text: 'Check your inbox for the verification link or copy the token below.',
        });
      }
    } catch (err) {
      if (err instanceof VyonexApiError) {
        setError(err.message);
      } else {
        setError('Unable to request verification email right now.');
      }
    } finally {
      setResending(false);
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
            title="Email Verification"
            subtitle="Confirm ownership of your business email"
            onBack={onBack}
          />

          <LinearGradient colors={['#14213D', '#356DF3']} style={[styles.banner, SHADOWS.md]}>
            <View style={styles.iconBadge}>
              <Ionicons
                name={user?.isEmailVerified ? 'shield-checkmark-outline' : 'mail-unread-outline'}
                size={22}
                color="#35C9D0"
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.bannerTitle}>
                {user?.isEmailVerified ? 'Email Verified' : 'Verify Your Email Address'}
              </Text>
              <Text style={styles.bannerSub}>
                {user?.email
                  ? `Account: ${user.email}`
                  : 'Open your verification link or paste the verification token below.'}
              </Text>
            </View>
          </LinearGradient>

          <VCard style={styles.card}>
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: theme.textPrimary }]}>Status</Text>
              <VBadge
                label={user?.isEmailVerified ? 'Verified' : 'Pending Verification'}
                tone={user?.isEmailVerified ? 'success' : 'warning'}
              />
            </View>

            {user?.isEmailVerified ? (
              <VSuccessBanner
                title="Account Email Verified"
                subtitle="Your business email verification is complete."
              />
            ) : (
              <>
                {isAuthenticated && (
                  <View style={{ gap: 10 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                      Quick 6-Digit Email OTP
                    </Text>
                    <VInput
                      label="6-Digit Email OTP"
                      placeholder="123456"
                      keyboardType="number-pad"
                      maxLength={6}
                      leftIcon="keypad-outline"
                      value={otp}
                      onChangeText={(v) => {
                        setOtp(v.replace(/\D+/g, '').slice(0, 6));
                        if (error) setError(null);
                      }}
                    />
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <VButton
                        title="Send OTP"
                        variant="outline"
                        loading={otpSending}
                        disabled={otpBusy || otpSending}
                        onPress={() => void handleRequestOtp()}
                        style={{ flex: 1 }}
                      />
                      <VButton
                        title="Verify OTP"
                        loading={otpBusy}
                        disabled={otpBusy || otpSending}
                        onPress={() => void handleVerifyOtp()}
                        style={{ flex: 1 }}
                      />
                    </View>
                    <View style={{ borderTopWidth: 1, borderColor: theme.border, marginVertical: 4 }} />
                  </View>
                )}

                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Or Paste Verification Link Token
                </Text>
                <VInput
                  label="Verification Token"
                  placeholder="Paste verification token from your email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  leftIcon="key-outline"
                  value={token}
                  error={error ?? undefined}
                  onChangeText={(v) => {
                    setToken(v);
                    if (error) setError(null);
                  }}
                />

                {successMsg && <VSuccessBanner title="Verified" subtitle={successMsg} />}
                {resendInfo && <VSuccessBanner title={resendInfo.title} subtitle={resendInfo.text} />}

                <VButton
                  title="Verify Email Token"
                  loading={loading}
                  disabled={loading || resending}
                  onPress={() => void handleVerify()}
                />

                {isAuthenticated && (
                  <VButton
                    title="Resend Verification Link"
                    variant="outline"
                    loading={resending}
                    disabled={loading || resending}
                    onPress={() => void handleResend()}
                  />
                )}
              </>
            )}
          </VCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  banner: {
    borderRadius: RADII.lg,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  bannerSub: { color: '#CBD5E1', fontSize: 12, lineHeight: 17 },
  card: { gap: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusLabel: { fontSize: 14, fontWeight: '700' },
});
