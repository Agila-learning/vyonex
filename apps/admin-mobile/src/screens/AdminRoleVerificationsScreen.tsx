import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  EVIDENCE_TYPE_LABELS,
  RoleVerificationRecordItem,
  RoleVerificationReviewAction,
  RoleVerificationStatus,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminInput,
  AdminSkeleton,
} from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

const STATUS_FILTERS: Array<{ key: RoleVerificationStatus | 'ALL'; label: string }> = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'UNDER_REVIEW', label: 'Reviewing' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'EXPIRED', label: 'Expired' },
  { key: 'ALL', label: 'All' },
];

const STATUS_TONE: Record<
  RoleVerificationStatus,
  'cyan' | 'warning' | 'violet' | 'success' | 'danger' | 'navy'
> = {
  DRAFT: 'cyan',
  SUBMITTED: 'warning',
  UNDER_REVIEW: 'violet',
  VERIFIED: 'success',
  REJECTED: 'danger',
  EXPIRED: 'navy',
};

export const AdminRoleVerificationsPanel: React.FC = () => {
  const { theme } = useTheme();
  const [statusFilter, setStatusFilter] = useState<RoleVerificationStatus | 'ALL'>('SUBMITTED');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<RoleVerificationRecordItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<RoleVerificationRecordItem | null>(null);
  const [evidenceLinks, setEvidenceLinks] = useState<
    Array<{ id: string; fileName?: string; downloadUrl: string }>
  >([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminMobileApi.admin.listRoleVerifications({
        page: 1,
        limit: 30,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search.trim() || undefined,
      });
      setItems(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch role verification queue');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const openInspect = async (rec: RoleVerificationRecordItem) => {
    setSelected(rec);
    setReason('');
    setEvidenceLinks([]);
    try {
      const [detailRes, linkRes] = await Promise.all([
        adminMobileApi.admin.getRoleVerificationById(rec.id),
        adminMobileApi.admin.getRoleVerificationEvidenceLinks(rec.id),
      ]);
      setSelected(detailRes.data);
      setEvidenceLinks(linkRes.data);
    } catch {
      // Keep record summary if link generation fails
    }
  };

  const handleAction = async (action: RoleVerificationReviewAction) => {
    if (!selected) return;
    if ((action === 'REJECT' || action === 'REQUEST_RESUBMISSION') && reason.trim().length < 5) {
      setError('Reason (at least 5 characters) is required when rejecting or requesting resubmission.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminMobileApi.admin.reviewRoleVerification(selected.id, {
        action,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setSelected(res.data);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadQueue} />}
    >
      <AdminInput
        placeholder="Search applicant name, email or handle..."
        value={search}
        onChangeText={setSearch}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {STATUS_FILTERS.map((f) => {
          const active = statusFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              onPress={() => setStatusFilter(f.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.secondary : theme.surface,
                  borderColor: active ? theme.secondary : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : theme.textPrimary }}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {error && (
        <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
          <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>{error}</Text>
        </View>
      )}

      {loading && items.length === 0 && (
        <View style={{ gap: 10 }}>
          <AdminSkeleton height={110} />
          <AdminSkeleton height={110} />
        </View>
      )}

      {!loading && items.length === 0 && (
        <AdminEmptyState
          icon="shield-checkmark-outline"
          title="No submissions in queue"
          description="Try another status filter to inspect past verified or rejected role applications."
        />
      )}

      {items.map((item) => (
        <AdminCard key={item.id} style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.name, { color: theme.textPrimary, flex: 1 }]}>
              {item.userFullName || item.userId}
            </Text>
            <AdminBadge label={item.verificationStatus} tone={STATUS_TONE[item.verificationStatus]} />
          </View>
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
            {getRoleLabel(item.accountRole)} · v{item.verificationVersion}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12 }} numberOfLines={2}>
            {EVIDENCE_TYPE_LABELS[item.evidenceType]}: {item.summary}
          </Text>
          {item.reviewerEmail && (
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              Last reviewed by {item.reviewerEmail}
            </Text>
          )}
          <AdminButton
            title="Inspect & Review"
            variant="outline"
            onPress={() => void openInspect(item)}
          />
        </AdminCard>
      ))}

      <Modal visible={Boolean(selected)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {selected && (
              <ScrollView contentContainerStyle={{ gap: 10 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.name, { color: theme.textPrimary }]}>
                    {getRoleLabel(selected.accountRole)}
                  </Text>
                  <AdminBadge
                    label={selected.verificationStatus}
                    tone={STATUS_TONE[selected.verificationStatus]}
                  />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {selected.userFullName} ({selected.userEmail})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 18 }}>
                  {selected.summary}
                </Text>

                {evidenceLinks.length > 0 && (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>
                      Evidence Links
                    </Text>
                    {evidenceLinks.map((lnk) => (
                      <TouchableOpacity
                        key={lnk.id}
                        onPress={() => void Linking.openURL(lnk.downloadUrl)}
                        style={[styles.linkRow, { borderColor: theme.border, backgroundColor: theme.surfaceSubtle }]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: theme.secondary }} numberOfLines={1}>
                          {lnk.fileName || lnk.downloadUrl}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {(selected.verificationStatus === 'SUBMITTED' ||
                  selected.verificationStatus === 'UNDER_REVIEW' ||
                  selected.verificationStatus === 'VERIFIED') && (
                  <>
                    <AdminInput
                      label="Reviewer Notes / Rejection Reason"
                      value={reason}
                      onChangeText={setReason}
                      placeholder="Required to reject or request resubmission"
                    />
                    <View style={styles.btnGrid}>
                      {selected.verificationStatus === 'SUBMITTED' && (
                        <AdminButton
                          title="Under Review"
                          variant="outline"
                          disabled={busy}
                          onPress={() => void handleAction('MARK_UNDER_REVIEW')}
                          style={{ flex: 1 }}
                        />
                      )}
                      {(selected.verificationStatus === 'SUBMITTED' ||
                        selected.verificationStatus === 'UNDER_REVIEW') && (
                        <AdminButton
                          title="Approve"
                          loading={busy}
                          onPress={() => void handleAction('APPROVE')}
                          style={{ flex: 1 }}
                        />
                      )}
                    </View>
                    <View style={styles.btnGrid}>
                      <AdminButton
                        title="Resubmit"
                        variant="outline"
                        disabled={busy}
                        onPress={() => void handleAction('REQUEST_RESUBMISSION')}
                        style={{ flex: 1 }}
                      />
                      <AdminButton
                        title="Reject"
                        variant="danger"
                        disabled={busy}
                        onPress={() => void handleAction('REJECT')}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </>
                )}

                <AdminButton title="Close" variant="outline" onPress={() => setSelected(null)} />
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 28 },
  chipsRow: { flexDirection: 'row', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  errorBox: { borderRadius: 10, borderWidth: 1, padding: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 15, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { maxHeight: '85%', borderRadius: 16, borderWidth: 1, padding: 16 },
  linkRow: { padding: 10, borderRadius: 10, borderWidth: 1 },
  btnGrid: { flexDirection: 'row', gap: 8 },
});
