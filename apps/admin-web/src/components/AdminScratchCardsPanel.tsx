import React, { useCallback, useEffect, useState } from 'react';
import {
  REWARD_LEVEL_KEYS,
  RewardScratchCampaignItem,
  SCRATCH_CARD_TRIGGERS,
  SCRATCH_PRIZE_TYPES,
  ScratchCardTriggerType,
  ScratchPrizeType,
} from '@vyonex/shared-types';
import { Gift, Plus, Sparkles } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from './ui';
import { adminApi } from '../lib/api';

interface AdminScratchCardsPanelProps {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminScratchCardsPanel: React.FC<AdminScratchCardsPanelProps> = ({
  onNotice,
  onError,
}) => {
  const [campaigns, setCampaigns] = useState<RewardScratchCampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState<ScratchCardTriggerType>('MANUAL_PROMO');
  const [perUserMaxCards, setPerUserMaxCards] = useState('3');
  const [prizeLabel, setPrizeLabel] = useState('Bonus 150 Points');
  const [prizeType, setPrizeType] = useState<ScratchPrizeType>('POINTS');
  const [prizePoints, setPrizePoints] = useState('150');
  const [prizeCoupon, setPrizeCoupon] = useState('');
  const [prizeStock, setPrizeStock] = useState('250');

  const [grantCampaign, setGrantCampaign] = useState<RewardScratchCampaignItem | null>(null);
  const [grantUserId, setGrantUserId] = useState('');
  const [grantReason, setGrantReason] = useState('Milestone appreciation scratch card');

  const [refTitle, setRefTitle] = useState('');
  const [refDesc, setRefDesc] = useState('');
  const [refInviterPts, setRefInviterPts] = useState('120');
  const [refInviteePts, setRefInviteePts] = useState('60');

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.admin.listScratchCampaigns();
      setCampaigns(res.data ?? []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load scratch card campaigns');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const handleCreateCampaign = async () => {
    if (title.trim().length < 3 || description.trim().length < 5) {
      onError('Provide a campaign title (min 3 chars) and description (min 5 chars).');
      return;
    }
    setBusy(true);
    try {
      await adminApi.admin.createScratchCampaign({
        title: title.trim(),
        description: description.trim(),
        triggerType,
        minLevel: REWARD_LEVEL_KEYS[0],
        eligibleRoles: [],
        perUserMaxCards: Math.max(1, Number(perUserMaxCards) || 3),
        isActive: true,
        prizes: [
          {
            prizeId: 'tier_primary',
            label: prizeLabel.trim() || 'Reward Bonus',
            prizeType,
            pointsAmount: prizeType === 'POINTS' ? Math.max(0, Number(prizePoints) || 0) : 0,
            couponCode: prizeType === 'COUPON' ? prizeCoupon.trim().toUpperCase() : undefined,
            weight: 70,
            totalStock: Math.max(1, Number(prizeStock) || 100),
          },
          {
            prizeId: 'tier_consolation',
            label: 'Better Luck Next Time',
            prizeType: 'BETTER_LUCK',
            pointsAmount: 0,
            weight: 30,
            totalStock: 10000,
          },
        ],
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      onNotice('Scratch card campaign created.');
      await loadCampaigns();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create scratch campaign');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantCard = async () => {
    if (!grantCampaign || grantUserId.trim().length !== 24) {
      onError('Enter a valid 24-character recipient User ID.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.admin.grantScratchCard({
        campaignId: grantCampaign.id,
        userId: grantUserId.trim(),
        grantedReason: grantReason.trim() || 'Promotional scratch reward',
      });
      setGrantCampaign(null);
      setGrantUserId('');
      onNotice(`Granted "${grantCampaign.title}" scratch card to user.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to grant scratch card');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (c: RewardScratchCampaignItem) => {
    setBusy(true);
    try {
      await adminApi.admin.updateScratchCampaign(c.id, { isActive: !c.isActive });
      onNotice(`Campaign "${c.title}" ${c.isActive ? 'paused' : 'activated'}.`);
      await loadCampaigns();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to toggle campaign status');
    } finally {
      setBusy(false);
    }
  };

  const handleLaunchReferralCampaign = async () => {
    if (refTitle.trim().length < 3 || refDesc.trim().length < 5) {
      onError('Enter referral campaign title & description.');
      return;
    }
    setBusy(true);
    try {
      await adminApi.admin.createAdminReferralCampaign({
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
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create referral campaign');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#14213D] dark:text-white">
            Scratch Card Campaigns ({campaigns.length})
          </h2>
          <p className="text-xs text-slate-500">
            Configure CSPRNG weighted prize tiers &amp; issue promotional scratch cards
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Scratch Campaign
        </Button>
      </Card>

      {!loading && campaigns.length === 0 ? (
        <EmptyState
          icon={<Gift className="h-8 w-8" />}
          title="No scratch card campaigns yet"
          description="Create a weighted prize pool and grant cards to verified contributors."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {campaigns.map((c) => (
            <Card key={c.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-500" />
                    <h3 className="text-sm font-bold text-[#14213D] dark:text-white">{c.title}</h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{c.description}</p>
                </div>
                <Badge variant={c.isActive ? 'success' : 'neutral'}>
                  {c.isActive ? 'ACTIVE' : 'PAUSED'}
                </Badge>
              </div>

              <div className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/50">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Trigger: {c.triggerType} · Max {c.perUserMaxCards}/user
                </p>
                {c.prizes.map((p) => (
                  <p key={p.prizeId} className="text-slate-500">
                    • {p.label} ({p.prizeType}, weight {p.weight}, stock {p.remainingStock}/{p.totalStock})
                  </p>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setGrantCampaign(c)} disabled={!c.isActive || busy}>
                  Grant to User
                </Button>
                <Button size="sm" variant="outline" onClick={() => void handleToggleActive(c)} disabled={busy}>
                  {c.isActive ? 'Pause' : 'Activate'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#14213D] dark:text-white">
            Launch Referral Bonus Campaign
          </h3>
          <p className="text-xs text-slate-500">
            Configure inviter &amp; invitee welcome bonuses triggered after verified email/OTP onboarding
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <Input label="Campaign Title" value={refTitle} onChange={(e) => setRefTitle(e.target.value)} placeholder="Founder Growth Sprint" />
          <Input label="Description" value={refDesc} onChange={(e) => setRefDesc(e.target.value)} placeholder="Bonus points for verified partner invites" />
          <Input label="Inviter Bonus Points" type="number" value={refInviterPts} onChange={(e) => setRefInviterPts(e.target.value)} />
          <Input label="Invitee Bonus Points" type="number" value={refInviteePts} onChange={(e) => setRefInviteePts(e.target.value)} />
        </div>
        <Button size="sm" disabled={busy} onClick={() => void handleLaunchReferralCampaign()}>
          Launch Referral Campaign
        </Button>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Scratch Campaign">
        <div className="space-y-3 text-xs">
          <Input label="Campaign Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as ScratchCardTriggerType)}
              options={SCRATCH_CARD_TRIGGERS.map((t) => ({ value: t, label: t }))}
            />
            <Input
              label="Max Cards / User"
              type="number"
              value={perUserMaxCards}
              onChange={(e) => setPerUserMaxCards(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Primary Prize Label" value={prizeLabel} onChange={(e) => setPrizeLabel(e.target.value)} />
            <Select
              value={prizeType}
              onChange={(e) => setPrizeType(e.target.value as ScratchPrizeType)}
              options={SCRATCH_PRIZE_TYPES.map((p) => ({ value: p, label: p }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {prizeType === 'POINTS' ? (
              <Input label="Points Amount" type="number" value={prizePoints} onChange={(e) => setPrizePoints(e.target.value)} />
            ) : (
              <Input label="Coupon Code" value={prizeCoupon} onChange={(e) => setPrizeCoupon(e.target.value)} />
            )}
            <Input label="Total Stock" type="number" value={prizeStock} onChange={(e) => setPrizeStock(e.target.value)} />
          </div>
          <Button disabled={busy} onClick={() => void handleCreateCampaign()}>
            Create Scratch Campaign
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(grantCampaign)} onClose={() => setGrantCampaign(null)} title={`Grant Card: ${grantCampaign?.title ?? ''}`}>
        <div className="space-y-3 text-xs">
          <Input
            label="Recipient User ID (24-char ObjectId)"
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
            placeholder="64f..."
          />
          <Input
            label="Granted Reason"
            value={grantReason}
            onChange={(e) => setGrantReason(e.target.value)}
          />
          <Button disabled={busy} onClick={() => void handleGrantCard()}>
            Issue Scratch Card
          </Button>
        </div>
      </Modal>
    </div>
  );
};
