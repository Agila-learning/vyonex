import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  AdminAuditLogEntry,
  AdminMfaSetupResponse,
  AdminOperationsHealthResponse,
  HealthCheckResponse,
  NotificationItem,
  PERMISSIONS,
} from '@vyonex/shared-types';
import { AdminBadge, AdminButton, AdminCard, AdminConfirmModal, AdminEmptyState, AdminInput, AdminSkeleton } from '../components/ui';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';
import { resolveAdminNotificationRoute } from '../lib/notificationRouting';
import { getAdminPushDiagnostics, registerAdminPushDevice } from '../lib/pushNotifications';

export const AdminApprovalsPlaceholderScreen: React.FC = () => {
  const { theme } = useTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Approval Queues</Text>
        <AdminEmptyState
          icon="shield-checkmark-outline"
          title="Use Active Moderation Tabs"
          description="Use Approvals, Projects, Sponsors, and Rewards tabs in the bottom bar to moderate live queues."
        />
      </ScrollView>
    </SafeAreaView>
  );
};

export const AdminNotificationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<{
    navigate: (tab: string, params?: Record<string, unknown>) => void;
  }>();
  const [tab, setTab] = useState<'alerts' | 'audit'>('alerts');
  const [alerts, setAlerts] = useState<NotificationItem[]>([]);
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [notifRes, logRes] = await Promise.all([
        adminMobileApi.notifications.list(1, 30).catch(() => null),
        adminMobileApi.admin.listAuditLogs(1, 20).catch(() => null),
      ]);
      if (notifRes) setAlerts(notifRes.data.items);
      if (logRes) setLogs(logRes.data.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenAlert = async (item: NotificationItem) => {
    if (!item.isRead) {
      await adminMobileApi.notifications.markRead(item.id).catch(() => {});
      setAlerts((prev) => prev.map((a) => (a.id === item.id ? { ...a, isRead: true } : a)));
    }
    const target = resolveAdminNotificationRoute({
      type: item.type,
      entityType: item.entityType,
      entityId: item.entityId,
      notificationId: item.id,
    });
    if (target) {
      navigation.navigate(target.tab, target.screen ? { screen: target.screen } : undefined);
    }
  };

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.heading, { color: theme.textPrimary }]}>
            Admin Alerts &amp; Audit Feed
          </Text>
          {alerts.some((a) => !a.isRead) && (
            <TouchableOpacity
              onPress={async () => {
                await adminMobileApi.notifications.markAllRead().catch(() => {});
                setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true })));
              }}
            >
              <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                Mark All Read
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['alerts', `Inbox Alerts (${alerts.filter((a) => !a.isRead).length} unread)`],
              ['audit', `Security Audit (${logs.length})`],
            ] as const
          ).map(([k, label]) => {
            const active = tab === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setTab(k)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1,
                  backgroundColor: active ? theme.secondary : theme.surface,
                  borderColor: active ? theme.secondary : theme.border,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFF' : theme.textPrimary }}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && alerts.length === 0 && logs.length === 0 ? (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={72} />
            <AdminSkeleton height={72} />
          </View>
        ) : tab === 'alerts' ? (
          alerts.length === 0 ? (
            <AdminEmptyState
              icon="notifications-outline"
              title="No Admin Alerts Yet"
              description="Pending video uploads, role verifications, and critical moderation alerts appear here."
            />
          ) : (
            alerts.map((item) => (
              <TouchableOpacity key={item.id} activeOpacity={0.85} onPress={() => void handleOpenAlert(item)}>
                <AdminCard
                  style={{
                    gap: 6,
                    borderColor: item.isRead ? theme.border : theme.secondary,
                    borderWidth: item.isRead ? 1 : 1.5,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <AdminBadge
                      label={item.entityType ?? item.type}
                      tone={item.isRead ? 'navy' : 'blue'}
                    />
                    <Text style={{ color: theme.textMuted, fontSize: 10.5 }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </Text>
                  </View>
                  <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{item.message}</Text>
                </AdminCard>
              </TouchableOpacity>
            ))
          )
        ) : logs.length === 0 ? (
          <AdminEmptyState
            icon="notifications-outline"
            title="No Audit Events Yet"
            description="Administrative logins, user moderations, and security actions appear here."
          />
        ) : (
          logs.map((log) => (
            <AdminCard key={log.id} style={{ gap: 6 }}>
              <AdminBadge label={log.action} tone="navy" />
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                {log.actorEmail} · {log.targetType}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                {new Date(log.createdAt).toLocaleString()}
              </Text>
            </AdminCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export const AdminSettingsScreen: React.FC = () => {
  const { adminUser, permissions, refreshSession, logout, logoutAll } = useAdminAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [opsHealth, setOpsHealth] = useState<AdminOperationsHealthResponse | null>(null);
  const [opsLoading, setOpsLoading] = useState(false);
  const [pushDiag, setPushDiag] = useState(() => getAdminPushDiagnostics());
  const [pushStatus, setPushStatus] = useState<{
    activeDeviceCount: number;
    fcmConfigured: boolean;
  } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const loadPushDiagnostics = async () => {
    setPushDiag(getAdminPushDiagnostics());
    try {
      const res = await adminMobileApi.notifications.getPushStatus();
      setPushStatus({
        activeDeviceCount: res.data.activeDeviceCount,
        fcmConfigured: res.data.fcmConfigured,
      });
    } catch {
      // Ignore transient status fetch error
    }
  };

  useEffect(() => {
    void loadPushDiagnostics();
  }, []);

  const refreshPushRegistration = async () => {
    setPushBusy(true);
    try {
      await registerAdminPushDevice();
      await loadPushDiagnostics();
    } finally {
      setPushBusy(false);
    }
  };
  const [mfaSetup, setMfaSetup] = useState<AdminMfaSetupResponse | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaStatusMsg, setMfaStatusMsg] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const canViewOps = permissions.includes(PERMISSIONS.ADMIN_DASHBOARD_VIEW);

  const checkHealth = useCallback(async () => {
    setOpsLoading(true);
    try {
      const [hRes, opsRes] = await Promise.all([
        adminMobileApi.health.check(),
        canViewOps ? adminMobileApi.admin.getOperationsHealth() : Promise.resolve(null),
      ]);
      setHealth(hRes.data);
      if (opsRes) setOpsHealth(opsRes.data);
    } catch {
      setHealth(null);
    } finally {
      setOpsLoading(false);
    }
  }, [canViewOps]);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const handleSetupMfa = async () => {
    setMfaBusy(true);
    setMfaStatusMsg(null);
    try {
      const res = await adminMobileApi.admin.setupMfa();
      setMfaSetup(res.data);
      setMfaCode('');
    } catch (err) {
      setMfaStatusMsg(err instanceof Error ? err.message : 'Unable to start MFA setup');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleEnableMfa = async () => {
    setMfaBusy(true);
    setMfaStatusMsg(null);
    try {
      await adminMobileApi.admin.enableMfa(mfaCode.trim());
      setMfaSetup(null);
      setMfaCode('');
      await refreshSession();
      setMfaStatusMsg('TOTP MFA enabled for Super Admin login.');
    } catch (err) {
      setMfaStatusMsg(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    setMfaBusy(true);
    setMfaStatusMsg(null);
    try {
      await adminMobileApi.admin.disableMfa(mfaCode.trim());
      setMfaCode('');
      await refreshSession();
      setMfaStatusMsg('TOTP MFA disabled.');
    } catch (err) {
      setMfaStatusMsg(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setMfaBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Admin Settings</Text>
        <AdminCard style={{ gap: 8 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            {adminUser?.fullName}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{adminUser?.email}</Text>
          <AdminBadge label="Scope: SUPER_ADMIN" tone="violet" />
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Dark Mode</Text>
            <Switch value={isDark} onValueChange={toggleTheme} />
          </View>
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Super Admin TOTP MFA
            </Text>
            <AdminBadge
              label={adminUser?.adminMfaEnabled ? 'ENABLED' : 'OFF'}
              tone={adminUser?.adminMfaEnabled ? 'success' : 'warning'}
            />
          </View>
          {mfaStatusMsg && (
            <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>
              {mfaStatusMsg}
            </Text>
          )}
          {!adminUser?.adminMfaEnabled ? (
            <>
              <AdminButton
                title={mfaSetup ? 'Regenerate Setup Secret' : 'Initiate MFA Setup'}
                variant="outline"
                loading={mfaBusy}
                onPress={() => void handleSetupMfa()}
              />
              {mfaSetup && (
                <View style={{ gap: 8 }}>
                  <Text selectable style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    Secret Key: {mfaSetup.secret}
                  </Text>
                  <AdminInput
                    label="Verify 6-Digit Authenticator Code"
                    value={mfaCode}
                    onChangeText={(txt) => setMfaCode(txt.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <AdminButton
                    title="Verify & Enable MFA"
                    loading={mfaBusy}
                    onPress={() => void handleEnableMfa()}
                  />
                </View>
              )}
            </>
          ) : (
            <View style={{ gap: 8 }}>
              <AdminInput
                label="Enter 6-Digit Code to Disable MFA"
                value={mfaCode}
                onChangeText={(txt) => setMfaCode(txt.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
              />
              <AdminButton
                title="Disable TOTP MFA"
                variant="danger"
                loading={mfaBusy}
                onPress={() => void handleDisableMfa()}
              />
            </View>
          )}
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Operational &amp; Worker Health
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
            {adminMobileApi.getBaseUrl()}
          </Text>
          {health && (
            <Text style={{ color: theme.success, fontSize: 12, fontWeight: '600' }}>
              API: {health.status} · DB: {health.database.status}
            </Text>
          )}
          {opsHealth && (
            <View style={{ gap: 4 }}>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Storage: {opsHealth.storage?.driver ?? 'local'} ({opsHealth.storage?.status ?? 'ok'}) · Memory: {opsHealth.memoryMb.heapUsed} MB
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Translation Queue: {opsHealth.queues.translationQueued} queued · {opsHealth.queues.translationFailed} failed
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Requests: {opsHealth.monitoring.totalRequests} · 5xx: {opsHealth.monitoring.total5xxErrors} · Auth fails (15m): {opsHealth.monitoring.authFailuresLast15m}
              </Text>
              {opsHealth.workers.map((w) => (
                <Text key={`${w.workerKey}-${w.instanceId}`} style={{ color: theme.textMuted, fontSize: 11 }}>
                  Worker {w.workerKey}: {w.status} ({w.processedCount} ok / {w.failedCount} err)
                </Text>
              ))}
            </View>
          )}
          <AdminButton
            title="Refresh Health & Workers"
            variant="outline"
            loading={opsLoading}
            onPress={() => void checkHealth()}
          />
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Push Notification Readiness
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
            Provider: {pushDiag.provider} · Permission: {pushDiag.permissionStatus ?? 'unknown'} · Local:{' '}
            {pushDiag.registered ? 'Registered' : 'Not Registered'}
          </Text>
          {pushStatus && (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Registered Admin Devices: {pushStatus.activeDeviceCount} · Server FCM:{' '}
              {pushStatus.fcmConfigured ? 'Configured' : 'Unavailable'}
            </Text>
          )}
          {pushDiag.lastError && (
            <Text style={{ color: theme.danger, fontSize: 12 }}>{pushDiag.lastError}</Text>
          )}
          <AdminButton
            title="Refresh Admin Push Token"
            variant="outline"
            loading={pushBusy}
            onPress={() => void refreshPushRegistration()}
          />
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <AdminButton title="Sign Out" variant="outline" onPress={logout} />
          <AdminButton
            title="Revoke All Admin Sessions"
            variant="danger"
            onPress={() => setConfirmRevoke(true)}
          />
        </AdminCard>
      </ScrollView>

      <AdminConfirmModal
        visible={confirmRevoke}
        title="Revoke All Admin Sessions?"
        description="This immediately signs out all Super Admin devices."
        confirmLabel="Revoke Sessions"
        destructive
        onConfirm={() => {
          setConfirmRevoke(false);
          void logoutAll();
        }}
        onCancel={() => setConfirmRevoke(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
