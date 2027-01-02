import { Router } from 'express';
import { z } from 'zod';
import {
  applyExperienceRewardSchema,
  redeemRewardSchema,
  updateRewardVisibilitySchema,
} from '@vyonex/validation';
import { validateRequest } from '../../../common/middleware/validateRequest';
import { authenticate } from '../../auth/auth.middleware';
import { rewardController } from '../controllers/reward.controller';

const rewardIdParam = z.object({ rewardId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid reward ID') });
const redemptionIdParam = z.object({
  redemptionId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid redemption ID'),
});
const scratchCardIdParam = z.object({
  cardId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid scratch card ID'),
});

export const rewardRouter = Router();

rewardRouter.get('/levels', rewardController.listLevels);
rewardRouter.get('/achievements', rewardController.listAchievements);

rewardRouter.use(authenticate);

rewardRouter.get('/dashboard', rewardController.getDashboard);
rewardRouter.get('/wallet', rewardController.getWallet);
rewardRouter.get('/transactions', rewardController.listTransactions);
rewardRouter.get('/achievements/me', rewardController.getMyAchievements);

rewardRouter.get('/catalog', rewardController.listCatalog);
rewardRouter.get(
  '/catalog/:rewardId',
  validateRequest({ params: rewardIdParam }),
  rewardController.getCatalogItem,
);

rewardRouter.post(
  '/redemptions',
  validateRequest({ body: redeemRewardSchema }),
  rewardController.redeemReward,
);
rewardRouter.get('/redemptions', rewardController.listMyRedemptions);
rewardRouter.get(
  '/redemptions/:redemptionId',
  validateRequest({ params: redemptionIdParam }),
  rewardController.getRedemptionById,
);
rewardRouter.post(
  '/redemptions/:redemptionId/cancel',
  validateRequest({ params: redemptionIdParam }),
  rewardController.cancelRedemption,
);

rewardRouter.get('/referrals/me', rewardController.getMyReferrals);
rewardRouter.post('/referrals/generate', rewardController.generateReferralCode);
rewardRouter.get('/referrals/history', rewardController.listReferralHistory);

rewardRouter.get('/coupons/me', rewardController.listMyCoupons);
rewardRouter.post(
  '/experience-applications',
  validateRequest({ body: applyExperienceRewardSchema }),
  rewardController.applyExperience,
);
rewardRouter.get('/experience-applications/me', rewardController.listMyExperienceApplications);
rewardRouter.patch(
  '/preferences',
  validateRequest({ body: updateRewardVisibilitySchema }),
  rewardController.updateVisibilityPreferences,
);

rewardRouter.get('/scratch-cards', rewardController.listScratchCards);
rewardRouter.post(
  '/scratch-cards/:cardId/reveal',
  validateRequest({ params: scratchCardIdParam }),
  rewardController.revealScratchCard,
);
