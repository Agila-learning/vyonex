import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ReferralCampaign,
  REWARD_LEVEL_KEYS,
  RewardPointRule,
  RewardScratchCampaignItem,
} from '@vyonex/shared-types';
import { AdminBadge, AdminButton, AdminCard, AdminInput } from './ui';
import { useTheme } from '../context/ThemeContext';
import { adminMobileApi } from '../lib/api';

interface AdminRewardsCampaignsSectionProps {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminRewardsCampaignsSection: React.FC<AdminRewardsCampaignsSectionProps> = ({
  onNotice,
  onError,
}) => {
  const { theme } = useTheme();
  const [rules, setRules] = useState<RewardPointRule[]>([]);
  const [refCampaigns, setRefCampaigns] = useState<ReferralCampaign[]>([]);
  const [scratchCampaigns, setScratchCampaigns] = useState<RewardScratchCampaignItem[]>([]);
  const [busy, setBusy] = useState(false);

  const [refTitle, setRefTitle] = useState('');
  const [refDesc, setRefDesc] = useState('');
  const [refInviterPts, setRefInviterPts] = useState('120');
  const [refInviteePts, setRefInviteePts] = useState('60');

  const [scTitle, setScTitle] = useState('');
  const [scDesc, setScDesc] = useState('');
  const [scPts, setScPts] = useState('150');

  const [grantUserId, setGrantUserId] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [ruRes, rcRes, scRes] = await Promise.all([
        adminMobileApi.admin.listRewardRules(),
        adminMobileApi.admin.listAdminReferralCampaigns(),
        adminMobileApi.admin.listScratchCampaigns(),
      ]);
      setRules(ruRes.data ?? []);
      setRefCampaigns(rcRes.data ?? []);
      setScratchCampaigns(scRes.data ?? []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load campaign controls');
    }
  }, [onError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleRule = async (rule: RewardPointRule) => {
    setBusy(true);
    try {
      await adminMobileApi.admin.updateRewardRule(rule.id, { isActive: !rule.isActive });
      onNotice(`Rule "${rule.title}" ${rule.isActive ? 'paused' : 'enabled'}.`);
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to toggle rule');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReferralCampaign = async () => {
    if (refTitle.trim().length < 3 || refDesc.trim().length < 5) {
      onError('Provide referral campaign title & description.');
      return;
    }
    setBusy(true);
    try {
      await adminMobileApi.admin.createAdminReferralCampaign({
        title: refTitle.trim(),
        description: refDesc.trim(),
        inviterBonusPoints: Math.max(0, Number(refInviterPts) || 120),
        inviteeBonusPoints: Math.max(0, Number(refInviteePts) || 60),
        maxQualifiedReferralsPerUser: 25,
        startDate: new Date().toISOString(),
        isActive: true,
      });
      setRefTitle('');
      setRefDesc('');
      onNotice('Referral campaign launched.');
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create referral campaign');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateScratchCampaign = async () => {
    if (scTitle.trim().length < 3 || scDesc.trim().length < 5) {
      onError('Provide scratch campaign title & description.');
      return;
    }
    setBusy(true);
    try {
      await adminMobileApi.admin.createScratchCampaign({
        title: scTitle.trim(),
        description: scDesc.trim(),
        triggerType: 'MANUAL_PROMO',
        minLevel: REWARD_LEVEL_KEYS[0],
        eligibleRoles: [],
        perUserMaxCards: 3,
        isActive: true,
        prizes: [
          {
            prizeId: 'win_pts',
            label: `${Number(scPts) || 150} Bonus Points`,
            prizeType: 'POINTS',
            pointsAmount: Math.max(10, Number(scPts) || 150),
            weight: 75,
            totalStock: 250,
          },
          {
            prizeId: 'luck',
            label: 'Better Luck Next Time',
            prizeType: 'BETTER_LUCK',
            pointsAmount: 0,
            weight: 25,
            totalStock: 10000,
          },
        ],
      });
      setScTitle('');
      setScDesc('');
      onNotice('Scratch card campaign created.');
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create scratch campaign');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantCard = async (campaignId: string) => {
    if (grantUserId.trim().length !== 24) {
      onError('Enter a 24-character recipient User ID.');
      return;
    }
    setBusy(true);
    try {
      await adminMobileApi.admin.grantScratchCard({
        userId: grantUserId.trim(),
        campaignId,
        grantedReason: 'Granted from Admin Mobile',
      });
      setGrantUserId('');
      onNotice('Scratch card issued to user.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to grant scratch card');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <AdminCard style={{ gap: 8 }}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Point Earning Rules ({rules.length})
        </Text>
        {rules.slice(0, 8).map((r) => (
          <View key={r.id} style={[styles.row, { borderColor: theme.divider }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                {r.title} (+{r.points} pts)
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>{r.code}</Text>
            </View>
            <AdminButton
              title={r.isActive ? 'Pause' : 'Enable'}
              variant={r.isActive ? 'outline' : 'primary'}
              disabled={busy}
              onPress={() => void handleToggleRule(r)}
            />
          </View>
        ))}
      </AdminCard>

      <AdminCard style={{ gap: 8 }}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Referral Campaigns ({refCampaigns.length})
        </Text>
        <AdminInput label="Title" value={refTitle} onChangeText={setRefTitle} placeholder="Startup Referral Sprint" />
        <AdminInput label="Description" value={refDesc} onChangeText={setRefDesc} placeholder="Bonus pts for verified founders" />
        <View style={styles.split}>
          <AdminInput label="Inviter Pts" value={refInviterPts} onChangeText={setRefInviterPts} keyboardType="numeric" />
          <AdminInput label="Invitee Pts" value={refInviteePts} onChangeText={setRefInviteePts} keyboardType="numeric" />
        </View>
        <AdminButton title="Launch Referral Campaign" loading={busy} onPress={() => void handleCreateReferralCampaign()} />
      </AdminCard>

      <AdminCard style={{ gap: 8 }}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Scratch Card Campaigns ({scratchCampaigns.length})
        </Text>
        <AdminInput label="Campaign Title" value={scTitle} onChangeText={setScTitle} placeholder="Festive Creator Card" />
        <AdminInput label="Description" value={scDesc} onChangeText={setScDesc} placeholder="Weighted scratch win reward" />
        <AdminInput label="Prize Points" value={scPts} onChangeText={setScPts} keyboardType="numeric" />
        <AdminButton title="Create Scratch Campaign" loading={busy} onPress={() => void handleCreateScratchCampaign()} />

        {scratchCampaigns.length > 0 && (
          <View style={{ marginTop: 8, gap: 8 }}>
            <AdminInput
              label="Quick-Grant Recipient User ID (24-char)"
              value={grantUserId}
              onChangeText={setGrantUserId}
              placeholder="64f..."
            />
            {scratchCampaigns.map((sc) => (
              <View key={sc.id} style={[styles.row, { borderColor: theme.divider }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>{sc.title}</Text>
                  <AdminBadge label={sc.isActive ? 'ACTIVE' : 'PAUSED'} tone={sc.isActive ? 'success' : 'warning'} />
                </View>
                <AdminButton
                  title="Grant Card"
                  disabled={busy || !sc.isActive}
                  onPress={() => void handleGrantCard(sc.id)}
                />
              </View>
            ))}
          </View>
        )}
      </AdminCard>
    </View>
  );
};

const styles = StyleSheet.create({
  title: { fontSize: 15, fontWeight: '800' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  split: { flexDirection: 'row', gap: 10 },
});
