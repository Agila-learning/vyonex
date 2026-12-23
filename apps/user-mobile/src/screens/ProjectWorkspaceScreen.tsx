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
  MILESTONE_STATUSES,
  PARTICIPATION_ROLE_LABELS,
  ProjectCollaboratorItem,
  ProjectMilestoneItem,
  ProjectWorkspaceResponse,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TaskPriority,
  TaskStatus,
} from '@vyonex/shared-types';
import { VBadge, VButton, VCard, VHeader, VInput } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type WorkspaceTab = 'tasks' | 'milestones' | 'team' | 'updates';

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

  // Payment Tracking Modal
  const [payTarget, setPayTarget] = useState<ProjectMilestoneItem | null>(null);
  const [payRef, setPayRef] = useState('');

  // Update Modal
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateContent, setUpdateContent] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await userApi.projects.getWorkspace(projectId);
      setWs(res.data);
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

        {ws && (
          <>
            {/* Progress & Future Chat Banner */}
            <VCard style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Workspace Progress
                </Text>
                <VBadge label={`${ws.project.progressPercent}%`} tone="cyan" />
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${ws.project.progressPercent}%` }]}
                />
              </View>
              {onOpenTeamChat && (
                <VButton
                  title="Open Project Team Chat"
                  variant="secondary"
                  onPress={async () => {
                    const res = await userApi.messages.initializeProjectChat(projectId);
                    onOpenTeamChat(res.data.id);
                  }}
                  style={{ height: 38, marginTop: 4 }}
                />
              )}
            </VCard>

            {/* Sub-Tabs */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { key: 'tasks', label: `Tasks (${ws.tasks.length})` },
                  { key: 'milestones', label: `Milestones (${ws.milestones.length})` },
                  { key: 'team', label: `Team (${ws.members.length})` },
                  { key: 'updates', label: `Updates (${ws.updates.length})` },
                ] as const
              ).map((t) => (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setTab(t.key)}
                  style={[
                    styles.tabBtn,
                    {
                      backgroundColor: tab === t.key ? theme.secondary : theme.surface,
                      borderColor: tab === t.key ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: tab === t.key ? '#FFF' : theme.textSecondary,
                    }}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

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
                        Payment Tracking: {m.paymentTrackingStatus} ({m.paymentProvider})
                        {m.externalPaymentRef ? ` · Ref: ${m.externalPaymentRef}` : ''}
                      </Text>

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
                          <VButton
                            title="Record External Payment"
                            variant="secondary"
                            onPress={() => {
                              setPayTarget(m);
                              setPayRef('');
                            }}
                            style={{ height: 36, flex: 1 }}
                          />
                        )}
                      </View>
                    </VCard>
                  );
                })}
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
    padding: 20,
  },
});
