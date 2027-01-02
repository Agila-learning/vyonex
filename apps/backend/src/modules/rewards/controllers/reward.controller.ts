import { Request, Response } from 'express';
import { RewardCatalogCategory } from '@vyonex/shared-types';
import { sendSuccess } from '../../../common/utils/apiResponse';
import { asyncHandler } from '../../../common/utils/asyncHandler';
import { RewardTransactionModel } from '../models/rewardWalletLedger.model';
import { rewardAchievementService } from '../services/rewardAchievement.service';
import { rewardAdminService } from '../services/rewardAdmin.service';
import { rewardCatalogRedemptionService } from '../services/rewardCatalogRedemption.service';
import { rewardReferralService } from '../services/rewardReferral.service';
import { rewardScratchCardService } from '../services/rewardScratchCard.service';
import { rewardWalletService, toTransactionDTO } from '../services/rewardWallet.service';

export const rewardController = {
  getDashboard: asyncHandler(async (req: Request, res: Response) => {
    const userId = req.auth!.userId;
    const [
      wallet,
      levels,
      recentTxDocs,
      achievements,
      catalogRes,
      referralSummary,
      config,
    ] = await Promise.all([
      rewardWalletService.getWallet(userId),
      rewardWalletService.listLevels(),
      RewardTransactionModel.find({ userId }).sort({ createdAt: -1 }).limit(8),
      rewardAchievementService.getUserAchievements(userId),
      rewardCatalogRedemptionService.listCatalog(undefined, 1, 6),
      rewardReferralService.getMyReferralSummary(userId),
      rewardAdminService.getConfig(),
    ]);

    return sendSuccess(
      res,
      {
        wallet,
        levels,
        recentTransactions: recentTxDocs.map(toTransactionDTO),
        unlockedAchievements: achievements.filter((a) => a.unlocked),
        featuredRewards: catalogRes.items,
        referralSummary,
        config,
      },
      'Rewards dashboard retrieved',
    );
  }),

  getWallet: asyncHandler(async (req: Request, res: Response) => {
    const wallet = await rewardWalletService.getWallet(req.auth!.userId);
    return sendSuccess(res, wallet, 'Reward wallet retrieved');
  }),

  listTransactions: asyncHandler(async (req: Request, res: Response) => {
    const userId = req.auth!.userId;
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      RewardTransactionModel.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      RewardTransactionModel.countDocuments({ userId }),
    ]);

    return sendSuccess(
      res,
      {
        items: docs.map(toTransactionDTO),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      'Reward transactions retrieved',
    );
  }),

  listLevels: asyncHandler(async (_req: Request, res: Response) => {
    const levels = await rewardWalletService.listLevels();
    return sendSuccess(res, levels, 'Reward levels retrieved');
  }),

  listAchievements: asyncHandler(async (_req: Request, res: Response) => {
    const items = await rewardAchievementService.listAllAchievements();
    return sendSuccess(res, items, 'Achievements catalog retrieved');
  }),

  getMyAchievements: asyncHandler(async (req: Request, res: Response) => {
    const items = await rewardAchievementService.getUserAchievements(req.auth!.userId);
    return sendSuccess(res, items, 'User achievements retrieved');
  }),

  listCatalog: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const category = req.query.category ? (String(req.query.category) as RewardCatalogCategory) : undefined;
    const result = await rewardCatalogRedemptionService.listCatalog(category, page, limit);
    return sendSuccess(res, result, 'Reward store catalog retrieved');
  }),

  getCatalogItem: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardCatalogRedemptionService.getCatalogItem(String(req.params.rewardId));
    return sendSuccess(res, item, 'Reward item retrieved');
  }),

  redeemReward: asyncHandler(async (req: Request, res: Response) => {
    const redemption = await rewardCatalogRedemptionService.redeemReward(req.auth!.userId, req.body);
    return sendSuccess(res, redemption, 'Reward redeemed successfully', 201);
  }),

  listMyRedemptions: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await rewardCatalogRedemptionService.listMyRedemptions(
      req.auth!.userId,
      page,
      limit,
    );
    return sendSuccess(res, result, 'Reward redemptions retrieved');
  }),

  getRedemptionById: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardCatalogRedemptionService.getRedemptionById(
      req.auth!.userId,
      String(req.params.redemptionId),
    );
    return sendSuccess(res, item, 'Redemption details retrieved');
  }),

  cancelRedemption: asyncHandler(async (req: Request, res: Response) => {
    const item = await rewardCatalogRedemptionService.cancelRedemption(
      req.auth!.userId,
      String(req.params.redemptionId),
    );
    return sendSuccess(res, item, 'Redemption cancelled and points refunded');
  }),

  getMyReferrals: asyncHandler(async (req: Request, res: Response) => {
    const summary = await rewardReferralService.getMyReferralSummary(req.auth!.userId);
    return sendSuccess(res, summary, 'Referral summary retrieved');
  }),

  generateReferralCode: asyncHandler(async (req: Request, res: Response) => {
    const result = await rewardReferralService.getOrCreateReferralCode(req.auth!.userId);
    return sendSuccess(res, result, 'Referral code ready');
  }),

  listReferralHistory: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await rewardReferralService.listMyReferralHistory(
      req.auth!.userId,
      page,
      limit,
    );
    return sendSuccess(res, result, 'Referral history retrieved');
  }),

  listMyCoupons: asyncHandler(async (req: Request, res: Response) => {
    const coupons = await rewardCatalogRedemptionService.listCouponsForUser(req.auth!.userId);
    return sendSuccess(res, coupons, 'Eligible coupons retrieved');
  }),

  applyExperience: asyncHandler(async (req: Request, res: Response) => {
    const app = await rewardCatalogRedemptionService.applyForExperience(req.auth!.userId, req.body);
    return sendSuccess(res, app, 'Experience application submitted', 201);
  }),

  listMyExperienceApplications: asyncHandler(async (req: Request, res: Response) => {
    const items = await rewardCatalogRedemptionService.listMyExperienceApplications(req.auth!.userId);
    return sendSuccess(res, items, 'Experience applications retrieved');
  }),

  updateVisibilityPreferences: asyncHandler(async (req: Request, res: Response) => {
    const doc = await rewardWalletService.getOrCreateWalletDoc(req.auth!.userId);
    doc.achievementsVisibleOnProfile = Boolean(req.body.achievementsVisibleOnProfile);
    await doc.save();
    const wallet = await rewardWalletService.getWallet(req.auth!.userId);
    return sendSuccess(res, wallet, 'Reward visibility preference updated');
  }),

  listScratchCards: asyncHandler(async (req: Request, res: Response) => {
    const cards = await rewardScratchCardService.listUserCards(req.auth!.userId);
    return sendSuccess(res, cards, 'Scratch cards retrieved');
  }),

  revealScratchCard: asyncHandler(async (req: Request, res: Response) => {
    const card = await rewardScratchCardService.revealUserCard(
      String(req.params.cardId),
      req.auth!.userId,
    );
    return sendSuccess(res, card, 'Scratch card revealed');
  }),
};
