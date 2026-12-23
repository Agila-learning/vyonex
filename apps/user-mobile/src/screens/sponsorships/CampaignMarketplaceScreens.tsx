import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
  AffiliateProgramItem,
  BrandProfileItem,
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_COMPENSATION_LABELS,
  CAMPAIGN_COMPENSATION_TYPES,
  CAMPAIGN_DISCOVERY_SECTIONS,
  CAMPAIGN_WORK_MODES,
  CampaignCompensationType,
  CampaignDiscoverySection,
  CampaignWorkMode,
  SOCIAL_PLATFORMS,
  SocialPlatform,
  SponsorshipCampaignItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

/* 1. Campaign Marketplace Screen */
export const CampaignMarketplaceScreen: React.FC<{
  onBack?: () => void;
  onOpenCampaign: (campaignId: string) => void;
  onCreateCampaign: () => void;
  onOpenCreatorHub: () => void;
  onOpenCreatorDiscovery: () => void;
  onOpenBrandProfile: () => void;
  onOpenMyCampaigns: () => void;
}> = ({
  onBack,
  onOpenCampaign,
  onCreateCampaign,
  onOpenCreatorHub,
  onOpenCreatorDiscovery,
  onOpenBrandProfile,
  onOpenMyCampaigns,
}) => {
  const { theme } = useTheme();
  const [section, setSection] = useState<CampaignDiscoverySection>('all');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [selectedWorkMode, setSelectedWorkMode] = useState<CampaignWorkMode | undefined>(undefined);
  const [campaigns, setCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.discoverCampaigns({
        section,
        q: search.trim() || undefined,
        category: selectedCategory,
        workMode: selectedWorkMode,
        limit: 25,
      });
      setCampaigns(res.data.items);
    } finally {
      setLoading(false);
    }
  }, [section, search, selectedCategory, selectedWorkMode]);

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
          title="Sponsorship Marketplace"
          subtitle="Brand partnerships, creator deals & affiliate campaigns"
          onBack={onBack}
          rightElement={
            <VButton title="+ Campaign" onPress={onCreateCampaign} style={{ height: 34, paddingHorizontal: 10 }} />
          }
        />

        {/* Hub Shortcuts */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <VButton title="Creator Hub" variant="outline" onPress={onOpenCreatorHub} style={styles.miniBtn} />
          <VButton title="Find Creators" variant="outline" onPress={onOpenCreatorDiscovery} style={styles.miniBtn} />
          <VButton title="My Campaigns" variant="outline" onPress={onOpenMyCampaigns} style={styles.miniBtn} />
          <VButton title="Brand Profile" variant="outline" onPress={onOpenBrandProfile} style={styles.miniBtn} />
        </ScrollView>

        <VInput placeholder="Search campaigns, brands, categories..." value={search} onChangeText={setSearch} />

        {/* Discovery Sections */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {CAMPAIGN_DISCOVERY_SECTIONS.map((sec) => {
            const active = sec === section;
            return (
              <TouchableOpacity
                key={sec}
                onPress={() => setSection(sec)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                  {sec.replace(/_/g, ' ').toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {CAMPAIGN_WORK_MODES.map((wm) => {
            const active = selectedWorkMode === wm;
            return (
              <TouchableOpacity
                key={wm}
                onPress={() => setSelectedWorkMode(active ? undefined : wm)}
                style={[styles.chip, { backgroundColor: active ? theme.accent : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>{wm}</Text>
              </TouchableOpacity>
            );
          })}
          {CAMPAIGN_CATEGORIES.slice(0, 6).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setSelectedCategory(active ? undefined : cat)}
                style={[styles.chip, { backgroundColor: active ? theme.primary : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>{cat}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {campaigns.length === 0 && !loading ? (
          <VEmptyState
            icon="megaphone-outline"
            title="No sponsorship campaigns found"
            description="Only Super Admin approved campaigns appear publicly. Try changing filters or launch your own campaign."
          />
        ) : (
          campaigns.map((c) => (
            <TouchableOpacity key={c.id} onPress={() => onOpenCampaign(c.id)}>
              <VCard style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <VBadge label={c.category} tone="blue" />
                  <VBadge
                    label={c.isFeatured ? 'Featured' : CAMPAIGN_COMPENSATION_LABELS[c.compensationType]}
                    tone={c.isFeatured ? 'violet' : 'cyan'}
                  />
                </View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>{c.title}</Text>
                <Text numberOfLines={2} style={{ fontSize: 12, color: theme.textSecondary }}>
                  {c.description}
                </Text>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textPrimary }}>
                      {c.brand.companyName}
                    </Text>
                    {c.brand.isVerified && <Ionicons name="checkmark-circle" size={14} color={theme.secondary} />}
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.secondary }}>
                    {formatCurrencyInr(c.budgetAmount)}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  {c.platformRequirements.join(', ')} · {c.requiredLanguages.join(', ')} · {c.applicantsCount} applicants
                </Text>
              </VCard>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 2. Campaign Details Screen */
export const CampaignDetailsScreen: React.FC<{
  campaignId: string;
  onBack: () => void;
  onApply: (campaignId: string) => void;
  onManageApplicants: (campaignId: string) => void;
  onOpenBrand: (brandUserId: string) => void;
}> = ({ campaignId, onBack, onApply, onManageApplicants, onOpenBrand }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [campaign, setCampaign] = useState<SponsorshipCampaignItem | null>(null);
  const [affiliateProg, setAffiliateProg] = useState<AffiliateProgramItem | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, aRes] = await Promise.allSettled([
        userApi.sponsorships.getCampaignById(campaignId),
        userApi.sponsorships.getAffiliateProgram(campaignId),
      ]);
      if (cRes.status === 'fulfilled') setCampaign(cRes.value.data);
      if (aRes.status === 'fulfilled') setAffiliateProg(aRes.value.data);
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerateReferralLink = async () => {
    const res = await userApi.sponsorships.createAffiliateLink(
      campaignId,
      'https://vyonex.io/campaign-partner',
    );
    Alert.alert('Affiliate Link Created', `Referral Code: ${res.data.code}\nPath: ${res.data.referralUrl}`);
  };

  const handleSubmitReport = async () => {
    if (reportReason.trim().length < 3) return;
    await userApi.sponsorships.createReport({
      targetType: 'CAMPAIGN',
      targetId: campaignId,
      reason: reportReason.trim(),
    });
    setReportOpen(false);
    setReportReason('');
    Alert.alert('Report Submitted', 'Moderation team will review this campaign.');
  };

  const isOwner = campaign?.brandUserId === user?.id;

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Campaign Details" onBack={onBack} />
        {campaign && (
          <>
            <VCard style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <VBadge label={campaign.category} tone="blue" />
                <VBadge label={campaign.status} tone={campaign.status === 'ACTIVE' ? 'success' : 'warning'} />
              </View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary }}>{campaign.title}</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 20 }}>
                {campaign.description}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.secondary }}>
                Budget: {formatCurrencyInr(campaign.budgetAmount)} ({CAMPAIGN_COMPENSATION_LABELS[campaign.compensationType]})
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Platforms: {campaign.platformRequirements.join(', ')} · Languages: {campaign.requiredLanguages.join(', ')}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Deliverables: {campaign.deliverablesSummary.join(' · ')}
              </Text>
              {campaign.guidelines && (
                <Text style={{ fontSize: 12, color: theme.textMuted }}>Guidelines: {campaign.guidelines}</Text>
              )}
            </VCard>

            <TouchableOpacity onPress={() => onOpenBrand(campaign.brandUserId)}>
              <VCard style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Sponsor: {campaign.brand.companyName} {campaign.brand.isVerified ? '✓ Verified Brand' : ''}
                </Text>
                <Text style={{ fontSize: 12, color: theme.secondary }}>Tap to inspect brand profile & history</Text>
              </VCard>
            </TouchableOpacity>

            {affiliateProg && affiliateProg.isActive && (
              <VCard style={{ gap: 8 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Affiliate Program Active</Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Commission: {affiliateProg.commissionValue}
                  {affiliateProg.commissionModel === 'PERCENTAGE' ? '%' : ` ${affiliateProg.currency}`} ·{' '}
                  Window: {affiliateProg.attributionWindowDays} days
                </Text>
                {!isOwner && (
                  <VButton title="Generate My Referral Link" variant="outline" onPress={() => void handleGenerateReferralLink()} />
                )}
              </VCard>
            )}

            <VCard style={{ gap: 10 }}>
              {isOwner ? (
                <VButton
                  title={`Manage Applicants (${campaign.applicantsCount})`}
                  onPress={() => onManageApplicants(campaign.id)}
                />
              ) : (
                <VButton
                  title={campaign.hasApplied ? 'Already Applied' : 'Apply to Campaign'}
                  disabled={Boolean(campaign.hasApplied)}
                  onPress={() => onApply(campaign.id)}
                />
              )}
              {!isOwner && (
                <VButton title="Report Campaign" variant="outline" onPress={() => setReportOpen(true)} />
              )}
            </VCard>
          </>
        )}
      </ScrollView>

      <Modal visible={reportOpen} transparent animationType="fade" onRequestClose={() => setReportOpen(false)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Report Campaign</Text>
            <VInput label="Reason" value={reportReason} onChangeText={setReportReason} placeholder="Explain policy issue..." />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setReportOpen(false)} style={{ flex: 1 }} />
              <VButton title="Submit" onPress={() => void handleSubmitReport()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

/* 3. Create Campaign Screen */
export const CreateCampaignScreen: React.FC<{
  onBack: () => void;
  onCreated: (campaignId: string) => void;
}> = ({ onBack, onCreated }) => {
  const { theme } = useTheme();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(CAMPAIGN_CATEGORIES[0]);
  const [industry, setIndustry] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('25000');
  const [compType, setCompType] = useState<CampaignCompensationType>('FIXED_PAYMENT');
  const [workMode, setWorkMode] = useState<CampaignWorkMode>('REMOTE');
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(['YOUTUBE']);
  const [languagesText, setLanguagesText] = useState('English, Hindi');
  const [deliverablesText, setDeliverablesText] = useState('1 Dedicated Review Video, 2 Short Clips');
  const [guidelines, setGuidelines] = useState('');
  const [submitForReview, setSubmitForReview] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setError(null);
    if (title.trim().length < 5 || description.trim().length < 20) {
      setError('Enter a campaign title (min 5 chars) and detailed brief (min 20 chars).');
      return;
    }
    setSaving(true);
    try {
      const res = await userApi.sponsorships.createCampaign({
        title: title.trim(),
        description: description.trim(),
        category,
        industry: industry.trim() || undefined,
        budgetAmount: Number(budgetAmount) || 0,
        currency: 'INR',
        compensationType: compType,
        workMode,
        platformRequirements: platforms,
        requiredLanguages: languagesText.split(',').map((s) => s.trim()).filter(Boolean),
        deliverablesSummary: deliverablesText.split(',').map((s) => s.trim()).filter(Boolean),
        guidelines: guidelines.trim() || undefined,
        submitForReview,
      });
      onCreated(res.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create campaign');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader
          title="Launch Sponsorship Campaign"
          subtitle="All submitted campaigns enter Super Admin moderation review"
          onBack={onBack}
        />
        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
        <VCard style={{ gap: 12 }}>
          <VInput label="Campaign Title *" value={title} onChangeText={setTitle} />
          <VInput label="Detailed Brief *" value={description} onChangeText={setDescription} multiline />
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {CAMPAIGN_CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => setCategory(c)}
                style={[styles.chip, { backgroundColor: category === c ? theme.secondary : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: category === c ? '#FFF' : theme.textSecondary }}>{c}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <VInput label="Industry" value={industry} onChangeText={setIndustry} placeholder="e.g. SaaS, Fintech" />
          <VInput label="Budget (INR) *" keyboardType="numeric" value={budgetAmount} onChangeText={setBudgetAmount} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Compensation Type</Text>
          <View style={styles.wrapRow}>
            {CAMPAIGN_COMPENSATION_TYPES.map((ct) => (
              <TouchableOpacity
                key={ct}
                onPress={() => setCompType(ct)}
                style={[styles.chip, { backgroundColor: compType === ct ? theme.accent : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: compType === ct ? '#FFF' : theme.textSecondary }}>
                  {CAMPAIGN_COMPENSATION_LABELS[ct]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Required Platforms</Text>
          <View style={styles.wrapRow}>
            {SOCIAL_PLATFORMS.map((p) => {
              const active = platforms.includes(p);
              return (
                <TouchableOpacity
                  key={p}
                  onPress={() =>
                    setPlatforms((prev) =>
                      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p],
                    )
                  }
                  style={[styles.chip, { backgroundColor: active ? theme.primary : theme.surface, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>{p}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.wrapRow}>
            {CAMPAIGN_WORK_MODES.map((wm) => (
              <TouchableOpacity
                key={wm}
                onPress={() => setWorkMode(wm)}
                style={[styles.chip, { backgroundColor: workMode === wm ? theme.secondary : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: workMode === wm ? '#FFF' : theme.textSecondary }}>{wm}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <VInput label="Required Languages" value={languagesText} onChangeText={setLanguagesText} />
          <VInput label="Deliverables (comma-separated)" value={deliverablesText} onChangeText={setDeliverablesText} />
          <VInput label="Brand Guidelines" value={guidelines} onChangeText={setGuidelines} multiline />
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 13, color: theme.textPrimary, flex: 1 }}>
              Submit immediately for Super Admin Approval
            </Text>
            <Switch value={submitForReview} onValueChange={setSubmitForReview} />
          </View>
        </VCard>
        <VButton
          title={submitForReview ? 'Submit Campaign for Review' : 'Save Campaign Draft'}
          loading={saving}
          onPress={() => void handleCreate()}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

/* 4. Brand Profile Screen (Self Edit or Public View) */
export const BrandProfileScreen: React.FC<{
  brandUserId?: string;
  onBack: () => void;
}> = ({ brandUserId, onBack }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const isSelf = !brandUserId || brandUserId === user?.id;

  const [profile, setProfile] = useState<BrandProfileItem | null>(null);
  const [companyName, setCompanyName] = useState(user?.businessName ?? user?.fullName ?? '');
  const [industry, setIndustry] = useState(user?.industry ?? '');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [reqVerify, setReqVerify] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = isSelf
          ? await userApi.sponsorships.getMyBrandProfile()
          : await userApi.sponsorships.getBrandProfile(brandUserId!);
        setProfile(res.data);
        setCompanyName(res.data.companyName);
        setIndustry(res.data.industry ?? '');
        setDescription(res.data.description ?? '');
        setWebsite(res.data.website ?? '');
        setReqVerify(res.data.verificationRequested);
      } catch {
        // Brand profile not yet saved
      }
    })();
  }, [brandUserId, isSelf]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await userApi.sponsorships.upsertMyBrandProfile({
        companyName: companyName.trim(),
        industry: industry.trim() || undefined,
        description: description.trim() || undefined,
        website: website.trim() || undefined,
        requestVerification: reqVerify,
      });
      setProfile(res.data);
      Alert.alert('Saved', 'Brand sponsor profile updated.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader title={isSelf ? 'Brand / Sponsor Profile' : profile?.companyName ?? 'Brand Profile'} onBack={onBack} />
        {profile && (
          <VCard style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{profile.companyName}</Text>
              <VBadge label={profile.isVerified ? 'Verified Brand' : 'Unverified'} tone={profile.isVerified ? 'success' : 'warning'} />
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Total Campaigns: {profile.totalCampaignsCount} · Completed: {profile.completedCampaignsCount}
            </Text>
          </VCard>
        )}

        {isSelf ? (
          <VCard style={{ gap: 12 }}>
            <VInput label="Company / Brand Name *" value={companyName} onChangeText={setCompanyName} />
            <VInput label="Industry" value={industry} onChangeText={setIndustry} />
            <VInput label="Business Description" value={description} onChangeText={setDescription} multiline />
            <VInput label="Website URL" value={website} onChangeText={setWebsite} placeholder="https://..." />
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 13, color: theme.textPrimary, flex: 1 }}>Request Brand Verification</Text>
              <Switch value={reqVerify} onValueChange={setReqVerify} />
            </View>
            <VButton title="Save Brand Profile" loading={saving} onPress={() => void handleSave()} />
          </VCard>
        ) : (
          profile && (
            <VCard style={{ gap: 8 }}>
              {profile.industry && <Text style={{ color: theme.secondary, fontWeight: '600' }}>{profile.industry}</Text>}
              {profile.description && <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{profile.description}</Text>}
              {profile.website && <Text style={{ color: theme.secondary, fontSize: 12 }}>{profile.website}</Text>}
            </VCard>
          )
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 5. My Campaigns Screen (Brand Dashboard + Affiliate Configurator) */
export const MyCampaignsScreen: React.FC<{
  onBack: () => void;
  onCreateCampaign: () => void;
  onOpenCampaign: (campaignId: string) => void;
  onManageApplicants: (campaignId: string) => void;
  onOpenAnalytics: () => void;
  onOpenPayments: () => void;
}> = ({
  onBack,
  onCreateCampaign,
  onOpenCampaign,
  onManageApplicants,
  onOpenAnalytics,
  onOpenPayments,
}) => {
  const { theme } = useTheme();
  const [campaigns, setCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [affCampaignId, setAffCampaignId] = useState<string | null>(null);
  const [affValue, setAffValue] = useState('12');
  const [affConditions, setAffConditions] = useState('Confirmed paid purchase via referral link');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.getMyCampaigns(1, 30);
      setCampaigns(res.data.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmitForReview = async (id: string) => {
    await userApi.sponsorships.updateCampaign(id, { status: 'PENDING_REVIEW' });
    await load();
  };

  const handleSaveAffiliate = async () => {
    if (!affCampaignId) return;
    await userApi.sponsorships.upsertAffiliateProgram(affCampaignId, {
      commissionModel: 'PERCENTAGE',
      commissionValue: Number(affValue) || 10,
      eligibleProducts: ['Featured Product'],
      attributionWindowDays: 30,
      conversionConditions: affConditions.trim(),
      isActive: true,
    });
    setAffCampaignId(null);
    Alert.alert('Affiliate Program Configured', 'Creators can now generate referral links.');
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="My Brand Campaigns"
          onBack={onBack}
          rightElement={<VButton title="+ New" onPress={onCreateCampaign} style={{ height: 34, paddingHorizontal: 12 }} />}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <VButton title="Brand Analytics" variant="outline" onPress={onOpenAnalytics} style={{ flex: 1 }} />
          <VButton title="Payment Ledger" variant="outline" onPress={onOpenPayments} style={{ flex: 1 }} />
        </View>

        {campaigns.map((c) => (
          <VCard key={c.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>{c.title}</Text>
              <VBadge label={c.status} tone={c.status === 'ACTIVE' ? 'success' : 'warning'} />
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              {formatCurrencyInr(c.budgetAmount)} · Applicants: {c.applicantsCount} · Accepted: {c.acceptedCreatorsCount}/{c.creatorsRequired}
            </Text>
            {c.moderationReason && (
              <Text style={{ fontSize: 11, color: theme.danger }}>Moderation note: {c.moderationReason}</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <VButton title="Details" variant="outline" onPress={() => onOpenCampaign(c.id)} style={{ flex: 1, height: 36 }} />
              <VButton title={`Applicants (${c.applicantsCount})`} onPress={() => onManageApplicants(c.id)} style={{ flex: 1, height: 36 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {c.status === 'DRAFT' && (
                <VButton title="Submit for Review" variant="secondary" onPress={() => void handleSubmitForReview(c.id)} style={{ flex: 1, height: 36 }} />
              )}
              <VButton title="Affiliate Rules" variant="outline" onPress={() => setAffCampaignId(c.id)} style={{ flex: 1, height: 36 }} />
            </View>
          </VCard>
        ))}
      </ScrollView>

      <Modal visible={Boolean(affCampaignId)} transparent animationType="slide" onRequestClose={() => setAffCampaignId(null)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Configure Affiliate Program</Text>
            <VInput label="Commission Percentage (%)" keyboardType="numeric" value={affValue} onChangeText={setAffValue} />
            <VInput label="Conversion Conditions" value={affConditions} onChangeText={setAffConditions} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setAffCampaignId(null)} style={{ flex: 1 }} />
              <VButton title="Save Program" onPress={() => void handleSaveAffiliate()} style={{ flex: 1 }} />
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
  miniBtn: { height: 34, paddingHorizontal: 12 },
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
