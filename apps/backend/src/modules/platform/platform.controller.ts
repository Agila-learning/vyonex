import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { platformService } from './platform.service';

export const platformController = {
  listIndiaLocations: asyncHandler(async (req: Request, res: Response) => {
    const state = req.query.state ? String(req.query.state) : undefined;
    const locations = await platformService.listIndiaLocations({ state });
    return sendSuccess(res, locations, 'India states, union territories & districts retrieved');
  }),

  listBusinessCategories: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query.q ? String(req.query.q) : undefined;
    const categories = await platformService.listBusinessCategories({ q });
    return sendSuccess(res, categories, 'Business categories retrieved');
  }),

  getPublicPolicies: asyncHandler(async (_req: Request, res: Response) => {
    const policies = await platformService.getPlatformPolicies();
    return sendSuccess(res, policies, 'Platform eligibility and business policies retrieved');
  }),
};
