import { Request, Response } from 'express';
import { AccountRole, VideoCategory } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { discoverService } from './discover.service';

export const discoverController = {
  search: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      q?: string;
      type?: 'all' | 'videos' | 'users' | 'companies' | 'hashtags';
      category?: VideoCategory;
      industry?: string;
      location?: string;
      language?: string;
      role?: AccountRole;
      limit: number;
    };
    const result = await discoverService.discover(q, req.auth?.userId);
    return sendSuccess(res, result, 'Discovery results retrieved');
  }),
};
