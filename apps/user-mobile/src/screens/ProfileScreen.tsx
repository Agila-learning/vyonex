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
import {
  BUSINESS_PROFILE_TYPE_LABELS,
  BUSINESS_SERVICE_SCOPE_LABELS,
  ProfessionalProfile,
  RewardWallet,
  VideoItem,
} from '@vyonex/shared-types';
import { LinearGradient } from 'expo-linear-gradient';
import {
  formatCompactCount,
  formatLocation,
  getRoleLabel,
} from '@vyonex/shared-utils';
import { RewardBadge } from '../components/RewardBadge';
import { FollowListModal } from '../components/FollowListModal';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VSegmentedControl,
  VTintedBand,
} from '../components/ui';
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
  onOpenVerifyEmail?: () => void;
  onOpenCreatorHub?: () => void;
  onOpenBrandProfile?: () => void;
  onOpenSubscription?: () => void;
  onOpenRewards?: () => void;
  onOpenBusinessLeads?: () => void;
  onOpenMyEnquiries?: () => void;
  onOpenRoleVerification?: (initialRole?: string) => void;
  onOpenPublicProfile?: (userId: string) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onOpenSettings,
  onEditProfile,
  onEditRoles,
  onOpenSavedVideos,
  onOpenNotifications,
  onOpenMessages,
  onOpenVerifyEmail,
  onOpenCreatorHub,
  onOpenBrandProfile,
  onOpenSubscription,
  onOpenRewards,
  onOpenBusinessLeads,
  onOpenMyEnquiries,
  onOpenRoleVerification,
  onOpenPublicProfile,
}) => {
  const { user, switchRole } = useAuth();
  const { theme } = useTheme();
  const [profile, setProfile] = useState<ProfessionalProfile | null>(null);
  const [wallet, setWallet] = useState<RewardWallet | null>(null);
  const [myVideos, setMyVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileTab, setProfileTab] = useState<'overview' | 'work' | 'hub'>('overview');
  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);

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

        {!user.isEmailVerified && onOpenVerifyEmail && (
          <VTintedBand tone="navy" style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Verify Your Business Email
              </Text>
              <VBadge label="Pending" tone="warning" />
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Open the link sent to {user.email} or enter your verification token to confirm your account.
            </Text>
            <VButton
              title="Verify Email Address"
              onPress={onOpenVerifyEmail}
              leftIcon={<Ionicons name="mail-unread-outline" size={16} color="#FFFFFF" />}
            />
          </VTintedBand>
        )}

        <VCard style={styles.profileCard}>
          {profile?.coverImageUrl ? (
            <Image source={{ uri: profile.coverImageUrl }} style={styles.coverImg} />
          ) : (
            <LinearGradient
              colors={['#14213D', '#234287', '#8055E8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.coverFallback}
            />
          )}

          <View style={styles.avatarRow}>
            <View style={{ marginTop: -34 }}>
              <VAvatar
                name={user.fullName}
                imageUrl={profile?.avatarUrl ?? user.avatarUrl}
                size="xl"
                storyRing
              />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: theme.textPrimary }]}>{user.fullName}</Text>
                {wallet && wallet.achievementsVisibleOnProfile && (
                  <RewardBadge level={wallet.currentLevel} compact />
                )}
              </View>
              <Text style={[styles.meta, { color: theme.secondary, fontWeight: '700' }]}>
                {getRoleLabel(activeRole)}
                {profile?.businessProfileType
                  ? ` · ${BUSINESS_PROFILE_TYPE_LABELS[profile.businessProfileType]}`
                  : ''}
                {profile?.professionalCategory ? ` · ${profile.professionalCategory}` : ''}
              </Text>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {formatLocation(profile?.location ?? user.location)}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {(profile?.roleVerifications ?? user.roleVerifications ?? [])
                  .filter((rv) => rv.verificationStatus === 'VERIFIED')
                  .map((rv) => (
                    <VBadge
                      key={rv.accountRole}
                      label={`Verified ${getRoleLabel(rv.accountRole)}`}
                      tone="success"
                    />
                  ))}
                {profile?.businessVerificationStatus === 'VERIFIED' && (
                  <VBadge label="Verified Indian Business" tone="success" />
                )}
                {(profile?.indiaEligibilityStatus === 'ELIGIBLE' ||
                  user.indiaEligibilityStatus === 'ELIGIBLE') && (
                  <VBadge label="India Verified" tone="blue" />
                )}
              </View>
            </View>
          </View>

          {/* Followers / Following / Videos Stats */}
          <View style={[styles.statsBar, { borderColor: theme.divider, backgroundColor: theme.surfaceSubtle, borderRadius: 12 }]}>
            <TouchableOpacity
              style={styles.statCell}
              activeOpacity={0.75}
              onPress={() => setFollowModalTab('followers')}
              accessibilityRole="button"
              accessibilityLabel="View followers"
            >
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatCompactCount(profile?.followersCount ?? 0)}
              </Text>
              <Text style={[styles.statLbl, { color: theme.secondary, fontWeight: '600' }]}>
                Followers
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.statCell}
              activeOpacity={0.75}
              onPress={() => setFollowModalTab('following')}
              accessibilityRole="button"
              accessibilityLabel="View following"
            >
              <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                {formatCompactCount(profile?.followingCount ?? 0)}
              </Text>
              <Text style={[styles.statLbl, { color: theme.secondary, fontWeight: '600' }]}>
                Following
              </Text>
            </TouchableOpacity>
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

        <VSegmentedControl
          options={[
            { key: 'overview', label: 'Identity' },
            { key: 'work', label: 'Skills & Work' },
            { key: 'hub', label: 'Hub & Tools' },
          ]}
          selectedKey={profileTab}
          onSelect={(val) => setProfileTab(val as typeof profileTab)}
        />

        {/* Identity & Role Switcher */}
        {profileTab === 'overview' && (
          <>
            {(activeRole === 'COMPANY_OWNER' ||
              activeRole === 'PROJECT_OWNER' ||
              activeRole === 'SPONSOR' ||
              activeRole === 'BRAND_ADVERTISER' ||
              activeRole === 'SPONSORSHIP_MANAGER' ||
              activeRole === 'CAMPAIGN_MANAGER') && (
              <VTintedBand tone="navy" style={{ gap: 6 }}>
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
                {profile?.serviceAreas?.scope && (
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Service Coverage: {BUSINESS_SERVICE_SCOPE_LABELS[profile.serviceAreas.scope]}
                  </Text>
                )}
              </VTintedBand>
            )}

            {profile?.productsAndServices && profile.productsAndServices.length > 0 && (
              <VCard style={{ gap: 8 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  Products &amp; Services
                </Text>
                <View style={styles.tagWrap}>
                  {profile.productsAndServices.map((item) => (
                    <VBadge key={item} label={item} tone="cyan" />
                  ))}
                </View>
              </VCard>
            )}

            <VCard style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Switch Active Account Role
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 16 }}>
                Account-level professional roles are separate from project participation roles assigned per project and do not grant admin permissions. Each role has independent verification status.
              </Text>
              <View style={styles.tagWrap}>
                {user.roles.map((role) => {
                  const rv = (profile?.roleVerifications ?? user.roleVerifications ?? []).find(
                    (item) => item.accountRole === role,
                  );
                  const isRoleVerified = rv?.verificationStatus === 'VERIFIED';
                  return (
                    <TouchableOpacity key={role} onPress={() => void switchRole(role)}>
                      <VBadge
                        label={`${getRoleLabel(role)}${role === user.activeRole ? ' (Active)' : ''}${isRoleVerified ? ' ✓' : ''}`}
                        dot
                        tone={isRoleVerified ? 'success' : role === user.activeRole ? 'blue' : 'cyan'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
              {onOpenRoleVerification && (
                <VButton
                  title="Manage Role Verifications"
                  variant="outline"
                  onPress={() => onOpenRoleVerification(user.activeRole)}
                  leftIcon={<Ionicons name="shield-checkmark-outline" size={16} color={theme.secondary} />}
                />
              )}
            </VCard>
          </>
        )}

        {/* Skills, Portfolio & Videos */}
        {profileTab === 'work' && (
          <>
            <VCard style={{ gap: 10 }}>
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
                <VTintedBand key={item.id} tone="blue" style={{ gap: 3 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                    {item.title}
                  </Text>
                  {item.description && (
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {item.description}
                    </Text>
                  )}
                </VTintedBand>
              ))}
            </VCard>

            <VCard style={{ gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Recent Video Uploads ({myVideos.length})
              </Text>
              {myVideos.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>No uploaded videos yet.</Text>
              ) : (
                myVideos.slice(0, 4).map((v) => (
                  <View key={v.id} style={[styles.portfolioRow, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: theme.textPrimary }}>
                      {v.title}
                    </Text>
                    <VBadge label={v.status} tone={v.status === 'PUBLISHED' ? 'success' : 'warning'} />
                  </View>
                ))
              )}
            </VCard>
          </>
        )}

        {/* Messages, Sponsorships, Rewards & Library */}
        {profileTab === 'hub' && (
          <VCard style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Ecosystem Tools &amp; Billing
            </Text>
            {onOpenSubscription && (
              <VButton
                title="FIC VYONEX Premium & UPI AutoPay"
                onPress={onOpenSubscription}
                leftIcon={<Ionicons name="card-outline" size={16} color="#FFFFFF" />}
              />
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
                leftIcon={<Ionicons name="trophy-outline" size={16} color={theme.accent} />}
              />
            )}
            <VButton title="Business Messages Inbox" variant="outline" onPress={onOpenMessages} />
            {onOpenBusinessLeads && (
              <VButton
                title="Business Lead CRM"
                variant="outline"
                onPress={onOpenBusinessLeads}
                leftIcon={<Ionicons name="funnel-outline" size={16} color={theme.secondary} />}
              />
            )}
            {onOpenMyEnquiries && (
              <VButton
                title="My Sent Enquiries"
                variant="outline"
                onPress={onOpenMyEnquiries}
                leftIcon={<Ionicons name="mail-open-outline" size={16} color={theme.secondary} />}
              />
            )}
            {onOpenCreatorHub && (
              <VButton title="Creator Sponsorship Hub" variant="outline" onPress={onOpenCreatorHub} />
            )}
            {onOpenBrandProfile && (
              <VButton title="Brand / Advertiser Profile" variant="outline" onPress={onOpenBrandProfile} />
            )}
            <VButton title="Saved Videos" variant="outline" onPress={onOpenSavedVideos} />
          </VCard>
        )}
      </ScrollView>
      {user && (
        <FollowListModal
          visible={followModalTab !== null}
          userId={user.id}
          initialTab={followModalTab ?? 'followers'}
          title={profile?.fullName ?? user.fullName}
          onClose={() => {
            setFollowModalTab(null);
            void load();
          }}
          onSelectUser={(uid) => onOpenPublicProfile?.(uid)}
        />
      )}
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
