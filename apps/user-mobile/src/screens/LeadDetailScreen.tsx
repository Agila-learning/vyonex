import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  BusinessTeamMemberItem,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_PRIORITIES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LeadDetailResponse,
  LeadFollowUpType,
  LeadPriority,
  LeadStatus,
} from '@vyonex/shared-types';
import { formatPaiseInr, rupeesToPaise } from '@vyonex/shared-utils';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import {
  VAvatar,
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VHeader,
  VHeroBanner,
  VInput,
  VTintedBand,
  useVToast,
} from '../components/ui';

interface LeadDetailScreenProps {
  leadId: string;
  onBack: () => void;
  onOpenChat: (conversationId: string) => void;
}

export const LeadDetailScreen: React.FC<LeadDetailScreenProps> = ({
  leadId,
  onBack,
  onOpenChat,
}) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [detail, setDetail] = useState<LeadDetailResponse | null>(null);
  const [team, setTeam] = useState<BusinessTeamMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [estimatedRupees, setEstimatedRupees] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [customerReply, setCustomerReply] = useState('');

  // Follow-up modal state
  const [followUpModal, setFollowUpModal] = useState(false);
  const [activityType, setActivityType] = useState<LeadFollowUpType>('PHONE_CALL');
  const [activityDesc, setActivityDesc] = useState('');
  const [scheduledHoursFromNow, setScheduledHoursFromNow] = useState('24');

  // Convert modal state
  const [convertModal, setConvertModal] = useState(false);
  const [convertedRupees, setConvertedRupees] = useState('');
  const [convertNote, setConvertNote] = useState('');

  // Assign modal state
  const [assignModal, setAssignModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detRes, teamRes] = await Promise.all([
        userApi.leads.getLeadById(leadId),
        userApi.leads.listTeamMembers().catch(() => null),
      ]);
      setDetail(detRes.data);
      setEstimatedRupees(
        detRes.data.lead.estimatedDealValuePaise
          ? String(Math.round(detRes.data.lead.estimatedDealValuePaise / 100))
          : '',
      );
      setInternalNotes(detRes.data.lead.internalNotes ?? '');
      setCustomerReply(detRes.data.lead.customerVisibleResponse ?? '');
      if (teamRes) setTeam(teamRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lead');
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveNotes = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const parsedVal = estimatedRupees.trim() ? rupeesToPaise(Number(estimatedRupees)) : undefined;
      await userApi.leads.updateLead(detail.lead.id, {
        estimatedDealValuePaise: parsedVal,
        internalNotes,
        customerVisibleResponse: customerReply.trim() || undefined,
      });
      await load();
      showToast('Saved', 'Lead details and notes updated', 'success');
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Failed to update', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (next: LeadStatus) => {
    if (!detail) return;
    if (next === 'CONVERTED') {
      setConvertModal(true);
      return;
    }
    try {
      await userApi.leads.updateLeadStatus(detail.lead.id, {
        status: next,
        customerVisibleResponse: customerReply.trim() || undefined,
      });
      await load();
      showToast('Status Updated', `Lead moved to ${next}`, 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Cannot change status', 'error');
    }
  };

  const handlePriorityChange = async (priority: LeadPriority) => {
    if (!detail) return;
    try {
      await userApi.leads.updateLeadPriority(detail.lead.id, priority);
      await load();
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Cannot update priority', 'error');
    }
  };

  const handleLogFollowUp = async () => {
    if (!detail || activityDesc.trim().length < 3) return;
    try {
      const hrs = Number(scheduledHoursFromNow) || 0;
      const scheduledAt =
        hrs > 0 ? new Date(Date.now() + hrs * 3600 * 1000).toISOString() : undefined;
      await userApi.leads.addActivity(detail.lead.id, {
        activityType,
        description: activityDesc.trim(),
        scheduledAt,
        isCompleted: hrs <= 0,
      });
      setFollowUpModal(false);
      setActivityDesc('');
      await load();
      showToast('Follow-Up Logged', 'Activity saved to lead timeline', 'success');
    } catch (err) {
      showToast('Failed', err instanceof Error ? err.message : 'Unable to save activity', 'error');
    }
  };

  const handleConvert = async () => {
    if (!detail) return;
    const rupees = Number(convertedRupees);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      showToast('Invalid Amount', 'Enter converted deal value in INR (> 0)', 'error');
      return;
    }
    try {
      await userApi.leads.convertLead(detail.lead.id, {
        actualConvertedValuePaise: rupeesToPaise(rupees),
        customerVisibleResponse: customerReply.trim() || undefined,
        note: convertNote.trim() || undefined,
      });
      setConvertModal(false);
      await load();
      showToast('Deal Won', 'Lead marked CONVERTED', 'success');
    } catch (err) {
      showToast('Conversion Failed', err instanceof Error ? err.message : 'Unable to convert', 'error');
    }
  };

  const handleOpenChat = async () => {
    if (!detail) return;
    try {
      const res = await userApi.leads.openLeadChat(detail.lead.id);
      onOpenChat(res.data.id);
    } catch (err) {
      showToast('Chat Unavailable', err instanceof Error ? err.message : 'Cannot start chat', 'error');
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
        <VHeader title="Lead Workspace" onBack={onBack} />
        <View style={styles.scroll}>
          <VCardSkeleton />
          <VCardSkeleton />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !detail) {
    return (
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
        <VHeader title="Lead Workspace" onBack={onBack} />
        <View style={styles.scroll}>
          <VTintedBand tone="amber" style={{ gap: 10 }}>
            <Text style={{ fontSize: 13, color: '#92400E', fontWeight: '700' }}>
              {error || 'Lead unavailable'}
            </Text>
            <VButton title="Retry" variant="outline" onPress={() => void load()} />
          </VTintedBand>
        </View>
      </SafeAreaView>
    );
  }

  const { lead, activities, statusHistory } = detail;

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <VHeader
        title={lead.referenceNumber}
        subtitle={`${LEAD_SOURCE_LABELS[lead.source]} · ${lead.leadNumber}`}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeroBanner
          tone={lead.status === 'CONVERTED' ? 'cyan' : 'brand'}
          eyebrow={LEAD_SOURCE_LABELS[lead.source].toUpperCase()}
          title={lead.customerName}
          subtitle={lead.customerCompany || lead.productOrService || 'Business Opportunity'}
          rightBadge={<VBadge label={lead.status} tone={lead.status === 'CONVERTED' ? 'success' : 'cyan'} />}
        />

        <VCard style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <VAvatar name={lead.customerName} size="md" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                  {lead.customerPhone}
                </Text>
                {lead.customerEmail && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>{lead.customerEmail}</Text>
                )}
              </View>
            </View>
            <VBadge label={lead.priority} tone={lead.priority === 'URGENT' ? 'danger' : 'blue'} />
          </View>

          <VTintedBand tone="navy" style={{ gap: 4 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textMuted }}>
              LOCATION &amp; SCOPE
            </Text>
            <Text style={{ fontSize: 12, color: theme.textPrimary }}>
              {[lead.location?.city, lead.location?.district, lead.location?.state, lead.location?.pinCode]
                .filter(Boolean)
                .join(', ') || 'India'}
            </Text>
            {lead.budgetRange && (
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.secondary }}>
                Budget: {lead.budgetRange}
              </Text>
            )}
          </VTintedBand>

          <Text style={{ fontSize: 13, color: theme.textSecondary, lineHeight: 20 }}>
            {lead.requirementDescription}
          </Text>

          {lead.actualConvertedValuePaise ? (
            <VTintedBand tone="emerald">
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#16A34A' }}>
                Converted Deal Value: {formatPaiseInr(lead.actualConvertedValuePaise)}
              </Text>
            </VTintedBand>
          ) : null}
        </VCard>

        {/* Action Bar */}
        <View style={styles.actionGrid}>
          <VButton
            title="VYONEX Chat"
            onPress={() => void handleOpenChat()}
            leftIcon={<Ionicons name="chatbubbles-outline" size={16} color="#FFFFFF" />}
            style={{ flex: 1 }}
          />
          <VButton
            title="Log Follow-Up"
            variant="outline"
            onPress={() => setFollowUpModal(true)}
            leftIcon={<Ionicons name="calendar-outline" size={16} color={theme.secondary} />}
            style={{ flex: 1 }}
          />
        </View>
        <View style={styles.actionGrid}>
          <VButton
            title={lead.assignedToName ? `Assigned: ${lead.assignedToName}` : 'Assign Team'}
            variant="outline"
            onPress={() => setAssignModal(true)}
            leftIcon={<Ionicons name="person-outline" size={16} color={theme.secondary} />}
            style={{ flex: 1 }}
          />
          {lead.status !== 'CONVERTED' && (
            <VButton
              title="Mark Converted"
              onPress={() => setConvertModal(true)}
              leftIcon={<Ionicons name="checkmark-done-outline" size={16} color="#FFFFFF" />}
              style={{ flex: 1 }}
            />
          )}
        </View>

        {/* Status & Priority */}
        <VCard style={{ gap: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
            Pipeline Stage
          </Text>
          <View style={styles.chipWrap}>
            {LEAD_STATUSES.map((st) => {
              const active = lead.status === st;
              return (
                <TouchableOpacity
                  key={st}
                  onPress={() => void handleStatusChange(st)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.secondary : theme.background,
                      borderColor: active ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                    {st}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary, marginTop: 6 }}>
            Priority
          </Text>
          <View style={styles.chipWrap}>
            {LEAD_PRIORITIES.map((p) => {
              const active = lead.priority === p;
              return (
                <TouchableOpacity
                  key={p}
                  onPress={() => void handlePriorityChange(p)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.primary : theme.background,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFF' : theme.textSecondary }}>
                    {p}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </VCard>

        {/* CRM Values, Customer Response & Internal Notes */}
        <VCard style={{ gap: 12 }}>
          <VInput
            label="Estimated Deal Value (INR)"
            value={estimatedRupees}
            onChangeText={setEstimatedRupees}
            placeholder="e.g., 50000"
            keyboardType="numeric"
          />
          <VTintedBand tone="blue" style={{ gap: 6 }}>
            <VInput
              label="Customer-Visible Response (Shared on customer's enquiry tracker)"
              value={customerReply}
              onChangeText={setCustomerReply}
              placeholder="Reply shown to customer..."
              multiline
            />
          </VTintedBand>
          <VTintedBand tone="amber" style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="lock-closed" size={14} color="#D97706" />
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400E' }}>
                PRIVATE INTERNAL TEAM NOTES (NEVER EXPOSED TO CUSTOMER)
              </Text>
            </View>
            <VInput
              value={internalNotes}
              onChangeText={setInternalNotes}
              placeholder="Private team notes..."
              multiline
            />
          </VTintedBand>
          <VButton
            title={saving ? 'Saving...' : 'Save Lead Notes & Reply'}
            onPress={() => void handleSaveNotes()}
            loading={saving}
          />
        </VCard>

        {/* Follow-Up Activities */}
        <VCard style={{ gap: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
            Follow-Ups &amp; Activities ({activities.length})
          </Text>
          {activities.map((a) => (
            <View key={a.id} style={[styles.subRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                  {a.activityType} · {a.isCompleted ? 'Completed' : 'Scheduled'}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>{a.description}</Text>
                {a.scheduledAt && (
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    Due: {new Date(a.scheduledAt).toLocaleString()}
                  </Text>
                )}
              </View>
              {!a.isCompleted && (
                <VButton
                  title="Done"
                  variant="outline"
                  onPress={async () => {
                    await userApi.leads.updateFollowUp(lead.id, a.id, { isCompleted: true });
                    await load();
                  }}
                  style={{ height: 30, paddingHorizontal: 10 }}
                />
              )}
            </View>
          ))}
        </VCard>

        {/* Status History */}
        <VCard style={{ gap: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
            Status Audit Trail
          </Text>
          {statusHistory.map((h) => (
            <Text key={h.id} style={{ fontSize: 12, color: theme.textSecondary }}>
              {h.fromStatus ? `${h.fromStatus} -> ` : ''}
              {h.toStatus} · {h.changedByName || 'System'} ({new Date(h.createdAt).toLocaleDateString()})
            </Text>
          ))}
        </VCard>

        <VButton
          title="Report Enquiry as Spam / Abuse"
          variant="outline"
          onPress={async () => {
            await userApi.leads.reportLead(lead.id, { reason: 'Spam / Irrelevant enquiry' });
            showToast('Reported', 'Enquiry flagged for Super Admin moderation', 'success');
          }}
        />
      </ScrollView>

      {/* Follow-up Modal */}
      <Modal
        visible={followUpModal}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'slide'}
        onRequestClose={() => setFollowUpModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Log / Schedule Follow-Up
            </Text>
            <View style={styles.chipWrap}>
              {LEAD_FOLLOW_UP_TYPES.map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setActivityType(t)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: activityType === t ? theme.secondary : theme.background,
                      borderColor: activityType === t ? theme.secondary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: activityType === t ? '#FFF' : theme.textSecondary,
                    }}
                  >
                    {t}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <VInput label="Notes *" value={activityDesc} onChangeText={setActivityDesc} placeholder="Call agenda or outcome..." />
            <VInput
              label="Schedule in Hours (0 = mark completed now)"
              value={scheduledHoursFromNow}
              onChangeText={setScheduledHoursFromNow}
              keyboardType="numeric"
            />
            <View style={styles.actionGrid}>
              <VButton title="Cancel" variant="outline" onPress={() => setFollowUpModal(false)} style={{ flex: 1 }} />
              <VButton title="Save" onPress={() => void handleLogFollowUp()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Convert Modal */}
      <Modal
        visible={convertModal}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'slide'}
        onRequestClose={() => setConvertModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Mark Lead Converted
            </Text>
            <VInput
              label="Final Deal Value (INR) *"
              value={convertedRupees}
              onChangeText={setConvertedRupees}
              placeholder="e.g., 75000"
              keyboardType="numeric"
            />
            <VInput label="Closing Note" value={convertNote} onChangeText={setConvertNote} placeholder="Optional closing note" />
            <View style={styles.actionGrid}>
              <VButton title="Cancel" variant="outline" onPress={() => setConvertModal(false)} style={{ flex: 1 }} />
              <VButton title="Confirm Conversion" onPress={() => void handleConvert()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Assign Modal */}
      <Modal
        visible={assignModal}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'slide'}
        onRequestClose={() => setAssignModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
              Assign Lead Owner
            </Text>
            {team.length === 0 ? (
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                No active CRM team members yet. Add team members in CRM Settings.
              </Text>
            ) : (
              team.map((m) => (
                <VButton
                  key={m.id}
                  title={`${m.memberName} (${m.memberEmail})`}
                  variant="outline"
                  onPress={async () => {
                    await userApi.leads.assignLead(lead.id, { assignedToUserId: m.memberUserId });
                    setAssignModal(false);
                    await load();
                    showToast('Assigned', `Lead assigned to ${m.memberName}`, 'success');
                  }}
                />
              ))
            )}
            <VButton
              title="Unassign Lead"
              variant="outline"
              onPress={async () => {
                await userApi.leads.assignLead(lead.id, { assignedToUserId: null });
                setAssignModal(false);
                await load();
              }}
            />
            <VButton title="Close" onPress={() => setAssignModal(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  actionGrid: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    gap: 12,
  },
});
