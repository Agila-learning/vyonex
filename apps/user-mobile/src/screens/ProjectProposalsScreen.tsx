import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ApplicationStatus,
  PARTICIPATION_ROLE_LABELS,
  PROJECT_PARTICIPATION_ROLES,
  ProjectApplicationItem,
  ProjectCommissionDisclosureResponse,
  ProjectParticipationRole,
} from '@vyonex/shared-types';
import { formatPaiseInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput, VTintedBand } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface ProjectProposalsScreenProps {
  projectId: string;
  onBack: () => void;
  onOpenApplicantProfile: (userId: string) => void;
  onOpenWorkspace: (projectId: string) => void;
}

export const ProjectProposalsScreen: React.FC<ProjectProposalsScreenProps> = ({
  projectId,
  onBack,
  onOpenApplicantProfile,
  onOpenWorkspace,
}) => {
  const { theme } = useTheme();
  const [applications, setApplications] = useState<ProjectApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteeId, setInviteeId] = useState('');
  const [inviteRole, setInviteRole] = useState<ProjectParticipationRole>('FREELANCER');
  const [inviteMsg, setInviteMsg] = useState('');

  const [infoTarget, setInfoTarget] = useState<ProjectApplicationItem | null>(null);
  const [infoMsg, setInfoMsg] = useState('');

  const [acceptTarget, setAcceptTarget] = useState<ProjectApplicationItem | null>(null);
  const [disclosure, setDisclosure] = useState<ProjectCommissionDisclosureResponse | null>(null);
  const [agreementAcceptedChecked, setAgreementAcceptedChecked] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.projects.listApplications(projectId, 1, 30);
      setApplications(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (
    applicationId: string,
    status: ApplicationStatus,
    requestedInfoMessage?: string,
    acceptCommissionAgreement?: boolean,
  ) => {
    setError(null);
    try {
      await userApi.projects.updateApplicationStatus(
        applicationId,
        status,
        undefined,
        requestedInfoMessage,
        acceptCommissionAgreement,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update application status');
    }
  };

  const handleOpenAcceptFlow = async (app: ProjectApplicationItem) => {
    setError(null);
    try {
      const res = await userApi.projects.getCommissionDisclosure(projectId);
      const disc = res.data;
      if (disc.commissionApplicable && (!disc.hasActiveAcceptedAgreement || disc.requiresNewAcceptanceForPolicyUpdate)) {
        setDisclosure(disc);
        setAgreementAcceptedChecked(false);
        setAcceptTarget(app);
        return;
      }
      await updateStatus(app.id, 'ACCEPTED');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load commission disclosure');
    }
  };

  const handleSendInvite = async () => {
    setError(null);
    try {
      await userApi.projects.sendInvitation(projectId, {
        inviteeId: inviteeId.trim(),
        role: inviteRole,
        message: inviteMsg.trim() || undefined,
      });
      setInviteOpen(false);
      setInviteeId('');
      setInviteMsg('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send invitation');
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Proposals & Team Invites"
          subtitle={`${applications.length} applications received`}
          onBack={onBack}
          rightElement={
            <VButton
              title="+ Invite"
              variant="outline"
              onPress={() => setInviteOpen(true)}
              style={{ height: 34, paddingHorizontal: 10 }}
            />
          }
        />

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

        {applications.length === 0 && !loading ? (
          <VEmptyState
            icon="people-outline"
            title="No proposals yet"
            description="Applicants who submit proposals for this project will appear here for review."
          />
        ) : (
          applications.map((app) => (
            <VCard key={app.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <TouchableOpacity onPress={() => onOpenApplicantProfile(app.applicantId)}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    {app.applicant.fullName} (@{app.applicant.username})
                  </Text>
                </TouchableOpacity>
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
                Role: {PARTICIPATION_ROLE_LABELS[app.appliedRole]} · Availability: {app.availability}
              </Text>
              {app.expectedCompensation && (
                <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                  Expected: {app.expectedCompensation}
                </Text>
              )}
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{app.introduction}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                Experience: {app.relevantExperience}
              </Text>
              {app.portfolioLinks.length > 0 && (
                <Text style={{ color: theme.secondary, fontSize: 11 }}>
                  Portfolio: {app.portfolioLinks.join(' · ')}
                </Text>
              )}

              {!['ACCEPTED', 'WITHDRAWN'].includes(app.status) && (
                <View style={styles.btnGrid}>
                  <VButton
                    title="Shortlist"
                    variant="outline"
                    onPress={() => void updateStatus(app.id, 'SHORTLISTED')}
                    style={styles.miniBtn}
                  />
                  <VButton
                    title="Interview"
                    variant="outline"
                    onPress={() => void updateStatus(app.id, 'INTERVIEW')}
                    style={styles.miniBtn}
                  />
                  <VButton
                    title="Request Info"
                    variant="outline"
                    onPress={() => {
                      setInfoTarget(app);
                      setInfoMsg('');
                    }}
                    style={styles.miniBtn}
                  />
                  <VButton
                    title="Accept"
                    onPress={() => void handleOpenAcceptFlow(app)}
                    style={styles.miniBtn}
                  />
                  <VButton
                    title="Reject"
                    variant="danger"
                    onPress={() => void updateStatus(app.id, 'REJECTED')}
                    style={styles.miniBtn}
                  />
                </View>
              )}

              {app.status === 'ACCEPTED' && (
                <VButton
                  title="Open Collaboration Workspace"
                  onPress={() => onOpenWorkspace(projectId)}
                  style={{ height: 38 }}
                />
              )}
            </VCard>
          ))
        )}
      </ScrollView>

      {/* Invite Modal */}
      <Modal visible={inviteOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Invite Collaborator
            </Text>
            <VInput
              label="User ID"
              value={inviteeId}
              onChangeText={setInviteeId}
              placeholder="24-char MongoDB User ID"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {PROJECT_PARTICIPATION_ROLES.map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setInviteRole(r)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: inviteRole === r ? theme.secondary : theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: inviteRole === r ? '#FFF' : theme.textSecondary }}>
                    {PARTICIPATION_ROLE_LABELS[r]}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <VInput label="Message (Optional)" value={inviteMsg} onChangeText={setInviteMsg} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setInviteOpen(false)}
                style={{ flex: 1 }}
              />
              <VButton title="Send Invite" onPress={() => void handleSendInvite()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* Request Info Modal */}
      <Modal visible={Boolean(infoTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Request Additional Information
            </Text>
            <VInput
              label="Question for Applicant"
              value={infoMsg}
              onChangeText={setInfoMsg}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setInfoTarget(null)}
                style={{ flex: 1 }}
              />
              <VButton
                title="Send"
                onPress={() => {
                  if (infoTarget) {
                    void updateStatus(infoTarget.id, 'UNDER_REVIEW', infoMsg.trim());
                    setInfoTarget(null);
                  }
                }}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* Commission Disclosure Agreement Modal before Proposal Acceptance */}
      <Modal visible={Boolean(acceptTarget && disclosure)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Accept FIC VYONEX Commission Terms ({disclosure?.commissionRatePercent ?? 5}%)
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
              {disclosure?.termsSnapshot}
            </Text>
            {disclosure && (
              <VTintedBand tone="blue" style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                  Example Milestone ({formatPaiseInr(disclosure.exampleBreakdown.grossPaise)}):
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  FIC VYONEX Commission ({disclosure.commissionRatePercent}%):{' '}
                  {formatPaiseInr(disclosure.exampleBreakdown.commissionPaise)}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
                  Owner Amount Before Applicable Taxes: {formatPaiseInr(disclosure.exampleBreakdown.ownerNetPaise)}
                </Text>
              </VTintedBand>
            )}
            <TouchableOpacity
              onPress={() => setAgreementAcceptedChecked((v) => !v)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                padding: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: agreementAcceptedChecked ? theme.success : theme.border,
                backgroundColor: theme.surfaceSubtle,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '800', color: agreementAcceptedChecked ? theme.success : theme.textMuted }}>
                {agreementAcceptedChecked ? '[✓]' : '[ ]'}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textPrimary, flex: 1 }}>
                I understand &amp; accept the immutable commission agreement (v{disclosure?.policyVersion ?? 1}) for eligible milestone payments.
              </Text>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setAcceptTarget(null)}
                style={{ flex: 1 }}
              />
              <VButton
                title="Accept & Approve"
                disabled={!agreementAcceptedChecked}
                onPress={() => {
                  const target = acceptTarget;
                  setAcceptTarget(null);
                  if (target) {
                    void updateStatus(target.id, 'ACCEPTED', undefined, true);
                  }
                }}
                style={{ flex: 1 }}
              />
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  miniBtn: { height: 36, paddingHorizontal: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
