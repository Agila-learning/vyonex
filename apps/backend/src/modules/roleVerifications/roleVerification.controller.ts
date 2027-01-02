import { Request, Response } from 'express';
import { AccountRole, RoleVerificationStatus } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { roleVerificationService } from './roleVerification.service';

export const roleVerificationController = {
  getPolicies: asyncHandler(async (_req: Request, res: Response) => {
    const policies = roleVerificationService.listPolicies();
    return sendSuccess(res, policies, 'Role verification policies retrieved');
  }),

  listMine: asyncHandler(async (req: Request, res: Response) => {
    const data = await roleVerificationService.getMyVerifications(req.auth!.userId);
    return sendSuccess(res, data, 'Personal role verification records retrieved');
  }),

  submitOrSave: asyncHandler(async (req: Request, res: Response) => {
    const record = await roleVerificationService.submitOrSave(req.auth!.userId, req.body, {
      ipAddress: req.ip,
      email: req.auth!.email,
    });
    return sendSuccess(
      res,
      record,
      req.body.submitForReview
        ? 'Role verification submitted for review'
        : 'Role verification draft saved',
      200,
    );
  }),

  uploadEvidence: asyncHandler(async (req: Request, res: Response) => {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    const uploaded = await roleVerificationService.uploadEvidenceFile(req.auth!.userId, file!);
    return sendSuccess(res, uploaded, 'Verification evidence uploaded securely', 201);
  }),

  getMyEvidenceLinks: asyncHandler(async (req: Request, res: Response) => {
    const links = await roleVerificationService.generateSignedEvidenceLinks(
      String(req.params.verificationId),
      {
        userId: req.auth!.userId,
        scope: req.auth!.scope,
        permissions: req.auth!.permissions,
        email: req.auth!.email,
        ipAddress: req.ip,
        sid: req.auth?.sessionFamily,
      },
    );
    return sendSuccess(res, links, 'Private evidence links generated');
  }),

  adminListVerifications: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      page: number;
      limit: number;
      accountRole?: AccountRole;
      status?: RoleVerificationStatus;
      search?: string;
    };
    const data = await roleVerificationService.adminListVerifications(q);
    return sendSuccess(res, data, 'Role verification queue retrieved');
  }),

  adminGetById: asyncHandler(async (req: Request, res: Response) => {
    const item = await roleVerificationService.adminGetVerificationById(
      String(req.params.verificationId),
    );
    return sendSuccess(res, item, 'Role verification detail retrieved');
  }),

  adminReview: asyncHandler(async (req: Request, res: Response) => {
    const updated = await roleVerificationService.adminReviewVerification(
      {
        userId: req.auth!.userId,
        email: req.auth!.email,
        ipAddress: req.ip,
      },
      String(req.params.verificationId),
      req.body,
    );
    return sendSuccess(res, updated, 'Role verification review recorded');
  }),

  adminGetEvidenceLinks: asyncHandler(async (req: Request, res: Response) => {
    const links = await roleVerificationService.generateSignedEvidenceLinks(
      String(req.params.verificationId),
      {
        userId: req.auth!.userId,
        scope: req.auth!.scope,
        permissions: req.auth!.permissions,
        email: req.auth!.email,
        ipAddress: req.ip,
        sid: req.auth?.sessionFamily,
      },
    );
    return sendSuccess(res, links, 'Authorized evidence download links generated');
  }),
};
