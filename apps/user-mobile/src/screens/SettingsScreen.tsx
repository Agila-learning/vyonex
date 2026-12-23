import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VButton, VCard, VHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const SettingsScreen: React.FC<{
  onBack: () => void;
  onOpenSubscription?: () => void;
  onOpenLanguagePrefs?: () => void;
}> = ({ onBack, onOpenSubscription, onOpenLanguagePrefs }) => {
  const { user, logout, logoutAll } = useAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const [healthText, setHealthText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checkHealth = async () => {
    try {
      const res = await userApi.health.check();
      setHealthText(`Connected (${res.data.database.status}) · Env: ${res.data.environment}`);
    } catch (err) {
      setHealthText(err instanceof Error ? err.message : 'Unable to reach backend');
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader title="Settings" subtitle={user?.email} onBack={onBack} />

        {onOpenSubscription && (
          <VCard style={styles.card}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Membership & Billing
            </Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              Manage your 7-day trial, ₹149/month VYONEX Premium subscription, UPI AutoPay mandate, and PDF invoices
            </Text>
            <VButton title="Open Subscription & Billing" onPress={onOpenSubscription} />
          </VCard>
        )}

        {onOpenLanguagePrefs && (
          <VCard style={styles.card}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Multilingual Subtitles & Audio
            </Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              Set your preferred subtitle language, fallback language, and AI audio track preferences
            </Text>
            <VButton title="Language Preferences & Quotas" variant="outline" onPress={onOpenLanguagePrefs} />
          </VCard>
        )}

        <VCard style={styles.card}>
          <View style={styles.row}>
            <View>
              <Text style={[styles.title, { color: theme.textPrimary }]}>Dark Appearance</Text>
              <Text style={[styles.sub, { color: theme.textSecondary }]}>
                Toggle between light and dark VYONEX theme
              </Text>
            </View>
            <Switch value={isDark} onValueChange={toggleTheme} />
          </View>
        </VCard>

        <VCard style={styles.card}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Backend Connectivity</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>{userApi.getBaseUrl()}</Text>
          {healthText && (
            <Text style={[styles.health, { color: theme.secondary }]}>{healthText}</Text>
          )}
          <VButton title="Check API Health" variant="outline" onPress={checkHealth} />
        </VCard>

        <VCard style={styles.card}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Session Security</Text>
          <VButton
            title="Sign Out (This Device)"
            variant="outline"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await logout();
            }}
          />
          <VButton
            title="Logout From All Devices"
            variant="danger"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await logoutAll();
            }}
          />
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  card: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  health: { fontSize: 12, fontWeight: '600' },
});
