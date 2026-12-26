import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';

async function verifyIndexes(): Promise<void> {
  const env = getEnv();
  if ((env.NODE_ENV === 'staging' || env.NODE_ENV === 'production') && env.MONGODB_URI.includes('vyonex_test')) {
    throw new Error(`Refusing index verification against vyonex_test in NODE_ENV=${env.NODE_ENV}`);
  }

  await connectDatabase();

  // Register EVERY Phase 1-7 Mongoose model so syncIndexes runs across all collections
  await Promise.all([
    import('../common/email/emailDispatchLog.model'),
    import('../common/workers/workerCoordinator'),
    import('../modules/admin/adminAuditLog.model'),
    import('../modules/analytics/videoAnalytics.model'),
    import('../modules/analytics/videoViewSession.model'),
    import('../modules/auth/refreshToken.model'),
    import('../modules/interactions/comment.model'),
    import('../modules/interactions/follow.model'),
    import('../modules/interactions/like.model'),
    import('../modules/interactions/savedVideo.model'),
    import('../modules/interactions/userBlock.model'),
    import('../modules/leads/models/businessLead.model'),
    import('../modules/leads/models/businessTeamMember.model'),
    import('../modules/leads/models/leadActivity.model'),
    import('../modules/leads/models/leadAssignment.model'),
    import('../modules/leads/models/leadEnquirySetting.model'),
    import('../modules/leads/models/leadReport.model'),
    import('../modules/leads/models/leadStatusHistory.model'),
    import('../modules/messaging/models/conversation.model'),
    import('../modules/messaging/models/conversationMember.model'),
    import('../modules/messaging/models/message.model'),
    import('../modules/messaging/models/messageReaction.model'),
    import('../modules/messaging/models/messageReadReceipt.model'),
    import('../modules/messaging/models/messageReport.model'),
    import('../modules/messaging/models/userPresence.model'),
    import('../modules/notifications/devicePushToken.model'),
    import('../modules/notifications/notification.model'),
    import('../modules/platform/models/businessCategory.model'),
    import('../modules/platform/models/indiaLocation.model'),
    import('../modules/platform/models/platformPolicy.model'),
    import('../modules/profiles/profile.model'),
    import('../modules/projects/models/project.model'),
    import('../modules/projects/models/projectApplication.model'),
    import('../modules/projects/models/projectCollaborator.model'),
    import('../modules/projects/models/projectCommissionAgreement.model'),
    import('../modules/projects/models/projectCommissionConfig.model'),
    import('../modules/projects/models/projectCommissionLedger.model'),
    import('../modules/projects/models/projectConfig.model'),
    import('../modules/projects/models/projectInvitation.model'),
    import('../modules/projects/models/projectMilestone.model'),
    import('../modules/projects/models/projectPaymentRefund.model'),
    import('../modules/projects/models/projectPaymentTransaction.model'),
    import('../modules/projects/models/projectPaymentWebhookEvent.model'),
    import('../modules/projects/models/projectReport.model'),
    import('../modules/projects/models/projectSavedItem.model'),
    import('../modules/projects/models/projectTask.model'),
    import('../modules/projects/models/projectUpdate.model'),
    import('../modules/reports/report.model'),
    import('../modules/rewards/models/rewardAchievementsReferralsFraud.model'),
    import('../modules/rewards/models/rewardCatalogAndCoupons.model'),
    import('../modules/rewards/models/rewardConfigModels.model'),
    import('../modules/rewards/models/rewardWalletLedger.model'),
    import('../modules/roles/permission.model'),
    import('../modules/roles/role.model'),
    import('../modules/sponsorships/models/affiliate.model'),
    import('../modules/sponsorships/models/applicationNegotiation.model'),
    import('../modules/sponsorships/models/campaign.model'),
    import('../modules/sponsorships/models/collaboration.model'),
    import('../modules/sponsorships/models/payment.model'),
    import('../modules/sponsorships/models/profiles.model'),
    import('../modules/subscriptions/models/billingAndEvents.model'),
    import('../modules/subscriptions/models/planAndConfig.model'),
    import('../modules/subscriptions/models/subscriptionCore.model'),
    import('../modules/users/user.model'),
    import('../modules/videos/chunkUploadSession.model'),
    import('../modules/videos/hashtag.model'),
    import('../modules/videos/moderationHistory.model'),
    import('../modules/videos/video.model'),
    import('../modules/videos/videoTranslation.model'),
    import('../modules/videoTranslations/models/assetsUsageAndReports.model'),
    import('../modules/videoTranslations/models/transcriptsAndTranslations.model'),
    import('../modules/videoTranslations/models/translationConfigAndJobs.model'),
  ]);

  const modelNames = mongoose.modelNames();
  const report: Array<{ model: string; collection: string; indexCount: number }> = [];

  for (const name of modelNames) {
    const model = mongoose.model(name);
    await model.syncIndexes();
    const indexes = await model.collection.indexes();
    report.push({
      model: name,
      collection: model.collection.collectionName,
      indexCount: indexes.length,
    });
  }

  logger.info('Database index synchronization complete', {
    databaseName: mongoose.connection.name,
    modelsVerified: report.length,
    totalIndexes: report.reduce((sum, r) => sum + r.indexCount, 0),
  });
  await disconnectDatabase();
}

verifyIndexes().catch((err) => {
  logger.error('Index verification failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
