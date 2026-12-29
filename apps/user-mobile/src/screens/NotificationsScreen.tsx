import React, { useCallback, useEffect, useState } from 'react';
import { Modal, RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotificationItem, NotificationPreferences, SOCKET_EVENTS } from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VCardSkeleton, VEmptyState, VHeader, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { socketManager } from '../lib/socket';

export const NotificationsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, prefRes] = await Promise.all([
        userApi.notifications.list(1, 30),
        userApi.notifications.getPreferences().catch(() => null),
      ]);
      setItems(listRes.data.items);
      if (prefRes) setPrefs(prefRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  const togglePref = async (key: keyof NotificationPreferences, val: boolean) => {
    if (!prefs) return;
    const optimistic = { ...prefs, [key]: val };
    setPrefs(optimistic);
    try {
      const res = await userApi.notifications.updatePreferences({ [key]: val });
      setPrefs(res.data);
    } catch (err) {
      setPrefs(prefs);
      showToast('Update Failed', err instanceof Error ? err.message : 'Unable to save preference', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let mounted = true;
    let activeSocket: Awaited<ReturnType<typeof socketManager.connect>> = null;
    const onNewNotification = (payload: NotificationItem) => {
      if (!mounted || !payload?.id) return;
      if (user?.id && payload.recipientId && payload.recipientId !== user.id) return;
      setItems((prev) =>
        prev.some((existing) => existing.id === payload.id) ? prev : [payload, ...prev],
      );
    };

    void socketManager.connect().then((sock) => {
      if (!mounted || !sock) return;
      activeSocket = sock;
      sock.on(SOCKET_EVENTS.NOTIFICATION_NEW, onNewNotification);
    });

    return () => {
      mounted = false;
      activeSocket?.off(SOCKET_EVENTS.NOTIFICATION_NEW, onNewNotification);
    };
  }, [user?.id]);

  const markRead = async (id: string) => {
    const res = await userApi.notifications.markRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? res.data : n)));
  };

  const markAllRead = async () => {
    await userApi.notifications.markAllRead();
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    showToast('All Read', 'All notifications marked as read.', 'success');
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
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <VButton
                title="Prefs"
                variant="outline"
                onPress={() => setPrefsOpen(true)}
                style={{ height: 34, paddingHorizontal: 10 }}
              />
              <VButton
                title="Mark All Read"
                variant="outline"
                onPress={() => void markAllRead()}
                style={{ height: 34, paddingHorizontal: 10 }}
              />
            </View>
          }
        />

        {error && (
          <VCard style={{ borderColor: theme.danger, gap: 8 }}>
            <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
            <VButton title="Retry" variant="outline" onPress={() => void load()} />
          </VCard>
        )}

        {loading && items.length === 0 ? (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        ) : items.length === 0 && !loading ? (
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

      <Modal visible={prefsOpen} transparent animationType="fade" onRequestClose={() => setPrefsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Notification Preferences
            </Text>
            {prefs ? (
              <View style={{ gap: 8 }}>
                {(
                  [
                    ['socialInteractions', 'Social & Messages'],
                    ['projectUpdates', 'Projects & Milestones'],
                    ['leadAlerts', 'Business CRM & Enquiries'],
                    ['sponsorshipUpdates', 'Campaigns & Sponsorships'],
                    ['translationUpdates', 'AI Translation & Dubbing'],
                    ['rewardUpdates', 'Rewards & Loyalty'],
                    ['marketingEmails', 'Platform Digest Emails'],
                  ] as Array<[keyof NotificationPreferences, string]>
                ).map(([key, label]) => (
                  <View key={key} style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                      {label}
                    </Text>
                    <Switch value={prefs[key]} onValueChange={(v) => void togglePref(key, v)} />
                  </View>
                ))}
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  Billing, moderation, and security notifications always remain enabled.
                </Text>
              </View>
            ) : (
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Loading notification preferences...
              </Text>
            )}
            <VButton title="Done" onPress={() => setPrefsOpen(false)} />
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 14, fontWeight: '700', flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
});
