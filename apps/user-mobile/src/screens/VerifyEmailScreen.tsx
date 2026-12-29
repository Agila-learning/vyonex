import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { verifyEmailSchema } from '@vyonex/validation';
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
  const [token, setToken] = useState(initialToken?.trim() ?? '');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const autoSubmittedTokenRef = useRef<string | null>(null);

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
    setResendMsg(null);
    setResending(true);
    try {
      const res = await userApi.auth.resendVerification();
      if (res.data.alreadyVerified) {
        await refreshSession().catch(() => {});
        setSuccessMsg('Your email address is already verified.');
      } else if (res.data.cooldownActive) {
        setResendMsg(
          'A verification email was recently generated. Check your inbox or wait a minute before requesting another.',
        );
      } else {
        setResendMsg(
          'Verification instructions have been sent. Check your inbox for the deep link or token.',
        );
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
                {resendMsg && <VSuccessBanner title="Verification Sent" subtitle={resendMsg} />}

                <VButton
                  title="Verify Email"
                  loading={loading}
                  disabled={loading || resending}
                  onPress={() => void handleVerify()}
                />

                {isAuthenticated && (
                  <VButton
                    title="Resend Verification Email"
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
