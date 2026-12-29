import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import {
  COMPENSATION_LABELS,
  PARTICIPATION_ROLE_LABELS,
  ProjectCommissionDisclosureResponse,
  ProjectDetailResponse,
  ProjectParticipationRole,
} from '@vyonex/shared-types';
import { formatLocation, formatPaiseInr } from '@vyonex/shared-utils';
import { submitApplicationSchema } from '@vyonex/validation';
import { VBadge, VButton, VCard, VCardSkeleton, VHeader, VInput, VTintedBand } from '../components/ui';
import { EnquiryFormModal } from '../components/EnquiryFormModal';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ProjectDetailsScreenProps {
  projectId: string;
  onBack: () => void;
  onOpenOwnerProfile: (userId: string) => void;
  onOpenProposals: (projectId: string) => void;
  onOpenWorkspace: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  onOpenChat?: (conversationId: string) => void;
}

export const ProjectDetailsScreen: React.FC<ProjectDetailsScreenProps> = ({
  projectId,
  onBack,
  onOpenOwnerProfile,
  onOpenProposals,
  onOpenWorkspace,
  onOpenProject,
  onOpenChat,
}) => {
  const { theme } = useTheme();
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [disclosure, setDisclosure] = useState<ProjectCommissionDisclosureResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Proposal Modal
  const [applyOpen, setApplyOpen] = useState(false);
  const [appliedRole, setAppliedRole] = useState<ProjectParticipationRole>('FREELANCER');
  const [introduction, setIntroduction] = useState('');
  const [relevantExperience, setRelevantExperience] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [expectedComp, setExpectedComp] = useState('');
  const [availability, setAvailability] = useState('Immediate / 20 hrs per week');
  const [submitting, setSubmitting] = useState(false);

  // Report Modal
  const [reportOpen, setReportOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, discRes] = await Promise.all([
        userApi.projects.getById(projectId),
        userApi.projects.getCommissionDisclosure(projectId).catch(() => null),
      ]);
      setDetail(res.data);
      if (discRes) setDisclosure(discRes.data);
      if (res.data.project.requiredRoles.length > 0) {
        setAppliedRole(res.data.project.requiredRoles[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project details');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const toggleSave = async () => {
    if (!detail) return;
    const p = detail.project;
    const res = p.isSaved
      ? await userApi.projects.unsave(p.id)
      : await userApi.projects.save(p.id);
    setDetail({ ...detail, project: { ...p, isSaved: res.data.saved } });
  };

  const handleShare = async () => {
    if (!detail) return;
    const url = `https://vyonex.app/projects/${detail.project.id}`;
    await Clipboard.setStringAsync(url);
    setFeedback('Project link copied');
    setTimeout(() => setFeedback(null), 2000);
    await Share.share({
      title: detail.project.title,
      message: `${detail.project.title} on FIC VYONEX: ${url}`,
    }).catch(() => {});
  };

  const handleSubmitProposal = async () => {
    if (!detail) return;
    setError(null);
    const parsed = submitApplicationSchema.safeParse({
      appliedRole,
      introduction,
      relevantExperience,
      portfolioLinks: portfolioUrl.trim() ? [portfolioUrl.trim()] : [],
      expectedCompensation: expectedComp.trim() || undefined,
      availability,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Review proposal fields');
      return;
    }

    setSubmitting(true);
    try {
      await userApi.projects.submitApplication(detail.project.id, parsed.data);
      setApplyOpen(false);
      setFeedback('Proposal submitted successfully!');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit proposal');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReport = async () => {
    if (!detail || reportReason.trim().length < 3) return;
    await userApi.projects.report(detail.project.id, reportReason.trim());
    setReportOpen(false);
    setReportReason('');
    setFeedback('Project reported for administrative review.');
  };

  const handlePublishDraft = async () => {
    if (!detail) return;
    await userApi.projects.update(detail.project.id, { status: 'PUBLISHED' });
    await loadDetail();
  };

  const project = detail?.project;

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadDetail} />}
      >
        <VHeader
          title="Project Details"
          onBack={onBack}
          rightElement={
            project ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity onPress={() => void toggleSave()}>
                  <Ionicons
                    name={project.isSaved ? 'bookmark' : 'bookmark-outline'}
                    size={22}
                    color={project.isSaved ? theme.secondary : theme.textPrimary}
                  />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => void handleShare()}>
                  <Ionicons name="share-social-outline" size={22} color={theme.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setReportOpen(true)}>
                  <Ionicons name="flag-outline" size={20} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
        />

        {loading && !project && (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {feedback && (
          <View style={[styles.banner, { backgroundColor: theme.infoSoft }]}>
            <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
              {feedback}
            </Text>
          </View>
        )}

        {error && (
          <View style={[styles.banner, { backgroundColor: theme.dangerSoft }]}>
            <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>
          </View>
        )}

        {project && detail && (
          <>
            <VCard style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <VBadge label={project.category} tone="blue" />
                <VBadge label={project.status} tone="success" />
              </View>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{project.title}</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 14 }}>{project.shortDescription}</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 20 }}>
                {project.detailedDescription}
              </Text>

              <View style={styles.infoGrid}>
                <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                  Compensation: {COMPENSATION_LABELS[project.compensationType]}
                  {project.budgetRange?.min !== undefined || project.budgetRange?.max !== undefined
                    ? ` (${project.budgetRange.currency} ${project.budgetRange.min ?? 0}–${project.budgetRange.max ?? 'Open'})`
                    : ''}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Work Mode: {project.workMode} · Location: {formatLocation(project.location)}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Duration: {project.expectedDuration} · Collaborators: {project.membersCount}/
                  {project.collaboratorsNeeded} · Interested: {detail.interestedCount}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  Progress: {project.progressPercent}% · Experience: {project.experienceLevel}
                </Text>
              </View>

              <View style={styles.wrapRow}>
                {project.requiredRoles.map((role) => (
                  <VBadge key={role} label={PARTICIPATION_ROLE_LABELS[role]} tone="cyan" />
                ))}
              </View>

              {project.requiredSkills.length > 0 && (
                <View style={styles.wrapRow}>
                  {project.requiredSkills.map((s) => (
                    <VBadge key={s} label={s} tone="violet" />
                  ))}
                </View>
              )}
            </VCard>

            {/* Owner Card */}
            <TouchableOpacity onPress={() => onOpenOwnerProfile(project.ownerId)}>
              <VCard style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Project Owner: {project.owner.fullName} (@{project.owner.username})
                </Text>
                <Text style={{ fontSize: 12, color: theme.secondary }}>
                  Tap to view owner profile & contact details
                </Text>
              </VCard>
            </TouchableOpacity>

            {/* Platform Commission Disclosure */}
            {disclosure && (
              <VTintedBand tone="navy" style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                    FIC VYONEX Commission Disclosure ({disclosure.commissionRatePercent}%)
                  </Text>
                  <VBadge
                    label={disclosure.hasActiveAcceptedAgreement ? 'Agreement Accepted' : 'Disclosure Active'}
                    tone={disclosure.hasActiveAcceptedAgreement ? 'success' : 'blue'}
                  />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
                  {disclosure.termsSnapshot}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '600', color: theme.secondary }}>
                  Example ({formatPaiseInr(disclosure.exampleBreakdown.grossPaise)} verified milestone):{' '}
                  {formatPaiseInr(disclosure.exampleBreakdown.commissionPaise)} commission ·{' '}
                  {formatPaiseInr(disclosure.exampleBreakdown.ownerNetPaise)} owner net share
                </Text>
              </VTintedBand>
            )}

            {/* Actions */}
            <VCard style={{ gap: 10 }}>
              {detail.canManage && project.status === 'DRAFT' && (
                <VButton title="Publish Project Now" onPress={() => void handlePublishDraft()} />
              )}
              {detail.canManage && (
                <VButton
                  title={`Review Proposals (${project.applicantsCount})`}
                  variant="secondary"
                  onPress={() => onOpenProposals(project.id)}
                />
              )}
              {detail.canAccessWorkspace && (
                <VButton
                  title="Open Collaboration Workspace"
                  onPress={() => onOpenWorkspace(project.id)}
                />
              )}
              {detail.canAccessWorkspace && onOpenChat && (
                <VButton
                  title="Open Project Team Chat"
                  variant="outline"
                  onPress={async () => {
                    const res = await userApi.messages.initializeProjectChat(project.id);
                    onOpenChat(res.data.id);
                  }}
                />
              )}
              {!detail.canManage && onOpenChat && (
                <VButton
                  title="Contact Project Owner"
                  variant="outline"
                  onPress={async () => {
                    const res = await userApi.messages.createOrGetDirectConversation(project.ownerId);
                    onOpenChat(res.data.id);
                  }}
                />
              )}
              {!detail.canManage && !detail.canAccessWorkspace && (
                <>
                  <VButton
                    title={project.hasApplied ? 'Proposal Submitted' : 'Apply / Send Proposal'}
                    disabled={project.hasApplied && !project.allowMultipleApplicationsPerUser}
                    onPress={() => setApplyOpen(true)}
                  />
                  <VButton
                    title="Send Business Enquiry"
                    variant="outline"
                    onPress={() => setEnquiryOpen(true)}
                  />
                </>
              )}
            </VCard>

            {/* Similar Projects */}
            {detail.similarProjects.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                  Similar Projects
                </Text>
                {detail.similarProjects.map((sim) => (
                  <TouchableOpacity key={sim.id} onPress={() => onOpenProject(sim.id)}>
                    <VCard style={{ gap: 4 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                        {sim.title}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        {sim.category} · {sim.workMode}
                      </Text>
                    </VCard>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Proposal Modal */}
      <Modal visible={applyOpen} animationType="slide" onRequestClose={() => setApplyOpen(false)}>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <VHeader title="Submit Proposal" onBack={() => setApplyOpen(false)} />
            <VCard style={{ gap: 12 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: theme.textPrimary }}>
                Applying as Role
              </Text>
              <View style={styles.wrapRow}>
                {(project?.requiredRoles ?? ['FREELANCER']).map((role) => (
                  <TouchableOpacity
                    key={role}
                    onPress={() => setAppliedRole(role)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: appliedRole === role ? theme.secondary : theme.background,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, color: appliedRole === role ? '#FFF' : theme.textSecondary }}>
                      {PARTICIPATION_ROLE_LABELS[role]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <VInput
                label="Introduction"
                value={introduction}
                onChangeText={setIntroduction}
                placeholder="Introduce yourself and why you fit this project..."
                multiline
              />
              <VInput
                label="Relevant Experience"
                value={relevantExperience}
                onChangeText={setRelevantExperience}
                placeholder="Describe relevant projects, milestones, or domain expertise..."
                multiline
              />
              <VInput
                label="Portfolio URL (Optional)"
                value={portfolioUrl}
                onChangeText={setPortfolioUrl}
                placeholder="https://portfolio.example.com"
                autoCapitalize="none"
              />
              <VInput
                label="Expected Compensation (Optional)"
                value={expectedComp}
                onChangeText={setExpectedComp}
                placeholder="e.g. INR 45,000 fixed or 10% equity"
              />
              <VInput
                label="Availability"
                value={availability}
                onChangeText={setAvailability}
                placeholder="e.g. Immediate, 25 hrs/week"
              />

              {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
              <VButton
                title="Submit Proposal"
                loading={submitting}
                onPress={() => void handleSubmitProposal()}
              />
            </VCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Report Modal */}
      <Modal visible={reportOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Report Project
            </Text>
            <VInput
              label="Reason"
              placeholder="Explain fraud, spam, or policy concern..."
              value={reportReason}
              onChangeText={setReportReason}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setReportOpen(false)}
                style={{ flex: 1 }}
              />
              <VButton
                title="Submit"
                variant="danger"
                onPress={() => void handleReport()}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>

      {project && (
        <EnquiryFormModal
          visible={enquiryOpen}
          onClose={() => setEnquiryOpen(false)}
          businessUserId={project.ownerId}
          businessName={project.owner?.businessName || project.owner?.fullName || 'Project Owner'}
          source="PROJECT_MARKETPLACE"
          sourceEntityId={project.id}
          sourceLabel={`Project: ${project.title}`}
          defaultCategory={project.category}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  infoGrid: { gap: 4, marginTop: 4 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  banner: { padding: 10, borderRadius: 10 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
