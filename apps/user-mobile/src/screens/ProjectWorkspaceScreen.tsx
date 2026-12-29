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
import {
  InitiateMilestonePaymentResult,
  MILESTONE_STATUSES,
  PARTICIPATION_ROLE_LABELS,
  ProjectCollaboratorItem,
  ProjectFinancialSummaryResponse,
  ProjectMilestoneItem,
  ProjectPaymentTransactionItem,
  ProjectWorkspaceResponse,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TaskPriority,
  TaskStatus,
} from '@vyonex/shared-types';
import { formatPaiseInr } from '@vyonex/shared-utils';
import {
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VHeader,
  VHeroBanner,
  VInput,
  VProgressBar,
  VSegmentedControl,
  VTintedBand,
  VTimeline,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type WorkspaceTab = 'tasks' | 'milestones' | 'financials' | 'team' | 'updates';

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  NOT_APPLICABLE: 'Awaiting payment',
  INITIATED: 'Payment processing',
  PROCESSING: 'Payment processing',
  VERIFIED: 'Payment verified · Commission recorded',
  CONFIRMED_EXTERNALLY: 'Manual external reference (unverified)',
  FAILED: 'Payment failed',
  REFUND_PENDING: 'Refund pending',
  PARTIALLY_REFUNDED: 'Partially refunded',
  REFUNDED: 'Refund completed',
  REVERSED: 'Reversed',
};

export const ProjectWorkspaceScreen: React.FC<{
  projectId: string;
  onBack: () => void;
  onOpenTeamChat?: (conversationId: string) => void;
}> = ({ projectId, onBack, onOpenTeamChat }) => {
  const { theme } = useTheme();
  const [ws, setWs] = useState<ProjectWorkspaceResponse | null>(null);
  const [tab, setTab] = useState<WorkspaceTab>('tasks');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Task Modal
  const [taskModal, setTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('MEDIUM');
  const [taskAssignee, setTaskAssignee] = useState<string | undefined>(undefined);

  // Milestone Modal
  const [msModal, setMsModal] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msAmount, setMsAmount] = useState('');
  const [msDeliverables, setMsDeliverables] = useState('');
  const [msAssignee, setMsAssignee] = useState<string | undefined>(undefined);

  // Payment Tracking Modal (Manual External vs Verified Razorpay)
  const [financials, setFinancials] = useState<ProjectFinancialSummaryResponse | null>(null);
  const [payTarget, setPayTarget] = useState<ProjectMilestoneItem | null>(null);
  const [payRef, setPayRef] = useState('');
  const [gatewaySession, setGatewaySession] = useState<InitiateMilestonePaymentResult | null>(null);
  const [gatewayPaymentId, setGatewayPaymentId] = useState('');
  const [gatewaySignature, setGatewaySignature] = useState('');
  const [refundTx, setRefundTx] = useState<ProjectPaymentTransactionItem | null>(null);
  const [refundAmountInr, setRefundAmountInr] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Update Modal
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateContent, setUpdateContent] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, finRes] = await Promise.all([
        userApi.projects.getWorkspace(projectId),
        userApi.projects.getFinancials(projectId).catch(() => null),
      ]);
      setWs(res.data);
      if (finRes) setFinancials(finRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const createTask = async () => {
    if (!taskTitle.trim()) return;
    await userApi.projects.createTask(projectId, {
      title: taskTitle.trim(),
      description: taskDesc.trim() || undefined,
      priority: taskPriority,
      assignedToId: taskAssignee,
    });
    setTaskModal(false);
    setTaskTitle('');
    setTaskDesc('');
    await loadWorkspace();
  };

  const cycleTaskStatus = async (taskId: string, current: TaskStatus) => {
    const next = TASK_STATUSES[(TASK_STATUSES.indexOf(current) + 1) % TASK_STATUSES.length];
    await userApi.projects.updateTask(projectId, taskId, { status: next });
    await loadWorkspace();
  };

  const createMilestone = async () => {
    if (!msTitle.trim()) return;
    await userApi.projects.createMilestone(projectId, {
      title: msTitle.trim(),
      amount: Number(msAmount) || 0,
      deliverables: msDeliverables.trim() || undefined,
      assignedMemberId: msAssignee,
    });
    setMsModal(false);
    setMsTitle('');
    setMsAmount('');
    setMsDeliverables('');
    await loadWorkspace();
  };

  const advanceMilestone = async (
    m: ProjectMilestoneItem,
    status: (typeof MILESTONE_STATUSES)[number],
    approvalNotes?: string,
  ) => {
    await userApi.projects.updateMilestone(projectId, m.id, { status, approvalNotes });
    await loadWorkspace();
  };

  const recordMilestonePayment = async () => {
    if (!payTarget || !payRef.trim()) return;
    await userApi.projects.updateMilestone(projectId, payTarget.id, {
      status: 'PAID',
      paymentProvider: 'MANUAL_RECORD',
      paymentTrackingStatus: 'CONFIRMED_EXTERNALLY',
      externalPaymentRef: payRef.trim(),
    });
    setPayTarget(null);
    setPayRef('');
    await loadWorkspace();
  };

  const handleAcceptDisclosure = async () => {
    setError(null);
    setBusyAction(true);
    try {
      await userApi.projects.acceptCommissionAgreement(projectId, { accepted: true });
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept agreement');
    } finally {
      setBusyAction(false);
    }
  };

  const handleInitiateGatewayPayment = async (m: ProjectMilestoneItem) => {
    setError(null);
    setBusyAction(true);
    try {
      const res = await userApi.projects.initiateMilestonePayment(
        projectId,
        m.id,
        `ms-pay-${m.id}-${Date.now()}`,
      );
      setGatewaySession(res.data);
      setGatewayPaymentId('');
      setGatewaySignature('');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate verified payment');
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyGatewayPayment = async () => {
    if (!gatewaySession || !gatewayPaymentId.trim() || !gatewaySignature.trim()) {
      setError('Provide verified Razorpay Payment ID and checkout signature');
      return;
    }
    setBusyAction(true);
    setError(null);
    try {
      await userApi.projects.verifyMilestonePayment(
        projectId,
        gatewaySession.transaction.milestoneId,
        {
          paymentTransactionId: gatewaySession.transaction.id,
          razorpayOrderId:
            gatewaySession.providerOrderId ?? gatewaySession.transaction.providerOrderId ?? '',
          razorpayPaymentId: gatewayPaymentId.trim(),
          razorpaySignature: gatewaySignature.trim(),
        },
      );
      setGatewaySession(null);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment signature verification failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitRefundRequest = async () => {
    if (!refundTx || !refundReason.trim()) return;
    const paise = Math.round((Number(refundAmountInr) || 0) * 100);
    if (paise < 100) {
      setError('Enter refund amount >= ₹1');
      return;
    }
    setBusyAction(true);
    setError(null);
    try {
      await userApi.projects.requestMilestoneRefund(projectId, refundTx.milestoneId, {
        paymentTransactionId: refundTx.id,
        refundAmountPaise: paise,
        reason: refundReason.trim(),
      });
      setRefundTx(null);
      setRefundAmountInr('');
      setRefundReason('');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit refund request');
    } finally {
      setBusyAction(false);
    }
  };

  const toggleMemberPerm = async (
    member: ProjectCollaboratorItem,
    field: 'canManageTasks' | 'canManageMilestones' | 'canInviteMembers',
    val: boolean,
  ) => {
    await userApi.projects.updateMemberPermissions(projectId, member.userId, { [field]: val });
    await loadWorkspace();
  };

  const postUpdate = async () => {
    if (!updateTitle.trim() || updateContent.trim().length < 5) return;
    await userApi.projects.postUpdate(projectId, {
      title: updateTitle.trim(),
      content: updateContent.trim(),
    });
    setUpdateTitle('');
    setUpdateContent('');
    await loadWorkspace();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadWorkspace} />}
      >
        <VHeader
          title={ws?.project.title ?? 'Project Workspace'}
          subtitle={
            ws
              ? `Progress ${ws.project.progressPercent}% · ${ws.members.length} team members`
              : undefined
          }
          onBack={onBack}
        />

        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}

        {loading && !ws && (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        )}

        {ws && (
          <>
            <VHeroBanner
              tone="brand"
              eyebrow="COLLABORATION WORKSPACE"
              title={`${ws.project.progressPercent}% Complete`}
              subtitle={`${ws.members.length} collaborators · ${ws.tasks.length} tasks · ${ws.milestones.length} milestones`}
              icon="layers-outline"
            >
              <VProgressBar percent={ws.project.progressPercent} height={8} color="#35C9D0" />
              {onOpenTeamChat && (
                <VButton
                  title="Open Project Team Chat"
                  variant="secondary"
                  onPress={async () => {
                    const res = await userApi.messages.initializeProjectChat(projectId);
                    onOpenTeamChat(res.data.id);
                  }}
                  style={{ minHeight: 38, marginTop: 4 }}
                />
              )}
            </VHeroBanner>

            <VSegmentedControl
              options={[
                { key: 'tasks', label: `Tasks (${ws.tasks.length})` },
                { key: 'milestones', label: `Milestones (${ws.milestones.length})` },
                { key: 'financials', label: 'Financials' },
                { key: 'team', label: `Team (${ws.members.length})` },
                { key: 'updates', label: `Updates (${ws.updates.length})` },
              ]}
              selectedKey={tab}
              onSelect={(k) => setTab(k as typeof tab)}
            />

            {/* TASKS */}
            {tab === 'tasks' && (
              <View style={{ gap: 10 }}>
                {(ws.myMembership.isOwner || ws.myMembership.canManageTasks) && (
                  <VButton title="+ Create Task" onPress={() => setTaskModal(true)} />
                )}
                {ws.tasks.map((t) => (
                  <VCard key={t.id} style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                        {t.title}
                      </Text>
                      <VBadge label={t.priority} tone={t.priority === 'URGENT' ? 'warning' : 'violet'} />
                    </View>
                    {t.description && (
                      <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{t.description}</Text>
                    )}
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                      Assignee: {t.assignedToName ?? 'Unassigned'}
                    </Text>
                    <VButton
                      title={`Status: ${t.status} (Tap to advance)`}
                      variant="outline"
                      onPress={() => void cycleTaskStatus(t.id, t.status)}
                      style={{ height: 36 }}
                    />
                  </VCard>
                ))}
              </View>
            )}

            {/* MILESTONES */}
            {tab === 'milestones' && (
              <View style={{ gap: 10 }}>
                {ws.milestones.length > 0 && (
                  <VCard style={{ gap: 10 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                      Milestone Timeline
                    </Text>
                    <VTimeline
                      steps={ws.milestones.map((m) => ({
                        title: m.title,
                        subtitle: `${m.currency} ${m.amount} · ${m.status}`,
                        status:
                          m.status === 'APPROVED' || m.status === 'PAID'
                            ? 'done'
                            : m.status === 'SUBMITTED' || m.status === 'IN_PROGRESS'
                              ? 'active'
                              : 'pending',
                      }))}
                    />
                  </VCard>
                )}
                {(ws.myMembership.isOwner || ws.myMembership.canManageMilestones) && (
                  <VButton title="+ Add Milestone" onPress={() => setMsModal(true)} />
                )}
                {ws.milestones.map((m) => {
                  const canManage = ws.myMembership.isOwner || ws.myMembership.canManageMilestones;
                  return (
                    <VCard key={m.id} style={{ gap: 6 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                          {m.title}
                        </Text>
                        <VBadge
                          label={m.status}
                          tone={m.status === 'APPROVED' || m.status === 'PAID' ? 'success' : 'blue'}
                        />
                      </View>
                      <Text style={{ color: theme.secondary, fontSize: 13, fontWeight: '700' }}>
                        {m.currency} {m.amount} · Assigned: {m.assignedMemberName ?? 'Team'}
                      </Text>
                      {m.deliverables && (
                        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                          Deliverables: {m.deliverables}
                        </Text>
                      )}
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        Status: {PAYMENT_STATUS_LABEL[m.paymentTrackingStatus] ?? m.paymentTrackingStatus} ({m.paymentProvider})
                        {m.externalPaymentRef ? ` · Ref: ${m.externalPaymentRef}` : ''}
                      </Text>
                      {m.commissionAmountPaise !== undefined && m.netOwnerAmountPaise !== undefined && (
                        <Text style={{ color: theme.secondary, fontSize: 11, fontWeight: '600' }}>
                          Verified Gross: {formatPaiseInr(m.paidAmountPaise ?? 0)} · Commission:{' '}
                          {formatPaiseInr(m.commissionAmountPaise)} · Net Share:{' '}
                          {formatPaiseInr(m.netOwnerAmountPaise)}
                        </Text>
                      )}

                      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                        {(m.status === 'PENDING' || m.status === 'IN_PROGRESS' || m.status === 'REJECTED') && (
                          <VButton
                            title="Submit Deliverable"
                            variant="outline"
                            onPress={() => void advanceMilestone(m, 'SUBMITTED')}
                            style={{ height: 36, flex: 1 }}
                          />
                        )}
                        {m.status === 'SUBMITTED' && canManage && (
                          <>
                            <VButton
                              title="Approve"
                              onPress={() => void advanceMilestone(m, 'APPROVED', 'Deliverable verified')}
                              style={{ height: 36, flex: 1 }}
                            />
                            <VButton
                              title="Reject"
                              variant="danger"
                              onPress={() => void advanceMilestone(m, 'REJECTED', 'Needs revisions')}
                              style={{ height: 36, flex: 1 }}
                            />
                          </>
                        )}
                        {m.status === 'APPROVED' && canManage && (
                          <>
                            <VButton
                              title="Pay via Razorpay (5% Comm.)"
                              loading={busyAction}
                              onPress={() => void handleInitiateGatewayPayment(m)}
                              style={{ height: 36, flex: 1 }}
                            />
                            <VButton
                              title="Record Manual Ref"
                              variant="outline"
                              onPress={() => {
                                setPayTarget(m);
                                setPayRef('');
                              }}
                              style={{ height: 36, flex: 1 }}
                            />
                          </>
                        )}
                      </View>
                    </VCard>
                  );
                })}
              </View>
            )}

            {/* FINANCIALS & COMMISSION LEDGER */}
            {tab === 'financials' && financials && (
              <View style={{ gap: 10 }}>
                <VTintedBand tone="navy" style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
                      Commission Disclosure ({financials.commissionDisclosure.commissionRatePercent}%)
                    </Text>
                    <VBadge
                      label={
                        financials.commissionDisclosure.hasActiveAcceptedAgreement
                          ? `Accepted v${financials.commissionDisclosure.activeAgreement?.agreementVersion ?? 1}`
                          : 'Not Accepted'
                      }
                      tone={financials.commissionDisclosure.hasActiveAcceptedAgreement ? 'success' : 'warning'}
                    />
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {financials.commissionDisclosure.termsSnapshot}
                  </Text>
                  {ws.myMembership.isOwner &&
                    (!financials.commissionDisclosure.hasActiveAcceptedAgreement ||
                      financials.commissionDisclosure.requiresNewAcceptanceForPolicyUpdate) && (
                      <VButton
                        title={`Accept ${financials.commissionDisclosure.commissionRatePercent}% Commission Agreement`}
                        loading={busyAction}
                        onPress={() => void handleAcceptDisclosure()}
                      />
                    )}
                </VTintedBand>

                <VCard style={{ gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
                    Verified Payment &amp; Commission Summary
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Verified Gross Received: {formatPaiseInr(financials.totals.verifiedGrossPaise)}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    FIC VYONEX Commission Recorded: {formatPaiseInr(financials.totals.totalCommissionPaise)}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
                    Net Owner Share (Before Applicable Taxes): {formatPaiseInr(financials.totals.totalNetOwnerPaise)}
                  </Text>
                  {financials.totals.totalRefundedPaise > 0 && (
                    <Text style={{ fontSize: 12, color: theme.danger }}>
                      Refunded: {formatPaiseInr(financials.totals.totalRefundedPaise)} (Commission Reversed:{' '}
                      {formatPaiseInr(financials.totals.reversedCommissionPaise)})
                    </Text>
                  )}
                  {financials.totals.manualExternalRecordedPaise > 0 && (
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      Manual External Logs (Unverified Bookkeeping):{' '}
                      {formatPaiseInr(financials.totals.manualExternalRecordedPaise)}
                    </Text>
                  )}
                </VCard>

                {financials.transactions.map((tx) => (
                  <VCard key={tx.id} style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                        {tx.milestoneTitle || tx.internalTransactionRef}
                      </Text>
                      <VBadge
                        label={tx.status}
                        tone={tx.status === 'VERIFIED' ? 'success' : tx.status === 'FAILED' ? 'danger' : 'warning'}
                      />
                    </View>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {PAYMENT_STATUS_LABEL[tx.status] ?? tx.status} · {formatPaiseInr(tx.grossAmountPaise)}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      Commission: {formatPaiseInr(tx.commissionAmountPaise)} ({tx.commissionBpsApplied / 100}%) · Net:{' '}
                      {formatPaiseInr(tx.netOwnerAmountPaise)} · {tx.settlementStatus}
                    </Text>
                    {['VERIFIED', 'PARTIALLY_REFUNDED'].includes(tx.status) && (
                      <VButton
                        title="Request Refund"
                        variant="outline"
                        onPress={() => {
                          setRefundTx(tx);
                          setRefundAmountInr(
                            String(Math.floor((tx.grossAmountPaise - tx.refundedAmountPaise) / 100)),
                          );
                          setRefundReason('');
                        }}
                        style={{ height: 34 }}
                      />
                    )}
                  </VCard>
                ))}
              </View>
            )}

            {/* TEAM */}
            {tab === 'team' && (
              <View style={{ gap: 10 }}>
                {ws.members.map((m) => (
                  <VCard key={m.id} style={{ gap: 8 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                        {m.fullName} (@{m.username})
                      </Text>
                      <VBadge label={PARTICIPATION_ROLE_LABELS[m.role]} tone="blue" />
                    </View>
                    {ws.myMembership.isOwner && !m.isOwner && (
                      <View style={{ gap: 6 }}>
                        <View style={styles.rowBetween}>
                          <Text style={{ fontSize: 12, color: theme.textSecondary }}>Can Manage Tasks</Text>
                          <Switch
                            value={m.canManageTasks}
                            onValueChange={(v) => void toggleMemberPerm(m, 'canManageTasks', v)}
                          />
                        </View>
                        <View style={styles.rowBetween}>
                          <Text style={{ fontSize: 12, color: theme.textSecondary }}>Can Manage Milestones</Text>
                          <Switch
                            value={m.canManageMilestones}
                            onValueChange={(v) => void toggleMemberPerm(m, 'canManageMilestones', v)}
                          />
                        </View>
                      </View>
                    )}
                  </VCard>
                ))}
              </View>
            )}

            {/* UPDATES */}
            {tab === 'updates' && (
              <View style={{ gap: 10 }}>
                <VCard style={{ gap: 10 }}>
                  <VInput label="Update Title" value={updateTitle} onChangeText={setUpdateTitle} />
                  <VInput label="Progress Update" value={updateContent} onChangeText={setUpdateContent} multiline />
                  <VButton title="Post Project Update" onPress={() => void postUpdate()} />
                </VCard>
                {ws.updates.map((u) => (
                  <VCard key={u.id} style={{ gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>{u.title}</Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>{u.content}</Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      By {u.authorName} · {new Date(u.createdAt).toLocaleString()}
                    </Text>
                  </VCard>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Create Task Modal */}
      <Modal visible={taskModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>New Task</Text>
            <VInput label="Title" value={taskTitle} onChangeText={setTaskTitle} />
            <VInput label="Description" value={taskDesc} onChangeText={setTaskDesc} multiline />
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {TASK_PRIORITIES.map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setTaskPriority(p)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: taskPriority === p ? theme.secondary : theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: taskPriority === p ? '#FFF' : theme.textSecondary }}>
                    {p}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(ws?.members ?? []).map((m) => (
                <TouchableOpacity
                  key={m.userId}
                  onPress={() => setTaskAssignee(m.userId)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: taskAssignee === m.userId ? theme.primary : theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: taskAssignee === m.userId ? '#FFF' : theme.textSecondary }}>
                    {m.fullName}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setTaskModal(false)} style={{ flex: 1 }} />
              <VButton title="Create" onPress={() => void createTask()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* Create Milestone Modal */}
      <Modal visible={msModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>New Milestone</Text>
            <VInput label="Milestone Title" value={msTitle} onChangeText={setMsTitle} />
            <VInput label="Amount (INR)" value={msAmount} onChangeText={setMsAmount} keyboardType="numeric" />
            <VInput label="Deliverables" value={msDeliverables} onChangeText={setMsDeliverables} multiline />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(ws?.members ?? []).map((m) => (
                <TouchableOpacity
                  key={m.userId}
                  onPress={() => setMsAssignee(m.userId)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: msAssignee === m.userId ? theme.primary : theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: msAssignee === m.userId ? '#FFF' : theme.textSecondary }}>
                    {m.fullName}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setMsModal(false)} style={{ flex: 1 }} />
              <VButton title="Save" onPress={() => void createMilestone()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* External Payment Record Modal */}
      <Modal visible={Boolean(payTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Record External Payment Reference
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Records an administrative payment confirmation reference. Automated Razorpay settlement
              activates in a future phase.
            </Text>
            <VInput
              label="Transaction / UTR Reference"
              value={payRef}
              onChangeText={setPayRef}
              placeholder="e.g. UTR-20261222-9918"
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setPayTarget(null)} style={{ flex: 1 }} />
              <VButton title="Record Paid" onPress={() => void recordMilestonePayment()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* Verify Razorpay Milestone Order Modal */}
      <Modal visible={Boolean(gatewaySession)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Verify Razorpay Payment ({formatPaiseInr(gatewaySession?.amountPaise ?? 0)})
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Order ID: {gatewaySession?.providerOrderId ?? '—'} · Commission ({gatewaySession?.commissionBreakdown.commissionRatePercent ?? 5}%):{' '}
              {formatPaiseInr(gatewaySession?.commissionBreakdown.commissionPaise ?? 0)}
            </Text>
            <VInput
              label="Razorpay Payment ID"
              placeholder="pay_..."
              value={gatewayPaymentId}
              onChangeText={setGatewayPaymentId}
            />
            <VInput
              label="Razorpay Signature"
              placeholder="Server-verified checkout signature"
              value={gatewaySignature}
              onChangeText={setGatewaySignature}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Close" variant="outline" onPress={() => setGatewaySession(null)} style={{ flex: 1 }} />
              <VButton title="Verify Payment" loading={busyAction} onPress={() => void handleVerifyGatewayPayment()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>

      {/* Request Refund Modal */}
      <Modal visible={Boolean(refundTx)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '100%', gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.textPrimary }}>
              Request Milestone Refund
            </Text>
            <VInput
              label="Refund Amount (INR)"
              keyboardType="numeric"
              value={refundAmountInr}
              onChangeText={setRefundAmountInr}
            />
            <VInput
              label="Refund Reason"
              value={refundReason}
              onChangeText={setRefundReason}
              placeholder="Explain milestone cancellation or adjustment reason"
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setRefundTx(null)} style={{ flex: 1 }} />
              <VButton title="Submit Refund" loading={busyAction} onPress={() => void handleSubmitRefundRequest()} style={{ flex: 1 }} />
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#35C9D0' },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
});
