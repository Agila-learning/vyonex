import React, { useCallback, useEffect, useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  BUSINESS_PROFILE_TYPE_LABELS,
  BUSINESS_SERVICE_SCOPE_LABELS,
  ProfessionalProfile,
} from '@vyonex/shared-types';
import { formatCompactCount, formatLocation, getRoleLabel } from '@vyonex/shared-utils';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VConfirmModal,
  VHeader,
  VTintedBand,
} from '../components/ui';
import { FollowListModal } from '../components/FollowListModal';
import { StoryHighlightsStrip } from '../components/StoryHighlightsStrip';
import { useAuth } from '../context/AuthContext';
import { EnquiryFormModal } from '../components/EnquiryFormModal';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

export const PublicProfileScreen: React.FC<{
  userId: string;
  onBack: () => void;
  onOpenChat?: (conversationId: string) => void;
  onOpenProfile?: (userId: string) => void;
}> = ({ userId, onBack, onOpenChat, onOpenProfile }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [enquiryProduct, setEnquiryProduct] = useState<string | undefined>(undefined);
  const [enquirySource, setEnquirySource] = useState<'BUSINESS_PROFILE' | 'PRODUCT_SERVICE'>(
    'BUSINESS_PROFILE',
  );
  const [profile, setProfile] = useState<ProfessionalProfile | null>(null);
  const isOwn = Boolean(user && profile && user.id === profile.userId);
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

  useEffect(() => {
    if (profile && user && profile.userId !== user.id && !profile.isBlockedByMe) {
      void userApi.network.recordProfileView(profile.userId).catch(() => {});
    }
  }, [profile?.userId, profile?.isBlockedByMe, user?.id]);

  const handleConnectionAction = async (
    action: 'CONNECT' | 'ACCEPT' | 'REJECT' | 'WITHDRAW' | 'DISCONNECT',
  ) => {
    if (!profile) return;
    setError(null);
    try {
      if (action === 'CONNECT') {
        const res = await userApi.network.sendConnectionRequest(profile.userId);
        setProfile({
          ...profile,
          connectionStatus: res.data.status === 'ACCEPTED' ? 'CONNECTED' : 'PENDING_SENT',
          connectionRequestId: res.data.id,
        });
      } else if (action === 'DISCONNECT') {
        await userApi.network.removeConnection(profile.userId);
        setProfile({
          ...profile,
          connectionStatus: 'NONE',
          connectionRequestId: undefined,
          connectionsCount: Math.max(0, (profile.connectionsCount ?? 1) - 1),
        });
      } else if (profile.connectionRequestId) {
        const res = await userApi.network.respondConnectionRequest(
          profile.connectionRequestId,
          action,
        );
        setProfile({
          ...profile,
          connectionStatus: res.data.status,
          ...(action === 'ACCEPT'
            ? { connectionsCount: (profile.connectionsCount ?? 0) + 1 }
            : {}),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update connection status');
    }
  };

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

  const handleToggleBlock = async () => {
    if (!profile) return;
    setBlockBusy(true);
    setError(null);
    try {
      if (profile.isBlockedByMe) {
        await userApi.social.unblock(profile.userId);
        setProfile({ ...profile, isBlockedByMe: false });
      } else {
        await userApi.social.block(profile.userId);
        setProfile({ ...profile, isBlockedByMe: true, isFollowing: false });
      }
      setConfirmBlockOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update block status');
    } finally {
      setBlockBusy(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title={profile ? `@${profile.username}` : 'Creator Profile'} onBack={onBack} />

        {loading && !profile && (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {error && (
          <VCard style={{ borderColor: theme.danger }}>
            <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
          </VCard>
        )}

        {profile && (
          <>
            <VCard style={{ gap: 12, overflow: 'hidden' }}>
              {profile.coverImageUrl ? (
                <Image source={{ uri: profile.coverImageUrl }} style={styles.coverBannerImg} />
              ) : (
                <LinearGradient
                  colors={['#14213D', '#234287', '#356DF3']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.coverBanner}
                />
              )}

              <View style={styles.row}>
                <View style={{ marginTop: -32 }}>
                  <VAvatar
                    name={profile.fullName}
                    imageUrl={profile.avatarUrl}
                    size="xl"
                    storyRing
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: theme.textPrimary }]}>{profile.fullName}</Text>
                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                    {profile.businessProfileType
                      ? BUSINESS_PROFILE_TYPE_LABELS[profile.businessProfileType]
                      : getRoleLabel(profile.activeRole)}
                    {profile.industry ? ` · ${profile.industry}` : ''}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {formatLocation(profile.location)}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    {(profile.roleVerifications ?? [])
                      .filter((rv) => rv.verificationStatus === 'VERIFIED')
                      .map((rv) => (
                        <VBadge
                          key={rv.accountRole}
                          label={`Verified ${getRoleLabel(rv.accountRole)}`}
                          tone="success"
                        />
                      ))}
                    {profile.businessVerificationStatus === 'VERIFIED' && (
                      <VBadge label="Verified Indian Business" tone="success" />
                    )}
                    {profile.indiaEligibilityStatus === 'ELIGIBLE' && (
                      <VBadge label="India Verified" tone="blue" />
                    )}
                  </View>
                </View>
              </View>

              {profile.headline && (
                <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {profile.headline}
                </Text>
              )}

              {(profile.openToWork || profile.availability || profile.statusMessage) && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {profile.openToWork && <VBadge label="Open to Work / Projects" tone="success" />}
                  {profile.availability && profile.availability !== 'OFFLINE' && (
                    <VBadge label={profile.availability.replace(/_/g, ' ')} tone="cyan" />
                  )}
                  {profile.statusMessage && (
                    <Text style={{ fontSize: 12, color: theme.accent }}>
                      {profile.statusEmoji ? `${profile.statusEmoji} ` : ''}
                      {profile.statusMessage}
                    </Text>
                  )}
                </View>
              )}

              {(profile.about || profile.bio) && (
                <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {profile.about ?? profile.bio}
                </Text>
              )}

              {typeof profile.mutualConnectionsCount === 'number' &&
                profile.mutualConnectionsCount > 0 && (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {profile.mutualConnectionsCount} mutual connection
                    {profile.mutualConnectionsCount === 1 ? '' : 's'}
                  </Text>
                )}

              <View
                style={[
                  styles.statsRow,
                  { backgroundColor: theme.surfaceSubtle, borderRadius: 12 },
                ]}
              >
                <View style={styles.statCell}>
                  <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                    {formatCompactCount(profile.connectionsCount ?? 0)}
                  </Text>
                  <Text style={[styles.statLbl, { color: theme.textSecondary }]}>Connections</Text>
                </View>
                <TouchableOpacity
                  style={styles.statCell}
                  activeOpacity={0.75}
                  onPress={() => setFollowModalTab('followers')}
                  accessibilityRole="button"
                  accessibilityLabel="View followers"
                >
                  <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                    {formatCompactCount(profile.followersCount)}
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
                    {formatCompactCount(profile.followingCount)}
                  </Text>
                  <Text style={[styles.statLbl, { color: theme.secondary, fontWeight: '600' }]}>
                    Following
                  </Text>
                </TouchableOpacity>
                <View style={styles.statCell}>
                  <Text style={[styles.statVal, { color: theme.textPrimary }]}>
                    {formatCompactCount(profile.publishedVideosCount)}
                  </Text>
                  <Text style={[styles.statLbl, { color: theme.textSecondary }]}>Videos</Text>
                </View>
              </View>

              {user?.id !== profile.userId && (
                <View style={{ gap: 8 }}>
                  {profile.isBlockedByMe ? (
                    <VButton
                      title="Unblock User"
                      variant="outline"
                      loading={blockBusy}
                      onPress={() => void handleToggleBlock()}
                    />
                  ) : (
                    <>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {profile.connectionStatus === 'CONNECTED' ? (
                          <VButton
                            title="Connected ✓"
                            variant="outline"
                            onPress={() => void handleConnectionAction('DISCONNECT')}
                            style={{ flex: 1 }}
                          />
                        ) : profile.connectionStatus === 'PENDING_SENT' ? (
                          <VButton
                            title="Pending (Withdraw)"
                            variant="outline"
                            onPress={() => void handleConnectionAction('WITHDRAW')}
                            style={{ flex: 1 }}
                          />
                        ) : profile.connectionStatus === 'PENDING_RECEIVED' ? (
                          <VButton
                            title="Accept Connection"
                            onPress={() => void handleConnectionAction('ACCEPT')}
                            style={{ flex: 1 }}
                          />
                        ) : (
                          <VButton
                            title="Connect"
                            onPress={() => void handleConnectionAction('CONNECT')}
                            style={{ flex: 1 }}
                          />
                        )}
                        <VButton
                          title={profile.isFollowing ? 'Following' : 'Follow'}
                          variant={profile.isFollowing ? 'outline' : 'secondary'}
                          onPress={() => void toggleFollow()}
                          style={{ flex: 1 }}
                        />
                      </View>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {onOpenChat && (
                          <VButton
                            title="Message"
                            variant="secondary"
                            leftIcon={<Ionicons name="chatbubble-outline" size={16} color="#FFFFFF" />}
                            onPress={async () => {
                              setError(null);
                              try {
                                const res = await userApi.messages.createOrGetDirectConversation(
                                  profile.userId,
                                );
                                onOpenChat(res.data.id);
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Unable to start conversation',
                                );
                              }
                            }}
                            style={{ flex: 1 }}
                          />
                        )}
                        <VButton
                          title="Enquire"
                          variant="outline"
                          leftIcon={<Ionicons name="briefcase-outline" size={16} color={theme.secondary} />}
                          onPress={() => {
                            setEnquirySource('BUSINESS_PROFILE');
                            setEnquiryProduct(undefined);
                            setEnquiryOpen(true);
                          }}
                          style={{ flex: 1 }}
                        />
                      </View>
                      <VButton
                        title="Block User"
                        variant="ghost"
                        onPress={() => setConfirmBlockOpen(true)}
                        leftIcon={<Ionicons name="ban-outline" size={15} color={theme.danger} />}
                      />
                    </>
                  )}
                </View>
              )}
            </VCard>

            {profile.privacyRestricted && (
              <VTintedBand tone="violet" style={{ gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                  Limited Profile Visibility ({(profile.privacy?.profileVisibility ?? 'PRIVATE').replace(/_/g, ' ')})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  This member restricts detailed bio, portfolio, services, contact info, and
                  availability according to their privacy settings.
                </Text>
              </VTintedBand>
            )}

            {(profile.email || profile.phoneNumber || profile.website) && !profile.privacyRestricted && (
              <VTintedBand tone="cyan" style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Contact Information
                </Text>
                {profile.email && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>Email: {profile.email}</Text>
                )}
                {profile.phoneNumber && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Phone: {profile.phoneNumber}
                  </Text>
                )}
                {profile.website && (
                  <Text style={{ fontSize: 12, color: theme.secondary }}>{profile.website}</Text>
                )}
              </VTintedBand>
            )}

            {profile.productsAndServices && profile.productsAndServices.length > 0 && (
              <VTintedBand tone="blue" style={{ gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                  Products &amp; Services
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {profile.productsAndServices.map((item) => (
                    <TouchableOpacity
                      key={item}
                      disabled={isOwn}
                      activeOpacity={0.8}
                      onPress={() => {
                        setEnquirySource('PRODUCT_SERVICE');
                        setEnquiryProduct(item);
                        setEnquiryOpen(true);
                      }}
                    >
                      <VBadge label={isOwn ? item : `${item} · Enquire`} tone="blue" />
                    </TouchableOpacity>
                  ))}
                </View>
                {profile.serviceAreas?.scope && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Service Coverage: {BUSINESS_SERVICE_SCOPE_LABELS[profile.serviceAreas.scope]}
                    {profile.serviceAreas.states?.length
                      ? ` (${profile.serviceAreas.states.join(', ')})`
                      : ''}
                  </Text>
                )}
                {profile.operatingAddress?.addressLine && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Operating Location: {profile.operatingAddress.addressLine}
                  </Text>
                )}
              </VTintedBand>
            )}

            {profile.skills.length > 0 && (
              <VTintedBand tone="violet" style={{ gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                  Expertise &amp; Skills
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {profile.skills.map((s) => (
                    <VBadge key={s} label={s} tone="violet" />
                  ))}
                </View>
              </VTintedBand>
            )}

            <StoryHighlightsStrip
              userId={profile.userId}
              creatorName={profile.fullName}
              creatorAvatarUrl={profile.avatarUrl}
              creatorVerified={profile.isVerified}
              isOwnProfile={isOwn}
            />
          </>
        )}
      </ScrollView>
      {profile && !isOwn && (
        <EnquiryFormModal
          visible={enquiryOpen}
          onClose={() => setEnquiryOpen(false)}
          businessUserId={profile.userId}
          businessName={profile.companyDetails?.companyName || profile.fullName}
          source={enquirySource}
          sourceLabel={
            enquiryProduct ? `Product/Service: ${enquiryProduct}` : 'Business Profile Enquiry'
          }
          defaultProductOrService={enquiryProduct}
          defaultCategory={profile.businessCategorySlug}
        />
      )}
      {profile && (
        <FollowListModal
          visible={followModalTab !== null}
          userId={profile.userId}
          initialTab={followModalTab ?? 'followers'}
          title={profile.fullName}
          onClose={() => setFollowModalTab(null)}
          onSelectUser={(uid) => onOpenProfile?.(uid)}
        />
      )}
      {profile && (
        <VConfirmModal
          visible={confirmBlockOpen}
          title={`Block ${profile.fullName}?`}
          description="They will no longer be able to follow you, send direct messages, comment on your videos, or view your profile."
          confirmLabel="Block User"
          destructive
          loading={blockBusy}
          onConfirm={() => void handleToggleBlock()}
          onCancel={() => setConfirmBlockOpen(false)}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  coverBanner: { width: '100%', height: 74, borderRadius: 12 },
  coverBannerImg: { width: '100%', height: 96, borderRadius: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 19, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
  },
  statCell: { alignItems: 'center' },
  statVal: { fontSize: 16, fontWeight: '700' },
  statLbl: { fontSize: 11 },
});
