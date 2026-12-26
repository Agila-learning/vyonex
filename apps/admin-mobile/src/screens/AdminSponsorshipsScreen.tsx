import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminSponsorshipAnalyticsSummary,
  BrandProfileItem,
  CampaignReportItem,
  CampaignSubmissionItem,
  CreatorProfileItem,
  SponsorshipCampaignItem,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { AdminButton, AdminCard, AdminInput, AdminSkeleton } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

export const AdminSponsorshipsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [analytics, setAnalytics] = useState<AdminSponsorshipAnalyticsSummary | null>(null);
  const [pendingCampaigns, setPendingCampaigns] = useState<SponsorshipCampaignItem[]>([]);
  const [creators, setCreators] = useState<CreatorProfileItem[]>([]);
  const [brands, setBrands] = useState<BrandProfileItem[]>([]);
  const [submissions, setSubmissions] = useState<CampaignSubmissionItem[]>([]);
  const [reports, setReports] = useState<CampaignReportItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<SponsorshipCampaignItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, cRes, crRes, brRes, sRes, rRes] = await Promise.all([
        adminMobileApi.admin.getSponsorshipAnalytics(),
        adminMobileApi.admin.listAdminCampaigns({ page: 1, limit: 20, status: 'PENDING_REVIEW' }),
        adminMobileApi.admin.listAdminCreators(1, 15),
        adminMobileApi.admin.listAdminBrands(1, 15),
        adminMobileApi.admin.listAdminSubmissions(1, 15),
        adminMobileApi.admin.listAdminCampaignReports('OPEN', 1, 15),
      ]);
      setAnalytics(aRes.data);
      setPendingCampaigns(cRes.data.items);
      setCreators(crRes.data.items.filter((c) => !c.isVerified || c.verificationRequested));
      setBrands(brRes.data.items.filter((b) => !b.isVerified || b.verificationRequested));
      setSubmissions(sRes.data.items.filter((s) => !s.adminModerationStatus || s.adminModerationStatus === 'PENDING'));
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sponsorship governance');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleModerate = async (
    id: string,
    action: 'APPROVE' | 'REJECT',
    reason?: string,
  ) => {
    await adminMobileApi.admin.moderateCampaign(id, action, reason);
    setRejectTarget(null);
    setRejectReason('');
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>
          Sponsorship Governance
        </Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {analytics && (
          <View style={styles.grid}>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#D97706' }]}>
                {analytics.pendingReviewCampaigns}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Pending Campaigns</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: theme.secondary }]}>
                {analytics.activeCampaigns}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Active Campaigns</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#8055E8' }]}>
                {analytics.verifiedCreators}/{analytics.totalCreators}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Verified Creators</Text>
            </AdminCard>
            <AdminCard style={styles.statCard}>
              <Text style={[styles.statVal, { color: '#DC2626' }]}>
                {analytics.openReports}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>Open Reports</Text>
            </AdminCard>
          </View>
        )}

        {error && (
          <AdminCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 12 }}>{error}</Text>
          </AdminCard>
        )}

        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Campaign Approval Queue ({pendingCampaigns.length})
        </Text>
        {pendingCampaigns.map((c) => (
          <AdminCard key={c.id} style={{ gap: 8 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{c.title}</Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              {c.brand.companyName} · {formatCurrencyInr(c.budgetAmount)} · {c.category}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AdminButton
                title="Approve"
                onPress={() => void handleModerate(c.id, 'APPROVE')}
                style={{ flex: 1, height: 36 }}
              />
              <AdminButton
                title="Reject"
                variant="danger"
                onPress={() => setRejectTarget(c)}
                style={{ flex: 1, height: 36 }}
              />
            </View>
          </AdminCard>
        ))}

        {(creators.length > 0 || brands.length > 0) && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Pending Verifications
            </Text>
            {creators.map((cr) => (
              <AdminCard key={cr.id} style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    Creator: {cr.displayName}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    Self-reported followers: {cr.selfReportedTotalFollowers}
                  </Text>
                </View>
                <AdminButton
                  title="Verify"
                  onPress={() =>
                    void adminMobileApi.admin
                      .verifyCreator(cr.userId, {
                        verified: true,
                        verifiedFollowers: cr.selfReportedTotalFollowers,
                      })
                      .then(() => load())
                  }
                  style={{ height: 34, paddingHorizontal: 12 }}
                />
              </AdminCard>
            ))}
            {brands.map((br) => (
              <AdminCard key={br.id} style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    Brand: {br.companyName}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>{br.industry || 'Sponsor'}</Text>
                </View>
                <AdminButton
                  title="Verify"
                  onPress={() =>
                    void adminMobileApi.admin
                      .verifyBrand(br.userId, { verified: true })
                      .then(() => load())
                  }
                  style={{ height: 34, paddingHorizontal: 12 }}
                />
              </AdminCard>
            ))}
          </>
        )}

        {submissions.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Pending Deliverable Reviews ({submissions.length})
            </Text>
            {submissions.map((s) => (
              <AdminCard key={s.id} style={{ gap: 6 }}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  v{s.version} · {s.submissionType} ({s.reviewStatus})
                </Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }} numberOfLines={1}>
                  {s.mediaUrl}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <AdminButton
                    title="Approve"
                    onPress={() =>
                      void adminMobileApi.admin
                        .moderateSubmission(s.id, { adminModerationStatus: 'APPROVED', adminNotes: 'Approved via Admin Mobile' })
                        .then(() => load())
                    }
                    style={{ flex: 1, height: 34 }}
                  />
                  <AdminButton
                    title="Flag"
                    variant="danger"
                    onPress={() =>
                      void adminMobileApi.admin
                        .moderateSubmission(s.id, { adminModerationStatus: 'FLAGGED', adminNotes: 'Flagged for compliance review' })
                        .then(() => load())
                    }
                    style={{ flex: 1, height: 34 }}
                  />
                </View>
              </AdminCard>
            ))}
          </>
        )}

        {reports.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Open Reports ({reports.length})
            </Text>
            {reports.map((r) => (
              <AdminCard key={r.id} style={{ gap: 6 }}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {r.targetType}: {r.reason}
                </Text>
                <AdminButton
                  title="Mark Action Taken"
                  onPress={() =>
                    void adminMobileApi.admin
                      .resolveAdminCampaignReport(r.id, 'ACTION_TAKEN', 'Resolved via Admin Mobile')
                      .then(() => load())
                  }
                  style={{ height: 36 }}
                />
              </AdminCard>
            ))}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(rejectTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <AdminCard style={{ width: '100%', gap: 10 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Reject Campaign: {rejectTarget?.title}
            </Text>
            <AdminInput label="Rejection Reason" value={rejectReason} onChangeText={setRejectReason} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AdminButton title="Cancel" variant="outline" onPress={() => setRejectTarget(null)} style={{ flex: 1 }} />
              <AdminButton
                title="Confirm Reject"
                variant="danger"
                onPress={() =>
                  rejectTarget &&
                  void handleModerate(rejectTarget.id, 'REJECT', rejectReason.trim() || 'Rejected')
                }
                style={{ flex: 1 }}
              />
            </View>
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { width: '48%', gap: 4 },
  statVal: { fontSize: 20, fontWeight: '800' },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
});
