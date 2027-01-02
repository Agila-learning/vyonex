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
  AdminRewardAnalyticsSummary,
  REWARD_LEVEL_KEYS,
  RewardExperienceApplication,
  RewardFraudCase,
  RewardRedemption,
  RewardTransaction,
} from '@vyonex/shared-types';
import { AdminButton, AdminCard, AdminInput, AdminSkeleton } from '../components/ui';
import { AdminRewardsCampaignsSection } from '../components/AdminRewardsCampaignsSection';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

type SectionKey = 'overview' | 'redemptions' | 'experiences' | 'fraud' | 'campaigns' | 'ledger';

export const AdminRewardsScreen: React.FC = () => {
  const { theme } = useTheme();
  const [section, setSection] = useState<SectionKey>('overview');
  const [analytics, setAnalytics] = useState<AdminRewardAnalyticsSummary | null>(null);
  const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
  const [experiences, setExperiences] = useState<RewardExperienceApplication[]>([]);
  const [fraudCases, setFraudCases] = useState<RewardFraudCase[]>([]);
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reviewRedemption, setReviewRedemption] = useState<RewardRedemption | null>(null);
  const [redemptionNotes, setRedemptionNotes] = useState('');
  const [voucherReference, setVoucherReference] = useState('');

  const [reviewExp, setReviewExp] = useState<RewardExperienceApplication | null>(null);
  const [expNotes, setExpNotes] = useState('');

  const [reviewFraud, setReviewFraud] = useState<RewardFraudCase | null>(null);
  const [fraudNotes, setFraudNotes] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [aRes, rRes, eRes, fRes, tRes] = await Promise.all([
        adminMobileApi.admin.getRewardsAnalytics(),
        adminMobileApi.admin.listAdminRewardRedemptions(undefined, 1, 25),
        adminMobileApi.admin.listAdminExperienceApplications(undefined, 1, 25),
        adminMobileApi.admin.listRewardFraudCases(undefined, 1, 25),
        adminMobileApi.admin.listAdminRewardTransactions(1, 30),
      ]);
      setAnalytics(aRes.data);
      setRedemptions(rRes.data.items);
      setExperiences(eRes.data.items);
      setFraudCases(fRes.data.items);
      setTransactions(tRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rewards moderation');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRedemptionAction = async (approve: boolean) => {
    if (!reviewRedemption || redemptionNotes.trim().length < 3) {
      setError('Provide audit notes (minimum 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (approve) {
        await adminMobileApi.admin.approveRedemption(reviewRedemption.id, {
          notes: redemptionNotes.trim(),
          voucherReference: voucherReference.trim() || undefined,
        });
        setNotice(`Approved redemption "${reviewRedemption.rewardName}".`);
      } else {
        await adminMobileApi.admin.rejectRedemption(reviewRedemption.id, {
          notes: redemptionNotes.trim(),
        });
        setNotice(`Rejected redemption "${reviewRedemption.rewardName}" and refunded points.`);
      }
      setReviewRedemption(null);
      setRedemptionNotes('');
      setVoucherReference('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process redemption');
    } finally {
      setBusy(false);
    }
  };

  const handleExperienceAction = async (status: 'APPROVED' | 'REJECTED') => {
    if (!reviewExp || expNotes.trim().length < 3) {
      setError('Provide review notes (minimum 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminMobileApi.admin.reviewExperienceApplication(reviewExp.id, {
        status,
        adminNotes: expNotes.trim(),
      });
      setNotice(`Experience application marked ${status}.`);
      setReviewExp(null);
      setExpNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update application');
    } finally {
      setBusy(false);
    }
  };

  const handleFraudAction = async (
    status: 'DISMISSED' | 'POINTS_REVERSED' | 'USER_SUSPENDED',
    reverseTransaction: boolean,
    suspendUserRewards: boolean,
  ) => {
    if (!reviewFraud || fraudNotes.trim().length < 3) {
      setError('Provide resolution notes (minimum 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminMobileApi.admin.resolveRewardFraudCase(reviewFraud.id, {
        status,
        resolutionNotes: fraudNotes.trim(),
        reverseTransaction,
        suspendUserRewards,
      });
      setNotice(`Fraud case resolved (${status}).`);
      setReviewFraud(null);
      setFraudNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve fraud case');
    } finally {
      setBusy(false);
    }
  };

  const pendingRedemptions = redemptions.filter(
    (r) => r.status === 'PENDING_APPROVAL' || r.status === 'RESERVED',
  );
  const pendingExperiences = experiences.filter(
    (e) => e.status === 'APPLIED' || e.status === 'UNDER_REVIEW',
  );
  const openFraudCases = fraudCases.filter(
    (f) => f.status === 'OPEN' || f.status === 'UNDER_REVIEW',
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        <Text style={[styles.heading, { color: theme.textPrimary }]}>Rewards Governance</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Approvals, loyalty tiers, experience selection & fraud review
        </Text>

        {refreshing && !analytics && (
          <View style={{ gap: 10 }}>
            <AdminSkeleton height={86} />
            <AdminSkeleton height={110} />
          </View>
        )}

        {error && (
          <AdminCard style={{ borderColor: theme.danger }}>
            <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>
          </AdminCard>
        )}
        {notice && (
          <AdminCard style={{ borderColor: theme.success }}>
            <Text style={{ color: theme.success, fontSize: 13 }}>{notice}</Text>
          </AdminCard>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {(
            [
              ['overview', 'Overview'],
              ['redemptions', `Redemptions (${pendingRedemptions.length})`],
              ['experiences', `Experiences (${pendingExperiences.length})`],
              ['fraud', `Fraud (${openFraudCases.length})`],
              ['campaigns', 'Rules & Scratch'],
              ['ledger', 'Ledger'],
            ] as const
          ).map(([key, label]) => {
            const active = section === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setSection(key)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? theme.secondary : theme.surface,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : theme.textPrimary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {section === 'overview' && analytics && (
          <View style={{ gap: 10 }}>
            <View style={styles.kpiRow}>
              <AdminCard style={styles.kpiCard}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Points Issued</Text>
                <Text style={[styles.kpiVal, { color: theme.textPrimary }]}>
                  {analytics.totalPointsIssued.toLocaleString()}
                </Text>
              </AdminCard>
              <AdminCard style={styles.kpiCard}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Redemption Rate</Text>
                <Text style={[styles.kpiVal, { color: theme.secondary }]}>
                  {analytics.redemptionRatePercent}%
                </Text>
              </AdminCard>
            </View>
            <View style={styles.kpiRow}>
              <AdminCard style={styles.kpiCard}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Pending Approvals</Text>
                <Text style={[styles.kpiVal, { color: theme.warning }]}>
                  {analytics.pendingRedemptionsCount + analytics.pendingExperienceAppsCount}
                </Text>
              </AdminCard>
              <AdminCard style={styles.kpiCard}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Open Fraud Cases</Text>
                <Text style={[styles.kpiVal, { color: theme.danger }]}>
                  {analytics.openFraudCasesCount}
                </Text>
              </AdminCard>
            </View>

            <AdminCard>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Members by Tier ({analytics.activeRewardUsers})
              </Text>
              <View style={styles.tierRow}>
                {REWARD_LEVEL_KEYS.map((lvl) => (
                  <View key={lvl} style={[styles.tierBox, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
                      {lvl}
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                      {analytics.usersByLevel?.[lvl] ?? 0}
                    </Text>
                  </View>
                ))}
              </View>
            </AdminCard>
          </View>
        )}

        {section === 'redemptions' && (
          <View style={{ gap: 10 }}>
            {redemptions.length === 0 ? (
              <AdminCard>
                <Text style={{ color: theme.textMuted }}>No reward redemptions recorded.</Text>
              </AdminCard>
            ) : (
              redemptions.map((r) => (
                <AdminCard key={r.id}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      {r.rewardName}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
                      {r.status}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {r.pointsSpent} pts · {r.redemptionMethod}
                    {r.issuedCouponCode ? ` · Code: ${r.issuedCouponCode}` : ''}
                  </Text>
                  {(r.status === 'PENDING_APPROVAL' || r.status === 'RESERVED') && (
                    <View style={styles.actionRow}>
                      <AdminButton
                        title="Review / Fulfill"
                        onPress={() => {
                          setReviewRedemption(r);
                          setRedemptionNotes('');
                          setVoucherReference('');
                        }}
                        style={{ flex: 1 }}
                      />
                    </View>
                  )}
                </AdminCard>
              ))
            )}
          </View>
        )}

        {section === 'experiences' && (
          <View style={{ gap: 10 }}>
            {experiences.length === 0 ? (
              <AdminCard>
                <Text style={{ color: theme.textMuted }}>No experience applications.</Text>
              </AdminCard>
            ) : (
              experiences.map((exp) => (
                <AdminCard key={exp.id}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      {exp.rewardName}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
                      {exp.status}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {exp.userName || exp.userId} · {exp.userLevelAtApply} · {exp.pointsHeld} pts held
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary, marginTop: 4 }}>
                    {exp.statement}
                  </Text>
                  {(exp.status === 'APPLIED' || exp.status === 'UNDER_REVIEW') && (
                    <View style={styles.actionRow}>
                      <AdminButton
                        title="Review Application"
                        onPress={() => {
                          setReviewExp(exp);
                          setExpNotes('');
                        }}
                        style={{ flex: 1 }}
                      />
                    </View>
                  )}
                </AdminCard>
              ))
            )}
          </View>
        )}

        {section === 'fraud' && (
          <View style={{ gap: 10 }}>
            {fraudCases.length === 0 ? (
              <AdminCard>
                <Text style={{ color: theme.textMuted }}>No reward fraud cases flagged.</Text>
              </AdminCard>
            ) : (
              fraudCases.map((fc) => (
                <AdminCard key={fc.id}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      Risk {fc.riskScore}/100
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: fc.status === 'OPEN' ? theme.danger : theme.secondary,
                      }}
                    >
                      {fc.status}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {fc.userName || fc.userEmail || fc.userId}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary, marginTop: 4 }}>
                    {fc.riskReasons.join(', ')}
                  </Text>
                  {(fc.status === 'OPEN' || fc.status === 'UNDER_REVIEW') && (
                    <View style={styles.actionRow}>
                      <AdminButton
                        title="Resolve Case"
                        variant="danger"
                        onPress={() => {
                          setReviewFraud(fc);
                          setFraudNotes('');
                        }}
                        style={{ flex: 1 }}
                      />
                    </View>
                  )}
                </AdminCard>
              ))
            )}
          </View>
        )}

        {section === 'ledger' && (
          <View style={{ gap: 8 }}>
            {transactions.map((tx) => (
              <AdminCard key={tx.id}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    {tx.activitySource}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: tx.amount >= 0 ? theme.success : theme.danger,
                    }}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} pts
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>{tx.description}</Text>
                <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                  {tx.transactionType} · {tx.status} · {new Date(tx.createdAt).toLocaleString()}
                </Text>
              </AdminCard>
            ))}
          </View>
        )}
        {section === 'campaigns' && (
          <AdminRewardsCampaignsSection
            onNotice={(msg) => setNotice(msg)}
            onError={(msg) => setError(msg)}
          />
        )}
      </ScrollView>

      <Modal visible={Boolean(reviewRedemption)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <AdminCard style={{ width: '92%', gap: 10 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              {reviewRedemption?.rewardName}
            </Text>
            <AdminInput
              label="Voucher / Reference (optional)"
              value={voucherReference}
              onChangeText={setVoucherReference}
              placeholder="e.g. VOUCH-2026-001"
            />
            <AdminInput
              label="Audit Notes *"
              value={redemptionNotes}
              onChangeText={setRedemptionNotes}
              placeholder="Reason for approval or rejection"
            />
            <View style={styles.actionRow}>
              <AdminButton
                title="Approve"
                loading={busy}
                onPress={() => void handleRedemptionAction(true)}
                style={{ flex: 1 }}
              />
              <AdminButton
                title="Reject"
                variant="danger"
                loading={busy}
                onPress={() => void handleRedemptionAction(false)}
                style={{ flex: 1 }}
              />
            </View>
            <AdminButton
              title="Cancel"
              variant="outline"
              onPress={() => setReviewRedemption(null)}
            />
          </AdminCard>
        </View>
      </Modal>

      <Modal visible={Boolean(reviewExp)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <AdminCard style={{ width: '92%', gap: 10 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              {reviewExp?.rewardName}
            </Text>
            <AdminInput
              label="Review Notes *"
              value={expNotes}
              onChangeText={setExpNotes}
              placeholder="Selection decision notes"
            />
            <View style={styles.actionRow}>
              <AdminButton
                title="Approve"
                loading={busy}
                onPress={() => void handleExperienceAction('APPROVED')}
                style={{ flex: 1 }}
              />
              <AdminButton
                title="Reject"
                variant="danger"
                loading={busy}
                onPress={() => void handleExperienceAction('REJECTED')}
                style={{ flex: 1 }}
              />
            </View>
            <AdminButton title="Cancel" variant="outline" onPress={() => setReviewExp(null)} />
          </AdminCard>
        </View>
      </Modal>

      <Modal visible={Boolean(reviewFraud)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <AdminCard style={{ width: '92%', gap: 10 }}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              Resolve Fraud Case ({reviewFraud?.riskScore}/100)
            </Text>
            <AdminInput
              label="Resolution Notes *"
              value={fraudNotes}
              onChangeText={setFraudNotes}
              placeholder="Investigation notes"
            />
            <AdminButton
              title="Dismiss (Clear Hold)"
              loading={busy}
              onPress={() => void handleFraudAction('DISMISSED', false, false)}
            />
            <AdminButton
              title="Reverse Points"
              variant="danger"
              loading={busy}
              onPress={() => void handleFraudAction('POINTS_REVERSED', true, false)}
            />
            <AdminButton
              title="Reverse + Suspend Rewards"
              variant="danger"
              loading={busy}
              onPress={() => void handleFraudAction('USER_SUSPENDED', true, true)}
            />
            <AdminButton title="Cancel" variant="outline" onPress={() => setReviewFraud(null)} />
          </AdminCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  heading: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 13 },
  tabRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  tabChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, gap: 4 },
  kpiLabel: { fontSize: 11, fontWeight: '600' },
  kpiVal: { fontSize: 20, fontWeight: '700' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tierRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  tierBox: { flex: 1, minWidth: 64, padding: 8, borderRadius: 8, borderWidth: 1, alignItems: 'center' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
});
