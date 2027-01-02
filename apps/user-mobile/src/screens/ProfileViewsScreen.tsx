import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ProfileViewsOverviewResponse, ProfileViewVisibility } from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  VAvatar,
  VBadge,
  VCard,
  VEmptyState,
  VHeader,
  VTintedBand,
  useVToast,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

const VISIBILITY_OPTIONS: Array<{
  key: ProfileViewVisibility;
  label: string;
  desc: string;
}> = [
  { key: 'FULL', label: 'Full Profile', desc: 'Show your name and headline when you view profiles' },
  {
    key: 'ROLE_SUMMARY',
    label: 'Role & Industry',
    desc: 'Show only your role and industry anonymously',
  },
  { key: 'PRIVATE', label: 'Private Mode', desc: 'View profiles completely anonymously' },
];

export const ProfileViewsScreen: React.FC<{
  onBack: () => void;
  onOpenPublicProfile: (userId: string) => void;
}> = ({ onBack, onOpenPublicProfile }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [overview, setOverview] = useState<ProfileViewsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.network.listMyProfileViews(1, 30);
      setOverview(res.data);
    } catch {
      // Transient fetch failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChangeVisibility = async (mode: ProfileViewVisibility) => {
    setSavingPrivacy(true);
    try {
      await userApi.profiles.updateViewPrivacy(mode);
      showToast('Profile viewing privacy updated', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update privacy', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      >
        <VHeader
          title="Profile Views"
          subtitle="Last 30 days viewer insights & your viewer privacy mode"
          onBack={onBack}
        />

        {overview && (
          <>
            <VTintedBand tone="blue" style={styles.summaryRow}>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: theme.textPrimary }]}>
                  {overview.totalViewsLast30d}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Total Views (30d)</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: theme.textPrimary }]}>
                  {overview.uniqueViewersLast30d}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Unique Viewers</Text>
              </View>
            </VTintedBand>

            <VCard style={{ gap: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                Your Profile Viewing Visibility
              </Text>
              {VISIBILITY_OPTIONS.map((opt) => {
                const active = overview.myVisibilityMode === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    disabled={savingPrivacy}
                    onPress={() => void handleChangeVisibility(opt.key)}
                    style={[
                      styles.visOption,
                      {
                        borderColor: active ? theme.secondary : theme.border,
                        backgroundColor: active ? theme.surfaceSubtle : theme.surface,
                      },
                    ]}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={active ? theme.secondary : theme.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                        {opt.label}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textSecondary }}>{opt.desc}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </VCard>

            {overview.items.length === 0 ? (
              <VEmptyState
                icon="eye-outline"
                title="No Recent Profile Views"
                description="Share posts, videos, and job listings to grow your professional reach."
              />
            ) : (
              overview.items.map((item) => (
                <VCard key={item.id}>
                  <TouchableOpacity
                    disabled={!item.viewerId}
                    onPress={() => item.viewerId && onOpenPublicProfile(item.viewerId)}
                    style={styles.viewerRow}
                  >
                    <VAvatar
                      name={item.viewerName}
                      imageUrl={item.viewerAvatarUrl}
                      size="md"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                        {item.viewerName}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        {item.viewerUsername ? `@${item.viewerUsername} · ` : ''}
                        {item.viewerRole ? getRoleLabel(item.viewerRole) : 'Private Viewer'}
                        {item.viewerIndustry ? ` · ${item.viewerIndustry}` : ''}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        Viewed on {new Date(item.viewedAt).toLocaleDateString()}
                      </Text>
                    </View>
                    {item.connectionStatus === 'CONNECTED' && (
                      <VBadge label="Connected" tone="success" />
                    )}
                  </TouchableOpacity>
                </VCard>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14 },
  statBox: { alignItems: 'center', gap: 2 },
  statNum: { fontSize: 22, fontWeight: '800' },
  visOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
