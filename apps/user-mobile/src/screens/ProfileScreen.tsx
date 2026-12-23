import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ProfessionalProfile, RewardWallet, VideoItem } from '@vyonex/shared-types';
import {
  formatCompactCount,
  formatLocation,
  getInitials,
  getRoleLabel,
} from '@vyonex/shared-utils';
import { RewardBadge } from '../components/RewardBadge';
import { VBadge, VButton, VCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ProfileScreenProps {
  onOpenSettings: () => void;
  onEditProfile: () => void;
  onEditRoles: () => void;
  onOpenSavedVideos: () => void;
  onOpenNotifications: () => void;
  onOpenMessages: () => void;
  onOpenCreatorHub?: () => void;
  onOpenBrandProfile?: () => void;
  onOpenSubscription?: () => void;
  onOpenRewards?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onOpenSettings,
  onEditProfile,
  onEditRoles,
  onOpenSavedVideos,
  onOpenNotifications,
  onOpenMessages,
  onOpenCreatorHub,
  onOpenBrandProfile,
  onOpenSubscription,
  onOpenRewards,
}) => {
  const { user, switchRole } = useAuth();
  const { theme } = useTheme();
  const [profile, setProfile] = useState<ProfessionalProfile | null>(null);
  const [wallet, setWallet] = useState<RewardWallet | null>(null);
  const [myVideos, setMyVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [profRes, vidRes, walRes] = await Promise.all([
        userApi.profiles.getMine(),
        userApi.videos.getMine(1, 10),
        userApi.rewards.getWallet().catch(() => null),
      ]);
      setProfile(profRes.data);
      setMyVideos(vidRes.data.items);
      if (walRes) setWallet(walRes.data);
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;

  const activeRole = user.activeRole;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <View style={styles.topRow}>
          <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>
            {profile ? `@${profile.username}` : 'Business Profile'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={onOpenNotifications}
              style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="notifications-outline" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onOpenSettings}
              style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="settings-outline" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <VCard style={styles.profileCard}>
          {profile?.coverImageUrl ? (
            <Image source={{ uri: profile.coverImageUrl }} style={styles.coverImg} />
          ) : (
            <View style={[styles.coverFallback, { backgroundColor: theme.primary }]} />
          )}

          <View style={styles.avatarRow}>
            {profile?.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImg} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: theme.secondary }]}>
                <Text style={styles.avatarText}>{getInitials(user.fullName)}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: theme.textPrimary }]}>{user.fullName}</Text>
                {user.isVerified && (
                  <Ionicons name="checkmark-circle" size={18} color={theme.secondary} />
                )}
                {wallet && wallet.achievementsVisibleOnProfile && (
                  <RewardBadge level={wallet.currentLevel} compact />
                )}
              </View>
              <Text style={[styles.meta, { color: theme.secondary }]}>
                {getRoleLabel(activeRole)}
                {profile?.professionalCategory ? ` · ${profile.professionalCategory}` : ''}
              </Text>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {formatLocation(profile?.location ?? user.location)}
              </Text>
            </View>
          </View>

          {/* Followers / Following / Videos Stats */}
          <View style={[styles.statsBar, { borderColor: theme.border }]}>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatCompactCount(profile?.followersCount ?? 0)}
              </Text>
              <Text style={[styles.statLbl, { color: theme.textSecondary }]}>Followers</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatCompactCount(profile?.followingCount ?? 0)}
              </Text>
              <Text style={[styles.statLbl, { color: theme.textSecondary }]}>Following</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatCompactCount(profile?.publishedVideosCount ?? 0)}
              </Text>
              <Text style={[styles.statLbl, { color: theme.textSecondary }]}>Videos</Text>
            </View>
          </View>

          {(profile?.bio || user.bio) && (
            <Text style={[styles.bio, { color: theme.textSecondary }]}>
              {profile?.bio ?? user.bio}
            </Text>
          )}

          <View style={styles.actionRow}>
            <VButton title="Edit Profile" variant="outline" onPress={onEditProfile} style={{ flex: 1 }} />
            <VButton title="Manage Roles" onPress={onEditRoles} style={{ flex: 1 }} />
          </View>
        </VCard>

        {/* Role-Specific Business Presentation */}
        {(activeRole === 'COMPANY_OWNER' ||
          activeRole === 'PROJECT_OWNER' ||
          activeRole === 'SPONSOR' ||
          activeRole === 'BRAND_ADVERTISER' ||
          activeRole === 'SPONSORSHIP_MANAGER' ||
          activeRole === 'CAMPAIGN_MANAGER') && (
          <VCard style={{ gap: 6 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {activeRole === 'SPONSOR' ? 'Sponsor & Brand Identity' : 'Company Overview'}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Organization: {profile?.companyDetails?.companyName || user.businessName || 'Not set'}
            </Text>
            {profile?.companyDetails?.teamSize && (
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Team Size: {profile.companyDetails.teamSize} · HQ:{' '}
                {profile.companyDetails.headquarters || '—'}
              </Text>
            )}
            {profile?.website && (
              <Text style={{ color: theme.secondary, fontSize: 12 }}>{profile.website}</Text>
            )}
          </VCard>
        )}

        {(activeRole === 'FREELANCER' ||
          activeRole === 'INFLUENCER' ||
          activeRole === 'CONTENT_CREATOR' ||
          activeRole === 'MARKETING_PARTNER') && (
          <VCard style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              {activeRole === 'INFLUENCER' ? 'Creator Showcase & Portfolio' : 'Skills & Portfolio'}
            </Text>
            <View style={styles.tagWrap}>
              {(profile?.skills ?? user.skills).length > 0 ? (
                (profile?.skills ?? user.skills).map((skill) => (
                  <VBadge key={skill} label={skill} tone="violet" />
                ))
              ) : (
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>Add skills in Edit Profile</Text>
              )}
            </View>
            {(profile?.portfolio ?? []).map((item) => (
              <View
                key={item.id}
                style={[styles.portfolioRow, { borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  {item.title}
                </Text>
                {item.description && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {item.description}
                  </Text>
                )}
              </View>
            ))}
          </VCard>
        )}

        {/* Active Role Switcher */}
        <VCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Switch Active Role
          </Text>
          <View style={styles.tagWrap}>
            {user.roles.map((role) => (
              <TouchableOpacity key={role} onPress={() => void switchRole(role)}>
                <VBadge
                  label={`${getRoleLabel(role)}${role === user.activeRole ? ' (Active)' : ''}`}
                  tone={role === user.activeRole ? 'blue' : 'cyan'}
                />
              </TouchableOpacity>
            ))}
          </View>
        </VCard>

        <VCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Messages, Sponsorships & Library
          </Text>
          {onOpenSubscription && (
            <VButton title="VYONEX Premium & UPI AutoPay" onPress={onOpenSubscription} />
          )}
          {onOpenRewards && (
            <VButton
              title={
                wallet
                  ? `Rewards & Loyalty (${wallet.currentLevel} · ${wallet.availablePoints} pts)`
                  : 'Rewards, Store & Referrals'
              }
              variant="outline"
              onPress={onOpenRewards}
            />
          )}
          <VButton title="Business Messages Inbox" variant="outline" onPress={onOpenMessages} />
          {onOpenCreatorHub && (
            <VButton title="Creator Sponsorship Hub" variant="outline" onPress={onOpenCreatorHub} />
          )}
          {onOpenBrandProfile && (
            <VButton title="Brand / Advertiser Profile" variant="outline" onPress={onOpenBrandProfile} />
          )}
          <VButton title="Saved Videos" variant="outline" onPress={onOpenSavedVideos} />
          <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
            Recent uploads ({myVideos.length}):{' '}
            {myVideos.map((v) => `${v.title} [${v.status}]`).slice(0, 3).join(' · ') || 'None yet'}
          </Text>
        </VCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  screenTitle: { fontSize: 20, fontWeight: '800' },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCard: { gap: 12, overflow: 'hidden' },
  coverImg: { width: '100%', height: 96, borderRadius: 12 },
  coverFallback: { width: '100%', height: 74, borderRadius: 12 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarImg: { width: 58, height: 58, borderRadius: 16 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 2, fontWeight: '500' },
  statsBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 10,
  },
  statCell: { alignItems: 'center' },
  statVal: { fontSize: 16, fontWeight: '800' },
  statLbl: { fontSize: 11 },
  bio: { fontSize: 13, lineHeight: 19 },
  actionRow: { flexDirection: 'row', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  portfolioRow: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 3 },
});
