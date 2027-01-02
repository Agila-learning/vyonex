import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileViewVisibility } from '@vyonex/shared-types';
import { VButton, VCard, VConfirmModal, VHeader, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { getUserPushDiagnostics, registerUserPushDevice } from '../lib/pushNotifications';
import { PrivacyComplianceCard } from '../components/PrivacyComplianceCard';

export const SettingsScreen: React.FC<{
  onBack: () => void;
  onOpenSubscription?: () => void;
  onOpenLanguagePrefs?: () => void;
  onOpenVerifyEmail?: () => void;
}> = ({ onBack, onOpenSubscription, onOpenLanguagePrefs, onOpenVerifyEmail }) => {
  const { user, logout, logoutAll } = useAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const { showToast } = useVToast();
  const [healthText, setHealthText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [allowMessagesFrom, setAllowMessagesFrom] = useState<
    'EVERYONE' | 'CONNECTIONS_ONLY' | 'FOLLOWERS' | 'NONE'
  >('EVERYONE');
  const [viewVisibility, setViewVisibility] = useState<ProfileViewVisibility>('FULL');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [hideLockScreenPreviews, setHideLockScreenPreviews] = useState(false);
  const [pushStatus, setPushStatus] = useState<{
    activeDeviceCount: number;
    fcmConfigured: boolean;
    activeProviders: string[];
  } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushDiag, setPushDiag] = useState(() => getUserPushDiagnostics());

  const loadPushDiagnostics = async () => {
    setPushDiag(getUserPushDiagnostics());
    try {
      const res = await userApi.notifications.getPushStatus();
      const providers = Array.from(
        new Set((res.data.devices ?? []).filter((d) => d.isActive).map((d) => d.provider)),
      );
      setPushStatus({
        activeDeviceCount: res.data.activeDeviceCount,
        fcmConfigured: res.data.fcmConfigured,
        activeProviders: providers,
      });
    } catch {
      // Ignore transient diagnostics fetch failures
    }
  };

  useEffect(() => {
    void userApi.profiles
      .getMine()
      .then((res) => {
        setAllowMessagesFrom(res.data.privacy?.allowMessagesFrom ?? 'EVERYONE');
        setViewVisibility(res.data.privacy?.profileViewVisibility ?? 'FULL');
      })
      .catch(() => {});
    void userApi.notifications
      .getPreferences()
      .then((res) => {
        setHideLockScreenPreviews(Boolean(res.data.hideLockScreenPreviews));
      })
      .catch(() => {});
    void loadPushDiagnostics();
  }, []);

  const toggleLockScreenPrivacy = async (next: boolean) => {
    setHideLockScreenPreviews(next);
    try {
      await userApi.notifications.updatePreferences({ hideLockScreenPreviews: next });
      showToast(
        next ? 'Lock-screen previews hidden' : 'Lock-screen previews enabled',
        'Optional push alerts will respect your lock-screen privacy preference.',
        'success',
      );
    } catch (err) {
      setHideLockScreenPreviews(!next);
      showToast('Update failed', err instanceof Error ? err.message : 'Unable to save preference', 'error');
    }
  };

  const refreshPushRegistration = async () => {
    setPushBusy(true);
    try {
      await registerUserPushDevice();
      await loadPushDiagnostics();
      const latest = getUserPushDiagnostics();
      showToast(
        latest.registered ? 'Push Notifications Ready' : 'Push Registration Checked',
        latest.lastError
          ? latest.lastError
          : latest.registered
            ? 'Device FCM token synced with FIC VYONEX.'
            : 'Updated local notification permission status.',
        latest.registered ? 'success' : 'info',
      );
    } finally {
      setPushBusy(false);
    }
  };

  const updateDmPolicy = async (
    policy: 'EVERYONE' | 'CONNECTIONS_ONLY' | 'FOLLOWERS' | 'NONE',
  ) => {
    setSavingPrivacy(true);
    try {
      await userApi.profiles.updateMine({ privacy: { allowMessagesFrom: policy } });
      setAllowMessagesFrom(policy);
      showToast('Direct message privacy updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const updateViewerPolicy = async (mode: ProfileViewVisibility) => {
    setSavingPrivacy(true);
    try {
      await userApi.profiles.updateViewPrivacy(mode);
      setViewVisibility(mode);
      showToast('Profile viewing privacy updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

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

        {onOpenVerifyEmail && user && !user.isEmailVerified && (
          <VCard style={styles.card}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Email Verification Required
            </Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              Verify {user.email} by pasting your token or opening your verification link.
            </Text>
            <VButton title="Verify Email Address" onPress={onOpenVerifyEmail} />
          </VCard>
        )}

        {onOpenSubscription && (
          <VCard style={styles.card}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Membership & Billing
            </Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              Manage your 7-day trial, ₹149/month FIC VYONEX Premium subscription, UPI AutoPay mandate, and PDF invoices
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
                Toggle between light and dark FIC VYONEX theme
              </Text>
            </View>
            <Switch value={isDark} onValueChange={toggleTheme} />
          </View>
        </VCard>

        <VCard style={styles.card}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Networking &amp; Messaging Privacy
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Control who can initiate direct messages with you
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(
              [
                { key: 'EVERYONE', label: 'Everyone' },
                { key: 'CONNECTIONS_ONLY', label: 'Connections Only' },
                { key: 'FOLLOWERS', label: 'Followers' },
                { key: 'NONE', label: 'Nobody' },
              ] as const
            ).map((opt) => {
              const active = allowMessagesFrom === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  disabled={savingPrivacy}
                  onPress={() => void updateDmPolicy(opt.key)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? theme.secondary : theme.border,
                    backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: active ? '#FFF' : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.sub, { color: theme.textSecondary, marginTop: 6 }]}>
            How your visits appear in others’ Profile Views
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(
              [
                { key: 'FULL', label: 'Full Profile' },
                { key: 'ROLE_SUMMARY', label: 'Role & Industry' },
                { key: 'PRIVATE', label: 'Anonymous' },
              ] as const
            ).map((opt) => {
              const active = viewVisibility === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  disabled={savingPrivacy}
                  onPress={() => void updateViewerPolicy(opt.key)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? theme.accent : theme.border,
                    backgroundColor: active ? theme.accent : theme.surfaceSubtle,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: active ? '#FFF' : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </VCard>

        <VCard style={styles.card}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Push Notifications &amp; Lock-Screen Privacy
          </Text>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.title, { fontSize: 13, color: theme.textPrimary }]}>
                Hide Lock-Screen Previews
              </Text>
              <Text style={[styles.sub, { color: theme.textSecondary }]}>
                Masks social, message, and reward text on external notifications while keeping
                billing and security alerts intact.
              </Text>
            </View>
            <Switch value={hideLockScreenPreviews} onValueChange={(v) => void toggleLockScreenPrivacy(v)} />
          </View>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Provider: {pushDiag.provider} · Permission: {pushDiag.permissionStatus ?? 'unknown'} · Local
            State: {pushDiag.registered ? 'Registered' : 'Not Registered'}
          </Text>
          {pushStatus && (
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              Active Devices: {pushStatus.activeDeviceCount} · Server FCM:{' '}
              {pushStatus.fcmConfigured ? 'Configured' : 'Unavailable'}
              {pushStatus.activeProviders.length > 0
                ? ` · Providers: ${pushStatus.activeProviders.join(', ')}`
                : ''}
            </Text>
          )}
          {pushDiag.lastError && (
            <Text style={[styles.sub, { color: theme.danger }]}>{pushDiag.lastError}</Text>
          )}
          <VButton
            title="Refresh Push Registration"
            variant="outline"
            loading={pushBusy}
            onPress={() => void refreshPushRegistration()}
          />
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
            onPress={() => setConfirmLogoutAll(true)}
          />
        </VCard>
        <PrivacyComplianceCard />
      </ScrollView>

      <VConfirmModal
        visible={confirmLogoutAll}
        title="Logout From All Devices?"
        description="This revokes your active refresh sessions across every phone and browser."
        confirmLabel="Logout Everywhere"
        destructive
        loading={busy}
        onConfirm={async () => {
          setBusy(true);
          showToast('Sessions Revoked', 'Signing out across all devices.', 'info');
          await logoutAll();
        }}
        onCancel={() => setConfirmLogoutAll(false)}
      />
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
