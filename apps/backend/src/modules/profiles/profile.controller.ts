import { Request, Response } from 'express';
import { BadRequestError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { profileService } from './profile.service';

export const profileController = {
  getMine: asyncHandler(async (req: Request, res: Response) => {
    const profile = await profileService.getMyProfile(req.auth!.userId);
    return sendSuccess(res, profile, 'Professional profile retrieved');
  }),

  updateMine: asyncHandler(async (req: Request, res: Response) => {
    const updated = await profileService.updateMyProfile(req.auth!.userId, req.body);
    return sendSuccess(res, updated, 'Professional profile updated');
  }),

  uploadMedia: asyncHandler(async (req: Request, res: Response) => {
    const files = (req.files ?? {}) as {
      avatar?: Express.Multer.File[];
      cover?: Express.Multer.File[];
    };
    const updated = await profileService.uploadProfileMedia(req.auth!.userId, files);
    return sendSuccess(res, updated, 'Profile media uploaded');
  }),

  checkUsername: asyncHandler(async (req: Request, res: Response) => {
    const username = String(req.query.username ?? '').trim().toLowerCase();
    if (username.length < 3) {
      throw new BadRequestError('Username must be at least 3 characters', 'INVALID_USERNAME');
    }
    const available = await profileService.isUsernameAvailable(username, req.auth?.userId);
    return sendSuccess(res, { username, available }, 'Username availability checked');
  }),

  getByIdOrUsername: asyncHandler(async (req: Request, res: Response) => {
    const profile = await profileService.getPublicProfile(
      String(req.params.identifier),
      req.auth?.userId,
    );
    return sendSuccess(res, profile, 'Public profile retrieved');
  }),

  requestBusinessVerification: asyncHandler(async (req: Request, res: Response) => {
    const notes = typeof req.body?.notes === 'string' ? req.body.notes : undefined;
    const updated = await profileService.requestBusinessVerification(req.auth!.userId, notes);
    return sendSuccess(res, updated, 'Business verification request submitted for Super Admin review');
  }),
};
