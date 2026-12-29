import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { privacyService } from './privacy.service';
import { userService } from './user.service';

export const userController = {
  getMyProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await userService.getProfileById(req.auth!.userId);
    return sendSuccess(res, profile, 'Profile retrieved successfully');
  }),

  updateMyProfile: asyncHandler(async (req: Request, res: Response) => {
    const updated = await userService.updateProfile(req.auth!.userId, req.body);
    return sendSuccess(res, updated, 'Profile updated successfully');
  }),

  getPolicies: asyncHandler(async (_req: Request, res: Response) => {
    const policies = privacyService.getPoliciesSummary();
    return sendSuccess(res, policies, 'Platform privacy and legal policy metadata');
  }),

  acceptConsent: asyncHandler(async (req: Request, res: Response) => {
    const record = await privacyService.recordConsentAcceptance(
      req.auth!.userId,
      String(req.body?.version ?? '2026-12-v1'),
    );
    return sendSuccess(res, record, 'Privacy consent recorded');
  }),

  exportMyData: asyncHandler(async (req: Request, res: Response) => {
    const payload = await privacyService.exportPersonalData(req.auth!.userId);
    return sendSuccess(res, payload, 'Personal data export compiled');
  }),

  deleteMyAccount: asyncHandler(async (req: Request, res: Response) => {
    const result = await privacyService.requestAccountDeletion(
      req.auth!.userId,
      typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      typeof req.ip === 'string' ? req.ip : undefined,
    );
    return sendSuccess(res, result, 'Account deletion request processed');
  }),
};
