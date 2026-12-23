import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { reportService } from './report.service';

export const reportController = {
  create: asyncHandler(async (req: Request, res: Response) => {
    const report = await reportService.createReport({
      reporterId: req.auth!.userId,
      targetType: req.body.targetType,
      targetId: req.body.targetId,
      reason: req.body.reason,
      details: req.body.details,
    });
    return sendSuccess(res, report, 'Report submitted for review', 201);
  }),
};
