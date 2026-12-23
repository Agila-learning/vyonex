import mongoose from 'mongoose';
import {
  RewardActivitySource,
  RewardLevelConfig,
  RewardLevelKey,
  RewardTransaction,
  RewardTransactionStatus,
  RewardTransactionType,
  RewardWallet,
} from '@vyonex/shared-types';
import { BadRequestError } from '../../../common/errors/AppError';
import { notificationService } from '../../notifications/notification.service';
import { ProfileModel } from '../../profiles/profile.model';
import {
  RewardLevelDocument,
  RewardLevelModel,
  RewardPlatformConfigModel,
} from '../models/rewardConfigModels.model';
import {
  RewardTransactionDocument,
  RewardTransactionModel,
  RewardWalletDocument,
  RewardWalletModel,
} from '../models/rewardWalletLedger.model';
import { ensureDefaultRewardEcosystem } from './rewardSeeds.service';

export function toLevelDTO(doc: RewardLevelDocument): RewardLevelConfig {
  return {
    id: doc._id.toString(),
    key: doc.key,
    name: doc.name,
    minLifetimePoints: doc.minLifetimePoints,
    maxLifetimePoints: doc.maxLifetimePoints ?? undefined,
    metallicHex: doc.metallicHex,
    accentHex: doc.accentHex,
    benefits: doc.benefits ?? [],
    eligibilityNotes: doc.eligibilityNotes,
    isActive: doc.isActive,
    sortOrder: doc.sortOrder,
  };
}

export function toTransactionDTO(doc: RewardTransactionDocument): RewardTransaction {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    amount: doc.amount,
    transactionType: doc.transactionType,
    activitySource: doc.activitySource,
    relatedEntityType: doc.relatedEntityType,
    relatedEntityId: doc.relatedEntityId,
    description: doc.description,
    status: doc.status,
    idempotencyKey: doc.idempotencyKey,
    riskScore: doc.riskScore,
    riskReasons: doc.riskReasons,
    expiresAt: doc.expiresAt?.toISOString(),
    reversedTransactionId: doc.reversedTransactionId?.toString(),
    createdByAdminId: doc.createdByAdminId?.toString(),
    auditReason: doc.auditReason,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function computeLevelProgress(
  lifetimePoints: number,
  levels: RewardLevelConfig[],
): {
  computedLevel: RewardLevelKey;
  nextLevel?: RewardLevelKey;
  pointsToNextLevel: number;
  progressPercent: number;
} {
  const sorted = [...levels]
    .filter((l) => l.isActive)
    .sort((a, b) => a.minLifetimePoints - b.minLifetimePoints);

  if (sorted.length === 0) {
    return { computedLevel: 'BRONZE', pointsToNextLevel: 0, progressPercent: 100 };
  }

  let current = sorted[0];
  let next: RewardLevelConfig | undefined;

  for (let i = 0; i < sorted.length; i++) {
    if (lifetimePoints >= sorted[i].minLifetimePoints) {
      current = sorted[i];
      next = sorted[i + 1];
    }
  }

  if (!next) {
    return {
      computedLevel: current.key,
      nextLevel: undefined,
      pointsToNextLevel: 0,
      progressPercent: 100,
    };
  }

  const span = Math.max(1, next.minLifetimePoints - current.minLifetimePoints);
  const gained = Math.max(0, lifetimePoints - current.minLifetimePoints);
  const progressPercent = Math.min(100, Math.round((gained / span) * 100));
  const pointsToNextLevel = Math.max(0, next.minLifetimePoints - lifetimePoints);

  return {
    computedLevel: current.key,
    nextLevel: next.key,
    pointsToNextLevel,
    progressPercent,
  };
}

export function toWalletDTO(
  doc: RewardWalletDocument,
  levels: RewardLevelConfig[],
): RewardWallet {
  const sorted = [...levels]
    .filter((l) => l.isActive)
    .sort((a, b) => a.minLifetimePoints - b.minLifetimePoints);
  const currentIdx = sorted.findIndex((l) => l.key === doc.currentLevel);
  const nextLvl = currentIdx >= 0 ? sorted[currentIdx + 1] : undefined;
  const curLvlObj = currentIdx >= 0 ? sorted[currentIdx] : sorted[0];

  let pointsToNextLevel = 0;
  let progressPercent = 100;
  if (nextLvl && curLvlObj) {
    const span = Math.max(1, nextLvl.minLifetimePoints - curLvlObj.minLifetimePoints);
    const gained = Math.max(0, doc.lifetimeEarnedPoints - curLvlObj.minLifetimePoints);
    progressPercent = Math.min(100, Math.round((gained / span) * 100));
    pointsToNextLevel = Math.max(0, nextLvl.minLifetimePoints - doc.lifetimeEarnedPoints);
  }

  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    lifetimeEarnedPoints: doc.lifetimeEarnedPoints,
    availablePoints: doc.availablePoints,
    pendingPoints: doc.pendingPoints,
    redeemedPoints: doc.redeemedPoints,
    expiredPoints: doc.expiredPoints,
    reversedPoints: doc.reversedPoints,
    currentLevel: doc.currentLevel,
    nextLevel: nextLvl?.key,
    pointsToNextLevel,
    progressPercent,
    achievementsVisibleOnProfile: doc.achievementsVisibleOnProfile,
    rewardSuspended: doc.rewardSuspended,
    suspensionReason: doc.suspensionReason,
    levelHistory: (doc.levelHistory ?? []).map((h) => ({
      fromLevel: h.fromLevel,
      toLevel: h.toLevel,
      achievedAt: h.achievedAt.toISOString(),
      reason: h.reason,
    })),
    updatedAt: doc.updatedAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export const rewardWalletService = {
  async listLevels(): Promise<RewardLevelConfig[]> {
    await ensureDefaultRewardEcosystem();
    const docs = await RewardLevelModel.find().sort({ sortOrder: 1 });
    return docs.map(toLevelDTO);
  },

  async getOrCreateWalletDoc(userId: string): Promise<RewardWalletDocument> {
    const wallet = await RewardWalletModel.findOneAndUpdate(
      { userId },
      {
        $setOnInsert: {
          userId,
          currentLevel: 'BRONZE',
          levelHistory: [
            {
              toLevel: 'BRONZE',
              achievedAt: new Date(),
              reason: 'Account joined VYONEX Rewards',
            },
          ],
        },
      },
      { upsert: true, new: true },
    );
    return wallet;
  },

  async getWallet(userId: string): Promise<RewardWallet> {
    const [wallet, levels] = await Promise.all([
      this.getOrCreateWalletDoc(userId),
      this.listLevels(),
    ]);
    return toWalletDTO(wallet, levels);
  },

  async syncWalletLevel(
    walletDoc: RewardWalletDocument,
    reason: string,
    allowDowngrade = false,
  ): Promise<{ wallet: RewardWalletDocument; upgradedTo?: RewardLevelKey }> {
    const levels = await this.listLevels();
    const { computedLevel } = computeLevelProgress(walletDoc.lifetimeEarnedPoints, levels);

    const rankMap = new Map(levels.map((l) => [l.key, l.sortOrder]));
    const curRank = rankMap.get(walletDoc.currentLevel) ?? 1;
    const newRank = rankMap.get(computedLevel) ?? 1;

    if (newRank > curRank || (allowDowngrade && newRank < curRank)) {
      const prevLevel = walletDoc.currentLevel;
      walletDoc.currentLevel = computedLevel;
      walletDoc.levelHistory.push({
        fromLevel: prevLevel,
        toLevel: computedLevel,
        achievedAt: new Date(),
        reason,
      });
      await walletDoc.save();

      await ProfileModel.updateOne({ userId: walletDoc.userId }, { $set: {} }).catch(() => {});

      if (newRank > curRank) {
        await notificationService.notify({
          recipientId: walletDoc.userId.toString(),
          actorName: 'VYONEX Rewards',
          type: 'REWARD_LEVEL_UPGRADED',
          title: `Congratulations! ${computedLevel} Level Unlocked`,
          message: `Your lifetime qualifying points reached ${walletDoc.lifetimeEarnedPoints} pts — you are now ${computedLevel}!`,
          entityType: 'REWARD_WALLET',
          entityId: walletDoc._id.toString(),
          idempotencyKey: `lvl-up:${walletDoc.userId.toString()}:${computedLevel}:${walletDoc.levelHistory.length}`,
        });
        return { wallet: walletDoc, upgradedTo: computedLevel };
      }
    }

    return { wallet: walletDoc };
  },

  async recordAtomicLedgerCredit(params: {
    userId: string;
    amount: number;
    transactionType: RewardTransactionType;
    activitySource: RewardActivitySource;
    description: string;
    idempotencyKey: string;
    status?: RewardTransactionStatus;
    relatedEntityType?: string;
    relatedEntityId?: string;
    riskScore?: number;
    riskReasons?: string[];
    expiryDays?: number;
    createdByAdminId?: string;
    auditReason?: string;
    affectsLifetime?: boolean;
  }): Promise<{ wallet: RewardWalletDocument; transaction: RewardTransactionDocument; isDuplicate: boolean }> {
    const existing = await RewardTransactionModel.findOne({ idempotencyKey: params.idempotencyKey });
    const wallet = await this.getOrCreateWalletDoc(params.userId);
    if (existing) {
      return { wallet, transaction: existing, isDuplicate: true };
    }

    const cfg = await RewardPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean();
    const expiryDays = params.expiryDays ?? cfg?.defaultPointsExpiryDays ?? 365;
    const txStatus: RewardTransactionStatus = params.status ?? 'COMPLETED';
    const isPending = txStatus === 'PENDING_REVIEW';

    const incFields: Record<string, number> = {};
    if (params.amount > 0) {
      if (isPending) {
        incFields.pendingPoints = params.amount;
      } else {
        incFields.availablePoints = params.amount;
        if (params.affectsLifetime !== false) {
          incFields.lifetimeEarnedPoints = params.amount;
        }
      }
    }

    let txDoc: RewardTransactionDocument;
    try {
      txDoc = await RewardTransactionModel.create({
        userId: new mongoose.Types.ObjectId(params.userId),
        walletId: wallet._id,
        amount: params.amount,
        transactionType: params.transactionType,
        activitySource: params.activitySource,
        relatedEntityType: params.relatedEntityType,
        relatedEntityId: params.relatedEntityId,
        description: params.description,
        status: txStatus,
        idempotencyKey: params.idempotencyKey,
        riskScore: params.riskScore ?? 0,
        riskReasons: params.riskReasons ?? [],
        expiresAt:
          params.amount > 0 && expiryDays > 0
            ? new Date(Date.now() + expiryDays * 86_400_000)
            : undefined,
        createdByAdminId: params.createdByAdminId
          ? new mongoose.Types.ObjectId(params.createdByAdminId)
          : undefined,
        auditReason: params.auditReason,
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        const dup = await RewardTransactionModel.findOne({ idempotencyKey: params.idempotencyKey });
        if (dup) return { wallet, transaction: dup, isDuplicate: true };
      }
      throw err;
    }

    let updatedWallet = wallet;
    if (Object.keys(incFields).length > 0) {
      updatedWallet = (await RewardWalletModel.findOneAndUpdate(
        { _id: wallet._id },
        { $inc: incFields },
        { new: true },
      ))!;
    }

    const { wallet: syncedWallet } = await this.syncWalletLevel(
      updatedWallet,
      params.description,
    );
    return { wallet: syncedWallet, transaction: txDoc, isDuplicate: false };
  },

  async recordAtomicDebit(params: {
    userId: string;
    pointsToDeduct: number;
    transactionType: 'REDEEMED' | 'EXPIRED' | 'REVERSED' | 'ADMIN_ADJUSTMENT';
    activitySource: RewardActivitySource;
    description: string;
    idempotencyKey: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
    createdByAdminId?: string;
    auditReason?: string;
    counterField: 'redeemedPoints' | 'expiredPoints' | 'reversedPoints';
    reduceLifetime?: boolean;
  }): Promise<{ wallet: RewardWalletDocument; transaction: RewardTransactionDocument }> {
    const absPts = Math.abs(params.pointsToDeduct);
    if (absPts <= 0) {
      throw new BadRequestError('Debit points must be positive', 'INVALID_POINT_AMOUNT');
    }

    // Atomic conditional debit prevents race-condition double spend
    const debitedWallet = await RewardWalletModel.findOneAndUpdate(
      { userId: params.userId, availablePoints: { $gte: absPts } },
      {
        $inc: {
          availablePoints: -absPts,
          [params.counterField]: absPts,
          ...(params.reduceLifetime ? { lifetimeEarnedPoints: -absPts } : {}),
        },
      },
      { new: true },
    );

    if (!debitedWallet) {
      throw new BadRequestError('Insufficient available reward points', 'INSUFFICIENT_REWARD_POINTS');
    }

    // Clamp lifetimeEarnedPoints >= 0 defensively if reduced
    if (debitedWallet.lifetimeEarnedPoints < 0) {
      debitedWallet.lifetimeEarnedPoints = 0;
      await debitedWallet.save();
    }

    const tx = await RewardTransactionModel.create({
      userId: new mongoose.Types.ObjectId(params.userId),
      walletId: debitedWallet._id,
      amount: -absPts,
      transactionType: params.transactionType,
      activitySource: params.activitySource,
      relatedEntityType: params.relatedEntityType,
      relatedEntityId: params.relatedEntityId,
      description: params.description,
      status: 'COMPLETED',
      idempotencyKey: params.idempotencyKey,
      createdByAdminId: params.createdByAdminId
        ? new mongoose.Types.ObjectId(params.createdByAdminId)
        : undefined,
      auditReason: params.auditReason,
    });

    if (params.reduceLifetime) {
      await this.syncWalletLevel(debitedWallet, params.auditReason || params.description, true);
    }

    return { wallet: debitedWallet, transaction: tx };
  },
};
