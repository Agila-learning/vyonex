import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../models/rewardWalletLedger.model';

export interface WalletReconciliationDiscrepancy {
  userId: string;
  walletId: string;
  field:
    | 'availablePoints'
    | 'pendingPoints'
    | 'redeemedPoints'
    | 'expiredPoints'
    | 'reversedPoints'
    | 'lifetimeEarnedPoints';
  walletValue: number;
  ledgerComputedValue: number;
  delta: number;
}

export interface RewardReconciliationReport {
  checkedAt: string;
  walletsChecked: number;
  discrepanciesFound: number;
  reconciledCleanly: boolean;
  discrepancies: WalletReconciliationDiscrepancy[];
}

export const rewardReconciliationService = {
  async reconcileAllWallets(limit = 500): Promise<RewardReconciliationReport> {
    const wallets = await RewardWalletModel.find().limit(limit).lean();
    const discrepancies: WalletReconciliationDiscrepancy[] = [];

    for (const w of wallets) {
      const txs = await RewardTransactionModel.find({ walletId: w._id }).lean();

      let computedAvailable = 0;
      let computedPending = 0;
      let computedRedeemed = 0;
      let computedExpired = 0;
      let computedReversed = 0;
      let computedLifetime = 0;

      for (const tx of txs) {
        if (tx.status === 'PENDING_REVIEW') {
          if (tx.amount > 0) computedPending += tx.amount;
          continue;
        }

        if (tx.status === 'REVERSED') {
          // Fraud holds marked REVERSED while still PENDING_REVIEW never entered availablePoints/lifetime,
          // while reversed COMPLETED awards also have a corresponding negative REVERSED ledger row.
          if (tx.transactionType === 'PENDING' && tx.amount > 0) {
            computedReversed += tx.amount;
            continue;
          }
          // COMPLETED tx later marked REVERSED had its positive amount credited originally and a negative REVERSED tx recorded:
          computedAvailable += tx.amount;
          if (['EARNED', 'BONUS', 'APPROVED'].includes(tx.transactionType) && tx.amount > 0) {
            computedLifetime += tx.amount;
          }
          continue;
        }

        if (tx.status === 'EXPIRED') {
          // Original positive batch that reached expiry (compensated by negative EXPIRED debit row)
          computedAvailable += tx.amount;
          if (['EARNED', 'BONUS', 'APPROVED'].includes(tx.transactionType) && tx.amount > 0) {
            computedLifetime += tx.amount;
          }
          continue;
        }

        if (tx.status === 'COMPLETED') {
          computedAvailable += tx.amount;
          if (tx.transactionType === 'REDEEMED' && tx.amount < 0) {
            computedRedeemed += Math.abs(tx.amount);
          } else if (tx.transactionType === 'REFUND' && tx.amount > 0) {
            computedRedeemed = Math.max(0, computedRedeemed - tx.amount);
          } else if (tx.transactionType === 'EXPIRED' && tx.amount < 0) {
            computedExpired += Math.abs(tx.amount);
          } else if (tx.transactionType === 'REVERSED' && tx.amount < 0) {
            computedReversed += Math.abs(tx.amount);
            computedLifetime = Math.max(0, computedLifetime - Math.abs(tx.amount));
          } else if (tx.amount > 0) {
            computedLifetime += tx.amount;
          }
        }
      }

      const checks: Array<[WalletReconciliationDiscrepancy['field'], number, number]> = [
        ['availablePoints', w.availablePoints, computedAvailable],
        ['pendingPoints', w.pendingPoints, computedPending],
        ['redeemedPoints', w.redeemedPoints, computedRedeemed],
        ['expiredPoints', w.expiredPoints, computedExpired],
        ['reversedPoints', w.reversedPoints, computedReversed],
        ['lifetimeEarnedPoints', w.lifetimeEarnedPoints, computedLifetime],
      ];

      for (const [field, walletVal, ledgerVal] of checks) {
        if (walletVal !== ledgerVal) {
          discrepancies.push({
            userId: w.userId.toString(),
            walletId: w._id.toString(),
            field,
            walletValue: walletVal,
            ledgerComputedValue: ledgerVal,
            delta: walletVal - ledgerVal,
          });
        }
      }
    }

    return {
      checkedAt: new Date().toISOString(),
      walletsChecked: wallets.length,
      discrepanciesFound: discrepancies.length,
      reconciledCleanly: discrepancies.length === 0,
      discrepancies,
    };
  },
};
