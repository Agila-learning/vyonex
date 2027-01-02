import { logger } from '../../config/logger';
import { leadService } from '../../modules/leads/services/lead.service';
import { runRewardExpirySweep } from '../../modules/rewards/workers/rewardWorker';
import { runSubscriptionLifecycleSweep } from '../../modules/subscriptions/subscription.service';
import { privacyService } from '../../modules/users/privacy.service';
import { storyService } from '../../modules/stories/story.service';
import { videoProcessingService } from '../../modules/videos/videoProcessing.service';
import {
  acquireDistributedLease,
  recordWorkerHeartbeat,
  runMediaCleanupSweep,
} from './workerCoordinator';

export interface HousekeepingSummary {
  rewardSweepRan: boolean;
  mediaSweepRan: boolean;
  leadReminderSweepRan: boolean;
  subscriptionSweepRan: boolean;
  rewardResult?: {
    expiredPointBatches: number;
    expiredReservations: number;
    expiredCoupons: number;
  };
  mediaResult?: {
    staleDraftsArchived: number;
    tempDirsCleaned: number;
    clipsProcessed: number;
    clipsFailed: number;
    anonymizedUsers: number;
  };
  leadRemindersSent?: number;
  subscriptionResult?: {
    trialsWarned: number;
    trialsExpired: number;
    cancelPendingFinalized: number;
    gracePeriodsExpired: number;
  };
}

/**
 * Runs all scheduled platform maintenance sweeps guarded by atomic MongoDB leases
 * so overlapping Render Free wakes, rolling deploys, or dedicated workers never duplicate work.
 */
export async function runScheduledHousekeeping(options?: {
  isShuttingDown?: () => boolean;
}): Promise<HousekeepingSummary> {
  const summary: HousekeepingSummary = {
    rewardSweepRan: false,
    mediaSweepRan: false,
    leadReminderSweepRan: false,
    subscriptionSweepRan: false,
  };

  if (options?.isShuttingDown?.()) return summary;

  const rewardLease = await acquireDistributedLease('reward_expiry_sweep', 10 * 60_000);
  if (rewardLease) {
    summary.rewardSweepRan = true;
    try {
      const res = await runRewardExpirySweep();
      summary.rewardResult = res;
      await recordWorkerHeartbeat({
        workerKey: 'reward_expiry_worker',
        status: 'RUNNING',
        incrementProcessed:
          res.expiredPointBatches + res.expiredReservations + res.expiredCoupons,
        metadata: res,
      });
    } catch (err) {
      logger.error('Reward expiry sweep error', {
        error: err instanceof Error ? err.message : String(err),
      });
      await recordWorkerHeartbeat({
        workerKey: 'reward_expiry_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (options?.isShuttingDown?.()) return summary;

  const mediaLease = await acquireDistributedLease('media_cleanup_sweep', 15 * 60_000);
  if (mediaLease) {
    summary.mediaSweepRan = true;
    try {
      const [cleanup, clipRecovery, anonymizedUsers, storySweep] = await Promise.all([
        runMediaCleanupSweep(),
        videoProcessingService.recoverStaleAndPendingClips(10),
        privacyService.processDueAccountDeletions(50),
        storyService.runStoryExpirySweep(100),
      ]);
      summary.mediaResult = {
        staleDraftsArchived: cleanup.staleDraftsArchived,
        tempDirsCleaned: cleanup.tempDirsCleaned,
        clipsProcessed: clipRecovery.processed,
        clipsFailed: clipRecovery.failed,
        anonymizedUsers,
      };
      await recordWorkerHeartbeat({
        workerKey: 'media_cleanup_worker',
        status: 'RUNNING',
        incrementProcessed:
          cleanup.staleDraftsArchived +
          cleanup.tempDirsCleaned +
          clipRecovery.processed +
          anonymizedUsers +
          storySweep.expiredCount,
        incrementFailed: clipRecovery.failed,
        metadata: { ...cleanup, ...clipRecovery, anonymizedUsers, ...storySweep },
      });
    } catch (err) {
      logger.error('Media cleanup & recovery sweep error', {
        error: err instanceof Error ? err.message : String(err),
      });
      await recordWorkerHeartbeat({
        workerKey: 'media_cleanup_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (options?.isShuttingDown?.()) return summary;

  const leadReminderLease = await acquireDistributedLease('lead_followup_reminder_sweep', 10 * 60_000);
  if (leadReminderLease) {
    summary.leadReminderSweepRan = true;
    try {
      const sentCount = await leadService.dispatchDueFollowUpReminders();
      summary.leadRemindersSent = sentCount;
      await recordWorkerHeartbeat({
        workerKey: 'lead_followup_worker',
        status: 'RUNNING',
        incrementProcessed: sentCount,
        metadata: { sentCount },
      });
    } catch (err) {
      logger.error('Lead follow-up reminder sweep error', {
        error: err instanceof Error ? err.message : String(err),
      });
      await recordWorkerHeartbeat({
        workerKey: 'lead_followup_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (options?.isShuttingDown?.()) return summary;

  const subLifecycleLease = await acquireDistributedLease('subscription_lifecycle_sweep', 10 * 60_000);
  if (subLifecycleLease) {
    summary.subscriptionSweepRan = true;
    try {
      const subRes = await runSubscriptionLifecycleSweep();
      summary.subscriptionResult = subRes;
      await recordWorkerHeartbeat({
        workerKey: 'subscription_lifecycle_worker',
        status: 'RUNNING',
        incrementProcessed:
          subRes.trialsWarned +
          subRes.trialsExpired +
          subRes.cancelPendingFinalized +
          subRes.gracePeriodsExpired,
        metadata: subRes,
      });
    } catch (err) {
      logger.error('Subscription lifecycle sweep error', {
        error: err instanceof Error ? err.message : String(err),
      });
      await recordWorkerHeartbeat({
        workerKey: 'subscription_lifecycle_worker',
        status: 'DEGRADED',
        incrementFailed: 1,
        lastErrorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return summary;
}
