import { RewardActivitySource } from '@vyonex/shared-types';
import { RewardPlatformConfigModel } from '../models/rewardConfigModels.model';
import { RewardFraudCaseModel } from '../models/rewardAchievementsReferralsFraud.model';
import { RewardTransactionModel } from '../models/rewardWalletLedger.model';

export interface FraudRiskAssessment {
  riskScore: number;
  riskReasons: string[];
  requiresReview: boolean;
}

export const rewardFraudDetectionService = {
  async assessActivityRisk(params: {
    userId: string;
    activitySource: RewardActivitySource;
    entityId: string;
  }): Promise<FraudRiskAssessment> {
    const cfg = await RewardPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean();
    const threshold = cfg?.suspiciousRiskThreshold ?? 65;

    let riskScore = 0;
    const riskReasons: string[] = [];

    const oneMinuteAgo = new Date(Date.now() - 60_000);
    const recentCount = await RewardTransactionModel.countDocuments({
      userId: params.userId,
      transactionType: { $in: ['EARNED', 'PENDING', 'BONUS'] },
      createdAt: { $gte: oneMinuteAgo },
    });

    if (recentCount >= 10) {
      riskScore += 55;
      riskReasons.push(`Burst velocity: ${recentCount} reward events in last 60s`);
    } else if (recentCount >= 6) {
      riskScore += 25;
      riskReasons.push(`Elevated velocity: ${recentCount} reward events in last 60s`);
    }

    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const sameSourceHourCount = await RewardTransactionModel.countDocuments({
      userId: params.userId,
      activitySource: params.activitySource,
      createdAt: { $gte: oneHourAgo },
    });

    if (
      sameSourceHourCount >= 8 &&
      ['VIDEO_QUALIFIED_VIEWS', 'VIDEO_GENUINE_SAVES', 'REFERRAL_QUALIFIED'].includes(
        params.activitySource,
      )
    ) {
      riskScore += 35;
      riskReasons.push(`Repeated ${params.activitySource} claims (${sameSourceHourCount}/hr)`);
    }

    const cappedScore = Math.min(100, riskScore);
    return {
      riskScore: cappedScore,
      riskReasons,
      requiresReview: cappedScore >= threshold,
    };
  },

  async createFraudCase(params: {
    userId: string;
    transactionId?: string;
    referralId?: string;
    riskScore: number;
    riskReasons: string[];
  }): Promise<void> {
    await RewardFraudCaseModel.create({
      userId: params.userId,
      transactionId: params.transactionId,
      referralId: params.referralId,
      riskScore: params.riskScore,
      riskReasons: params.riskReasons,
      status: 'OPEN',
    });
  },
};
