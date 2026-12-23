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
import { VBadge, VButton, VCard, VEmptyState, VInput } from '../components/ui';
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
}

export const OpportunitiesScreen: React.FC<OpportunitiesScreenProps> = ({
  onOpenProject,
  onCreateProject,
  onOpenWorkspace,
  onOpenSponsorships,
  onOpenCreatorHub,
  onOpenBrandCampaigns,
}) => {
  const { theme } = useTheme();
  const [hubMode, setHubMode] = useState<HubMode>('discover');
  const [section, setSection] = useState<ProjectDiscoverySection>('all');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [selectedWorkMode, setSelectedWorkMode] = useState<WorkMode | undefined>(undefined);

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
  }, [hubMode, section, search, selectedCategory, selectedWorkMode]);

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
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.heading, { color: theme.textPrimary }]}>Opportunities</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              Business projects, partners & freelance collaborations
            </Text>
          </View>
          <VButton
            title="+ Post"
            onPress={onCreateProject}
            style={{ height: 38, paddingHorizontal: 14 }}
          />
        </View>

        {/* Top Mode Tabs */}
        {(onOpenSponsorships || onOpenCreatorHub || onOpenBrandCampaigns) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {onOpenSponsorships && (
              <VButton
                title="Sponsorship Marketplace"
                variant="secondary"
                onPress={onOpenSponsorships}
                style={{ height: 34, paddingHorizontal: 12 }}
              />
            )}
            {onOpenCreatorHub && (
              <VButton
                title="Creator Hub"
                variant="outline"
                onPress={onOpenCreatorHub}
                style={{ height: 34, paddingHorizontal: 12 }}
              />
            )}
            {onOpenBrandCampaigns && (
              <VButton
                title="My Brand Campaigns"
                variant="outline"
                onPress={onOpenBrandCampaigns}
                style={{ height: 34, paddingHorizontal: 12 }}
              />
            )}
          </ScrollView>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {(
            [
              { key: 'discover', label: 'Marketplace' },
              { key: 'mine', label: 'My Projects' },
              { key: 'applications', label: 'My Proposals' },
              { key: 'saved', label: 'Saved' },
              { key: 'invitations', label: 'Invitations' },
            ] as const
          ).map((tab) => {
            const active = hubMode === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setHubMode(tab.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {hubMode === 'discover' && (
          <>
            <VInput
              placeholder="Search projects, skills, categories..."
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              onSubmitEditing={() => void loadData()}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {SECTIONS.map((s) => {
                const active = s.key === section;
                return (
                  <TouchableOpacity
                    key={s.key}
                    onPress={() => setSection(s.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.surface,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '600', color: active ? '#FFF' : theme.textSecondary }}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {WORK_MODES.map((wm) => {
                const active = selectedWorkMode === wm;
                return (
                  <TouchableOpacity
                    key={wm}
                    onPress={() => setSelectedWorkMode(active ? undefined : wm)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.accent : theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                      {wm}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {PROJECT_CATEGORIES.slice(0, 6).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setSelectedCategory(active ? undefined : cat)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, color: active ? '#FFF' : theme.textSecondary }}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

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
            projects.map((p) => (
              <TouchableOpacity key={p.id} activeOpacity={0.9} onPress={() => onOpenProject(p.id)}>
                <VCard style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <VBadge label={p.category} tone="blue" />
                    <VBadge
                      label={p.status}
                      tone={p.status === 'PUBLISHED' || p.status === 'IN_PROGRESS' ? 'success' : 'warning'}
                    />
                  </View>

                  <Text style={[styles.projTitle, { color: theme.textPrimary }]}>{p.title}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }} numberOfLines={2}>
                    {p.shortDescription}
                  </Text>

                  <View style={styles.ownerRow}>
                    <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {p.owner.fullName}
                    </Text>
                    {p.owner.isVerified && (
                      <Ionicons name="checkmark-circle" size={14} color={theme.secondary} />
                    )}
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                      · {p.workMode} · {formatLocation(p.location)}
                    </Text>
                  </View>

                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                    {formatBudget(p)}
                  </Text>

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
            ))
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
