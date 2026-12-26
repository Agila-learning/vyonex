import http from 'http';
import { createApp } from './app';
import { runScheduledHousekeeping } from './common/workers/housekeeping.service';
import { recordWorkerHeartbeat } from './common/workers/workerCoordinator';
import { connectDatabase, disconnectDatabase } from './config/database';
import { getEnv } from './config/env';
import { logger } from './config/logger';
import { initializeSocketServer } from './modules/messaging/socket';
import { roleService } from './modules/roles/role.service';
import { ensureDefaultRewardEcosystem } from './modules/rewards/services/rewardSeeds.service';
import { startRewardWorkerLoop, stopRewardWorkerLoop } from './modules/rewards/workers/rewardWorker';
import { entitlementService } from './modules/subscriptions/entitlement.service';
import { subscriptionService } from './modules/subscriptions/subscription.service';
import { ensureDefaultTranslationConfig } from './modules/videoTranslations/translationConfig.service';
import {
  recoverStaleTranslationJobs,
  startTranslationWorkerLoop,
  stopTranslationWorkerLoop,
} from './modules/videoTranslations/translationQueue.service';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  await connectDatabase();
  await roleService.ensureDefaultRolesAndPermissions();
  await Promise.all([
    subscriptionService.ensureDefaultPlansAndConfig(),
    entitlementService.ensureDefaultEntitlements(),
    ensureDefaultTranslationConfig(),
    ensureDefaultRewardEcosystem(),
  ]);

  let housekeepingTimer: NodeJS.Timeout | null = null;
  let shuttingDown = false;

  if (env.ENABLE_IN_PROCESS_WORKERS) {
    await recoverStaleTranslationJobs();
    startTranslationWorkerLoop();
    startRewardWorkerLoop();
    logger.info('In-process background workers started', { environment: env.NODE_ENV });
  } else {
    logger.info('In-process background workers disabled; expecting dedicated PM2 vyonex-worker', {
      environment: env.NODE_ENV,
    });
  }

  const app = createApp();
  const server = http.createServer(app);
  const io = initializeSocketServer(server);

  server.listen(env.PORT, () => {
    logger.info('VYONEX backend server listening', {
      port: env.PORT,
      apiPrefix: env.API_PREFIX,
      environment: env.NODE_ENV,
      instanceId: env.INSTANCE_ID,
    });

    // In single-instance Render Free hosting, run lease-guarded housekeeping on wake and hourly
    if (env.ENABLE_IN_PROCESS_WORKERS && env.NODE_ENV !== 'test') {
      void recordWorkerHeartbeat({ workerKey: 'translation_worker', status: 'RUNNING' }).catch(
        () => {},
      );
      void runScheduledHousekeeping({ isShuttingDown: () => shuttingDown }).catch((err) => {
        logger.warn('Startup housekeeping sweep encountered warning', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      housekeepingTimer = setInterval(() => {
        void runScheduledHousekeeping({ isShuttingDown: () => shuttingDown });
      }, 60 * 60 * 1000);
      housekeepingTimer.unref?.();
    }
  });

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal, instanceId: env.INSTANCE_ID });

    const forceTimer = setTimeout(() => {
      logger.error('Forced backend shutdown after 10s grace timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref?.();

    if (housekeepingTimer) clearInterval(housekeepingTimer);
    stopTranslationWorkerLoop();
    stopRewardWorkerLoop();
    io.close();

    server.close(async () => {
      await disconnectDatabase();
      logger.info('VYONEX backend shut down cleanly');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  logger.error('Failed to start VYONEX backend', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
