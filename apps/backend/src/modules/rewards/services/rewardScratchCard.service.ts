import crypto from 'crypto';
import {
  REWARD_LEVEL_KEYS,
  RewardLevelKey,
  RewardScratchCampaignItem,
  ScratchCardTriggerType,
  ScratchPrizeTierConfig,
  UserScratchCardItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { adminService, AuditActor } from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import {
  RewardScratchCampaignDocument,
  RewardScratchCampaignModel,
  ScratchPrizeSubdoc,
  UserScratchCardDocument,
  UserScratchCardModel,
} from '../models/rewardScratchCard.model';
import { rewardWalletService } from './rewardWallet.service';

const LEVEL_RANK = new Map<RewardLevelKey, number>(
  REWARD_LEVEL_KEYS.map((lvl, idx) => [lvl, idx]),
);

function evaluateCampaignEligibility(params: {
  campaign: RewardScratchCampaignDocument;
  userRoles: string[];
  userLevel: RewardLevelKey;
  now: Date;
}): { eligible: boolean; code?: string; reason?: string } {
  const { campaign, userRoles, userLevel, now } = params;
  if (!campaign.isActive) {
    return {
      eligible: false,
      code: 'SCRATCH_CAMPAIGN_INACTIVE',
      reason: 'Active scratch campaign not found',
    };
  }
  if (campaign.startDate && campaign.startDate.getTime() > now.getTime()) {
    return {
      eligible: false,
      code: 'SCRATCH_CAMPAIGN_NOT_STARTED',
      reason: 'Scratch campaign has not started yet',
    };
  }
  if (campaign.endDate && campaign.endDate.getTime() <= now.getTime()) {
    return {
      eligible: false,
      code: 'SCRATCH_CAMPAIGN_ENDED',
      reason: 'Scratch campaign has already ended',
    };
  }
  const requiredRank = LEVEL_RANK.get(campaign.minLevel) ?? 0;
  const actualRank = LEVEL_RANK.get(userLevel) ?? 0;
  if (actualRank < requiredRank) {
    return {
      eligible: false,
      code: 'SCRATCH_LEVEL_INELIGIBLE',
      reason: `User level ${userLevel} is below campaign minimum ${campaign.minLevel}`,
    };
  }
  if (campaign.eligibleRoles && campaign.eligibleRoles.length > 0) {
    const roleMatch = campaign.eligibleRoles.some((r) => userRoles.includes(r));
    if (!roleMatch) {
      return {
        eligible: false,
        code: 'SCRATCH_ROLE_INELIGIBLE',
        reason: `User roles do not match campaign eligibleRoles (${campaign.eligibleRoles.join(', ')})`,
      };
    }
  }
  return { eligible: true };
}

function toCampaignDTO(doc: RewardScratchCampaignDocument): RewardScratchCampaignItem {
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description,
    triggerType: doc.triggerType,
    minLevel: doc.minLevel,
    eligibleRoles: doc.eligibleRoles ?? [],
    perUserMaxCards: doc.perUserMaxCards,
    startDate: doc.startDate.toISOString(),
    endDate: doc.endDate?.toISOString(),
    isActive: doc.isActive,
    prizes: doc.prizes.map(
      (p): ScratchPrizeTierConfig => ({
        prizeId: p.prizeId,
        label: p.label,
        prizeType: p.prizeType,
        pointsAmount: p.pointsAmount,
        couponCode: p.couponCode,
        weight: p.weight,
        totalStock: p.totalStock,
        remainingStock: p.remainingStock,
      }),
    ),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toCardDTO(doc: UserScratchCardDocument): UserScratchCardItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    campaignId: doc.campaignId.toString(),
    campaignTitle: doc.campaignTitle,
    status: doc.status === 'PROCESSING' ? 'UNSCRATCHED' : doc.status,
    grantedReason: doc.grantedReason,
    awardedPrizeId: doc.awardedPrizeId,
    awardedPrizeType: doc.awardedPrizeType,
    awardedLabel: doc.awardedLabel,
    awardedPoints: doc.awardedPoints,
    awardedCouponCode: doc.awardedCouponCode,
    revealedAt: doc.revealedAt?.toISOString(),
    expiresAt: doc.expiresAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

function selectWeightedPrize(available: ScratchPrizeSubdoc[]): ScratchPrizeSubdoc | null {
  if (available.length === 0) return null;
  const totalWeight = available.reduce((acc, p) => acc + Math.max(1, p.weight), 0);
  if (totalWeight <= 0) return available[0];
  let roll = crypto.randomInt(0, totalWeight);
  for (const prize of available) {
    const w = Math.max(1, prize.weight);
    if (roll < w) {
      return prize;
    }
    roll -= w;
  }
  return available[available.length - 1];
}

export const rewardScratchCardService = {
  async adminListCampaigns(): Promise<RewardScratchCampaignItem[]> {
    const docs = await RewardScratchCampaignModel.find().sort({ createdAt: -1 }).limit(50);
    return docs.map(toCampaignDTO);
  },

  async adminCreateCampaign(
    input: {
      title: string;
      description: string;
      triggerType: RewardScratchCampaignDocument['triggerType'];
      minLevel: RewardScratchCampaignDocument['minLevel'];
      eligibleRoles: RewardScratchCampaignDocument['eligibleRoles'];
      perUserMaxCards: number;
      startDate?: string;
      endDate?: string;
      isActive: boolean;
      prizes: Array<{
        prizeId: string;
        label: string;
        prizeType: ScratchPrizeSubdoc['prizeType'];
        pointsAmount: number;
        couponCode?: string;
        weight: number;
        totalStock: number;
      }>;
    },
    actor: AuditActor,
  ): Promise<RewardScratchCampaignItem> {
    const doc = await RewardScratchCampaignModel.create({
      title: input.title,
      description: input.description,
      triggerType: input.triggerType,
      minLevel: input.minLevel,
      eligibleRoles: input.eligibleRoles,
      perUserMaxCards: input.perUserMaxCards,
      startDate: input.startDate ? new Date(input.startDate) : new Date(),
      ...(input.endDate ? { endDate: new Date(input.endDate) } : {}),
      isActive: input.isActive,
      prizes: input.prizes.map((p) => ({
        prizeId: p.prizeId,
        label: p.label,
        prizeType: p.prizeType,
        pointsAmount: p.prizeType === 'POINTS' ? p.pointsAmount : 0,
        couponCode: p.prizeType === 'COUPON' ? p.couponCode?.toUpperCase() : undefined,
        weight: p.weight,
        totalStock: p.totalStock,
        remainingStock: p.totalStock,
      })),
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SCRATCH_CAMPAIGN_CREATED',
      targetType: 'REWARD_SCRATCH_CAMPAIGN',
      targetId: doc._id.toString(),
      metadata: { title: doc.title, prizeCount: doc.prizes.length },
    });

    return toCampaignDTO(doc);
  },

  async adminUpdateCampaign(
    campaignId: string,
    patch: Partial<{
      title: string;
      description: string;
      isActive: boolean;
      endDate: string | null;
    }>,
    actor: AuditActor,
  ): Promise<RewardScratchCampaignItem> {
    const doc = await RewardScratchCampaignModel.findById(campaignId);
    if (!doc) throw new NotFoundError('Scratch campaign not found', 'SCRATCH_CAMPAIGN_NOT_FOUND');

    if (patch.title !== undefined) doc.title = patch.title;
    if (patch.description !== undefined) doc.description = patch.description;
    if (patch.isActive !== undefined) doc.isActive = patch.isActive;
    if (patch.endDate === null) doc.endDate = undefined;
    else if (patch.endDate) doc.endDate = new Date(patch.endDate);
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SCRATCH_CAMPAIGN_UPDATED',
      targetType: 'REWARD_SCRATCH_CAMPAIGN',
      targetId: doc._id.toString(),
      metadata: { isActive: doc.isActive },
    });

    return toCampaignDTO(doc);
  },

  async adminGrantCard(
    input: {
      userId: string;
      campaignId: string;
      grantedReason: string;
      expiresHours?: number;
      idempotencyKey?: string;
    },
    actor: AuditActor,
  ): Promise<UserScratchCardItem> {
    const [user, campaign, wallet] = await Promise.all([
      UserModel.findById(input.userId).select('_id status roles'),
      RewardScratchCampaignModel.findById(input.campaignId),
      rewardWalletService.getOrCreateWalletDoc(input.userId),
    ]);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    if (!campaign) {
      throw new BadRequestError('Active scratch campaign not found', 'SCRATCH_CAMPAIGN_INACTIVE');
    }
    if (user.status !== 'ACTIVE' || wallet.rewardSuspended) {
      throw new BadRequestError(
        'Recipient account is ineligible to receive scratch cards',
        'SCRATCH_RECIPIENT_INELIGIBLE',
      );
    }

    const now = new Date();
    const eligibility = evaluateCampaignEligibility({
      campaign,
      userRoles: user.roles ?? [],
      userLevel: wallet.currentLevel,
      now,
    });
    if (!eligibility.eligible) {
      throw new BadRequestError(
        eligibility.reason || 'Recipient is ineligible for this scratch campaign',
        eligibility.code || 'SCRATCH_INELIGIBLE',
      );
    }

    if (input.idempotencyKey) {
      const existing = await UserScratchCardModel.findOne({ idempotencyKey: input.idempotencyKey });
      if (existing) return toCardDTO(existing);
    }

    const issuedCount = await UserScratchCardModel.countDocuments({
      userId: user._id,
      campaignId: campaign._id,
    });
    if (issuedCount >= campaign.perUserMaxCards) {
      throw new ConflictError(
        `User already received the maximum (${campaign.perUserMaxCards}) cards for this campaign`,
        'SCRATCH_CARD_LIMIT_REACHED',
      );
    }

    let doc: UserScratchCardDocument;
    try {
      doc = await UserScratchCardModel.create({
        userId: user._id,
        campaignId: campaign._id,
        campaignTitle: campaign.title,
        status: 'UNSCRATCHED',
        grantedReason: input.grantedReason,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        ...(input.expiresHours
          ? { expiresAt: new Date(now.getTime() + input.expiresHours * 3600_000) }
          : {}),
      });
    } catch (err: unknown) {
      if (
        input.idempotencyKey &&
        typeof err === 'object' &&
        err !== null &&
        (err as { code?: number }).code === 11000
      ) {
        const dup = await UserScratchCardModel.findOne({ idempotencyKey: input.idempotencyKey });
        if (dup) return toCardDTO(dup);
      }
      throw err;
    }

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_SCRATCH_CARD_GRANTED',
      targetType: 'SCRATCH_CARD',
      targetId: doc._id.toString(),
      metadata: { recipientId: user._id.toString(), campaignId: campaign._id.toString() },
    });

    await notificationService
      .notify({
        recipientId: user._id.toString(),
        actorName: 'FIC VYONEX Rewards',
        type: 'SCRATCH_CARD_UNLOCKED',
        title: 'New Scratch Card Unlocked!',
        message: `You unlocked a "${campaign.title}" scratch card. Open Rewards Hub to scratch & win!`,
        entityType: 'SCRATCH_CARD',
        entityId: doc._id.toString(),
        idempotencyKey: `scratch-grant:${doc._id.toString()}`,
      })
      .catch(() => {});

    return toCardDTO(doc);
  },

  async triggerAutomatedCardsForEvent(params: {
    userId: string;
    triggerType: Exclude<ScratchCardTriggerType, 'MANUAL_PROMO'>;
    uniqueEventKey: string;
    reason: string;
    expiresHours?: number;
  }): Promise<number> {
    const now = new Date();
    const campaigns = await RewardScratchCampaignModel.find({
      triggerType: params.triggerType,
      isActive: true,
      startDate: { $lte: now },
      $or: [{ endDate: { $exists: false } }, { endDate: null }, { endDate: { $gt: now } }],
    }).limit(20);
    if (campaigns.length === 0) return 0;

    const [user, wallet] = await Promise.all([
      UserModel.findById(params.userId).select('_id status roles').lean(),
      rewardWalletService.getOrCreateWalletDoc(params.userId),
    ]);
    if (!user || user.status !== 'ACTIVE' || wallet.rewardSuspended) return 0;

    let grantedCount = 0;
    for (const campaign of campaigns) {
      const eligibility = evaluateCampaignEligibility({
        campaign,
        userRoles: user.roles ?? [],
        userLevel: wallet.currentLevel,
        now,
      });
      if (!eligibility.eligible) continue;

      const idempotencyKey = `auto-scratch:${campaign._id.toString()}:${params.userId}:${params.uniqueEventKey}`;
      const existing = await UserScratchCardModel.findOne({ idempotencyKey }).lean();
      if (existing) continue;

      const issuedCount = await UserScratchCardModel.countDocuments({
        userId: user._id,
        campaignId: campaign._id,
      });
      if (issuedCount >= campaign.perUserMaxCards) continue;

      try {
        const doc = await UserScratchCardModel.create({
          userId: user._id,
          campaignId: campaign._id,
          campaignTitle: campaign.title,
          status: 'UNSCRATCHED',
          grantedReason: params.reason,
          idempotencyKey,
          ...(params.expiresHours
            ? { expiresAt: new Date(now.getTime() + params.expiresHours * 3600_000) }
            : {}),
        });
        grantedCount += 1;

        await notificationService
          .notify({
            recipientId: params.userId,
            actorName: 'FIC VYONEX Rewards',
            type: 'SCRATCH_CARD_UNLOCKED',
            title: 'Milestone Scratch Card Unlocked!',
            message: `You earned a "${campaign.title}" scratch card (${params.reason}).`,
            entityType: 'SCRATCH_CARD',
            entityId: doc._id.toString(),
            idempotencyKey: `scratch-grant:${doc._id.toString()}`,
          })
          .catch(() => {});
      } catch (err: unknown) {
        if (typeof err !== 'object' || err === null || (err as { code?: number }).code !== 11000) {
          throw err;
        }
      }
    }

    return grantedCount;
  },

  async listUserCards(userId: string): Promise<UserScratchCardItem[]> {
    const now = new Date();
    await UserScratchCardModel.updateMany(
      { userId, status: 'UNSCRATCHED', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } },
    );
    const docs = await UserScratchCardModel.find({ userId }).sort({ createdAt: -1 }).limit(50);
    return docs.map(toCardDTO);
  },

  async revealUserCard(cardId: string, userId: string): Promise<UserScratchCardItem> {
    const claimed = await UserScratchCardModel.findOneAndUpdate(
      { _id: cardId, userId, status: 'UNSCRATCHED' },
      { $set: { status: 'PROCESSING' } },
      { new: true },
    );

    if (!claimed) {
      const existing = await UserScratchCardModel.findOne({ _id: cardId, userId });
      if (!existing) throw new NotFoundError('Scratch card not found', 'SCRATCH_CARD_NOT_FOUND');
      if (existing.status === 'REVEALED') return toCardDTO(existing);
      if (existing.status === 'PROCESSING') {
        throw new ConflictError('Scratch reveal is already in progress', 'SCRATCH_IN_PROGRESS');
      }
      throw new BadRequestError('This scratch card has expired', 'SCRATCH_CARD_EXPIRED');
    }

    try {
      const now = new Date();
      if (claimed.expiresAt && claimed.expiresAt <= now) {
        claimed.status = 'EXPIRED';
        await claimed.save();
        throw new BadRequestError('This scratch card has expired', 'SCRATCH_CARD_EXPIRED');
      }

      const campaign = await RewardScratchCampaignModel.findById(claimed.campaignId);
      let awardedPrize: ScratchPrizeSubdoc | null = null;

      if (campaign) {
        // Attempt up to 3 weighted CSPRNG draws + atomic stock decrement
        const excluded = new Set<string>();
        for (let attempt = 0; attempt < 3; attempt++) {
          const candidates = campaign.prizes.filter(
            (p) => p.remainingStock > 0 && !excluded.has(p.prizeId),
          );
          const picked = selectWeightedPrize(candidates);
          if (!picked) break;

          const decremented = await RewardScratchCampaignModel.findOneAndUpdate(
            {
              _id: campaign._id,
              'prizes.prizeId': picked.prizeId,
              'prizes.remainingStock': { $gt: 0 },
            },
            { $inc: { 'prizes.$.remainingStock': -1 } },
            { new: true },
          );
          if (decremented) {
            awardedPrize = picked;
            break;
          }
          excluded.add(picked.prizeId);
        }
      }

      const prizeType = awardedPrize?.prizeType ?? 'BETTER_LUCK';
      const label = awardedPrize?.label ?? 'Better luck next time!';
      const points = prizeType === 'POINTS' ? awardedPrize?.pointsAmount ?? 0 : 0;
      const couponCode = prizeType === 'COUPON' ? awardedPrize?.couponCode : undefined;

      if (prizeType === 'POINTS' && points > 0) {
        await rewardWalletService.recordAtomicLedgerCredit({
          userId,
          amount: points,
          transactionType: 'BONUS',
          activitySource: 'ACHIEVEMENT_BONUS',
          description: `Won ${points} pts on Scratch Card: ${claimed.campaignTitle}`,
          idempotencyKey: `scratch-reveal:${claimed._id.toString()}`,
          relatedEntityType: 'SCRATCH_CARD',
          relatedEntityId: claimed._id.toString(),
          affectsLifetime: true,
        });
      }

      claimed.status = 'REVEALED';
      claimed.awardedPrizeId = awardedPrize?.prizeId ?? 'fallback_better_luck';
      claimed.awardedPrizeType = prizeType;
      claimed.awardedLabel = label;
      claimed.awardedPoints = points;
      claimed.awardedCouponCode = couponCode;
      claimed.revealedAt = now;
      await claimed.save();

      return toCardDTO(claimed);
    } catch (err) {
      if (claimed.status === 'PROCESSING') {
        await UserScratchCardModel.updateOne(
          { _id: claimed._id, status: 'PROCESSING' },
          { $set: { status: 'UNSCRATCHED' } },
        ).catch(() => {});
      }
      throw err;
    }
  },
};
