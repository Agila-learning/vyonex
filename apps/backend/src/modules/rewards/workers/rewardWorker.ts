import { acquireDistributedLease } from '../../../common/workers/workerCoordinator';
import { logger } from '../../../config/logger';
import { notificationService } from '../../notifications/notification.service';
import {
  RewardCatalogModel,
  RewardCouponModel,
  RewardRedemptionModel,
} from '../models/rewardCatalogAndCoupons.model';
import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../models/rewardWalletLedger.model';
import { rewardWalletService } from '../services/rewardWallet.service';

let rewardWorkerTimer: NodeJS.Timeout | null = null;

export async function runRewardExpirySweep(): Promise<{
  expiredPointBatches: number;
  expiredReservations: number;
  expiredCoupons: number;
}> {
  const now = new Date();
  let expiredPointBatches = 0;
  let expiredReservations = 0;

  // 1. Expire past-due positive point batches cleanly without altering lifetime achievement points
  const expirableTxs = await RewardTransactionModel.find({
    status: 'COMPLETED',
    amount: { $gt: 0 },
    transactionType: { $in: ['EARNED', 'BONUS', 'APPROVED'] },
    expiresAt: { $lte: now },
  }).limit(100);

  for (const tx of expirableTxs) {
    const locked = await RewardTransactionModel.findOneAndUpdate(
      { _id: tx._id, status: 'COMPLETED' },
      { $set: { status: 'EXPIRED' } },
      { new: true },
    );
    if (!locked) continue;

    const wallet = await RewardWalletModel.findById(tx.walletId);
    if (!wallet || wallet.availablePoints <= 0) {
      expiredPointBatches += 1;
      continue;
    }

    const deductAmount = Math.min(wallet.availablePoints, tx.amount);
    if (deductAmount > 0) {
      await rewardWalletService.recordAtomicDebit({
        userId: tx.userId.toString(),
        pointsToDeduct: deductAmount,
        transactionType: 'EXPIRED',
        activitySource: tx.activitySource,
        description: `Expired reward points from ${tx.createdAt.toISOString().slice(0, 10)}`,
        idempotencyKey: `expiry:${tx._id.toString()}`,
        relatedEntityType: 'REWARD_WALLET',
        relatedEntityId: wallet._id.toString(),
        counterField: 'expiredPoints',
        reduceLifetime: false,
      });

      await notificationService.notify({
        recipientId: tx.userId.toString(),
        actorName: 'VYONEX Rewards',
        type: 'REWARD_POINTS_EXPIRING',
        title: 'Reward Points Expired',
        message: `${deductAmount} unused reward points reached expiry and were deducted from your redeemable balance.`,
        entityType: 'REWARD_WALLET',
        entityId: wallet._id.toString(),
        idempotencyKey: `exp-notif:${tx._id.toString()}`,
      });
    }
    expiredPointBatches += 1;
  }

  // 2. Expire abandoned RESERVED redemptions -> restore stock & refund points
  const staleRes = await RewardRedemptionModel.find({
    status: 'RESERVED',
    reservationExpiresAt: { $lte: now },
  }).limit(50);

  for (const rdm of staleRes) {
    const updated = await RewardRedemptionModel.findOneAndUpdate(
      { _id: rdm._id, status: 'RESERVED' },
      { $set: { status: 'EXPIRED' } },
      { new: true },
    );
    if (!updated) continue;

    await RewardCatalogModel.updateOne(
      { _id: rdm.rewardId },
      { $inc: { remainingQuantity: 1 }, $set: { status: 'ACTIVE' } },
    );

    await rewardWalletService.recordAtomicLedgerCredit({
      userId: rdm.userId.toString(),
      amount: rdm.pointsSpent,
      transactionType: 'REFUND',
      activitySource: 'STORE_REDEMPTION',
      description: `Points refunded after expired reservation: ${rdm.rewardName}`,
      idempotencyKey: `rdm-exp-refund:${rdm._id.toString()}`,
      relatedEntityType: 'REWARD_REDEMPTION',
      relatedEntityId: rdm._id.toString(),
      affectsLifetime: false,
    });
    expiredReservations += 1;
  }

  // 3. Mark expired coupons and catalog windows
  const couponRes = await RewardCouponModel.updateMany(
    { isActive: true, expiryDate: { $lte: now } },
    { $set: { isActive: false } },
  );
  await RewardCatalogModel.updateMany(
    { status: 'ACTIVE', endDate: { $lte: now } },
    { $set: { status: 'EXPIRED' } },
  );

  return {
    expiredPointBatches,
    expiredReservations,
    expiredCoupons: couponRes.modifiedCount ?? 0,
  };
}

export function startRewardWorkerLoop(): void {
  if (rewardWorkerTimer) return;
  rewardWorkerTimer = setInterval(() => {
    void (async () => {
      const lease = await acquireDistributedLease('reward_expiry_sweep', 10 * 60_000);
      if (!lease) return;
      await runRewardExpirySweep();
    })().catch((err) => {
      logger.error('Reward expiry worker failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 60_000);
  rewardWorkerTimer.unref();
}

export function stopRewardWorkerLoop(): void {
  if (rewardWorkerTimer) {
    clearInterval(rewardWorkerTimer);
    rewardWorkerTimer = null;
  }
}
