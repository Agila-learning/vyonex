import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotificationItem } from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VEmptyState, VHeader } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const NotificationsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.notifications.list(1, 30);
      setItems(res.data.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (id: string) => {
    const res = await userApi.notifications.markRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? res.data : n)));
  };

  const markAllRead = async () => {
    await userApi.notifications.markAllRead();
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Notifications"
          subtitle="Social interactions & moderation updates"
          onBack={onBack}
          rightElement={
            <VButton
              title="Mark All Read"
              variant="outline"
              onPress={() => void markAllRead()}
              style={{ height: 34, paddingHorizontal: 10 }}
            />
          }
        />

        {items.length === 0 && !loading ? (
          <VEmptyState
            icon="notifications-outline"
            title="You are all caught up"
            description="New followers, likes, comments, and video moderation alerts appear here."
          />
        ) : (
          items.map((n) => (
            <TouchableOpacity key={n.id} onPress={() => !n.isRead && void markRead(n.id)}>
              <VCard
                style={{
                  gap: 6,
                  borderColor: n.isRead ? theme.border : theme.secondary,
                  borderWidth: n.isRead ? 1 : 1.5,
                }}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.title, { color: theme.textPrimary }]}>{n.title}</Text>
                  {!n.isRead && <VBadge label="NEW" tone="blue" />}
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{n.message}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {new Date(n.createdAt).toLocaleString()}
                </Text>
              </VCard>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 14, fontWeight: '700', flex: 1 },
});
