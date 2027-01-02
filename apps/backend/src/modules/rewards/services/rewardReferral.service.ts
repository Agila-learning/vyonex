import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  PaginatedResponse,
  ReferralCampaign,
  ReferralRecord,
  ReferralSummaryResponse,
} from '@vyonex/shared-types';
import { BadRequestError } from '../../../common/errors/AppError';
import { hashToken } from '../../../common/utils/crypto';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import {
  ReferralCampaignDocument,
  ReferralCampaignModel,
  ReferralConversionModel,
  ReferralRegistrationModel,
  UserReferralCodeModel,
} from '../models/rewardAchievementsReferralsFraud.model';
import { rewardAchievementService } from './rewardAchievement.service';
import { rewardFraudDetectionService } from './rewardFraudDetection.service';
import { ensureDefaultRewardEcosystem } from './rewardSeeds.service';
import { rewardScratchCardService } from './rewardScratchCard.service';
import { rewardWalletService } from './rewardWallet.service';

export function toReferralCampaignDTO(doc: ReferralCampaignDocument): ReferralCampaign {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description,
    bonusPointsReferrer: doc.bonusPointsReferrer,
    bonusPointsReferee: doc.bonusPointsReferee,
    maxReferralsPerUser: doc.maxReferralsPerUser,
    startDate: doc.startDate.toISOString(),
    endDate: doc.endDate?.toISOString(),
    isActive: doc.isActive,
  };
}

export const rewardReferralService = {
  async getOrCreateReferralCode(
    userId: string,
  ): Promise<{ referralCode: string; shareUrl: string }> {
    let doc = await UserReferralCodeModel.findOne({ userId });
    if (!doc) {
      for (let i = 0; i < 6; i++) {
        const candidate = `VX${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        try {
          doc = await UserReferralCodeModel.create({ userId, code: candidate });
          break;
        } catch (err: unknown) {
          if (
            typeof err === 'object' &&
            err !== null &&
            (err as { code?: number }).code === 11000
          ) {
            continue;
          }
          throw err;
        }
      }
      if (!doc) {
        doc = await UserReferralCodeModel.findOne({ userId });
      }
    }

    const code = doc!.code;
    return {
      referralCode: code,
      shareUrl: `https://vyonex.com/register?ref=${code}`,
    };
  },

  async attributeReferralOnRegistration(params: {
    referredUserId: string;
    referralCodeUsed: string;
    ipAddress?: string;
  }): Promise<{ attributed: boolean; reason?: string }> {
    const cleanCode = params.referralCodeUsed.trim().toUpperCase();
    const codeDoc = await UserReferralCodeModel.findOne({ code: cleanCode });
    if (!codeDoc) {
      throw new BadRequestError('Invalid referral code', 'INVALID_REFERRAL_CODE');
    }

    if (codeDoc.userId.toString() === params.referredUserId) {
      throw new BadRequestError('Self-referrals are not permitted', 'SELF_REFERRAL_BLOCKED');
    }

    // Prevent circular referral (if candidate referrer was originally referred by this new user)
    const circular = await ReferralRegistrationModel.exists({
      referrerUserId: params.referredUserId,
      referredUserId: codeDoc.userId,
    });
    if (circular) {
      throw new BadRequestError('Circular referrals are not permitted', 'CIRCULAR_REFERRAL_BLOCKED');
    }

    const existing = await ReferralRegistrationModel.findOne({
      referredUserId: params.referredUserId,
    });
    if (existing) {
      return { attributed: false, reason: 'User already attributed to a referrer' };
    }

    const now = new Date();
    const activeCampaign = await ReferralCampaignModel.findOne({
      isActive: true,
      startDate: { $lte: now },
      $or: [{ endDate: { $exists: false } }, { endDate: { $gte: now } }],
    }).sort({ createdAt: -1 });

    const ipHash = params.ipAddress ? hashToken(params.ipAddress) : undefined;
    const riskFlags: string[] = [];

    if (ipHash) {
      const sameIpRecent = await ReferralRegistrationModel.countDocuments({
        referrerUserId: codeDoc.userId,
        ipHash,
        createdAt: { $gte: new Date(Date.now() - 24 * 3600_000) },
      });
      // Soft risk flag only: never auto-ban strictly on shared IP
      if (sameIpRecent >= 3) {
        riskFlags.push('Multiple registrations from similar IP within 24h');
      }
    }

    const reg = await ReferralRegistrationModel.create({
      referrerUserId: codeDoc.userId,
      referredUserId: new mongoose.Types.ObjectId(params.referredUserId),
      referralCodeUsed: cleanCode,
      campaignId: activeCampaign?._id,
      status: riskFlags.length > 0 ? 'FLAGGED_FRAUD' : 'REGISTERED',
      riskFlags,
      ipHash,
    });

    if (riskFlags.length > 0) {
      await rewardFraudDetectionService.createFraudCase({
        userId: codeDoc.userId.toString(),
        referralId: reg._id.toString(),
        riskScore: 70,
        riskReasons: riskFlags,
      });
    }

    return { attributed: true };
  },

  async qualifyReferralIfEligible(params: {
    referredUserId: string;
    qualifyingActivitySummary: string;
    requireVerification?: boolean;
  }): Promise<boolean> {
    await ensureDefaultRewardEcosystem();

    const reg = await ReferralRegistrationModel.findOne({
      referredUserId: params.referredUserId,
    });
    if (!reg || reg.status === 'QUALIFIED' || reg.status === 'REJECTED' || reg.status === 'FLAGGED_FRAUD') {
      return false;
    }

    const referredUser = await UserModel.findById(params.referredUserId)
      .select('status isVerified isEmailVerified')
      .lean();
    if (!referredUser || referredUser.status !== 'ACTIVE') return false;

    if (params.requireVerification !== false && !referredUser.isEmailVerified && !referredUser.isVerified) {
      if (reg.status === 'REGISTERED') {
        reg.status = 'REGISTERED';
        await reg.save();
      }
      return false;
    }

    const campaign = reg.campaignId
      ? await ReferralCampaignModel.findById(reg.campaignId)
      : null;

    if (campaign) {
      const countForCampaign = await ReferralRegistrationModel.countDocuments({
        referrerUserId: reg.referrerUserId,
        campaignId: campaign._id,
        status: 'QUALIFIED',
      });
      if (countForCampaign >= campaign.maxReferralsPerUser) {
        return false;
      }
    }

    const referrerWallet = await rewardWalletService.getOrCreateWalletDoc(
      reg.referrerUserId.toString(),
    );
    if (referrerWallet.rewardSuspended) {
      return false;
    }

    const referrerPoints = campaign?.bonusPointsReferrer ?? 100;
    const refereePoints = campaign?.bonusPointsReferee ?? 0;

    // Atomic conversion creation prevents duplicate qualification awards
    try {
      await ReferralConversionModel.create({
        referralRegistrationId: reg._id,
        referrerUserId: reg.referrerUserId,
        referredUserId: reg.referredUserId,
        qualifyingActivitySource: params.qualifyingActivitySummary,
        pointsAwardedReferrer: referrerPoints,
        pointsAwardedReferee: refereePoints,
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return false;
      }
      throw err;
    }

    reg.status = 'QUALIFIED';
    reg.qualifiedActivitySummary = params.qualifyingActivitySummary;
    await reg.save();

    if (referrerPoints > 0) {
      await rewardWalletService.recordAtomicLedgerCredit({
        userId: reg.referrerUserId.toString(),
        amount: referrerPoints,
        transactionType: 'EARNED',
        activitySource: 'REFERRAL_QUALIFIED',
        description: `Referral qualified (${params.qualifyingActivitySummary})`,
        idempotencyKey: `ref-qual:${reg._id.toString()}`,
        relatedEntityType: 'REFERRAL',
        relatedEntityId: reg._id.toString(),
      });

      await notificationService.notify({
        recipientId: reg.referrerUserId.toString(),
        actorName: 'VYONEX Referrals',
        type: 'REFERRAL_QUALIFIED',
        title: `Referral Qualified (+${referrerPoints} pts)`,
        message: `Your referred professional completed "${params.qualifyingActivitySummary}".`,
        entityType: 'REFERRAL',
        entityId: reg._id.toString(),
        idempotencyKey: `ref-notif:${reg._id.toString()}`,
      });
    }

    if (refereePoints > 0) {
      await rewardWalletService.recordAtomicLedgerCredit({
        userId: params.referredUserId,
        amount: refereePoints,
        transactionType: 'BONUS',
        activitySource: 'REFERRAL_QUALIFIED',
        description: 'Welcome bonus from referral invitation',
        idempotencyKey: `ref-welcome:${reg._id.toString()}`,
        relatedEntityType: 'REFERRAL',
        relatedEntityId: reg._id.toString(),
      });
    }

    await rewardScratchCardService
      .triggerAutomatedCardsForEvent({
        userId: reg.referrerUserId.toString(),
        triggerType: 'REFERRAL_QUALIFIED',
        uniqueEventKey: reg._id.toString(),
        reason: `Qualified referral (${params.qualifyingActivitySummary})`,
      })
      .catch(() => {});

    await rewardAchievementService.recordConditionProgress({
      userId: reg.referrerUserId.toString(),
      conditionType: 'REFERRALS_QUALIFIED',
      incrementBy: 1,
    });

    return true;
  },

  async getMyReferralSummary(userId: string): Promise<ReferralSummaryResponse> {
    const { referralCode, shareUrl } = await this.getOrCreateReferralCode(userId);
    const now = new Date();

    const [regs, convs, activeCampaign] = await Promise.all([
      ReferralRegistrationModel.find({ referrerUserId: userId }).lean(),
      ReferralConversionModel.find({ referrerUserId: userId }).lean(),
      ReferralCampaignModel.findOne({
        isActive: true,
        startDate: { $lte: now },
        $or: [{ endDate: { $exists: false } }, { endDate: { $gte: now } }],
      }).sort({ createdAt: -1 }),
    ]);

    const qualified = regs.filter((r) => r.status === 'QUALIFIED').length;
    const pending = regs.filter((r) => r.status === 'REGISTERED' || r.status === 'VERIFIED').length;
    const earnedReferralPoints = convs.reduce((acc, c) => acc + c.pointsAwardedReferrer, 0);

    return {
      referralCode,
      shareUrl,
      totalReferrals: regs.length,
      qualifiedReferrals: qualified,
      pendingReferrals: pending,
      earnedReferralPoints,
      activeCampaign: activeCampaign ? toReferralCampaignDTO(activeCampaign) : null,
    };
  },

  async listMyReferralHistory(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ReferralRecord>> {
    const skip = (page - 1) * limit;
    const [regs, total] = await Promise.all([
      ReferralRegistrationModel.find({ referrerUserId: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ReferralRegistrationModel.countDocuments({ referrerUserId: userId }),
    ]);

    const refIds = regs.map((r) => r._id);
    const userIds = regs.map((r) => r.referredUserId);
    const [convs, users] = await Promise.all([
      ReferralConversionModel.find({ referralRegistrationId: { $in: refIds } }).lean(),
      UserModel.find({ _id: { $in: userIds } }).select('fullName').lean(),
    ]);

    const convMap = new Map(convs.map((c) => [c.referralRegistrationId.toString(), c]));
    const userMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

    return {
      items: regs.map((r) => {
        const conv = convMap.get(r._id.toString());
        return {
          id: r._id.toString(),
          referrerUserId: r.referrerUserId.toString(),
          referredUserId: r.referredUserId.toString(),
          referredUserName: userMap.get(r.referredUserId.toString()),
          referralCodeUsed: r.referralCodeUsed,
          status: r.status,
          qualifiedActivitySummary: r.qualifiedActivitySummary,
          pointsAwarded: conv?.pointsAwardedReferrer ?? 0,
          riskFlags: r.riskFlags ?? [],
          createdAt: r.createdAt.toISOString(),
          qualifiedAt: conv?.convertedAt?.toISOString(),
        };
      }),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },
};
