import { Request, Response, Router } from 'express';
import {
  recommendationDismissSchema,
  recommendationSectionQuerySchema,
} from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { authenticate } from '../auth/auth.middleware';
import { recommendationService } from './recommendation.service';

export const recommendationRouter = Router();

recommendationRouter.get(
  '/overview',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const limit = Math.min(20, Math.max(1, Number(req.query.limit ?? 8) || 8));
    const data = await recommendationService.getOverview(req.auth!.userId, limit);
    return sendSuccess(res, data, 'Personalized recommendations retrieved');
  }),
);

recommendationRouter.get(
  '/section',
  authenticate,
  validateRequest({ query: recommendationSectionQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      section: 'professionals' | 'jobs' | 'projects' | 'business_ideas' | 'reels' | 'posts';
      cursor?: string;
      limit?: number;
    };
    const data = await recommendationService.getSection(
      req.auth!.userId,
      q.section,
      q.cursor,
      Number(q.limit ?? 10) || 10,
    );
    return sendSuccess(res, data, 'Section recommendations retrieved');
  }),
);

recommendationRouter.post(
  '/dismiss',
  authenticate,
  validateRequest({ body: recommendationDismissSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await recommendationService.dismiss(
      req.auth!.userId,
      req.body.targetType,
      req.body.targetId,
    );
    return sendSuccess(res, result, 'Recommendation preference recorded');
  }),
);
