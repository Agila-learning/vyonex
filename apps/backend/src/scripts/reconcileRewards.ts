import { connectDatabase, disconnectDatabase } from '../config/database';
import { logger } from '../config/logger';
import { rewardReconciliationService } from '../modules/rewards/services/rewardReconciliation.service';

async function main(): Promise<void> {
  await connectDatabase();
  const report = await rewardReconciliationService.reconcileAllWallets(2000);
  logger.info('Rewards financial reconciliation complete', {
    walletsChecked: report.walletsChecked,
    discrepanciesFound: report.discrepanciesFound,
    reconciledCleanly: report.reconciledCleanly,
  });

  if (!report.reconciledCleanly) {
    logger.error('Discrepancies detected between rewardWallets and rewardTransactions ledger', {
      sample: report.discrepancies.slice(0, 10),
    });
    await disconnectDatabase();
    process.exit(1);
  }

  await disconnectDatabase();
}

main().catch((err) => {
  logger.error('Reward reconciliation failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
