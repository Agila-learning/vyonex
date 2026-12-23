import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ProfessionalProfile } from '@vyonex/shared-types';
import { formatCompactCount, formatLocation, getInitials, getRoleLabel } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const PublicProfileScreen: React.FC<{
  userId: string;
  onBack: () => void;
  onOpenChat?: (conversationId: string) => void;
}> = ({ userId, onBack, onOpenChat }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [profile, setProfile] = useState<ProfessionalProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.profiles.getByIdOrUsername(userId);
      setProfile(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load creator profile');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleFollow = async () => {
    if (!profile) return;
    setError(null);
    try {
      const res = profile.isFollowing
        ? await userApi.social.unfollow(profile.userId)
        : await userApi.social.follow(profile.userId);
      setProfile({
        ...profile,
        isFollowing: res.data.following,
        followersCount: res.data.followersCount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update follow status');
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title={profile ? `@${profile.username}` : 'Creator Profile'} onBack={onBack} />
        {error && (
          <VCard style={{ borderColor: theme.danger }}>
            <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
          </VCard>
        )}
        {profile && (
          <>
            <VCard style={{ gap: 12 }}>
              <View style={styles.row}>
                <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
                  <Text style={styles.avatarText}>{getInitials(profile.fullName)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.name, { color: theme.textPrimary }]}>
                      {profile.fullName}
                    </Text>
                    {profile.isVerified && (
                      <Ionicons name="checkmark-circle" size={16} color={theme.secondary} />
                    )}
                  </View>
                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>
                    {getRoleLabel(profile.activeRole)}
                    {profile.industry ? ` · ${profile.industry}` : ''}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {formatLocation(profile.location)}
                  </Text>
                </View>
              </View>

              {profile.bio && (
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{profile.bio}</Text>
              )}

              <View style={styles.statsRow}>
                <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                  {formatCompactCount(profile.followersCount)} Followers
                </Text>
                <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                  {formatCompactCount(profile.followingCount)} Following
                </Text>
                <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                  {formatCompactCount(profile.publishedVideosCount)} Videos
                </Text>
              </View>

              {user?.id !== profile.userId && (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <VButton
                    title={profile.isFollowing ? 'Following' : 'Follow Creator'}
                    variant={profile.isFollowing ? 'outline' : 'primary'}
                    onPress={() => void toggleFollow()}
                    style={{ flex: 1 }}
                  />
                  {onOpenChat && (
                    <VButton
                      title="Message"
                      variant="secondary"
                      onPress={async () => {
                        setError(null);
                        try {
                          const res = await userApi.messages.createOrGetDirectConversation(profile.userId);
                          onOpenChat(res.data.id);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Unable to start conversation');
                        }
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              )}
            </VCard>

            {profile.skills.length > 0 && (
              <VCard style={{ gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                  Expertise
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {profile.skills.map((s) => (
                    <VBadge key={s} label={s} tone="violet" />
                  ))}
                </View>
              </VCard>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  name: { fontSize: 18, fontWeight: '700' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
});
