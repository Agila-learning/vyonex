import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserProfile } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { AdminButton, AdminCard, AdminInput } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminUsersScreen: React.FC = () => {
  const { theme } = useTheme();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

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

  const toggleSuspend = async (u: UserProfile) => {
    const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    await adminMobileApi.admin.updateUser(u.id, {
      status: nextStatus,
      reason: 'Moderated via Admin Mobile',
    });
    await loadUsers();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.heading, { color: theme.textPrimary }]}>User Governance</Text>
        <AdminInput
          placeholder="Search name or email..."
          value={search}
          onChangeText={setSearch}
        />

        {loading && <Text style={{ color: theme.textSecondary }}>Loading users...</Text>}

        {users.map((u) => (
          <AdminCard key={u.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.name, { color: theme.textPrimary }]}>{u.fullName}</Text>
              <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                {u.status}
              </Text>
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
                onPress={() => void toggleSuspend(u)}
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
