import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import {
  REWARD_CATALOG_CATEGORIES,
  ReferralRecord,
  RewardCatalogCategory,
  RewardCatalogItem,
  RewardCoupon,
  RewardDashboardResponse,
  RewardExperienceApplication,
  RewardRedemption,
  RewardTransaction,
  UserRewardAchievement,
} from '@vyonex/shared-types';
import { RewardBadge } from '../components/RewardBadge';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

type RewardsTab = 'dashboard' | 'store' | 'myRewards' | 'referrals' | 'achievements';

export const RewardsHubScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<RewardsTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<RewardDashboardResponse | null>(null);
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [catalog, setCatalog] = useState<RewardCatalogItem[]>([]);
  const [catFilter, setCatFilter] = useState<RewardCatalogCategory | undefined>(undefined);
  const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
  const [coupons, setCoupons] = useState<RewardCoupon[]>([]);
  const [experiences, setExperiences] = useState<RewardExperienceApplication[]>([]);
  const [refHistory, setRefHistory] = useState<ReferralRecord[]>([]);
  const [achievements, setAchievements] = useState<UserRewardAchievement[]>([]);

  // Modals
  const [redeemTarget, setRedeemTarget] = useState<RewardCatalogItem | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [confirmTerms, setConfirmTerms] = useState(false);
  const [expStatement, setExpStatement] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, cRes, rRes, cpRes, eRes, rhRes, aRes] = await Promise.all([
        userApi.rewards.getDashboard(),
        userApi.rewards.listTransactions(1, 25),
        userApi.rewards.listCatalog(catFilter, 1, 30),
        userApi.rewards.listMyRedemptions(1, 25),
        userApi.rewards.listMyCoupons(),
        userApi.rewards.listMyExperienceApplications(),
        userApi.rewards.listReferralHistory(1, 25),
        userApi.rewards.getMyAchievements(),
      ]);
      setDashboard(dRes.data);
      setTransactions(tRes.data.items);
      setCatalog(cRes.data.items);
      setRedemptions(rRes.data.items);
      setCoupons(cpRes.data);
      setExperiences(eRes.data);
      setRefHistory(rhRes.data.items);
      setAchievements(aRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rewards hub');
    } finally {
      setLoading(false);
    }
  }, [catFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRedeemOrApply = async () => {
    if (!redeemTarget) return;
    setBusy(true);
    setError(null);
    try {
      if (redeemTarget.isExperience) {
        if (expStatement.trim().length < 15) {
          setError('Provide at least 15 characters describing why you should be selected.');
          setBusy(false);
          return;
        }
        await userApi.rewards.applyExperience({
          rewardId: redeemTarget.id,
          statement: expStatement.trim(),
        });
        setNotice('Experience application submitted for administrative review.');
      } else {
        if (!confirmTerms) {
          setError('Please accept the reward terms before redeeming.');
          setBusy(false);
          return;
        }
        await userApi.rewards.redeemReward({
          rewardId: redeemTarget.id,
          couponCode: couponInput.trim() || undefined,
          confirmTerms: true,
        });
        setNotice(`Redeemed "${redeemTarget.name}" successfully.`);
      }
      setRedeemTarget(null);
      setCouponInput('');
      setExpStatement('');
      setConfirmTerms(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const handleShareReferral = async () => {
    if (!dashboard?.referralSummary) return;
    await Clipboard.setStringAsync(dashboard.referralSummary.shareUrl);
    setNotice('Referral link copied to clipboard.');
    await Share.share({
      title: 'Join VYONEX',
      message: `Join me on VYONEX – Where Ideas Meet Opportunities: ${dashboard.referralSummary.shareUrl}`,
      url: dashboard.referralSummary.shareUrl,
    }).catch(() => {});
  };

  const wallet = dashboard?.wallet;
  const activeLevelObj = dashboard?.levels.find((l) => l.key === wallet?.currentLevel);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadAll} />}
      >
        <VHeader
          title="VYONEX Rewards"
          subtitle="Loyalty Levels, Achievements, Referrals & Store"
          onBack={onBack}
        />

        {/* Navigation Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
          {(
            [
              ['dashboard', 'Overview'],
              ['store', 'Reward Store'],
              ['myRewards', 'My Rewards'],
              ['referrals', 'Referrals'],
              ['achievements', 'Achievements'],
            ] as const
          ).map(([k, label]) => (
            <TouchableOpacity
              key={k}
              onPress={() => setTab(k)}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: tab === k ? theme.secondary : theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: tab === k ? '#FFFFFF' : theme.textPrimary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {error && (
          <VCard style={{ borderColor: '#DC2626', borderWidth: 1 }}>
            <Text style={{ color: '#DC2626', fontSize: 13 }}>{error}</Text>
          </VCard>
        )}
        {notice && (
          <VCard style={{ borderColor: '#059669', borderWidth: 1 }}>
            <Text style={{ color: '#059669', fontSize: 13 }}>{notice}</Text>
          </VCard>
        )}

        {/* DASHBOARD TAB */}
        {tab === 'dashboard' && wallet && (
          <>
            <VCard style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <RewardBadge level={wallet.currentLevel} />
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  {wallet.availablePoints} Available pts
                </Text>
              </View>

              <Text style={{ color: theme.textPrimary, fontSize: 18, fontWeight: '800' }}>
                {activeLevelObj?.name ?? wallet.currentLevel}
              </Text>

              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Lifetime Qualifying: {wallet.lifetimeEarnedPoints} pts · Pending: {wallet.pendingPoints} pts · Redeemed:{' '}
                {wallet.redeemedPoints} pts
              </Text>

              {wallet.nextLevel ? (
                <View style={{ gap: 5 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                      Next: {wallet.nextLevel} ({wallet.pointsToNextLevel} pts away)
                    </Text>
                    <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                      {wallet.progressPercent}%
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${wallet.progressPercent}%`, backgroundColor: theme.secondary },
                      ]}
                    />
                  </View>
                </View>
              ) : (
                <Text style={{ color: '#35C9D0', fontSize: 12, fontWeight: '700' }}>
                  Top achievement level reached (Diamond Pioneer)
                </Text>
              )}

              <View style={[styles.rowBetween, { borderTopWidth: 1, borderColor: theme.border, paddingTop: 10 }]}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, flex: 1 }}>
                  Display reward badge on public profile & video cards
                </Text>
                <Switch
                  value={wallet.achievementsVisibleOnProfile}
                  onValueChange={async (val) => {
                    const res = await userApi.rewards.updateVisibilityPreferences(val);
                    setDashboard((prev) => (prev ? { ...prev, wallet: res.data } : prev));
                  }}
                />
              </View>

              <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                {dashboard?.config.pointsNotCashDisclosure}
              </Text>
            </VCard>

            {/* Eligible Benefits */}
            {activeLevelObj && (
              <VCard style={{ gap: 8 }}>
                <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  {activeLevelObj.name} Benefits
                </Text>
                {activeLevelObj.benefits.map((b, i) => (
                  <Text key={i} style={{ color: theme.textSecondary, fontSize: 12 }}>
                    • {b}
                  </Text>
                ))}
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {activeLevelObj.eligibilityNotes}
                </Text>
              </VCard>
            )}

            {/* Ledger History */}
            <VCard style={{ gap: 10 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Points Transaction Ledger
              </Text>
              {transactions.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  Complete your profile, publish approved business videos, collaborate on projects, or invite peers to earn points.
                </Text>
              ) : (
                transactions.slice(0, 10).map((tx) => (
                  <View key={tx.id} style={[styles.txRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>
                        {tx.description}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {tx.activitySource} · {tx.status} · {new Date(tx.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: tx.amount >= 0 ? '#059669' : '#DC2626',
                        fontSize: 14,
                        fontWeight: '800',
                      }}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </Text>
                  </View>
                ))
              )}
            </VCard>
          </>
        )}

        {/* STORE TAB */}
        {tab === 'store' && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
              <TouchableOpacity
                onPress={() => setCatFilter(undefined)}
                style={[styles.chip, { backgroundColor: !catFilter ? theme.primary : theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11, color: !catFilter ? '#FFF' : theme.textPrimary }}>All</Text>
              </TouchableOpacity>
              {REWARD_CATALOG_CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setCatFilter(c)}
                  style={[styles.chip, { backgroundColor: catFilter === c ? theme.primary : theme.surface, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 11, color: catFilter === c ? '#FFF' : theme.textPrimary }}>
                    {c.replace(/_/g, ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {catalog.length === 0 ? (
              <VEmptyState
                icon="gift-outline"
                title="No Store Rewards Available Right Now"
                description="Super Admin publishes verified partner coupons, consultation perks, and travel/event experiences here."
              />
            ) : (
              catalog.map((item) => (
                <VCard key={item.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '800', flex: 1 }}>
                      {item.name}
                    </Text>
                    <VBadge label={`${item.pointsRequired} pts`} tone="blue" />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{item.description}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    Min Level: {item.minLevel} · Stock: {item.remainingQuantity}/{item.totalQuantity}
                    {item.isExperience && item.experienceLocation ? ` · ${item.experienceLocation}` : ''}
                  </Text>
                  <VButton
                    title={item.isExperience ? 'Apply for Experience' : 'Redeem Reward'}
                    onPress={() => {
                      setRedeemTarget(item);
                      setConfirmTerms(false);
                      setCouponInput('');
                      setExpStatement('');
                    }}
                  />
                </VCard>
              ))
            )}
          </>
        )}

        {/* MY REWARDS TAB */}
        {tab === 'myRewards' && (
          <>
            <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
              Redemptions ({redemptions.length})
            </Text>
            {redemptions.length === 0 ? (
              <VEmptyState
                icon="receipt-outline"
                title="No Redemptions Yet"
                description="Rewards you claim from the Store appear here with voucher codes and status."
              />
            ) : (
              redemptions.map((r) => (
                <VCard key={r.id} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>
                      {r.rewardName}
                    </Text>
                    <VBadge label={r.status} tone={r.status === 'FULFILLED' ? 'cyan' : 'warning'} />
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    Voucher: {r.voucherReference} · Spent: {r.pointsSpent} pts
                  </Text>
                  {['RESERVED', 'PENDING_APPROVAL'].includes(r.status) && (
                    <VButton
                      title="Cancel & Refund Points"
                      variant="outline"
                      onPress={async () => {
                        await userApi.rewards.cancelRedemption(r.id);
                        await loadAll();
                      }}
                    />
                  )}
                </VCard>
              ))
            )}

            <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 6 }}>
              Eligible Coupons ({coupons.length})
            </Text>
            {coupons.map((cp) => (
              <VCard key={cp.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>{cp.code}</Text>
                  <VBadge label={cp.discountLabel} tone="violet" />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{cp.title}</Text>
              </VCard>
            ))}

            {experiences.length > 0 && (
              <>
                <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 6 }}>
                  Experience Applications ({experiences.length})
                </Text>
                {experiences.map((ex) => (
                  <VCard key={ex.id} style={{ gap: 4 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>{ex.rewardName}</Text>
                      <VBadge label={ex.status} tone="blue" />
                    </View>
                    {ex.adminNotes && (
                      <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Note: {ex.adminNotes}</Text>
                    )}
                  </VCard>
                ))}
              </>
            )}
          </>
        )}

        {/* REFERRALS TAB */}
        {tab === 'referrals' && dashboard?.referralSummary && (
          <>
            <VCard style={{ gap: 10 }}>
              <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Share VYONEX Referral Link
              </Text>
              <Text style={{ color: theme.secondary, fontSize: 20, fontWeight: '800' }}>
                {dashboard.referralSummary.referralCode}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                {dashboard.referralSummary.shareUrl}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Total: {dashboard.referralSummary.totalReferrals} · Qualified:{' '}
                {dashboard.referralSummary.qualifiedReferrals} · Pending:{' '}
                {dashboard.referralSummary.pendingReferrals} · Points Earned:{' '}
                {dashboard.referralSummary.earnedReferralPoints}
              </Text>
              <VButton title="Copy & Share Referral Link" onPress={handleShareReferral} />
            </VCard>

            {refHistory.map((r) => (
              <VCard key={r.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontWeight: '700', fontSize: 13 }}>
                    {r.referredUserName || r.referredUserId}
                  </Text>
                  <VBadge label={r.status} tone={r.status === 'QUALIFIED' ? 'cyan' : 'warning'} />
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  {r.qualifiedActivitySummary || 'Awaiting email verification & qualifying activity'}
                </Text>
              </VCard>
            ))}
          </>
        )}

        {/* ACHIEVEMENTS TAB */}
        {tab === 'achievements' && (
          <>
            {achievements.map((item) => (
              <VCard
                key={item.id}
                style={{
                  gap: 6,
                  opacity: item.unlocked ? 1 : 0.72,
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons
                      name={item.achievement.icon as keyof typeof Ionicons.glyphMap}
                      size={20}
                      color={item.unlocked ? theme.secondary : theme.textMuted}
                    />
                    <Text style={{ color: theme.textPrimary, fontSize: 14, fontWeight: '700' }}>
                      {item.achievement.name}
                    </Text>
                  </View>
                  <VBadge
                    label={item.unlocked ? 'UNLOCKED' : item.achievement.rarity}
                    tone={item.unlocked ? 'cyan' : 'violet'}
                  />
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                  {item.achievement.description}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                  Progress: {Math.min(item.progressValue, item.achievement.targetValue)}/
                  {item.achievement.targetValue} · Bonus: +{item.achievement.bonusPoints} pts
                </Text>
              </VCard>
            ))}
          </>
        )}
      </ScrollView>

      {/* Redeem / Apply Modal */}
      <Modal visible={Boolean(redeemTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '92%', gap: 12 }}>
            <Text style={{ color: theme.textPrimary, fontSize: 16, fontWeight: '800' }}>
              {redeemTarget?.name}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              {redeemTarget?.termsAndConditions}
            </Text>
            {redeemTarget?.isExperience ? (
              <VInput
                label="Why should you be selected?"
                placeholder="Share your business goals or event interest..."
                value={expStatement}
                onChangeText={setExpStatement}
                multiline
              />
            ) : (
              <>
                <VInput
                  label="Optional Partner Coupon Code"
                  placeholder="Enter coupon code if you have one"
                  value={couponInput}
                  onChangeText={setCouponInput}
                />
                <View style={styles.rowBetween}>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, flex: 1 }}>
                    Confirm spending {redeemTarget?.pointsRequired} points
                  </Text>
                  <Switch value={confirmTerms} onValueChange={setConfirmTerms} />
                </View>
              </>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton
                title="Cancel"
                variant="outline"
                onPress={() => setRedeemTarget(null)}
                style={{ flex: 1 }}
              />
              <VButton
                title={redeemTarget?.isExperience ? 'Submit Application' : 'Confirm Redeem'}
                loading={busy}
                onPress={() => void handleRedeemOrApply()}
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
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  progressFill: { height: '100%' },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: 8,
    gap: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,18,32,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
