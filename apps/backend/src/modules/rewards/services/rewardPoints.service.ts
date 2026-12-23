import mongoose from 'mongoose';
import {
  AccountRole,
  RewardActivitySource,
  RewardTransaction,
} from '@vyonex/shared-types';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import {
  RewardPlatformConfigModel,
  RewardPointRuleModel,
} from '../models/rewardConfigModels.model';
import {
  RewardEventClaimModel,
  RewardTransactionModel,
} from '../models/rewardWalletLedger.model';
import { rewardAchievementService } from './rewardAchievement.service';
import { rewardFraudDetectionService } from './rewardFraudDetection.service';
import { ensureDefaultRewardEcosystem } from './rewardSeeds.service';
import { rewardWalletService, toTransactionDTO } from './rewardWallet.service';

export interface AwardActivityParams {
  userId: string;
  activitySource: RewardActivitySource;
  entityType: string;
  entityId: string;
  claimKey: string;
  description: string;
  achievementCondition?: string;
  achievementIncrement?: number;
  achievementAbsoluteValue?: number;
}

export const rewardPointsService = {
  async awardActivityPoints(params: AwardActivityParams): Promise<{
    awarded: boolean;
    points: number;
    pending: boolean;
    transaction?: RewardTransaction;
    reason?: string;
  }> {
    await ensureDefaultRewardEcosystem();

    const [cfg, rule, wallet, user] = await Promise.all([
      RewardPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
      RewardPointRuleModel.findOne({ code: params.activitySource }),
      rewardWalletService.getOrCreateWalletDoc(params.userId),
      UserModel.findById(params.userId).select('roles activeRole status').lean(),
    ]);

    if (!cfg?.rewardsEnabled) {
      return { awarded: false, points: 0, pending: false, reason: 'Rewards temporarily disabled' };
    }
    if (!user || user.status !== 'ACTIVE') {
      return { awarded: false, points: 0, pending: false, reason: 'Account not active' };
    }
    if (wallet.rewardSuspended) {
      return { awarded: false, points: 0, pending: false, reason: 'User reward participation suspended' };
    }
    if (!rule || !rule.isActive || rule.points <= 0) {
      return { awarded: false, points: 0, pending: false, reason: 'Point rule inactive or 0 pts' };
    }

    // Role eligibility check when rule specifies eligible roles
    if (rule.eligibleRoles && rule.eligibleRoles.length > 0) {
      const hasEligible = user.roles.some((r: AccountRole) => rule.eligibleRoles.includes(r));
      if (!hasEligible) {
        return { awarded: false, points: 0, pending: false, reason: 'Account role ineligible for rule' };
      }
    }

    // Idempotent duplicate claim prevention
    const claimKey = `${params.userId}:${params.activitySource}:${params.claimKey}`;
    try {
      await RewardEventClaimModel.create({
        claimKey,
        userId: new mongoose.Types.ObjectId(params.userId),
        activitySource: params.activitySource,
        entityId: params.entityId,
        pointsAwarded: 0,
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return { awarded: false, points: 0, pending: false, reason: 'Duplicate reward claim ignored' };
      }
      throw err;
    }

    const basePoints = Math.round(rule.points * (rule.campaignBonusMultiplier || 1));

    // Check daily and monthly point caps for this rule
    const now = new Date();
    const startOfDayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startOfMonthUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [dailyAgg, monthlyAgg] = await Promise.all([
      RewardTransactionModel.aggregate<{ total: number }>([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(params.userId),
            activitySource: params.activitySource,
            status: { $in: ['COMPLETED', 'PENDING_REVIEW'] },
            createdAt: { $gte: startOfDayUtc },
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      RewardTransactionModel.aggregate<{ total: number }>([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(params.userId),
            activitySource: params.activitySource,
            status: { $in: ['COMPLETED', 'PENDING_REVIEW'] },
            createdAt: { $gte: startOfMonthUtc },
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);

    const dailyUsed = dailyAgg[0]?.total ?? 0;
    const monthlyUsed = monthlyAgg[0]?.total ?? 0;

    if (rule.maxDailyPoints > 0 && dailyUsed + basePoints > rule.maxDailyPoints) {
      await RewardEventClaimModel.deleteOne({ claimKey });
      return { awarded: false, points: 0, pending: false, reason: 'Daily rule cap reached' };
    }
    if (rule.maxMonthlyPoints > 0 && monthlyUsed + basePoints > rule.maxMonthlyPoints) {
      await RewardEventClaimModel.deleteOne({ claimKey });
      return { awarded: false, points: 0, pending: false, reason: 'Monthly rule cap reached' };
    }

    // Fraud / velocity risk check
    const risk = await rewardFraudDetectionService.assessActivityRisk({
      userId: params.userId,
      activitySource: params.activitySource,
      entityId: params.entityId,
    });

    const needsHold = rule.requiresManualApproval || risk.requiresReview;
    const creditRes = await rewardWalletService.recordAtomicLedgerCredit({
      userId: params.userId,
      amount: basePoints,
      transactionType: needsHold ? 'PENDING' : 'EARNED',
      activitySource: params.activitySource,
      description: params.description,
      idempotencyKey: `claim:${claimKey}`,
      status: needsHold ? 'PENDING_REVIEW' : 'COMPLETED',
      relatedEntityType: params.entityType,
      relatedEntityId: params.entityId,
      riskScore: risk.riskScore,
      riskReasons: risk.riskReasons,
      expiryDays: rule.pointsExpiryDays,
    });

    await RewardEventClaimModel.updateOne(
      { claimKey },
      { $set: { pointsAwarded: basePoints } },
    );

    if (risk.requiresReview) {
      await rewardFraudDetectionService.createFraudCase({
        userId: params.userId,
        transactionId: creditRes.transaction._id.toString(),
        riskScore: risk.riskScore,
        riskReasons: risk.riskReasons,
      });
      await notificationService.notify({
        recipientId: params.userId,
        actorName: 'VYONEX Rewards',
        type: 'REWARD_POINTS_PENDING',
        title: 'Points Held for Review',
        message: `${basePoints} points (${params.description}) are pending automated review.`,
        entityType: 'REWARD_WALLET',
        entityId: creditRes.wallet._id.toString(),
        idempotencyKey: `tx-pend:${creditRes.transaction._id.toString()}`,
      });
    } else if (!needsHold) {
      await notificationService.notify({
        recipientId: params.userId,
        actorName: 'VYONEX Rewards',
        type: 'REWARD_POINTS_EARNED',
        title: `+${basePoints} Reward Points Earned`,
        message: params.description,
        entityType: 'REWARD_WALLET',
        entityId: creditRes.wallet._id.toString(),
        idempotencyKey: `tx-earn:${creditRes.transaction._id.toString()}`,
      });
    }

    if (params.achievementCondition) {
      await rewardAchievementService.recordConditionProgress({
        userId: params.userId,
        conditionType: params.achievementCondition,
        incrementBy: params.achievementIncrement,
        setAbsoluteValue: params.achievementAbsoluteValue,
      });
    }

    return {
      awarded: true,
      points: basePoints,
      pending: needsHold,
      transaction: toTransactionDTO(creditRes.transaction),
    };
  },
};
