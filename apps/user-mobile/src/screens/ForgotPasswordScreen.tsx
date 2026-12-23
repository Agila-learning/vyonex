import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VyonexApiError } from '@vyonex/api-client';
import { forgotPasswordSchema } from '@vyonex/validation';
import { VButton, VCard, VHeader, VInput } from '../components/ui';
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
        setError(err.message);
      } else {
        setError('Unable to reach backend server.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader
          title="Reset Password"
          subtitle="Request a secure password reset token"
          onBack={onBack}
        />

        <VCard style={styles.card}>
          <VInput
            label="Registered Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          {error && (
            <View style={[styles.box, { backgroundColor: theme.dangerSoft }]}>
              <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
            </View>
          )}
          {message && (
            <View style={[styles.box, { backgroundColor: theme.successSoft }]}>
              <Text style={{ color: theme.success, fontSize: 13 }}>{message}</Text>
            </View>
          )}

          <VButton title="Send Reset Request" onPress={handleSubmit} loading={loading} />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  card: { gap: 14 },
  box: { padding: 12, borderRadius: 10 },
});
