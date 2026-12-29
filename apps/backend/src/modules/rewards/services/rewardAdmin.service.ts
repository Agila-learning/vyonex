import {
  AdminRewardAnalyticsSummary,
  ExperienceAppStatus,
  FraudCaseStatus,
  PaginatedResponse,
  RedemptionStatus,
  ReferralCampaign,
  ReferralRecord,
  RewardCatalogItem,
  RewardCoupon,
  RewardExperienceApplication,
  RewardFraudCase,
  RewardLevelConfig,
  RewardLevelKey,
  RewardPlatformConfig,
  RewardPointRule,
  RewardRedemption,
  RewardTransaction,
  RewardWallet,
  UserRewardAchievement,
} from '@vyonex/shared-types';
import { BadRequestError, NotFoundError } from '../../../common/errors/AppError';
import {
  adminService,
  assertNotSelfTargetedPrivilegeChange,
  AuditActor,
} from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import {
  ReferralCampaignModel,
  ReferralConversionModel,
  ReferralRegistrationModel,
  RewardFraudCaseModel,
} from '../models/rewardAchievementsReferralsFraud.model';
import {
  RewardCatalogModel,
  RewardCouponModel,
  RewardExperienceApplicationModel,
  RewardRedemptionModel,
} from '../models/rewardCatalogAndCoupons.model';
import {
  RewardLevelModel,
  RewardPlatformConfigModel,
  RewardPointRuleDocument,
  RewardPointRuleModel,
} from '../models/rewardConfigModels.model';
import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../models/rewardWalletLedger.model';
import { rewardAchievementService } from './rewardAchievement.service';
import {
  toCatalogDTO,
  toCouponDTO,
  toExperienceAppDTO,
  toRedemptionDTO,
} from './rewardCatalogRedemption.service';
import { toReferralCampaignDTO } from './rewardReferral.service';
import { ensureDefaultRewardEcosystem } from './rewardSeeds.service';
import {
  rewardWalletService,
  toLevelDTO,
  toTransactionDTO,
  toWalletDTO,
} from './rewardWallet.service';

export function toRuleDTO(doc: RewardPointRuleDocument): RewardPointRule {
  return {
    id: doc._id.toString(),
    code: doc.code,
    title: doc.title,
    description: doc.description,
    points: doc.points,
    isActive: doc.isActive,
    maxDailyPoints: doc.maxDailyPoints,
    maxMonthlyPoints: doc.maxMonthlyPoints,
    eligibleRoles: doc.eligibleRoles ?? [],
    minimumActivityThreshold: doc.minimumActivityThreshold,
    pointsExpiryDays: doc.pointsExpiryDays,
    requiresManualApproval: doc.requiresManualApproval,
    campaignBonusMultiplier: doc.campaignBonusMultiplier,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const rewardAdminService = {
  async getAnalytics(): Promise<AdminRewardAnalyticsSummary> {
    await ensureDefaultRewardEcosystem();
    const [
      walletAgg,
      levelAgg,
      fulfilledRedemptionsCount,
      pendingRedemptionsCount,
      totalRedemptionsCount,
      pendingExperienceAppsCount,
      qualifiedReferralsCount,
      openFraudCasesCount,
    ] = await Promise.all([
      RewardWalletModel.aggregate<{
        issued: number;
        available: number;
        redeemed: number;
        expired: number;
        reversed: number;
        activeUsers: number;
      }>([
        {
          $group: {
            _id: null,
            issued: { $sum: '$lifetimeEarnedPoints' },
            available: { $sum: '$availablePoints' },
            redeemed: { $sum: '$redeemedPoints' },
            expired: { $sum: '$expiredPoints' },
            reversed: { $sum: '$reversedPoints' },
            activeUsers: { $sum: 1 },
          },
        },
      ]),
      RewardWalletModel.aggregate<{ _id: RewardLevelKey; count: number }>([
        { $group: { _id: '$currentLevel', count: { $sum: 1 } } },
      ]),
      RewardRedemptionModel.countDocuments({ status: 'FULFILLED' }),
      RewardRedemptionModel.countDocuments({
        status: { $in: ['RESERVED', 'PENDING_APPROVAL', 'APPROVED'] },
      }),
      RewardRedemptionModel.countDocuments({ status: { $ne: 'CANCELLED' } }),
      RewardExperienceApplicationModel.countDocuments({
        status: { $in: ['APPLIED', 'UNDER_REVIEW'] },
      }),
      ReferralRegistrationModel.countDocuments({ status: 'QUALIFIED' }),
      RewardFraudCaseModel.countDocuments({ status: { $in: ['OPEN', 'UNDER_REVIEW'] } }),
    ]);

    const w = walletAgg[0] ?? {
      issued: 0,
      available: 0,
      redeemed: 0,
      expired: 0,
      reversed: 0,
      activeUsers: 0,
    };
    const levelMap = new Map(levelAgg.map((l) => [l._id, l.count]));
    const usersByLevel: Record<RewardLevelKey, number> = {
      BRONZE: levelMap.get('BRONZE') ?? 0,
      SILVER: levelMap.get('SILVER') ?? 0,
      GOLD: levelMap.get('GOLD') ?? 0,
      PLATINUM: levelMap.get('PLATINUM') ?? 0,
      DIAMOND: levelMap.get('DIAMOND') ?? 0,
    };

    const redemptionRatePercent =
      w.issued > 0 ? Math.min(100, Math.round((w.redeemed / w.issued) * 100)) : 0;

    return {
      totalPointsIssued: w.issued,
      totalRedeemablePoints: w.available,
      totalPointsRedeemed: w.redeemed,
      totalPointsExpired: w.expired,
      totalPointsReversed: w.reversed,
      activeRewardUsers: w.activeUsers,
      usersByLevel,
      redemptionRatePercent,
      fulfilledRedemptionsCount: fulfilledRedemptionsCount || totalRedemptionsCount,
      pendingRedemptionsCount,
      pendingExperienceAppsCount,
      qualifiedReferralsCount,
      openFraudCasesCount,
    };
  },

  async updateLevel(
    levelId: string,
    payload: Partial<RewardLevelConfig>,
    actor: AuditActor,
  ): Promise<RewardLevelConfig> {
    const doc = await RewardLevelModel.findById(levelId);
    if (!doc) throw new NotFoundError('Reward level not found', 'LEVEL_NOT_FOUND');

    if (payload.name !== undefined) doc.name = payload.name;
    if (payload.minLifetimePoints !== undefined) doc.minLifetimePoints = payload.minLifetimePoints;
    if (payload.maxLifetimePoints !== undefined) {
      doc.maxLifetimePoints = payload.maxLifetimePoints ?? null;
    }
    if (payload.benefits !== undefined) doc.benefits = payload.benefits;
    if (payload.eligibilityNotes !== undefined) doc.eligibilityNotes = payload.eligibilityNotes;
    if (payload.isActive !== undefined) doc.isActive = payload.isActive;
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_LEVEL_UPDATED',
      targetType: 'REWARD_LEVEL',
      targetId: levelId,
      metadata: payload as Record<string, unknown>,
    });

    return toLevelDTO(doc);
  },

  async listRules(): Promise<RewardPointRule[]> {
    await ensureDefaultRewardEcosystem();
    const docs = await RewardPointRuleModel.find().sort({ code: 1 });
    return docs.map(toRuleDTO);
  },

  async upsertRule(
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<RewardPointRule> {
    const doc = await RewardPointRuleModel.findOneAndUpdate(
      { code: payload.code },
      { $set: payload },
      { upsert: true, new: true },
    );
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_RULE_UPSERTED',
      targetType: 'REWARD_RULE',
      targetId: doc._id.toString(),
      metadata: { code: doc.code, points: doc.points },
    });
    return toRuleDTO(doc);
  },

  async updateRule(
    ruleId: string,
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<RewardPointRule> {
    const doc = await RewardPointRuleModel.findByIdAndUpdate(
      ruleId,
      { $set: payload },
      { new: true },
    );
    if (!doc) throw new NotFoundError('Point rule not found', 'RULE_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_RULE_UPDATED',
      targetType: 'REWARD_RULE',
      targetId: ruleId,
      metadata: payload,
    });
    return toRuleDTO(doc);
  },

  async listUsers(
    page = 1,
    limit = 25,
    level?: RewardLevelKey,
  ): Promise<PaginatedResponse<RewardWallet & { userName?: string; userEmail?: string }>> {
    const filter: Record<string, unknown> = level ? { currentLevel: level } : {};
    const skip = (page - 1) * limit;
    const [wallets, total, levels] = await Promise.all([
      RewardWalletModel.find(filter).sort({ lifetimeEarnedPoints: -1 }).skip(skip).limit(limit),
      RewardWalletModel.countDocuments(filter),
      rewardWalletService.listLevels(),
    ]);

    const users = await UserModel.find({ _id: { $in: wallets.map((w) => w.userId) } })
      .select('fullName email')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return {
      items: wallets.map((w) => {
        const u = userMap.get(w.userId.toString());
        return {
          ...toWalletDTO(w, levels),
          userName: u?.fullName,
          userEmail: u?.email,
        };
      }),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async getUserDetail(userId: string): Promise<{
    wallet: RewardWallet;
    transactions: RewardTransaction[];
    achievements: UserRewardAchievement[];
    redemptions: RewardRedemption[];
  }> {
    const [wallet, txs, achievements, redemptions] = await Promise.all([
      rewardWalletService.getWallet(userId),
      RewardTransactionModel.find({ userId }).sort({ createdAt: -1 }).limit(50),
      rewardAchievementService.getUserAchievements(userId),
      RewardRedemptionModel.find({ userId }).sort({ createdAt: -1 }).limit(30),
    ]);

    return {
      wallet,
      transactions: txs.map(toTransactionDTO),
      achievements,
      redemptions: redemptions.map(toRedemptionDTO),
    };
  },

  async adjustUserPoints(
    userId: string,
    input: {
      pointsDelta: number;
      transactionType: 'ADMIN_ADJUSTMENT' | 'BONUS' | 'REVERSED' | 'REFUND';
      reason: string;
    },
    actor: AuditActor,
  ): Promise<{ wallet: RewardWallet; transaction: RewardTransaction }> {
    const user = await UserModel.findById(userId).select('_id').lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const idempotencyKey = `admin-adj:${userId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    const levels = await rewardWalletService.listLevels();

    if (input.pointsDelta > 0) {
      const res = await rewardWalletService.recordAtomicLedgerCredit({
        userId,
        amount: input.pointsDelta,
        transactionType: input.transactionType,
        activitySource: 'ADMIN_ADJUSTMENT',
        description: `Admin adjustment: ${input.reason}`,
        idempotencyKey,
        createdByAdminId: actor.userId,
        auditReason: input.reason,
      });

      await adminService.recordAuditLog({
        actor,
        action: 'ADMIN_REWARD_POINTS_ADJUSTED',
        targetType: 'REWARD_WALLET',
        targetId: userId,
        metadata: { ...input, transactionId: res.transaction._id.toString() },
      });

      return {
        wallet: toWalletDTO(res.wallet, levels),
        transaction: toTransactionDTO(res.transaction),
      };
    } else {
      const res = await rewardWalletService.recordAtomicDebit({
        userId,
        pointsToDeduct: Math.abs(input.pointsDelta),
        transactionType: input.transactionType === 'REVERSED' ? 'REVERSED' : 'ADMIN_ADJUSTMENT',
        activitySource: 'ADMIN_ADJUSTMENT',
        description: `Admin point deduction/reversal: ${input.reason}`,
        idempotencyKey,
        createdByAdminId: actor.userId,
        auditReason: input.reason,
        counterField: 'reversedPoints',
        reduceLifetime: input.transactionType === 'REVERSED',
      });

      await adminService.recordAuditLog({
        actor,
        action: 'ADMIN_REWARD_POINTS_ADJUSTED',
        targetType: 'REWARD_WALLET',
        targetId: userId,
        metadata: { ...input, transactionId: res.transaction._id.toString() },
      });

      return {
        wallet: toWalletDTO(res.wallet, levels),
        transaction: toTransactionDTO(res.transaction),
      };
    }
  },

  async listAllTransactions(page = 1, limit = 30): Promise<PaginatedResponse<RewardTransaction>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardTransactionModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      RewardTransactionModel.countDocuments(),
    ]);
    return {
      items: docs.map(toTransactionDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listCatalog(): Promise<RewardCatalogItem[]> {
    const docs = await RewardCatalogModel.find().sort({ createdAt: -1 });
    return docs.map(toCatalogDTO);
  },

  async createCatalogItem(
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<RewardCatalogItem> {
    const totalQuantity = Number(payload.totalQuantity ?? 1);
    const doc = await RewardCatalogModel.create({
      ...payload,
      remainingQuantity: totalQuantity,
    });
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_CATALOG_CREATED',
      targetType: 'REWARD_CATALOG',
      targetId: doc._id.toString(),
      metadata: { name: doc.name, pointsRequired: doc.pointsRequired },
    });
    return toCatalogDTO(doc);
  },

  async updateCatalogItem(
    rewardId: string,
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<RewardCatalogItem> {
    const doc = await RewardCatalogModel.findByIdAndUpdate(
      rewardId,
      { $set: payload },
      { new: true },
    );
    if (!doc) throw new NotFoundError('Catalog item not found', 'REWARD_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_CATALOG_UPDATED',
      targetType: 'REWARD_CATALOG',
      targetId: rewardId,
      metadata: payload,
    });
    return toCatalogDTO(doc);
  },

  async listRedemptions(
    status?: RedemptionStatus,
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<RewardRedemption>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardRedemptionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      RewardRedemptionModel.countDocuments(filter),
    ]);
    return {
      items: docs.map(toRedemptionDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async approveRedemption(
    redemptionId: string,
    payload: { notes: string; voucherReference?: string },
    actor: AuditActor,
  ): Promise<RewardRedemption> {
    const doc = await RewardRedemptionModel.findById(redemptionId);
    if (!doc) throw new NotFoundError('Redemption not found', 'REDEMPTION_NOT_FOUND');
    if (['REJECTED', 'CANCELLED', 'EXPIRED'].includes(doc.status)) {
      throw new BadRequestError(`Redemption is ${doc.status}`, 'INVALID_REDEMPTION_STATE');
    }

    doc.status = 'FULFILLED';
    doc.fulfilmentNotes = payload.notes;
    if (payload.voucherReference) doc.voucherReference = payload.voucherReference;
    doc.reviewedByAdminId = actor.userId as unknown as typeof doc.reviewedByAdminId;
    doc.fulfilledAt = new Date();
    await doc.save();

    await notificationService.notify({
      recipientId: doc.userId.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Rewards',
      type: 'REWARD_REDEMPTION_UPDATED',
      title: 'Reward Fulfilled!',
      message: `Your redemption for "${doc.rewardName}" has been approved and fulfilled.`,
      entityType: 'REWARD_REDEMPTION',
      entityId: doc._id.toString(),
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_REDEMPTION_APPROVED',
      targetType: 'REWARD_REDEMPTION',
      targetId: redemptionId,
      metadata: payload,
    });

    return toRedemptionDTO(doc);
  },

  async rejectRedemption(
    redemptionId: string,
    notes: string,
    actor: AuditActor,
  ): Promise<RewardRedemption> {
    const doc = await RewardRedemptionModel.findById(redemptionId);
    if (!doc) throw new NotFoundError('Redemption not found', 'REDEMPTION_NOT_FOUND');
    if (['REJECTED', 'CANCELLED', 'FULFILLED'].includes(doc.status)) {
      throw new BadRequestError(`Redemption is already ${doc.status}`, 'INVALID_REDEMPTION_STATE');
    }

    doc.status = 'REJECTED';
    doc.fulfilmentNotes = notes;
    doc.reviewedByAdminId = actor.userId as unknown as typeof doc.reviewedByAdminId;
    await doc.save();

    await RewardCatalogModel.updateOne(
      { _id: doc.rewardId },
      { $inc: { remainingQuantity: 1 }, $set: { status: 'ACTIVE' } },
    );

    await rewardWalletService.recordAtomicLedgerCredit({
      userId: doc.userId.toString(),
      amount: doc.pointsSpent,
      transactionType: 'REFUND',
      activitySource: 'STORE_REDEMPTION',
      description: `Points refunded for rejected redemption: ${doc.rewardName}`,
      idempotencyKey: `rdm-rej:${doc._id.toString()}`,
      relatedEntityType: 'REWARD_REDEMPTION',
      relatedEntityId: doc._id.toString(),
      createdByAdminId: actor.userId,
      auditReason: notes,
      affectsLifetime: false,
    });

    await notificationService.notify({
      recipientId: doc.userId.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Rewards',
      type: 'REWARD_REDEMPTION_UPDATED',
      title: 'Reward Redemption Declined',
      message: `${doc.rewardName} was rejected: ${notes}. Your ${doc.pointsSpent} points have been refunded.`,
      entityType: 'REWARD_REDEMPTION',
      entityId: doc._id.toString(),
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_REDEMPTION_REJECTED',
      targetType: 'REWARD_REDEMPTION',
      targetId: redemptionId,
      metadata: { notes },
    });

    return toRedemptionDTO(doc);
  },

  async listCoupons(): Promise<RewardCoupon[]> {
    const docs = await RewardCouponModel.find().sort({ createdAt: -1 });
    return docs.map(toCouponDTO);
  },

  async createCoupon(
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<RewardCoupon> {
    const doc = await RewardCouponModel.create(payload);
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_COUPON_CREATED',
      targetType: 'REWARD_COUPON',
      targetId: doc._id.toString(),
      metadata: { code: doc.code },
    });
    return toCouponDTO(doc);
  },

  async listReferrals(page = 1, limit = 25): Promise<PaginatedResponse<ReferralRecord>> {
    const skip = (page - 1) * limit;
    const [regs, total] = await Promise.all([
      ReferralRegistrationModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      ReferralRegistrationModel.countDocuments(),
    ]);
    const convs = await ReferralConversionModel.find({
      referralRegistrationId: { $in: regs.map((r) => r._id) },
    }).lean();
    const convMap = new Map(convs.map((c) => [c.referralRegistrationId.toString(), c]));
    return {
      items: regs.map((r) => {
        const c = convMap.get(r._id.toString());
        return {
          id: r._id.toString(),
          referrerUserId: r.referrerUserId.toString(),
          referredUserId: r.referredUserId.toString(),
          referralCodeUsed: r.referralCodeUsed,
          status: r.status,
          qualifiedActivitySummary: r.qualifiedActivitySummary,
          pointsAwarded: c?.pointsAwardedReferrer ?? 0,
          riskFlags: r.riskFlags ?? [],
          createdAt: r.createdAt.toISOString(),
          qualifiedAt: c?.convertedAt?.toISOString(),
        };
      }),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listReferralCampaigns(): Promise<ReferralCampaign[]> {
    const docs = await ReferralCampaignModel.find().sort({ createdAt: -1 });
    return docs.map(toReferralCampaignDTO);
  },

  async createReferralCampaign(
    payload: Record<string, unknown>,
    actor: AuditActor,
  ): Promise<ReferralCampaign> {
    const doc = await ReferralCampaignModel.create(payload);
    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REFERRAL_CAMPAIGN_CREATED',
      targetType: 'REFERRAL_CAMPAIGN',
      targetId: doc._id.toString(),
      metadata: { name: doc.name },
    });
    return toReferralCampaignDTO(doc);
  },

  async listExperienceApplications(
    status?: ExperienceAppStatus,
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<RewardExperienceApplication>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardExperienceApplicationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      RewardExperienceApplicationModel.countDocuments(filter),
    ]);
    const users = await UserModel.find({ _id: { $in: docs.map((d) => d.userId) } })
      .select('fullName')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

    return {
      items: docs.map((d) => toExperienceAppDTO(d, userMap.get(d.userId.toString()))),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async reviewExperienceApplication(
    appId: string,
    payload: { status: ExperienceAppStatus; adminNotes: string },
    actor: AuditActor,
  ): Promise<RewardExperienceApplication> {
    const doc = await RewardExperienceApplicationModel.findById(appId);
    if (!doc) throw new NotFoundError('Experience application not found', 'APPLICATION_NOT_FOUND');

    doc.status = payload.status;
    doc.adminNotes = payload.adminNotes;
    doc.reviewedByAdminId = actor.userId as unknown as typeof doc.reviewedByAdminId;
    await doc.save();

    await notificationService.notify({
      recipientId: doc.userId.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Experiences',
      type: 'EXPERIENCE_APPLICATION_UPDATED',
      title: `Experience Application: ${payload.status}`,
      message: `${doc.rewardName} status updated to ${payload.status}: ${payload.adminNotes}`,
      entityType: 'REWARD_EXPERIENCE',
      entityId: doc._id.toString(),
    });

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_EXPERIENCE_APPLICATION_REVIEWED',
      targetType: 'REWARD_EXPERIENCE_APP',
      targetId: appId,
      metadata: payload,
    });

    return toExperienceAppDTO(doc);
  },

  async listFraudCases(
    status?: FraudCaseStatus,
    page = 1,
    limit = 25,
  ): Promise<PaginatedResponse<RewardFraudCase>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardFraudCaseModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      RewardFraudCaseModel.countDocuments(filter),
    ]);

    const users = await UserModel.find({ _id: { $in: docs.map((d) => d.userId) } })
      .select('fullName email')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return {
      items: docs.map((d) => {
        const u = userMap.get(d.userId.toString());
        return {
          id: d._id.toString(),
          userId: d.userId.toString(),
          userName: u?.fullName,
          userEmail: u?.email,
          transactionId: d.transactionId?.toString(),
          referralId: d.referralId?.toString(),
          riskScore: d.riskScore,
          riskReasons: d.riskReasons,
          status: d.status,
          resolutionNotes: d.resolutionNotes,
          reviewedByAdminId: d.reviewedByAdminId?.toString(),
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        };
      }),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async resolveFraudCase(
    caseId: string,
    payload: {
      status: FraudCaseStatus;
      resolutionNotes: string;
      reverseTransaction?: boolean;
      suspendUserRewards?: boolean;
    },
    actor: AuditActor,
  ): Promise<RewardFraudCase> {
    const doc = await RewardFraudCaseModel.findById(caseId);
    if (!doc) throw new NotFoundError('Fraud case not found', 'FRAUD_CASE_NOT_FOUND');

    doc.status = payload.status;
    doc.resolutionNotes = payload.resolutionNotes;
    doc.reviewedByAdminId = actor.userId as unknown as typeof doc.reviewedByAdminId;
    await doc.save();

    if (payload.reverseTransaction && doc.transactionId) {
      const tx = await RewardTransactionModel.findById(doc.transactionId);
      if (tx && tx.amount > 0 && tx.status !== 'REVERSED') {
        const wasPending = tx.status === 'PENDING_REVIEW';
        tx.status = 'REVERSED';
        await tx.save();

        if (wasPending) {
          await RewardWalletModel.updateOne(
            { _id: tx.walletId },
            { $inc: { pendingPoints: -tx.amount, reversedPoints: tx.amount } },
          );
        } else {
          await rewardWalletService.recordAtomicDebit({
            userId: doc.userId.toString(),
            pointsToDeduct: tx.amount,
            transactionType: 'REVERSED',
            activitySource: 'ADMIN_ADJUSTMENT',
            description: `Fraud reversal: ${payload.resolutionNotes}`,
            idempotencyKey: `fraud-rev:${tx._id.toString()}`,
            createdByAdminId: actor.userId,
            auditReason: payload.resolutionNotes,
            counterField: 'reversedPoints',
            reduceLifetime: true,
          });
        }
      }
    } else if (doc.transactionId && payload.status === 'DISMISSED') {
      // Approve held pending points cleanly
      const tx = await RewardTransactionModel.findById(doc.transactionId);
      if (tx && tx.status === 'PENDING_REVIEW') {
        tx.status = 'COMPLETED';
        await tx.save();
        const updatedWallet = await RewardWalletModel.findOneAndUpdate(
          { _id: tx.walletId },
          {
            $inc: {
              pendingPoints: -tx.amount,
              availablePoints: tx.amount,
              lifetimeEarnedPoints: tx.amount,
            },
          },
          { new: true },
        );
        if (updatedWallet) {
          await rewardWalletService.syncWalletLevel(updatedWallet, 'Pending reward approved');
        }
      }
    }

    if (payload.suspendUserRewards) {
      await RewardWalletModel.updateOne(
        { userId: doc.userId },
        { $set: { rewardSuspended: true, suspensionReason: payload.resolutionNotes } },
      );
    }

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_FRAUD_CASE_RESOLVED',
      targetType: 'REWARD_FRAUD_CASE',
      targetId: caseId,
      metadata: payload,
    });

    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      transactionId: doc.transactionId?.toString(),
      referralId: doc.referralId?.toString(),
      riskScore: doc.riskScore,
      riskReasons: doc.riskReasons,
      status: doc.status,
      resolutionNotes: doc.resolutionNotes,
      reviewedByAdminId: doc.reviewedByAdminId?.toString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  },

  async setUserSuspended(
    userId: string,
    suspended: boolean,
    reason: string | undefined,
    actor: AuditActor,
  ): Promise<RewardWallet> {
    const targetUser = await UserModel.findById(userId).select('_id').lean();
    if (!targetUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    assertNotSelfTargetedPrivilegeChange(
      actor,
      targetUser._id.toString(),
      suspended,
      'reward privileges',
    );

    const wallet = await rewardWalletService.getOrCreateWalletDoc(targetUser._id.toString());
    wallet.rewardSuspended = suspended;
    wallet.suspensionReason = suspended ? reason ?? 'Suspended by Super Admin' : undefined;
    await wallet.save();

    await adminService.recordAuditLog({
      actor,
      action: suspended ? 'ADMIN_REWARD_USER_SUSPENDED' : 'ADMIN_REWARD_USER_RESTORED',
      targetType: 'REWARD_WALLET',
      targetId: userId,
      metadata: { reason },
    });

    const levels = await rewardWalletService.listLevels();
    return toWalletDTO(wallet, levels);
  },

  async getConfig(): Promise<RewardPlatformConfig> {
    await ensureDefaultRewardEcosystem();
    const doc = await RewardPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' });
    return {
      rewardsEnabled: doc!.rewardsEnabled,
      defaultPointsExpiryDays: doc!.defaultPointsExpiryDays,
      levelReviewMode: doc!.levelReviewMode,
      suspiciousRiskThreshold: doc!.suspiciousRiskThreshold,
      highValueAdjustmentThreshold: doc!.highValueAdjustmentThreshold,
      reservationExpiryHours: doc!.reservationExpiryHours,
      pointsNotCashDisclosure: doc!.pointsNotCashDisclosure,
      updatedAt: doc!.updatedAt?.toISOString(),
    };
  },

  async updateConfig(
    payload: Partial<RewardPlatformConfig>,
    actor: AuditActor,
  ): Promise<RewardPlatformConfig> {
    await ensureDefaultRewardEcosystem();
    const doc = await RewardPlatformConfigModel.findOneAndUpdate(
      { singletonKey: 'GLOBAL' },
      { $set: payload },
      { new: true },
    );

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_REWARD_CONFIG_UPDATED',
      targetType: 'REWARD_CONFIG',
      targetId: 'GLOBAL',
      metadata: payload as Record<string, unknown>,
    });

    return {
      rewardsEnabled: doc!.rewardsEnabled,
      defaultPointsExpiryDays: doc!.defaultPointsExpiryDays,
      levelReviewMode: doc!.levelReviewMode,
      suspiciousRiskThreshold: doc!.suspiciousRiskThreshold,
      highValueAdjustmentThreshold: doc!.highValueAdjustmentThreshold,
      reservationExpiryHours: doc!.reservationExpiryHours,
      pointsNotCashDisclosure: doc!.pointsNotCashDisclosure,
      updatedAt: doc!.updatedAt?.toISOString(),
    };
  },

  async exportCsvReport(): Promise<string> {
    const txs = await RewardTransactionModel.find().sort({ createdAt: -1 }).limit(500).lean();
    const header = 'TransactionId,UserId,Amount,Type,Source,Status,Description,CreatedAt';
    const rows = txs.map((t) =>
      [
        t._id.toString(),
        t.userId.toString(),
        t.amount,
        t.transactionType,
        t.activitySource,
        t.status,
        `"${(t.description || '').replace(/"/g, '""')}"`,
        t.createdAt.toISOString(),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  },
};
