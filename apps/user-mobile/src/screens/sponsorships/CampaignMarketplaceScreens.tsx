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
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isSafeHttpUrl, normalizeHttpUrlString } from '@vyonex/validation';
import {
  AffiliateProgramItem,
  BrandProfileItem,
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_COMPENSATION_LABELS,
  CAMPAIGN_COMPENSATION_TYPES,
  CAMPAIGN_DISCOVERY_SECTIONS,
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_OBJECTIVE_LABELS,
  CAMPAIGN_WORK_MODES,
  CampaignAnalyticsDetail,
  CampaignCompensationType,
  CampaignDiscoverySection,
  CampaignObjective,
  CampaignWorkMode,
  SOCIAL_PLATFORMS,
  SocialPlatform,
  SponsorshipCampaignItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { IndiaLocationSelection, VIndiaLocationPicker } from '../../components/VIndiaPickers';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VEmptyState,
  VHeader,
  VHeroBanner,
  VInput,
  useVToast,
} from '../../components/ui';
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
          subtitle="Brand partnerships & creator deals"
          onBack={onBack}
          rightElement={
            <VButton title="+ Campaign" onPress={onCreateCampaign} style={{ height: 34, paddingHorizontal: 10 }} />
          }
        />

        <VHeroBanner
          tone="violet"
          eyebrow="BRAND & CREATOR ECONOMY"
          title="Sponsorship Deals"
          subtitle="Discover approved brand collaborations, deliverables & affiliate commissions."
          icon="megaphone-outline"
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

        {loading && campaigns.length === 0 ? (
          <View style={{ gap: 12 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        ) : campaigns.length === 0 ? (
          <VEmptyState
            icon="megaphone-outline"
            title="No sponsorship campaigns found"
            description="Only Super Admin approved campaigns appear publicly. Try changing filters or launch your own campaign."
          />
        ) : (
          campaigns.map((c) => (
            <TouchableOpacity key={c.id} onPress={() => onOpenCampaign(c.id)}>
              <VCard
                style={
                  c.isFeatured
                    ? { gap: 10, borderColor: theme.accent, borderWidth: 1.5 }
                    : { gap: 10 }
                }
              >
                <View style={styles.rowBetween}>
                  <VBadge label={c.category} tone="blue" />
                  <VBadge
                    label={c.isFeatured ? 'Featured' : CAMPAIGN_COMPENSATION_LABELS[c.compensationType]}
                    tone={c.isFeatured ? 'violet' : 'cyan'}
                  />
                </View>
                <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>{c.title}</Text>
                <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 19, color: theme.textSecondary }}>
                  {c.description}
                </Text>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <VAvatar
                      name={c.brand.companyName}
                      size="sm"
                      verified={c.brand.isVerified}
                      storyRing={c.isFeatured}
                    />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                      {c.brand.companyName}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: theme.secondary }}>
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
  const { showToast } = useVToast();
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
    showToast('Affiliate Link Created', `Code: ${res.data.code}`, 'success');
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
    showToast('Report Submitted', 'Moderation team will review this campaign.', 'info');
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
              {campaign.objectives && campaign.objectives.length > 0 && (
                <Text style={{ fontSize: 12, color: theme.secondary }}>
                  Objectives: {campaign.objectives.map((o) => CAMPAIGN_OBJECTIVE_LABELS[o] || o).join(' · ')}
                </Text>
              )}
              {campaign.promotedProductOrService && (
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Promoted Offer: {campaign.promotedProductOrService}
                </Text>
              )}
              {campaign.indiaTargets && (
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  India Target:{' '}
                  {campaign.indiaTargets.panIndia
                    ? 'PAN-India'
                    : [
                        campaign.indiaTargets.city,
                        campaign.indiaTargets.district,
                        campaign.indiaTargets.state,
                        campaign.indiaTargets.pinCode,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'India'}
                </Text>
              )}
              {campaign.ownershipAndUsageRights && (
                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  Rights: {campaign.ownershipAndUsageRights.usageLicense.replace(/_/g, ' ')} ·{' '}
                  {campaign.ownershipAndUsageRights.creatorRetainsIp ? 'Creator Retains IP' : 'Transferable'}
                </Text>
              )}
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
  const [objectives, setObjectives] = useState<CampaignObjective[]>(['BRAND_AWARENESS', 'LEAD_GENERATION']);
  const [promotedProduct, setPromotedProduct] = useState('');
  const [panIndia, setPanIndia] = useState(true);
  const [indiaLoc, setIndiaLoc] = useState<IndiaLocationSelection>({ country: 'India' });
  const [usageLicense, setUsageLicense] = useState<'NON_EXCLUSIVE_SOCIAL' | 'EXCLUSIVE_CAMPAIGN_WINDOW' | 'PERPETUAL_BRAND_REPOST'>('NON_EXCLUSIVE_SOCIAL');
  const [allowBoosting, setAllowBoosting] = useState(false);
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
      const locSummary = panIndia
        ? ['PAN-India']
        : [indiaLoc.city, indiaLoc.district, indiaLoc.state].filter((v): v is string => Boolean(v));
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
        objectives,
        promotedProductOrService: promotedProduct.trim() || undefined,
        targetLocations: locSummary,
        indiaTargets: {
          panIndia,
          state: indiaLoc.state,
          district: indiaLoc.district,
          city: indiaLoc.city,
          pinCode: indiaLoc.pinCode,
        },
        ownershipAndUsageRights: {
          usageLicense,
          allowPaidBoosting: allowBoosting,
          creatorRetainsIp: true,
        },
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
          <VInput label="Promoted Product / Service" value={promotedProduct} onChangeText={setPromotedProduct} placeholder="e.g. FIC VYONEX GST Billing Suite" />
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Campaign Objectives</Text>
          <View style={styles.wrapRow}>
            {CAMPAIGN_OBJECTIVES.map((obj) => {
              const active = objectives.includes(obj);
              return (
                <TouchableOpacity
                  key={obj}
                  onPress={() =>
                    setObjectives((prev) =>
                      prev.includes(obj) ? prev.filter((x) => x !== obj) : [...prev, obj],
                    )
                  }
                  style={[styles.chip, { backgroundColor: active ? theme.secondary : theme.surface, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                    {CAMPAIGN_OBJECTIVE_LABELS[obj]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 13, color: theme.textPrimary, flex: 1 }}>PAN-India Campaign Targeting</Text>
            <Switch value={panIndia} onValueChange={setPanIndia} />
          </View>
          {!panIndia && <VIndiaLocationPicker value={indiaLoc} onChange={setIndiaLoc} />}
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>Content Ownership &amp; Usage License</Text>
          <View style={styles.wrapRow}>
            {(['NON_EXCLUSIVE_SOCIAL', 'EXCLUSIVE_CAMPAIGN_WINDOW', 'PERPETUAL_BRAND_REPOST'] as const).map((lic) => (
              <TouchableOpacity
                key={lic}
                onPress={() => setUsageLicense(lic)}
                style={[styles.chip, { backgroundColor: usageLicense === lic ? theme.accent : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: usageLicense === lic ? '#FFF' : theme.textSecondary }}>
                  {lic.replace(/_/g, ' ')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.rowBetween}>
            <Text style={{ fontSize: 12, color: theme.textSecondary, flex: 1 }}>Allow Paid Ad Boosting by Brand</Text>
            <Switch value={allowBoosting} onValueChange={setAllowBoosting} />
          </View>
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
  const { showToast } = useVToast();
  const isSelf = !brandUserId || brandUserId === user?.id;

  const [profile, setProfile] = useState<BrandProfileItem | null>(null);
  const [companyName, setCompanyName] = useState(user?.businessName ?? user?.fullName ?? '');
  const [industry, setIndustry] = useState(user?.industry ?? '');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [reqVerify, setReqVerify] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ companyName?: string; website?: string }>({});

  const loadBrandProfile = useCallback(async () => {
    setLoadingProfile(true);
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
      setSaveError(null);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status && status !== 404) {
        setSaveError(err instanceof Error ? err.message : 'Unable to load brand profile.');
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [brandUserId, isSelf]);

  useFocusEffect(
    useCallback(() => {
      void loadBrandProfile();
    }, [loadBrandProfile]),
  );

  const handleSave = async () => {
    if (saving) return;
    setSaveError(null);
    setSaveSuccess(null);

    const trimmedName = companyName.trim();
    const trimmedWebsite = website.trim();
    const normalizedWebsite = trimmedWebsite ? normalizeHttpUrlString(trimmedWebsite) : '';
    const nextFieldErrors: { companyName?: string; website?: string } = {};

    if (trimmedName.length < 2) {
      nextFieldErrors.companyName = 'Company or brand name must be at least 2 characters.';
    }
    if (normalizedWebsite && !isSafeHttpUrl(normalizedWebsite)) {
      nextFieldErrors.website = 'Enter a valid website URL (e.g. https://www.example.com).';
    }

    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      const firstErr = nextFieldErrors.companyName ?? nextFieldErrors.website ?? 'Please review highlighted fields.';
      setSaveError(firstErr);
      showToast('Validation Error', firstErr, 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await userApi.sponsorships.upsertMyBrandProfile({
        companyName: trimmedName,
        industry: industry.trim(),
        description: description.trim(),
        website: normalizedWebsite,
        requestVerification: reqVerify,
      });
      setProfile(res.data);
      setCompanyName(res.data.companyName);
      setIndustry(res.data.industry ?? '');
      setDescription(res.data.description ?? '');
      setWebsite(res.data.website ?? '');
      setReqVerify(res.data.verificationRequested);
      setSaveSuccess('Brand / sponsor profile saved and verified from server.');
      showToast('Saved', 'Brand sponsor profile updated.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save brand profile. Please retry.';
      setSaveError(message);
      showToast('Save Failed', message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loadingProfile} onRefresh={() => void loadBrandProfile()} />}
      >
        <VHeader title={isSelf ? 'Brand / Sponsor Profile' : profile?.companyName ?? 'Brand Profile'} onBack={onBack} />
        {profile && (
          <VCard style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{profile.companyName}</Text>
              <VBadge
                label={
                  profile.isVerified
                    ? 'Verified Brand'
                    : profile.verificationRequested
                    ? 'Verification Requested'
                    : 'Unverified'
                }
                tone={profile.isVerified ? 'success' : profile.verificationRequested ? 'cyan' : 'warning'}
              />
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Total Campaigns: {profile.totalCampaignsCount} · Completed: {profile.completedCampaignsCount}
            </Text>
          </VCard>
        )}

        {saveError && (
          <VCard style={{ borderColor: theme.danger, borderWidth: 1 }}>
            <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '600' }}>{saveError}</Text>
          </VCard>
        )}

        {saveSuccess && (
          <VCard style={{ borderColor: theme.success, borderWidth: 1 }}>
            <Text style={{ color: theme.success, fontSize: 13, fontWeight: '600' }}>{saveSuccess}</Text>
          </VCard>
        )}

        {isSelf ? (
          <VCard style={{ gap: 12 }}>
            <VInput
              label="Company / Brand Name *"
              value={companyName}
              error={fieldErrors.companyName}
              onChangeText={(text) => {
                setCompanyName(text);
                if (fieldErrors.companyName) setFieldErrors((prev) => ({ ...prev, companyName: undefined }));
              }}
            />
            <VInput label="Industry" value={industry} onChangeText={setIndustry} />
            <VInput label="Business Description" value={description} onChangeText={setDescription} multiline />
            <VInput
              label="Website URL"
              value={website}
              error={fieldErrors.website}
              helperText="Accepts full URLs or www.domain.com (automatically normalized to https://)."
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              onChangeText={(text) => {
                setWebsite(text);
                if (fieldErrors.website) setFieldErrors((prev) => ({ ...prev, website: undefined }));
              }}
              placeholder="https://www.example.com"
            />
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 13, color: theme.textPrimary, flex: 1 }}>Request Brand Verification</Text>
              <Switch value={reqVerify} onValueChange={setReqVerify} />
            </View>
            <VButton title="Save Brand Profile" loading={saving} disabled={saving} onPress={() => void handleSave()} />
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
  const { showToast } = useVToast();
  const [campaigns, setCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [affCampaignId, setAffCampaignId] = useState<string | null>(null);
  const [affValue, setAffValue] = useState('12');
  const [affConditions, setAffConditions] = useState('Confirmed paid purchase via referral link');
  const [editTarget, setEditTarget] = useState<SponsorshipCampaignItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [campStats, setCampStats] = useState<CampaignAnalyticsDetail | null>(null);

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
    try {
      await userApi.sponsorships.updateCampaign(id, { status: 'PENDING_REVIEW' });
      await load();
      showToast('Submitted', 'Campaign sent to Super Admin moderation queue.', 'success');
    } catch (err) {
      showToast('Cannot Submit', err instanceof Error ? err.message : 'Check budget/verification rules', 'error');
    }
  };

  const handleLifecycleAction = async (id: string, action: 'pause' | 'resume' | 'close') => {
    try {
      if (action === 'pause') await userApi.sponsorships.pauseCampaign(id);
      else if (action === 'resume') await userApi.sponsorships.resumeCampaign(id);
      else await userApi.sponsorships.closeCampaign(id);
      await load();
      showToast('Campaign Updated', `Campaign ${action} action completed.`, 'success');
    } catch (err) {
      showToast('Action Failed', err instanceof Error ? err.message : 'Unable to update status', 'error');
    }
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    try {
      await userApi.sponsorships.updateCampaign(editTarget.id, {
        title: editTitle.trim(),
        budgetAmount: Number(editBudget) || editTarget.budgetAmount,
      });
      setEditTarget(null);
      await load();
      showToast('Updated', 'Campaign details saved.', 'success');
    } catch (err) {
      showToast('Error', err instanceof Error ? err.message : 'Unable to update campaign', 'error');
    }
  };

  const handleViewCampaignAnalytics = async (id: string) => {
    try {
      const res = await userApi.sponsorships.getCampaignAnalytics(id);
      setCampStats(res.data);
    } catch (err) {
      showToast('Analytics Unavailable', err instanceof Error ? err.message : 'Upgrade or active trial required', 'warning');
    }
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
    showToast('Affiliate Program Configured', 'Creators can now generate referral links.', 'success');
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
              <VBadge
                label={c.status}
                tone={c.status === 'ACTIVE' ? 'success' : c.status === 'REJECTED' ? 'danger' : 'warning'}
              />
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
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(c.status === 'DRAFT' || c.status === 'REJECTED') && (
                <>
                  <VButton
                    title="Edit"
                    variant="outline"
                    onPress={() => {
                      setEditTarget(c);
                      setEditTitle(c.title);
                      setEditBudget(String(c.budgetAmount));
                    }}
                    style={{ height: 34, paddingHorizontal: 10 }}
                  />
                  <VButton title="Submit Review" variant="secondary" onPress={() => void handleSubmitForReview(c.id)} style={{ height: 34, paddingHorizontal: 10 }} />
                </>
              )}
              {c.status === 'ACTIVE' && (
                <>
                  <VButton title="Pause" variant="outline" onPress={() => void handleLifecycleAction(c.id, 'pause')} style={{ height: 34, paddingHorizontal: 10 }} />
                  <VButton title="Close" variant="outline" onPress={() => void handleLifecycleAction(c.id, 'close')} style={{ height: 34, paddingHorizontal: 10 }} />
                </>
              )}
              {c.status === 'PAUSED' && (
                <>
                  <VButton title="Resume" variant="secondary" onPress={() => void handleLifecycleAction(c.id, 'resume')} style={{ height: 34, paddingHorizontal: 10 }} />
                  <VButton title="Close" variant="outline" onPress={() => void handleLifecycleAction(c.id, 'close')} style={{ height: 34, paddingHorizontal: 10 }} />
                </>
              )}
              <VButton title="ROI & CRM" variant="outline" onPress={() => void handleViewCampaignAnalytics(c.id)} style={{ height: 34, paddingHorizontal: 10 }} />
              <VButton title="Affiliate Rules" variant="outline" onPress={() => setAffCampaignId(c.id)} style={{ height: 34, paddingHorizontal: 10 }} />
            </View>
          </VCard>
        ))}
      </ScrollView>

      <Modal visible={Boolean(editTarget)} transparent animationType="slide" onRequestClose={() => setEditTarget(null)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Edit Draft Campaign</Text>
            <VInput label="Campaign Title *" value={editTitle} onChangeText={setEditTitle} />
            <VInput label="Budget (INR) *" keyboardType="numeric" value={editBudget} onChangeText={setEditBudget} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setEditTarget(null)} style={{ flex: 1 }} />
              <VButton title="Save" onPress={() => void handleSaveEdit()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      <Modal visible={Boolean(campStats)} transparent animationType="fade" onRequestClose={() => setCampStats(null)}>
        <View style={styles.modalBackdrop}>
          {campStats && (
            <VCard style={{ width: '92%', gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{campStats.campaignTitle} · Performance</Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Impressions: {campStats.impressionsCount} · Qualified Views: {campStats.qualifiedViewsCount} · Engagements: {campStats.engagementCount}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Affiliate Clicks (Unique Valid): {campStats.affiliateUniqueClicks} (Excluded Spam: {campStats.affiliateSuspiciousClicksExcluded}) · CTR: {campStats.ctrPercent}%
              </Text>
              <Text style={{ fontSize: 12, color: theme.secondary, fontWeight: '700' }}>
                CRM Enquiries: {campStats.enquiriesGenerated} · Lead Conversions: {campStats.leadConversions} · Revenue: {formatCurrencyInr(campStats.convertedRevenueInr)}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Verified Spend: {formatCurrencyInr(campStats.verifiedSpendInr)} · Manual External: {formatCurrencyInr(campStats.manualRecordedSpendInr)}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                Cost/Enquiry: {campStats.costPerEnquiryInr !== null ? formatCurrencyInr(campStats.costPerEnquiryInr) : 'N/A'} · Verified ROI: {campStats.verifiedRoiPercent !== null ? `${campStats.verifiedRoiPercent}%` : 'Pending Verified Spend'} · Est. ROI: {campStats.estimatedAttributedRoiPercent !== null ? `${campStats.estimatedAttributedRoiPercent}%` : 'N/A'}
              </Text>
              <VButton title="Close" onPress={() => setCampStats(null)} />
            </VCard>
          )}
        </View>
      </Modal>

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
