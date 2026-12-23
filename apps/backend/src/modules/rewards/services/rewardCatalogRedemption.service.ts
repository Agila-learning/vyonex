import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  PaginatedResponse,
  RewardCatalogCategory,
  RewardCatalogItem,
  RewardCoupon,
  RewardExperienceApplication,
  RewardRedemption,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { notificationService } from '../../notifications/notification.service';
import { entitlementService } from '../../subscriptions/entitlement.service';
import { UserModel } from '../../users/user.model';
import {
  RewardCatalogDocument,
  RewardCatalogModel,
  RewardCouponDocument,
  RewardCouponModel,
  RewardCouponRedemptionModel,
  RewardExperienceApplicationDocument,
  RewardExperienceApplicationModel,
  RewardRedemptionDocument,
  RewardRedemptionModel,
} from '../models/rewardCatalogAndCoupons.model';
import { RewardPlatformConfigModel } from '../models/rewardConfigModels.model';
import { LEVEL_ORDER } from './rewardSeeds.service';
import { rewardWalletService } from './rewardWallet.service';

export function toCatalogDTO(doc: RewardCatalogDocument): RewardCatalogItem {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description,
    category: doc.category,
    imageUrl: doc.imageUrl,
    pointsRequired: doc.pointsRequired,
    minLevel: doc.minLevel,
    totalQuantity: doc.totalQuantity,
    remainingQuantity: doc.remainingQuantity,
    perUserLimit: doc.perUserLimit,
    startDate: doc.startDate?.toISOString(),
    endDate: doc.endDate?.toISOString(),
    termsAndConditions: doc.termsAndConditions,
    partnerName: doc.partnerName,
    redemptionMethod: doc.redemptionMethod,
    externalBookingUrl: doc.externalBookingUrl,
    requiresAdminApproval: doc.requiresAdminApproval,
    requiresActiveSubscription: doc.requiresActiveSubscription,
    isExperience: doc.isExperience,
    experienceLocation: doc.experienceLocation,
    experienceDate: doc.experienceDate?.toISOString(),
    applicationDeadline: doc.applicationDeadline?.toISOString(),
    selectionCriteria: doc.selectionCriteria,
    isFeatured: doc.isFeatured,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toRedemptionDTO(doc: RewardRedemptionDocument): RewardRedemption {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    rewardId: doc.rewardId.toString(),
    rewardName: doc.rewardName,
    category: doc.category,
    pointsSpent: doc.pointsSpent,
    status: doc.status,
    redemptionMethod: doc.redemptionMethod,
    issuedCouponCode: doc.issuedCouponCode,
    voucherReference: doc.voucherReference,
    fulfilmentNotes: doc.fulfilmentNotes,
    reservationExpiresAt: doc.reservationExpiresAt?.toISOString(),
    reviewedByAdminId: doc.reviewedByAdminId?.toString(),
    fulfilledAt: doc.fulfilledAt?.toISOString(),
    cancelledAt: doc.cancelledAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toCouponDTO(doc: RewardCouponDocument): RewardCoupon {
  return {
    id: doc._id.toString(),
    code: doc.code,
    rewardId: doc.rewardId?.toString(),
    partnerName: doc.partnerName,
    title: doc.title,
    description: doc.description,
    discountType: doc.discountType,
    discountLabel: doc.discountLabel,
    startDate: doc.startDate.toISOString(),
    expiryDate: doc.expiryDate.toISOString(),
    maxRedemptions: doc.maxRedemptions,
    usedCount: doc.usedCount,
    perUserLimit: doc.perUserLimit,
    eligibleLevels: doc.eligibleLevels,
    eligibleRoles: doc.eligibleRoles,
    termsAndConditions: doc.termsAndConditions,
    isActive: doc.isActive,
  };
}

export function toExperienceAppDTO(
  doc: RewardExperienceApplicationDocument,
  userName?: string,
): RewardExperienceApplication {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    userName,
    rewardId: doc.rewardId.toString(),
    rewardName: doc.rewardName,
    userLevelAtApply: doc.userLevelAtApply,
    pointsHeld: doc.pointsHeld,
    statement: doc.statement,
    status: doc.status,
    adminNotes: doc.adminNotes,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const rewardCatalogRedemptionService = {
  async listCatalog(
    category?: RewardCatalogCategory,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<RewardCatalogItem>> {
    const now = new Date();
    const filter: Record<string, unknown> = {
      status: 'ACTIVE',
      remainingQuantity: { $gt: 0 },
      $and: [
        { $or: [{ startDate: { $exists: false } }, { startDate: { $lte: now } }] },
        { $or: [{ endDate: { $exists: false } }, { endDate: { $gte: now } }] },
      ],
    };
    if (category) filter.category = category;

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardCatalogModel.find(filter)
        .sort({ isFeatured: -1, pointsRequired: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      RewardCatalogModel.countDocuments(filter),
    ]);

    return {
      items: docs.map(toCatalogDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async getCatalogItem(rewardId: string): Promise<RewardCatalogItem> {
    const doc = await RewardCatalogModel.findById(rewardId);
    if (!doc) throw new NotFoundError('Reward catalog item not found', 'REWARD_NOT_FOUND');
    return toCatalogDTO(doc);
  },

  async listCouponsForUser(userId: string): Promise<RewardCoupon[]> {
    const [wallet, user] = await Promise.all([
      rewardWalletService.getOrCreateWalletDoc(userId),
      UserModel.findById(userId).select('roles').lean(),
    ]);
    const now = new Date();
    const docs = await RewardCouponModel.find({
      isActive: true,
      expiryDate: { $gte: now },
      eligibleLevels: wallet.currentLevel,
    }).sort({ expiryDate: 1 });

    const userRoles = user?.roles ?? [];
    return docs
      .filter(
        (c) =>
          c.usedCount < c.maxRedemptions &&
          (c.eligibleRoles.length === 0 || c.eligibleRoles.some((r) => userRoles.includes(r))),
      )
      .map(toCouponDTO);
  },

  async redeemReward(
    userId: string,
    input: { rewardId: string; couponCode?: string; confirmTerms: boolean },
  ): Promise<RewardRedemption> {
    if (!input.confirmTerms) {
      throw new BadRequestError('Accept reward terms and conditions first', 'TERMS_NOT_ACCEPTED');
    }

    const [wallet, reward, user, cfg] = await Promise.all([
      rewardWalletService.getOrCreateWalletDoc(userId),
      RewardCatalogModel.findById(input.rewardId),
      UserModel.findById(userId).select('roles status').lean(),
      RewardPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
    ]);

    if (!reward) throw new NotFoundError('Reward item not found', 'REWARD_NOT_FOUND');
    if (wallet.rewardSuspended) {
      throw new ForbiddenError('Reward redemptions suspended on your account', 'REWARD_SUSPENDED');
    }
    if (reward.status !== 'ACTIVE' || reward.remainingQuantity <= 0) {
      throw new BadRequestError('Reward is currently unavailable or out of stock', 'REWARD_UNAVAILABLE');
    }

    const now = new Date();
    if ((reward.startDate && reward.startDate > now) || (reward.endDate && reward.endDate < now)) {
      throw new BadRequestError('Reward redemption window is closed', 'REWARD_EXPIRED');
    }

    if (LEVEL_ORDER[wallet.currentLevel] < LEVEL_ORDER[reward.minLevel]) {
      throw new ForbiddenError(
        `This reward requires ${reward.minLevel} level (current: ${wallet.currentLevel})`,
        'INSUFFICIENT_REWARD_LEVEL',
      );
    }

    if (reward.requiresActiveSubscription) {
      const snap = await entitlementService.getUserEntitlementSnapshot(userId);
      if (!snap.hasActiveSubscriptionOrTrial) {
        throw new ForbiddenError(
          'This specific partner benefit requires an active VYONEX Premium subscription or trial',
          'SUBSCRIPTION_ENTITLEMENT_REQUIRED',
        );
      }
    }

    const userRedeemCount = await RewardRedemptionModel.countDocuments({
      userId,
      rewardId: reward._id,
      status: { $nin: ['CANCELLED', 'REJECTED', 'EXPIRED'] },
    });
    if (userRedeemCount >= reward.perUserLimit) {
      throw new ConflictError('Per-user redemption limit reached for this reward', 'REDEMPTION_LIMIT_REACHED');
    }

    // Optional coupon validation
    let validatedCoupon: RewardCouponDocument | null = null;
    if (input.couponCode) {
      const code = input.couponCode.trim().toUpperCase();
      validatedCoupon = await RewardCouponModel.findOne({ code });
      if (!validatedCoupon || !validatedCoupon.isActive) {
        throw new BadRequestError('Coupon code is invalid or inactive', 'INVALID_COUPON');
      }
      if (validatedCoupon.expiryDate < now || validatedCoupon.startDate > now) {
        throw new BadRequestError('Coupon has expired or is not active yet', 'COUPON_EXPIRED');
      }
      if (!validatedCoupon.eligibleLevels.includes(wallet.currentLevel)) {
        throw new ForbiddenError('Your reward level is not eligible for this coupon', 'COUPON_INELIGIBLE');
      }
      const userRoles = user?.roles ?? [];
      if (
        validatedCoupon.eligibleRoles.length > 0 &&
        !validatedCoupon.eligibleRoles.some((r) => userRoles.includes(r))
      ) {
        throw new ForbiddenError('Your role is not eligible for this coupon', 'COUPON_INELIGIBLE');
      }
      const userUsedCouponCount = await RewardCouponRedemptionModel.countDocuments({
        couponId: validatedCoupon._id,
        userId,
      });
      if (userUsedCouponCount >= validatedCoupon.perUserLimit) {
        throw new ConflictError('You have already used this coupon', 'COUPON_ALREADY_USED');
      }
      // Atomically claim coupon slot
      const updatedCoupon = await RewardCouponModel.findOneAndUpdate(
        {
          _id: validatedCoupon._id,
          $expr: { $lt: ['$usedCount', '$maxRedemptions'] },
        },
        { $inc: { usedCount: 1 } },
        { new: true },
      );
      if (!updatedCoupon) {
        throw new BadRequestError('Coupon maximum redemption cap reached', 'COUPON_EXHAUSTED');
      }
    }

    // Atomically reserve 1 stock slot BEFORE deducting points
    const reservedCatalog = await RewardCatalogModel.findOneAndUpdate(
      { _id: reward._id, status: 'ACTIVE', remainingQuantity: { $gte: 1 } },
      { $inc: { remainingQuantity: -1 } },
      { new: true },
    );
    if (!reservedCatalog) {
      if (validatedCoupon) {
        await RewardCouponModel.updateOne({ _id: validatedCoupon._id }, { $inc: { usedCount: -1 } });
      }
      throw new ConflictError('Reward just sold out; please refresh catalog', 'REWARD_OUT_OF_STOCK');
    }

    if (reservedCatalog.remainingQuantity === 0) {
      await RewardCatalogModel.updateOne({ _id: reservedCatalog._id }, { $set: { status: 'EXHAUSTED' } });
    }

    const txRef = new mongoose.Types.ObjectId();
    try {
      await rewardWalletService.recordAtomicDebit({
        userId,
        pointsToDeduct: reward.pointsRequired,
        transactionType: 'REDEEMED',
        activitySource: 'STORE_REDEMPTION',
        description: `Redeemed: ${reward.name}`,
        idempotencyKey: `redeem:${txRef.toString()}`,
        relatedEntityType: 'REWARD_REDEMPTION',
        relatedEntityId: txRef.toString(),
        counterField: 'redeemedPoints',
        // Critical: redeeming rewards NEVER reduces lifetimeEarnedPoints
        reduceLifetime: false,
      });
    } catch (debitErr) {
      // Rollback reserved stock + coupon usage if balance check fails
      await RewardCatalogModel.updateOne(
        { _id: reward._id },
        { $inc: { remainingQuantity: 1 }, $set: { status: 'ACTIVE' } },
      );
      if (validatedCoupon) {
        await RewardCouponModel.updateOne({ _id: validatedCoupon._id }, { $inc: { usedCount: -1 } });
      }
      throw debitErr;
    }

    const expiryHrs = cfg?.reservationExpiryHours ?? 72;
    const voucherReference = `VX-VCH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const initialStatus = reward.requiresAdminApproval ? 'PENDING_APPROVAL' : 'RESERVED';

    const redemption = await RewardRedemptionModel.create({
      _id: txRef,
      userId,
      rewardId: reward._id,
      rewardName: reward.name,
      category: reward.category,
      pointsSpent: reward.pointsRequired,
      status: initialStatus,
      redemptionMethod: reward.redemptionMethod,
      issuedCouponCode: validatedCoupon?.code,
      voucherReference,
      reservationExpiresAt: new Date(Date.now() + expiryHrs * 3_600_000),
    });

    if (validatedCoupon) {
      await RewardCouponRedemptionModel.create({
        couponId: validatedCoupon._id,
        userId,
        redemptionId: redemption._id,
        couponCode: validatedCoupon.code,
      });
    }

    await notificationService.notify({
      recipientId: userId,
      actorName: 'VYONEX Rewards Store',
      type: 'REWARD_REDEMPTION_UPDATED',
      title: 'Reward Redemption Submitted',
      message: `${reward.name} (${voucherReference}) is ${initialStatus}.`,
      entityType: 'REWARD_REDEMPTION',
      entityId: redemption._id.toString(),
      idempotencyKey: `rdm-init:${redemption._id.toString()}`,
    });

    return toRedemptionDTO(redemption);
  },

  async listMyRedemptions(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<RewardRedemption>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      RewardRedemptionModel.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      RewardRedemptionModel.countDocuments({ userId }),
    ]);
    return {
      items: docs.map(toRedemptionDTO),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async getRedemptionById(userId: string, redemptionId: string): Promise<RewardRedemption> {
    const doc = await RewardRedemptionModel.findOne({ _id: redemptionId, userId });
    if (!doc) throw new NotFoundError('Redemption not found', 'REDEMPTION_NOT_FOUND');
    return toRedemptionDTO(doc);
  },

  async cancelRedemption(userId: string, redemptionId: string): Promise<RewardRedemption> {
    const doc = await RewardRedemptionModel.findOne({ _id: redemptionId, userId });
    if (!doc) throw new NotFoundError('Redemption not found', 'REDEMPTION_NOT_FOUND');

    if (!['RESERVED', 'PENDING_APPROVAL'].includes(doc.status)) {
      throw new BadRequestError(
        `Redemption in status ${doc.status} cannot be cancelled`,
        'INVALID_REDEMPTION_STATE',
      );
    }

    doc.status = 'CANCELLED';
    doc.cancelledAt = new Date();
    await doc.save();

    await RewardCatalogModel.updateOne(
      { _id: doc.rewardId },
      { $inc: { remainingQuantity: 1 }, $set: { status: 'ACTIVE' } },
    );

    await rewardWalletService.recordAtomicLedgerCredit({
      userId,
      amount: doc.pointsSpent,
      transactionType: 'REFUND',
      activitySource: 'STORE_REDEMPTION',
      description: `Points refunded for cancelled redemption: ${doc.rewardName}`,
      idempotencyKey: `rdm-cancel:${doc._id.toString()}`,
      relatedEntityType: 'REWARD_REDEMPTION',
      relatedEntityId: doc._id.toString(),
      affectsLifetime: false,
    });

    return toRedemptionDTO(doc);
  },

  async applyForExperience(
    userId: string,
    input: { rewardId: string; statement: string },
  ): Promise<RewardExperienceApplication> {
    const [wallet, reward] = await Promise.all([
      rewardWalletService.getOrCreateWalletDoc(userId),
      RewardCatalogModel.findById(input.rewardId),
    ]);
    if (!reward || !reward.isExperience) {
      throw new NotFoundError('Experience reward not found', 'EXPERIENCE_NOT_FOUND');
    }
    if (LEVEL_ORDER[wallet.currentLevel] < LEVEL_ORDER[reward.minLevel]) {
      throw new ForbiddenError(
        `Experience requires ${reward.minLevel} level`,
        'INSUFFICIENT_REWARD_LEVEL',
      );
    }
    if (reward.applicationDeadline && reward.applicationDeadline < new Date()) {
      throw new BadRequestError('Experience application deadline has passed', 'DEADLINE_PASSED');
    }
    if (wallet.availablePoints < reward.pointsRequired) {
      throw new BadRequestError('Insufficient available points to apply', 'INSUFFICIENT_REWARD_POINTS');
    }

    try {
      const app = await RewardExperienceApplicationModel.create({
        userId,
        rewardId: reward._id,
        rewardName: reward.name,
        userLevelAtApply: wallet.currentLevel,
        pointsHeld: 0,
        statement: input.statement,
        status: 'APPLIED',
      });
      return toExperienceAppDTO(app);
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        throw new ConflictError('You have already applied for this experience', 'DUPLICATE_APPLICATION');
      }
      throw err;
    }
  },

  async listMyExperienceApplications(userId: string): Promise<RewardExperienceApplication[]> {
    const docs = await RewardExperienceApplicationModel.find({ userId }).sort({ createdAt: -1 });
    return docs.map((d) => toExperienceAppDTO(d));
  },
};
