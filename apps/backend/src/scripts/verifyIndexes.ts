import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { logger } from '../config/logger';

async function verifyIndexes(): Promise<void> {
  await connectDatabase();
  // Ensure all Phase 1-6C models register cleanly before verifying indexes
  await Promise.all([
    import('../modules/users/user.model'),
    import('../modules/profiles/profile.model'),
    import('../modules/videos/video.model'),
    import('../modules/interactions/like.model'),
    import('../modules/interactions/comment.model'),
    import('../modules/interactions/follow.model'),
    import('../modules/projects/models/project.model'),
    import('../modules/messaging/models/message.model'),
    import('../modules/sponsorships/models/campaign.model'),
    import('../modules/subscriptions/models/subscriptionCore.model'),
    import('../modules/videoTranslations/models/translationConfigAndJobs.model'),
    import('../modules/rewards/models/rewardWalletLedger.model'),
    import('../modules/rewards/models/rewardCatalogAndCoupons.model'),
    import('../modules/rewards/models/rewardAchievementsReferralsFraud.model'),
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
