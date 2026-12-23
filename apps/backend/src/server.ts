import http from 'http';
import { createApp } from './app';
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
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal, instanceId: env.INSTANCE_ID });

    const forceTimer = setTimeout(() => {
      logger.error('Forced backend shutdown after 10s grace timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref?.();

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
