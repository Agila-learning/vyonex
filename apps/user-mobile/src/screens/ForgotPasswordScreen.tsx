import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { forgotPasswordSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput, VSuccessBanner } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const ForgotPasswordScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    setMessage(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email');
      return;
    }

    setLoading(true);
    try {
      const res = await userApi.auth.forgotPassword(parsed.data.email);
      setMessage(res.message);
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
            subtitle="Reset access to your FIC VYONEX account"
            onBack={onBack}
          />

          <LinearGradient colors={['#14213D', '#356DF3']} style={[styles.banner, SHADOWS.md]}>
            <View style={styles.iconBadge}>
              <Ionicons name="key-outline" size={22} color="#35C9D0" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>Password Reset Request</Text>
              <Text style={styles.bannerSub}>
                We will verify your email and generate a secure time-limited reset request.
              </Text>
            </View>
          </LinearGradient>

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

            {message && <VSuccessBanner title="Reset Request Sent" subtitle={message} />}

            <VButton
              title={loading ? 'Sending Request...' : 'Send Reset Request'}
              onPress={handleSubmit}
              loading={loading}
              leftIcon={<Ionicons name="send-outline" size={17} color="#FFFFFF" />}
            />
          </VCard>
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
});
