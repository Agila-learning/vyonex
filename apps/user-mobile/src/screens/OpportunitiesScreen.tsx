import React, { useCallback, useEffect, useState } from 'react';
import {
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
  COMPENSATION_LABELS,
  PROJECT_CATEGORIES,
  ProjectApplicationItem,
  ProjectDiscoverySection,
  ProjectInvitationItem,
  ProjectItem,
  WORK_MODES,
  WorkMode,
} from '@vyonex/shared-types';
import { formatLocation } from '@vyonex/shared-utils';
import { LinearGradient } from 'expo-linear-gradient';
import { VIndiaLocationPicker } from '../components/VIndiaPickers';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VEmptyState,
  VFilterBar,
  VHeroBanner,
  VSegmentedControl,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type HubMode = 'discover' | 'mine' | 'applications' | 'saved' | 'invitations';

const SECTIONS: Array<{ key: ProjectDiscoverySection; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'featured', label: 'Featured' },
  { key: 'recent', label: 'Recent' },
  { key: 'recommended', label: 'Recommended' },
  { key: 'trending', label: 'Trending' },
  { key: 'nearby', label: 'Nearby' },
  { key: 'remote', label: 'Remote' },
  { key: 'matching_skills', label: 'Matching Skills' },
  { key: 'seeking_partners', label: 'Seeking Partners' },
  { key: 'seeking_freelancers', label: 'Seeking Freelancers' },
  { key: 'seeking_investors', label: 'Seeking Investors' },
];

interface OpportunitiesScreenProps {
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onOpenWorkspace: (projectId: string) => void;
  onOpenSponsorships?: () => void;
  onOpenCreatorHub?: () => void;
  onOpenBrandCampaigns?: () => void;
  onOpenJobsHub?: () => void;
}

export const OpportunitiesScreen: React.FC<OpportunitiesScreenProps> = ({
  onOpenProject,
  onCreateProject,
  onOpenWorkspace,
  onOpenSponsorships,
  onOpenCreatorHub,
  onOpenBrandCampaigns,
  onOpenJobsHub,
}) => {
  const { theme } = useTheme();
  const [hubMode, setHubMode] = useState<HubMode>('discover');
  const [section, setSection] = useState<ProjectDiscoverySection>('all');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [selectedWorkMode, setSelectedWorkMode] = useState<WorkMode | undefined>(undefined);
  const [stateFilter, setStateFilter] = useState<string | undefined>(undefined);
  const [districtFilter, setDistrictFilter] = useState<string | undefined>(undefined);
  const [cityFilter, setCityFilter] = useState<string | undefined>(undefined);
  const [pinCodeFilter, setPinCodeFilter] = useState<string | undefined>(undefined);

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [applications, setApplications] = useState<ProjectApplicationItem[]>([]);
  const [invitations, setInvitations] = useState<ProjectInvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (hubMode === 'discover') {
        const res = await userApi.projects.discover({
          section,
          q: search.trim() || undefined,
          category: selectedCategory,
          workMode: selectedWorkMode,
          state: stateFilter,
          district: districtFilter,
          location: cityFilter,
          pinCode: pinCodeFilter,
          limit: 20,
        });
        setProjects(res.data.items);
      } else if (hubMode === 'mine') {
        const res = await userApi.projects.getMine(1, 20);
        setProjects(res.data.items);
      } else if (hubMode === 'saved') {
        const res = await userApi.projects.getSaved(1, 20);
        setProjects(res.data.items);
      } else if (hubMode === 'applications') {
        const res = await userApi.projects.getMyApplications(1, 20);
        setApplications(res.data.items);
      } else if (hubMode === 'invitations') {
        const res = await userApi.projects.getMyInvitations();
        setInvitations(res.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load opportunities');
    } finally {
      setLoading(false);
    }
  }, [hubMode, section, search, selectedCategory, selectedWorkMode, stateFilter, districtFilter, cityFilter, pinCodeFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleWithdraw = async (applicationId: string) => {
    await userApi.projects.withdrawApplication(applicationId);
    await loadData();
  };

  const handleRespondInvitation = async (invitation: ProjectInvitationItem, accept: boolean) => {
    await userApi.projects.respondInvitation(invitation.id, accept);
    await loadData();
    if (accept) {
      onOpenWorkspace(invitation.projectId);
    }
  };

  const formatBudget = (p: ProjectItem) => {
    const comp = COMPENSATION_LABELS[p.compensationType];
    const min = p.budgetRange?.min;
    const max = p.budgetRange?.max;
    const curr = p.budgetRange?.currency || 'INR';
    if (min !== undefined && max !== undefined) return `${curr} ${min}–${max} (${comp})`;
    if (max !== undefined) return `Up to ${curr} ${max} (${comp})`;
    if (min !== undefined) return `From ${curr} ${min} (${comp})`;
    return comp;
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
      >
        <VHeroBanner
          tone="brand"
          eyebrow="MARKETPLACE & COLLABORATION"
          title="Opportunities"
          subtitle="Partner with founders, pitch proposals, and collaborate in dedicated rooms."
          icon="briefcase-outline"
          rightBadge={
            <VButton
              title="+ Post"
              onPress={onCreateProject}
              style={{ minHeight: 36, paddingHorizontal: 14 }}
            />
          }
        />

        {/* Quick Marketplace Pillars */}
        {(onOpenJobsHub || onOpenSponsorships || onOpenCreatorHub || onOpenBrandCampaigns) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {onOpenJobsHub && (
              <VButton
                title="Jobs Board"
                onPress={onOpenJobsHub}
                leftIcon={<Ionicons name="briefcase-outline" size={14} color="#FFFFFF" />}
                style={{ minHeight: 36, paddingHorizontal: 14 }}
              />
            )}
            {onOpenSponsorships && (
              <VButton
                title="Sponsorships"
                variant="secondary"
                onPress={onOpenSponsorships}
                leftIcon={<Ionicons name="megaphone-outline" size={14} color="#FFFFFF" />}
                style={{ minHeight: 36, paddingHorizontal: 14 }}
              />
            )}
            {onOpenCreatorHub && (
              <VButton
                title="Creator Hub"
                variant="outline"
                onPress={onOpenCreatorHub}
                leftIcon={<Ionicons name="sparkles-outline" size={14} color={theme.accent} />}
                style={{ minHeight: 36, paddingHorizontal: 14 }}
              />
            )}
            {onOpenBrandCampaigns && (
              <VButton
                title="Brand Campaigns"
                variant="outline"
                onPress={onOpenBrandCampaigns}
                leftIcon={<Ionicons name="ribbon-outline" size={14} color={theme.secondary} />}
                style={{ minHeight: 36, paddingHorizontal: 14 }}
              />
            )}
          </ScrollView>
        )}

        <VSegmentedControl
          options={[
            { key: 'discover', label: 'Explore' },
            { key: 'mine', label: 'Posted' },
            { key: 'applications', label: 'Proposals' },
            { key: 'saved', label: 'Saved' },
            { key: 'invitations', label: 'Invites' },
          ]}
          selectedKey={hubMode}
          onSelect={(val) => setHubMode(val as typeof hubMode)}
        />

        {hubMode === 'discover' && (
          <VFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search projects, skills, categories..."
            onSubmitSearch={() => void loadData()}
            quickChips={SECTIONS.map((s) => ({ label: s.label, value: s.key }))}
            selectedChip={section}
            onSelectChip={(val) => setSection(val as typeof section)}
            activeFilterCount={
              (selectedWorkMode ? 1 : 0) +
              (selectedCategory ? 1 : 0) +
              (stateFilter ? 1 : 0) +
              (districtFilter ? 1 : 0) +
              (cityFilter ? 1 : 0) +
              (pinCodeFilter ? 1 : 0)
            }
            onClearAll={() => {
              setSearch('');
              setSelectedWorkMode(undefined);
              setSelectedCategory(undefined);
              setStateFilter(undefined);
              setDistrictFilter(undefined);
              setCityFilter(undefined);
              setPinCodeFilter(undefined);
            }}
            onResetFilters={() => {
              setSelectedWorkMode(undefined);
              setSelectedCategory(undefined);
              setStateFilter(undefined);
              setDistrictFilter(undefined);
              setCityFilter(undefined);
              setPinCodeFilter(undefined);
            }}
            sheetTitle="India Project Opportunity Filters"
            advancedContent={
              <>
                <VIndiaLocationPicker
                  compact
                  value={{
                    state: stateFilter,
                    district: districtFilter,
                    city: cityFilter,
                    pinCode: pinCodeFilter,
                  }}
                  onChange={(loc) => {
                    setStateFilter(loc.state);
                    setDistrictFilter(loc.district);
                    setCityFilter(loc.city);
                    setPinCodeFilter(loc.pinCode);
                  }}
                />
                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  Work Mode
                </Text>
                <View style={styles.wrapRow}>
                  {WORK_MODES.map((wm) => {
                    const active = selectedWorkMode === wm;
                    return (
                      <TouchableOpacity
                        key={wm}
                        onPress={() => setSelectedWorkMode(active ? undefined : wm)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.accent : theme.background,
                            borderColor: active ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, color: active ? '#FFF' : theme.textSecondary }}>
                          {wm}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  Category
                </Text>
                <View style={styles.wrapRow}>
                  {PROJECT_CATEGORIES.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setSelectedCategory(active ? undefined : cat)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.secondary : theme.background,
                            borderColor: active ? theme.secondary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, color: active ? '#FFF' : theme.textSecondary }}>
                          {cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            }
          />
        )}

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

        {loading && projects.length === 0 && (
          <View style={{ gap: 12 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {/* Projects List */}
        {(hubMode === 'discover' || hubMode === 'mine' || hubMode === 'saved') &&
          (projects.length === 0 && !loading ? (
            <VEmptyState
              icon="briefcase-outline"
              title="No projects found"
              description={
                hubMode === 'mine'
                  ? 'Publish your first project idea or collaboration opportunity.'
                  : 'Try adjusting your discovery section or filters.'
              }
              actionLabel={hubMode === 'mine' ? 'Post Project' : undefined}
              onAction={hubMode === 'mine' ? onCreateProject : undefined}
            />
          ) : (
            projects.map((p, index) => {
              const isSpotlight = index === 0 && hubMode === 'discover';
              if (isSpotlight) {
                return (
                  <TouchableOpacity key={p.id} activeOpacity={0.92} onPress={() => onOpenProject(p.id)}>
                    <LinearGradient
                      colors={['#14213D', '#234287', '#356DF3']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={{ borderRadius: 18, padding: 18, gap: 10 }}
                    >
                      <View style={styles.rowBetween}>
                        <View style={{ backgroundColor: 'rgba(53,201,208,0.2)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
                          <Text style={{ color: '#35C9D0', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 }}>
                            SPOTLIGHT · {p.category.toUpperCase()}
                          </Text>
                        </View>
                        <VBadge label={p.workMode} tone="cyan" />
                      </View>
                      <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '700' }}>{p.title}</Text>
                      <Text style={{ color: '#E2E8F0', fontSize: 13, lineHeight: 19 }} numberOfLines={2}>
                        {p.shortDescription}
                      </Text>
                      <View style={styles.ownerRow}>
                        <VAvatar name={p.owner.fullName} size="sm" verified={p.owner.isVerified} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                            {p.owner.fullName}
                          </Text>
                          <Text style={{ color: '#CBD5E1', fontSize: 11 }}>
                            {formatLocation(p.location)} · {p.applicantsCount} applicants
                          </Text>
                        </View>
                        <Text style={{ color: '#35C9D0', fontSize: 12, fontWeight: '800' }}>
                          {formatBudget(p)}
                        </Text>
                      </View>
                    </LinearGradient>
                  </TouchableOpacity>
                );
              }
              return (
                <TouchableOpacity key={p.id} activeOpacity={0.9} onPress={() => onOpenProject(p.id)}>
                  <VCard style={{ gap: 10 }}>
                    <View style={styles.rowBetween}>
                      <VBadge label={p.category} tone="blue" />
                      <VBadge
                        label={p.status}
                        dot
                        tone={p.status === 'PUBLISHED' || p.status === 'IN_PROGRESS' ? 'success' : 'warning'}
                      />
                    </View>

                    <Text style={[styles.projTitle, { color: theme.textPrimary }]}>{p.title}</Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 18 }} numberOfLines={2}>
                      {p.shortDescription}
                    </Text>

                    <View style={styles.ownerRow}>
                      <VAvatar name={p.owner.fullName} size="sm" verified={p.owner.isVerified} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                          {p.owner.fullName}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                          {p.workMode} · {formatLocation(p.location)}
                        </Text>
                      </View>
                      <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                        {formatBudget(p)}
                      </Text>
                    </View>

                    {p.requiredSkills.length > 0 && (
                      <View style={styles.wrapRow}>
                        {p.requiredSkills.slice(0, 4).map((skill) => (
                          <VBadge key={skill} label={skill} tone="violet" />
                        ))}
                      </View>
                    )}

                    <View style={styles.metaFooter}>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {p.applicantsCount} applicants · Posted {new Date(p.createdAt).toLocaleDateString()}
                      </Text>
                      {p.applicationDeadline && (
                        <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                          Due {new Date(p.applicationDeadline).toLocaleDateString()}
                        </Text>
                      )}
                    </View>
                  </VCard>
                </TouchableOpacity>
              );
            })
          ))}

        {/* My Applications List */}
        {hubMode === 'applications' &&
          (applications.length === 0 && !loading ? (
            <VEmptyState
              icon="document-text-outline"
              title="No proposals submitted yet"
              description="Browse projects in the Marketplace tab and submit your proposal."
            />
          ) : (
            applications.map((app) => (
              <VCard key={app.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                    {app.projectTitle ?? 'Project Proposal'}
                  </Text>
                  <VBadge
                    label={app.status}
                    tone={
                      app.status === 'ACCEPTED'
                        ? 'success'
                        : app.status === 'REJECTED' || app.status === 'WITHDRAWN'
                          ? 'warning'
                          : 'blue'
                    }
                  />
                </View>
                <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>
                  Role: {app.appliedRole} · Availability: {app.availability}
                </Text>
                {app.requestedInfoMessage && (
                  <Text style={{ color: theme.accent, fontSize: 12 }}>
                    Owner Note: {app.requestedInfoMessage}
                  </Text>
                )}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <VButton
                    title="View Project"
                    variant="outline"
                    onPress={() => onOpenProject(app.projectId)}
                    style={{ flex: 1, height: 36 }}
                  />
                  {app.status === 'ACCEPTED' ? (
                    <VButton
                      title="Open Workspace"
                      onPress={() => onOpenWorkspace(app.projectId)}
                      style={{ flex: 1, height: 36 }}
                    />
                  ) : (
                    !['WITHDRAWN', 'REJECTED'].includes(app.status) && (
                      <VButton
                        title="Withdraw"
                        variant="danger"
                        onPress={() => void handleWithdraw(app.id)}
                        style={{ flex: 1, height: 36 }}
                      />
                    )
                  )}
                </View>
              </VCard>
            ))
          ))}

        {/* My Invitations List */}
        {hubMode === 'invitations' &&
          (invitations.length === 0 && !loading ? (
            <VEmptyState
              icon="mail-open-outline"
              title="No collaboration invitations"
              description="Direct invitations from project owners to collaborate will appear here."
            />
          ) : (
            invitations.map((inv) => (
              <VCard key={inv.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                    {inv.projectTitle ?? 'Project Invitation'}
                  </Text>
                  <VBadge label={inv.status} tone={inv.status === 'ACCEPTED' ? 'success' : 'blue'} />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Invited by {inv.inviterName ?? 'Project Owner'} as {inv.role}
                </Text>
                {inv.message && (
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>{inv.message}</Text>
                )}
                {inv.status === 'PENDING' && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <VButton
                      title="Decline"
                      variant="outline"
                      onPress={() => void handleRespondInvitation(inv, false)}
                      style={{ flex: 1, height: 36 }}
                    />
                    <VButton
                      title="Accept & Join"
                      onPress={() => void handleRespondInvitation(inv, true)}
                      style={{ flex: 1, height: 36 }}
                    />
                  </View>
                )}
              </VCard>
            ))
          ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { fontSize: 22, fontWeight: '800' },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  projTitle: { fontSize: 16, fontWeight: '700' },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
});
