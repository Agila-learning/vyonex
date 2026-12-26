import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FollowUserItem } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { RADII } from '@vyonex/design-tokens';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { VAvatar, VBadge, VButton, VEmptyState, VSegmentedControl } from './ui';

interface FollowListModalProps {
  visible: boolean;
  userId: string;
  initialTab: 'followers' | 'following';
  title?: string;
  onClose: () => void;
  onSelectUser?: (userId: string) => void;
}

export const FollowListModal: React.FC<FollowListModalProps> = ({
  visible,
  userId,
  initialTab,
  title,
  onClose,
  onSelectUser,
}) => {
  const { user: currentUser } = useAuth();
  const { theme } = useTheme();
  const [tab, setTab] = useState<'followers' | 'following'>(initialTab);
  const [items, setItems] = useState<FollowUserItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
    }
  }, [initialTab, visible]);

  const loadPage = useCallback(
    async (targetTab: 'followers' | 'following', targetPage: number, append: boolean) => {
      if (!userId) return;
      setLoading(true);
      setError(null);
      try {
        const res =
          targetTab === 'followers'
            ? await userApi.social.getFollowers(userId, targetPage, 20)
            : await userApi.social.getFollowing(userId, targetPage, 20);
        setItems((prev) => (append ? [...prev, ...res.data.items] : res.data.items));
        setPage(res.data.pagination.page);
        setTotalPages(res.data.pagination.totalPages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load connections');
      } finally {
        setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (visible) {
      void loadPage(tab, 1, false);
    }
  }, [visible, tab, loadPage]);

  const handleToggleFollow = async (target: FollowUserItem) => {
    setBusyIds((prev) => ({ ...prev, [target.userId]: true }));
    try {
      const res = target.isFollowing
        ? await userApi.social.unfollow(target.userId)
        : await userApi.social.follow(target.userId);
      setItems((prev) =>
        prev.map((row) =>
          row.userId === target.userId
            ? { ...row, isFollowing: res.data.following, followersCount: res.data.followersCount }
            : row,
        ),
      );
    } catch {
      // Ignore transient follow toggle failures
    } finally {
      setBusyIds((prev) => ({ ...prev, [target.userId]: false }));
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
              {title ? `${title} · Network` : 'Professional Network'}
            </Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close connections list">
              <Ionicons name="close" size={24} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <VSegmentedControl
            options={[
              { key: 'followers', label: 'Followers' },
              { key: 'following', label: 'Following' },
            ]}
            selectedKey={tab}
            onSelect={(val) => setTab(val as 'followers' | 'following')}
          />

          {error && (
            <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>{error}</Text>
          )}

          <FlatList
            data={items}
            keyExtractor={(item) => item.userId}
            contentContainerStyle={styles.listContent}
            refreshing={loading && items.length === 0}
            onRefresh={() => void loadPage(tab, 1, false)}
            ListEmptyComponent={
              loading ? null : (
                <VEmptyState
                  icon="people-outline"
                  title={tab === 'followers' ? 'No Followers Yet' : 'Not Following Anyone'}
                  description={
                    tab === 'followers'
                      ? 'Professionals following this account appear here.'
                      : 'Followed creators and businesses appear here.'
                  }
                />
              )
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  onClose();
                  onSelectUser?.(item.userId);
                }}
                style={[styles.userRow, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}
              >
                <VAvatar
                  name={item.fullName}
                  imageUrl={item.avatarUrl}
                  size="md"
                  verified={item.isVerified}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.name, { color: theme.textPrimary }]} numberOfLines={1}>
                      {item.fullName}
                    </Text>
                    {item.isVerified && <VBadge label="Verified" tone="cyan" />}
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }} numberOfLines={1}>
                    @{item.username} · {getRoleLabel(item.activeRole)}
                  </Text>
                </View>
                {currentUser?.id !== item.userId && (
                  <VButton
                    title={item.isFollowing ? 'Following' : 'Follow'}
                    variant={item.isFollowing ? 'outline' : 'primary'}
                    loading={Boolean(busyIds[item.userId])}
                    onPress={() => void handleToggleFollow(item)}
                    style={{ minHeight: 34, paddingHorizontal: 12 }}
                  />
                )}
              </TouchableOpacity>
            )}
            ListFooterComponent={
              page < totalPages ? (
                <VButton
                  title="Load More"
                  variant="outline"
                  loading={loading}
                  onPress={() => void loadPage(tab, page + 1, true)}
                />
              ) : null
            }
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    minHeight: 360,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 17, fontWeight: '800', flex: 1 },
  listContent: { gap: 10, paddingBottom: 24 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  name: { fontSize: 14, fontWeight: '700' },
});
