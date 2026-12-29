import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserProfile } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminConfirmModal,
  AdminEmptyState,
  AdminInput,
  AdminSkeleton,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';
import { AdminRoleVerificationsPanel } from './AdminRoleVerificationsScreen';

export const AdminUsersScreen: React.FC = () => {
  const { theme } = useTheme();
  const [section, setSection] = useState<'directory' | 'verifications'>('directory');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<UserProfile | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminMobileApi.admin.listUsers({
        page: 1,
        limit: 25,
        search: search.trim() || undefined,
      });
      setUsers(res.data.items);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const toggleVerify = async (u: UserProfile) => {
    await adminMobileApi.admin.updateUser(u.id, {
      isVerified: !u.isVerified,
      reason: 'Updated via Admin Mobile',
    });
    await loadUsers();
  };

  const confirmSuspendToggle = async () => {
    if (!suspendTarget) return;
    setActionBusy(true);
    try {
      const nextStatus = suspendTarget.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
      await adminMobileApi.admin.updateUser(suspendTarget.id, {
        status: nextStatus,
        reason: 'Moderated via Admin Mobile',
      });
      setSuspendTarget(null);
      await loadUsers();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>User Governance</Text>
        <View style={styles.segmentRow}>
          {[
            { key: 'directory' as const, label: 'Users Directory' },
            { key: 'verifications' as const, label: 'Role Verifications' },
          ].map((seg) => {
            const active = section === seg.key;
            return (
              <TouchableOpacity
                key={seg.key}
                onPress={() => setSection(seg.key)}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : theme.textPrimary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {seg.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {section === 'verifications' ? (
        <AdminRoleVerificationsPanel />
      ) : (
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadUsers} />}
      >
        <AdminInput
          placeholder="Search name or email..."
          value={search}
          onChangeText={setSearch}
        />

        {loading && users.length === 0 && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={116} />
            <AdminSkeleton height={116} />
          </View>
        )}

        {!loading && users.length === 0 && (
          <AdminEmptyState
            icon="people-outline"
            title="No users found"
            description="Adjust your search query to locate accounts."
          />
        )}

        {users.map((u) => (
          <AdminCard key={u.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.name, { color: theme.textPrimary, flex: 1 }]}>
                {u.fullName}
              </Text>
              <AdminBadge
                label={u.status}
                tone={
                  u.status === 'ACTIVE'
                    ? 'success'
                    : u.status === 'SUSPENDED'
                      ? 'warning'
                      : 'danger'
                }
              />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{u.email}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              Roles: {u.roles.map(getRoleLabel).join(', ')}
            </Text>
            <View style={styles.actions}>
              <AdminButton
                title={u.isVerified ? 'Unverify' : 'Verify'}
                variant="outline"
                onPress={() => void toggleVerify(u)}
                style={{ flex: 1 }}
              />
              <AdminButton
                title={u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                variant={u.status === 'ACTIVE' ? 'danger' : 'primary'}
                onPress={() => setSuspendTarget(u)}
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        ))}

        <AdminConfirmModal
          visible={Boolean(suspendTarget)}
          title={suspendTarget?.status === 'ACTIVE' ? 'Suspend Account?' : 'Activate Account?'}
          description={`Confirm changing ${suspendTarget?.fullName ?? 'user'}'s account status.`}
          confirmLabel={suspendTarget?.status === 'ACTIVE' ? 'Suspend User' : 'Activate User'}
          destructive={suspendTarget?.status === 'ACTIVE'}
          loading={actionBusy}
          onConfirm={() => void confirmSuspendToggle()}
          onCancel={() => setSuspendTarget(null)}
        />
      </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 999, borderWidth: 1, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 15, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
