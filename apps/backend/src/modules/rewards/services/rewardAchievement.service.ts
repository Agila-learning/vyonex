import { RewardAchievement, UserRewardAchievement } from '@vyonex/shared-types';
import { notificationService } from '../../notifications/notification.service';
import {
  RewardAchievementDocument,
  RewardAchievementModel,
  UserRewardAchievementDocument,
  UserRewardAchievementModel,
} from '../models/rewardAchievementsReferralsFraud.model';
import { ensureDefaultRewardEcosystem } from './rewardSeeds.service';
import { rewardWalletService } from './rewardWallet.service';

export function toAchievementDTO(doc: RewardAchievementDocument): RewardAchievement {
  return {
    id: doc._id.toString(),
    code: doc.code,
    name: doc.name,
    description: doc.description,
    icon: doc.icon,
    category: doc.category,
    rarity: doc.rarity,
    conditionType: doc.conditionType,
    targetValue: doc.targetValue,
    bonusPoints: doc.bonusPoints,
    isRecurring: doc.isRecurring,
    isVisible: doc.isVisible,
  };
}

export const rewardAchievementService = {
  async listAllAchievements(): Promise<RewardAchievement[]> {
    await ensureDefaultRewardEcosystem();
    const docs = await RewardAchievementModel.find({ isVisible: true }).sort({
      category: 1,
      targetValue: 1,
    });
    return docs.map(toAchievementDTO);
  },

  async getUserAchievements(userId: string): Promise<UserRewardAchievement[]> {
    await ensureDefaultRewardEcosystem();
    const [allAch, userProg] = await Promise.all([
      RewardAchievementModel.find({ isVisible: true }).sort({ category: 1, targetValue: 1 }),
      UserRewardAchievementModel.find({ userId }),
    ]);

    const progMap = new Map<string, UserRewardAchievementDocument>(
      userProg.map((p) => [p.achievementId.toString(), p]),
    );

    return allAch.map((ach) => {
      const p = progMap.get(ach._id.toString());
      return {
        id: p?._id.toString() ?? `${userId}:${ach._id.toString()}`,
        userId,
        achievementId: ach._id.toString(),
        achievement: toAchievementDTO(ach),
        progressValue: p?.progressValue ?? 0,
        unlocked: Boolean(p?.unlocked),
        unlockedAt: p?.unlockedAt?.toISOString(),
      };
    });
  },

  async recordConditionProgress(params: {
    userId: string;
    conditionType: string;
    incrementBy?: number;
    setAbsoluteValue?: number;
  }): Promise<void> {
    await ensureDefaultRewardEcosystem();
    const matching = await RewardAchievementModel.find({
      conditionType: params.conditionType,
      isVisible: true,
    });
    if (matching.length === 0) return;

    for (const ach of matching) {
      const doc = await UserRewardAchievementModel.findOneAndUpdate(
        { userId: params.userId, achievementId: ach._id },
        {
          $setOnInsert: {
            userId: params.userId,
            achievementId: ach._id,
            achievementCode: ach.code,
            unlocked: false,
            progressValue: 0,
          },
        },
        { upsert: true, new: true },
      );

      if (doc.unlocked && !ach.isRecurring) continue;

      const nextValue =
        params.setAbsoluteValue !== undefined
          ? Math.max(doc.progressValue, params.setAbsoluteValue)
          : doc.progressValue + (params.incrementBy ?? 1);

      doc.progressValue = nextValue;

      if (!doc.unlocked && nextValue >= ach.targetValue) {
        // Atomic guard ensures one-time achievement bonus can only be credited once
        const lockedUnlock = await UserRewardAchievementModel.findOneAndUpdate(
          { _id: doc._id, unlocked: false },
          { $set: { unlocked: true, unlockedAt: new Date(), progressValue: nextValue } },
          { new: true },
        );

        if (lockedUnlock) {
          if (ach.bonusPoints > 0) {
            await rewardWalletService.recordAtomicLedgerCredit({
              userId: params.userId,
              amount: ach.bonusPoints,
              transactionType: 'BONUS',
              activitySource: 'ACHIEVEMENT_BONUS',
              description: `Achievement unlocked: ${ach.name}`,
              idempotencyKey: `ach-bonus:${params.userId}:${ach.code}`,
              relatedEntityType: 'REWARD_ACHIEVEMENT',
              relatedEntityId: ach._id.toString(),
            });
          }

          await notificationService.notify({
            recipientId: params.userId,
            actorName: 'VYONEX Achievements',
            type: 'ACHIEVEMENT_UNLOCKED',
            title: `Achievement Unlocked: ${ach.name}`,
            message: `${ach.description}${ach.bonusPoints > 0 ? ` (+${ach.bonusPoints} bonus pts)` : ''}`,
            entityType: 'REWARD_ACHIEVEMENT',
            entityId: ach._id.toString(),
            idempotencyKey: `ach-notif:${params.userId}:${ach.code}`,
          });
        }
      } else {
        await doc.save();
      }
    }
  },
};
