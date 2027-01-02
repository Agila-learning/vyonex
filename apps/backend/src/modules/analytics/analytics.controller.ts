import { Request, Response } from 'express';
import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { analyticsService } from './analytics.service';

export const analyticsController = {
  recordEvent: asyncHandler(async (req: Request, res: Response) => {
    const result = await analyticsService.recordEvent({
      videoId: String(req.params.id),
      eventType: req.body.eventType,
      watchDurationSeconds: req.body.watchDurationSeconds ?? 0,
      sessionKey: req.body.sessionKey,
      userId: req.auth?.userId,
      ipAddress: req.ip,
    });
    return sendSuccess(res, result, 'Analytics event recorded');
  }),

  getVideoAnalytics: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = Boolean(
      req.auth?.scope === 'ADMIN' && req.auth?.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN),
    );
    const summary = await analyticsService.getVideoAnalytics(
      String(req.params.id),
      req.auth!.userId,
      isAdmin,
    );
    return sendSuccess(res, summary, 'Video analytics retrieved');
  }),

  getMyOverview: asyncHandler(async (req: Request, res: Response) => {
    const rawDays = Number(req.query.days ?? 14);
    const periodDays = Number.isFinite(rawDays)
      ? Math.min(30, Math.max(7, Math.round(rawDays)))
      : 14;
    const overview = await analyticsService.getUserAnalyticsOverview(
      req.auth!.userId,
      periodDays,
    );
    return sendSuccess(res, overview, 'User analytics overview retrieved');
  }),
};
