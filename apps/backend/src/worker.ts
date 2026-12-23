import {
  acquireDistributedLease,
  recordWorkerHeartbeat,
  runMediaCleanupSweep,
} from './common/workers/workerCoordinator';
import { connectDatabase, disconnectDatabase } from './config/database';
import { getEnv } from './config/env';
import { logger } from './config/logger';
import { roleService } from './modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from './modules/rewards/services/rewardSeeds.service';
import { runRewardExpirySweep } from './modules/rewards/workers/rewardWorker';
import { entitlementService } from './modules/subscriptions/entitlement.service';
import { subscriptionService } from './modules/subscriptions/subscription.service';
import { ensureDefaultTranslationConfig } from './modules/videoTranslations/translationConfig.service';
import {
  recoverStaleTranslationJobs,
  startTranslationWorkerLoop,
  stopTranslationWorkerLoop,
} from './modules/videoTranslations/translationQueue.service';

let housekeepingTimer: NodeJS.Timeout | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;
let shuttingDown = false;

async function runScheduledHousekeeping(): Promise<void> {
  if (shuttingDown) return;

  // Distributed lease guarantees only one worker instance runs scheduled sweeps simultaneously
  const rewardLease = await acquireDistributedLease('reward_expiry_sweep', 10 * 60_000);
  if (rewardLease) {
    try {
      const res = await runRewardExpirySweep();
      await recordWorkerHeartbeat({
        workerKey: 'reward_expiry_worker',
        status: 'RUNNING',
        incrementProcessed:
          res.expiredPointBatches + res.expiredReservations + res.expiredCoupons,
        metadata: res,
      });
    } catch (err) {
      await recordWorkerHeartbeat({
        workerKey: 'reward_expiry_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const mediaLease = await acquireDistributedLease('media_cleanup_sweep', 15 * 60_000);
  if (mediaLease) {
    try {
      const cleanup = await runMediaCleanupSweep();
      await recordWorkerHeartbeat({
        workerKey: 'media_cleanup_worker',
        status: 'RUNNING',
        incrementProcessed: cleanup.staleDraftsArchived + cleanup.tempDirsCleaned,
        metadata: cleanup,
      });
    } catch (err) {
      await recordWorkerHeartbeat({
        workerKey: 'media_cleanup_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

async function startWorkerRuntime(): Promise<void> {
  const env = getEnv();
  await connectDatabase();
  await roleService.ensureDefaultRolesAndPermissions();
  await Promise.all([
    subscriptionService.ensureDefaultPlansAndConfig(),
    entitlementService.ensureDefaultEntitlements(),
    ensureDefaultTranslationConfig(),
    ensureDefaultRewardEcosystem(),
  ]);

  await recoverStaleTranslationJobs();
  startTranslationWorkerLoop();
  await recordWorkerHeartbeat({ workerKey: 'translation_worker', status: 'RUNNING' });

  await runScheduledHousekeeping();
  housekeepingTimer = setInterval(() => {
    void runScheduledHousekeeping();
  }, 60 * 60 * 1000);
  housekeepingTimer.unref?.();

  heartbeatTimer = setInterval(() => {
    void recordWorkerHeartbeat({ workerKey: 'translation_worker', status: 'RUNNING' });
  }, env.WORKER_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  logger.info('VYONEX standalone worker process started', {
    instanceId: env.INSTANCE_ID,
    environment: env.NODE_ENV,
    concurrency: env.TRANSLATION_WORKER_CONCURRENCY,
  });

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful worker shutdown initiated', { signal, instanceId: env.INSTANCE_ID });

    if (housekeepingTimer) clearInterval(housekeepingTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    stopTranslationWorkerLoop();

    await recordWorkerHeartbeat({ workerKey: 'translation_worker', status: 'STOPPED' }).catch(() => {});
    await disconnectDatabase();
    logger.info('VYONEX worker shut down cleanly');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startWorkerRuntime().catch((error) => {
  logger.error('Failed to start VYONEX worker runtime', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
