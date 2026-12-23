import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdminAuditLogEntry, HealthCheckResponse } from '@vyonex/shared-types';
import { AdminButton, AdminCard } from '../components/ui';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminApprovalsPlaceholderScreen: React.FC = () => {
  const { theme } = useTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Pending Approvals</Text>
        <AdminCard style={{ gap: 8 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Video, Campaign & Reward Queues (Phase 2–6)
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
            Fast mobile approval workflows for uploaded business videos, sponsorship campaigns, and
            reward redemptions activate in Milestones 2–6. No mock approvals are displayed in Phase
            1.
          </Text>
        </AdminCard>
      </ScrollView>
    </SafeAreaView>
  );
};

export const AdminNotificationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await adminMobileApi.admin.listAuditLogs(1, 20);
        setLogs(res.data.items);
      } catch {
        // Ignore transient fetch errors
      }
    })();
  }, []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          Notifications & Audit Feed
        </Text>
        {logs.length === 0 ? (
          <AdminCard>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              No administrative audit events recorded yet.
            </Text>
          </AdminCard>
        ) : (
          logs.map((log) => (
            <AdminCard key={log.id} style={{ gap: 4 }}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{log.action}</Text>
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
  const { adminUser, logout, logoutAll } = useAdminAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);

  const checkHealth = async () => {
    try {
      const res = await adminMobileApi.health.check();
      setHealth(res.data);
    } catch {
      setHealth(null);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Admin Settings</Text>
        <AdminCard style={{ gap: 6 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            {adminUser?.fullName}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{adminUser?.email}</Text>
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
            Scope: SUPER_ADMIN
          </Text>
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Dark Mode</Text>
            <Switch value={isDark} onValueChange={toggleTheme} />
          </View>
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Backend Health</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
            {adminMobileApi.getBaseUrl()}
          </Text>
          {health && (
            <Text style={{ color: theme.success, fontSize: 12, fontWeight: '600' }}>
              Status: {health.status} · DB: {health.database.status}
            </Text>
          )}
          <AdminButton title="Ping Backend Health" variant="outline" onPress={checkHealth} />
        </AdminCard>

        <AdminCard style={{ gap: 10 }}>
          <AdminButton title="Sign Out" variant="outline" onPress={logout} />
          <AdminButton title="Revoke All Admin Sessions" variant="danger" onPress={logoutAll} />
        </AdminCard>
      </ScrollView>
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
