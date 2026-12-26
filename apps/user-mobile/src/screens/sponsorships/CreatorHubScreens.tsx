import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_COMPENSATION_LABELS,
  CAMPAIGN_COMPENSATION_TYPES,
  CampaignCompensationType,
  CreatorAnalyticsDashboard,
  CreatorProfileItem,
  SOCIAL_PLATFORMS,
  SocialPlatform,
  SponsorshipCampaignItem,
} from '@vyonex/shared-types';
import { formatCompactCount, formatCurrencyInr, formatLocation } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput, useVToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

/* 1. Creator Dashboard Screen */
export const CreatorDashboardScreen: React.FC<{
  onBack: () => void;
  onEditProfile: () => void;
  onOpenAnalytics: () => void;
  onOpenAffiliate: () => void;
  onOpenPayments: () => void;
  onOpenCampaigns: () => void;
  onOpenApplications: () => void;
  onOpenWorkspace: (collaborationId: string) => void;
  onOpenRewards?: () => void;
}> = ({
  onBack,
  onEditProfile,
  onOpenAnalytics,
  onOpenAffiliate,
  onOpenPayments,
  onOpenCampaigns,
  onOpenApplications,
  onOpenWorkspace,
  onOpenRewards,
}) => {
  const { theme } = useTheme();
  const [profile, setProfile] = useState<CreatorProfileItem | null>(null);
  const [analytics, setAnalytics] = useState<CreatorAnalyticsDashboard | null>(null);
  const [collabs, setCollabs] = useState<Array<{ id: string; campaignTitle: string; status: string; agreedCompensation: number }>>([]);
  const [collabFilter, setCollabFilter] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, aRes, cRes] = await Promise.allSettled([
        userApi.sponsorships.getMyCreatorProfile(),
        userApi.sponsorships.getCreatorAnalytics(),
        userApi.sponsorships.listMyCollaborations(),
      ]);
      if (pRes.status === 'fulfilled') setProfile(pRes.value.data);
      if (aRes.status === 'fulfilled') setAnalytics(aRes.value.data);
      if (cRes.status === 'fulfilled') setCollabs(cRes.value.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Creator Hub"
          subtitle="Sponsorships, affiliate commissions & verified stats"
          onBack={onBack}
        />

        {!profile && !loading ? (
          <VCard style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Set Up Your Creator Media Kit
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
              Add your categories, languages, social links, rates, and portfolio so brands can discover and invite you.
            </Text>
            <VButton title="Create Creator Profile" onPress={onEditProfile} />
          </VCard>
        ) : (
          profile && (
            <VCard style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                      {profile.displayName}
                    </Text>
                    {profile.isVerified && (
                      <Ionicons name="checkmark-circle" size={16} color={theme.secondary} />
                    )}
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    @{profile.username} · {profile.availabilityStatus}
                  </Text>
                </View>
                <VBadge
                  label={profile.isVerified ? 'Admin Verified' : 'Self-Reported'}
                  tone={profile.isVerified ? 'success' : 'warning'}
                />
              </View>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Reach:{' '}
                {profile.verifiedMetrics.verifiedFollowers !== undefined
                  ? `${formatCompactCount(profile.verifiedMetrics.verifiedFollowers)} Verified`
                  : `${formatCompactCount(profile.selfReportedTotalFollowers)} Self-reported`}
                {' · '}Engagement: {profile.selfReportedEngagementRate}%
              </Text>
              <VButton title="Edit Creator Profile" variant="outline" onPress={onEditProfile} />
            </VCard>
          )
        )}

        {analytics && (
          <View style={styles.kpiGrid}>
            <VCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: theme.secondary }]}>
                {analytics.activeCollaborations}
              </Text>
              <Text style={styles.kpiLbl}>Active · {analytics.completedCampaigns} Done</Text>
            </VCard>
            <VCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#16A34A' }]}>
                {formatCurrencyInr(analytics.verifiedPaidEarnings)}
              </Text>
              <Text style={styles.kpiLbl}>Verified Paid</Text>
            </VCard>
            <VCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#356DF3' }]}>
                {formatCurrencyInr(analytics.recordedManualEarnings)}
              </Text>
              <Text style={styles.kpiLbl}>Manual Recorded</Text>
            </VCard>
            <VCard style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#D97706' }]}>
                {formatCurrencyInr(analytics.pendingPayments)}
              </Text>
              <Text style={styles.kpiLbl}>Pending Payouts</Text>
            </VCard>
          </View>
        )}

        <VCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Quick Actions</Text>
          <VButton title="Browse Sponsorship Campaigns" onPress={onOpenCampaigns} />
          <VButton
            title="My Applications & Invitations"
            variant="outline"
            onPress={onOpenApplications}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <VButton
              title="Analytics"
              variant="outline"
              onPress={onOpenAnalytics}
              style={{ flex: 1 }}
            />
            <VButton
              title="Affiliates"
              variant="outline"
              onPress={onOpenAffiliate}
              style={{ flex: 1 }}
            />
            <VButton
              title="Payments"
              variant="outline"
              onPress={onOpenPayments}
              style={{ flex: 1 }}
            />
          </View>
          {onOpenRewards && (
            <VButton
              title="Phase 6C Rewards & Level Benefits"
              variant="secondary"
              onPress={onOpenRewards}
            />
          )}
        </VCard>

        {collabs.length > 0 && (
          <VCard style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Campaign Workspaces
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <VButton
                  title="Active"
                  variant={collabFilter === 'ACTIVE' ? 'primary' : 'outline'}
                  onPress={() => setCollabFilter('ACTIVE')}
                  style={{ height: 28, paddingHorizontal: 10 }}
                />
                <VButton
                  title="Completed"
                  variant={collabFilter === 'COMPLETED' ? 'primary' : 'outline'}
                  onPress={() => setCollabFilter('COMPLETED')}
                  style={{ height: 28, paddingHorizontal: 10 }}
                />
              </View>
            </View>
            {collabs
              .filter((c) => (collabFilter === 'COMPLETED' ? c.status === 'COMPLETED' : c.status !== 'COMPLETED'))
              .map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => onOpenWorkspace(c.id)}
                  style={[styles.rowBetween, { paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: theme.textPrimary, fontSize: 13 }}>
                      {c.campaignTitle}
                    </Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                      {formatCurrencyInr(c.agreedCompensation)} · {c.status}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              ))}
          </VCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 2. Creator Profile Setup & Edit Screen */
export const CreatorProfileFormScreen: React.FC<{
  onBack: () => void;
  onSaved: () => void;
}> = ({ onBack, onSaved }) => {
  const { theme } = useTheme();
  const { user } = useAuth();

  const [displayName, setDisplayName] = useState(user?.fullName ?? '');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [categoriesText, setCategoriesText] = useState('Technology & SaaS, Entrepreneurship & Startups');
  const [languagesText, setLanguagesText] = useState(user?.preferredLanguage || 'English');
  const [serviceRegionsText, setServiceRegionsText] = useState('Pan-India, Remote');
  const [platform, setPlatform] = useState<SocialPlatform>('YOUTUBE');
  const [handle, setHandle] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [selfFollowers, setSelfFollowers] = useState('10000');
  const [selfViews, setSelfViews] = useState('2500');
  const [selfEngagement, setSelfEngagement] = useState('4.5');
  const [perVideoRate, setPerVideoRate] = useState('15000');
  const [availabilityStatus, setAvailabilityStatus] = useState<'AVAILABLE' | 'LIMITED' | 'BOOKED'>('AVAILABLE');
  const [preferredTypes, setPreferredTypes] = useState<CampaignCompensationType[]>(['FIXED_PAYMENT', 'AFFILIATE_COMMISSION']);
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [requestVerification, setRequestVerification] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await userApi.sponsorships.getMyCreatorProfile();
        const p = res.data;
        setDisplayName(p.displayName);
        setUsername(p.username);
        setBio(p.bio ?? '');
        if (p.categories.length) setCategoriesText(p.categories.join(', '));
        if (p.languages.length) setLanguagesText(p.languages.join(', '));
        if (p.serviceRegions.length) setServiceRegionsText(p.serviceRegions.join(', '));
        if (p.socialAccounts[0]) {
          setPlatform(p.socialAccounts[0].platform);
          setHandle(p.socialAccounts[0].handle);
          setProfileUrl(p.socialAccounts[0].profileUrl);
          setSelfFollowers(String(p.socialAccounts[0].selfReportedFollowers));
        } else {
          setSelfFollowers(String(p.selfReportedTotalFollowers));
        }
        setSelfViews(String(p.selfReportedAvgViews));
        setSelfEngagement(String(p.selfReportedEngagementRate));
        if (p.pricingRates?.perVideoRate !== undefined) setPerVideoRate(String(p.pricingRates.perVideoRate));
        setAvailabilityStatus(p.availabilityStatus);
        if (p.preferredCampaignTypes.length) setPreferredTypes(p.preferredCampaignTypes);
        if (p.portfolioItems[0]) {
          setPortfolioTitle(p.portfolioItems[0].title);
          setPortfolioUrl(p.portfolioItems[0].url);
        }
        setRequestVerification(p.verificationRequested);
      } catch {
        // New creator profile setup
      }
    })();
  }, []);

  const handleSave = async () => {
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Display name is required.');
      return;
    }
    setSaving(true);
    try {
      const splitCsv = (val: string) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      await userApi.sponsorships.upsertMyCreatorProfile({
        displayName: displayName.trim(),
        username: username.trim() || undefined,
        bio: bio.trim() || undefined,
        categories: splitCsv(categoriesText),
        languages: splitCsv(languagesText),
        serviceRegions: splitCsv(serviceRegionsText),
        socialAccounts:
          handle.trim() && profileUrl.trim()
            ? [
                {
                  platform,
                  handle: handle.trim(),
                  profileUrl: profileUrl.trim(),
                  selfReportedFollowers: Number(selfFollowers) || 0,
                  selfReportedAvgViews: Number(selfViews) || 0,
                  selfReportedEngagementRate: Number(selfEngagement) || 0,
                },
              ]
            : [],
        selfReportedTotalFollowers: Number(selfFollowers) || 0,
        selfReportedAvgViews: Number(selfViews) || 0,
        selfReportedEngagementRate: Number(selfEngagement) || 0,
        pricingRates: {
          currency: 'INR',
          perVideoRate: Number(perVideoRate) || 0,
        },
        availabilityStatus,
        preferredCampaignTypes: preferredTypes,
        portfolioItems:
          portfolioTitle.trim() && portfolioUrl.trim()
            ? [{ title: portfolioTitle.trim(), format: 'Video Showcase', url: portfolioUrl.trim() }]
            : [],
        requestVerification,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save creator profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader
          title="Creator Media Kit"
          subtitle="Self-reported stats are labeled distinctly until Super Admin verified"
          onBack={onBack}
        />

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

        <VCard style={{ gap: 12 }}>
          <VInput label="Display Name *" value={displayName} onChangeText={setDisplayName} />
          <VInput label="Username (optional)" value={username} onChangeText={setUsername} />
          <VInput label="Professional Bio" value={bio} onChangeText={setBio} multiline />
          <VInput label="Content Categories (comma-separated)" value={categoriesText} onChangeText={setCategoriesText} />
          <VInput label="Languages (comma-separated)" value={languagesText} onChangeText={setLanguagesText} />
          <VInput label="Service Regions" value={serviceRegionsText} onChangeText={setServiceRegionsText} />
        </VCard>

        <VCard style={{ gap: 12 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Primary Social Channel (Self-Reported)
          </Text>
          <View style={styles.wrapRow}>
            {SOCIAL_PLATFORMS.map((p) => (
              <TouchableOpacity
                key={p}
                onPress={() => setPlatform(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: platform === p ? theme.secondary : theme.surface,
                    borderColor: platform === p ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: platform === p ? '#FFF' : theme.textSecondary }}>
                  {p}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <VInput label="Channel Handle" placeholder="@vyonexcreator" value={handle} onChangeText={setHandle} />
          <VInput label="Channel URL" placeholder="https://youtube.com/@..." value={profileUrl} onChangeText={setProfileUrl} />
          <VInput label="Self-Reported Followers" keyboardType="numeric" value={selfFollowers} onChangeText={setSelfFollowers} />
          <VInput label="Self-Reported Avg Views" keyboardType="numeric" value={selfViews} onChangeText={setSelfViews} />
          <VInput label="Self-Reported Engagement (%)" keyboardType="numeric" value={selfEngagement} onChangeText={setSelfEngagement} />
        </VCard>

        <VCard style={{ gap: 12 }}>
          <VInput label="Base Rate Per Video (INR)" keyboardType="numeric" value={perVideoRate} onChangeText={setPerVideoRate} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Availability</Text>
          <View style={styles.wrapRow}>
            {(['AVAILABLE', 'LIMITED', 'BOOKED'] as const).map((a) => (
              <TouchableOpacity
                key={a}
                onPress={() => setAvailabilityStatus(a)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: availabilityStatus === a ? theme.primary : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: availabilityStatus === a ? '#FFF' : theme.textSecondary }}>
                  {a}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Preferred Campaign Types</Text>
          <View style={styles.wrapRow}>
            {CAMPAIGN_COMPENSATION_TYPES.map((ct) => {
              const active = preferredTypes.includes(ct);
              return (
                <TouchableOpacity
                  key={ct}
                  onPress={() =>
                    setPreferredTypes((prev) =>
                      prev.includes(ct) ? prev.filter((x) => x !== ct) : [...prev, ct],
                    )
                  }
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accent : theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                    {CAMPAIGN_COMPENSATION_LABELS[ct]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <VInput label="Featured Portfolio Title" placeholder="Fintech Product Launch Review" value={portfolioTitle} onChangeText={setPortfolioTitle} />
          <VInput label="Featured Portfolio URL" placeholder="https://..." value={portfolioUrl} onChangeText={setPortfolioUrl} />

          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 13, color: theme.textPrimary, flex: 1 }}>
              Request Super Admin Profile Verification
            </Text>
            <Switch value={requestVerification} onValueChange={setRequestVerification} />
          </View>
        </VCard>

        <VButton title="Save Creator Profile" loading={saving} onPress={() => void handleSave()} />
      </ScrollView>
    </SafeAreaView>
  );
};

/* 3. Creator Discovery Screen */
export const CreatorDiscoveryScreen: React.FC<{
  onBack: () => void;
  onOpenCreator: (userId: string) => void;
}> = ({ onBack, onOpenCreator }) => {
  const { theme } = useTheme();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [creators, setCreators] = useState<CreatorProfileItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.discoverCreators({
        q: search.trim() || undefined,
        category: selectedCategory,
        verifiedOnly: verifiedOnly || undefined,
        limit: 25,
      });
      setCreators(res.data.items);
    } finally {
      setLoading(false);
    }
  }, [search, selectedCategory, verifiedOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Discover Creators" subtitle="Verified influencers & business creators" onBack={onBack} />
        <VInput placeholder="Search creator name, niche, language..." value={search} onChangeText={setSearch} />

        <View style={styles.rowBetween}>
          <Text style={{ fontSize: 12, color: theme.textSecondary }}>Verified Creators Only</Text>
          <Switch value={verifiedOnly} onValueChange={setVerifiedOnly} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {CAMPAIGN_CATEGORIES.slice(0, 6).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setSelectedCategory(active ? undefined : cat)}
                style={[
                  styles.chip,
                  { backgroundColor: active ? theme.secondary : theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>{cat}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {creators.length === 0 && !loading ? (
          <VEmptyState icon="sparkles-outline" title="No creators match filters" description="Try broadening your category or verification filter." />
        ) : (
          creators.map((c) => (
            <TouchableOpacity key={c.id} onPress={() => onOpenCreator(c.userId)}>
              <VCard style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                        {c.displayName}
                      </Text>
                      {c.isVerified && <Ionicons name="checkmark-circle" size={16} color={theme.secondary} />}
                    </View>
                    <Text style={{ fontSize: 12, color: theme.secondary }}>
                      @{c.username} · {formatLocation(c.location)}
                    </Text>
                  </View>
                  <VBadge
                    label={c.isVerified ? 'Verified' : 'Self-Reported'}
                    tone={c.isVerified ? 'success' : 'cyan'}
                  />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {c.verifiedMetrics.verifiedFollowers !== undefined
                    ? `${formatCompactCount(c.verifiedMetrics.verifiedFollowers)} verified followers`
                    : `${formatCompactCount(c.selfReportedTotalFollowers)} self-reported followers`}
                  {' · '}{c.languages.join(', ')}
                </Text>
                {c.pricingRates?.perVideoRate !== undefined && (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                    From {formatCurrencyInr(c.pricingRates.perVideoRate)} / video
                  </Text>
                )}
              </VCard>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 4. Creator Profile Preview Screen (with Direct Campaign Invite + Report) */
export const CreatorProfilePreviewScreen: React.FC<{
  creatorUserId: string;
  onBack: () => void;
  onOpenChat?: (conversationId: string) => void;
}> = ({ creatorUserId, onBack, onOpenChat }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [profile, setProfile] = useState<CreatorProfileItem | null>(null);
  const [myCampaigns, setMyCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [inviteModal, setInviteModal] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteBudget, setInviteBudget] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.allSettled([
        userApi.sponsorships.getCreatorProfile(creatorUserId),
        userApi.sponsorships.getMyCampaigns(1, 20),
      ]);
      if (pRes.status === 'fulfilled') setProfile(pRes.value.data);
      if (cRes.status === 'fulfilled') {
        const active = cRes.value.data.items.filter((c) => c.status === 'ACTIVE' || c.status === 'APPROVED');
        setMyCampaigns(active);
        if (active[0]) setSelectedCampaignId(active[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [creatorUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInvite = async () => {
    if (!selectedCampaignId) return;
    await userApi.sponsorships.sendInvitation(selectedCampaignId, {
      creatorUserId,
      message: inviteMessage.trim() || undefined,
      proposedCompensation: inviteBudget ? Number(inviteBudget) : undefined,
    });
    setInviteModal(false);
    showToast('Invitation Sent', 'The creator has been notified of your campaign invitation.', 'success');
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Creator Profile" onBack={onBack} />
        {profile && (
          <>
            <VCard style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary }}>
                      {profile.displayName}
                    </Text>
                    {profile.isVerified && <Ionicons name="checkmark-circle" size={18} color={theme.secondary} />}
                  </View>
                  <Text style={{ fontSize: 12, color: theme.secondary }}>
                    @{profile.username} · {profile.availabilityStatus}
                  </Text>
                </View>
                <VBadge
                  label={profile.isVerified ? 'Admin Verified' : 'Self-Reported Stats'}
                  tone={profile.isVerified ? 'success' : 'warning'}
                />
              </View>
              {profile.bio && <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{profile.bio}</Text>}

              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                Verified Statistics:{' '}
                {profile.verifiedMetrics.verifiedFollowers !== undefined
                  ? `${formatCompactCount(profile.verifiedMetrics.verifiedFollowers)} followers`
                  : 'Pending Admin Verification'}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Self-Reported Reach: {formatCompactCount(profile.selfReportedTotalFollowers)} followers ·{' '}
                {profile.selfReportedEngagementRate}% engagement
              </Text>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {onOpenChat && (
                  <VButton
                    title="Message"
                    variant="outline"
                    onPress={async () => {
                      const res = await userApi.messages.createOrGetDirectConversation(creatorUserId);
                      onOpenChat(res.data.id);
                    }}
                    style={{ flex: 1 }}
                  />
                )}
                {myCampaigns.length > 0 && (
                  <VButton title="Invite to Campaign" onPress={() => setInviteModal(true)} style={{ flex: 1 }} />
                )}
              </View>
            </VCard>

            {profile.socialAccounts.length > 0 && (
              <VCard style={{ gap: 8 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Social Channels</Text>
                {profile.socialAccounts.map((acc, idx) => (
                  <View key={`${acc.platform}-${idx}`} style={styles.rowBetween}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                      {acc.platform} · {acc.handle}
                    </Text>
                    <VBadge
                      label={`${formatCompactCount(acc.verifiedFollowerCount ?? acc.selfReportedFollowers)} (${acc.verificationSource === 'ADMIN_VERIFIED' ? 'Verified' : 'Self-Reported'})`}
                      tone={acc.verificationSource === 'ADMIN_VERIFIED' ? 'success' : 'warning'}
                    />
                  </View>
                ))}
              </VCard>
            )}
          </>
        )}
      </ScrollView>

      <Modal visible={inviteModal} transparent animationType="slide" onRequestClose={() => setInviteModal(false)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '92%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Invite Creator to Campaign</Text>
            {myCampaigns.map((c) => (
              <TouchableOpacity
                key={c.id}
                onPress={() => setSelectedCampaignId(c.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selectedCampaignId === c.id ? theme.secondary : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: selectedCampaignId === c.id ? '#FFF' : theme.textPrimary }}>
                  {c.title}
                </Text>
              </TouchableOpacity>
            ))}
            <VInput label="Proposed Compensation (INR)" keyboardType="numeric" value={inviteBudget} onChangeText={setInviteBudget} />
            <VInput label="Message" value={inviteMessage} onChangeText={setInviteMessage} placeholder="Why we would love to partner..." />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setInviteModal(false)} style={{ flex: 1 }} />
              <VButton title="Send Invite" onPress={() => void handleInvite()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48%', gap: 4 },
  kpiVal: { fontSize: 20, fontWeight: '800' },
  kpiLbl: { fontSize: 12, color: '#64748B' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
