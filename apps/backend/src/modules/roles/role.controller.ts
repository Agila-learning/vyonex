import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { roleService } from './role.service';

export const roleController = {
  listRoles: asyncHandler(async (_req: Request, res: Response) => {
    const roles = await roleService.listRoles(false);
    return sendSuccess(res, roles, 'Available business roles retrieved');
  }),

  listPermissions: asyncHandler(async (_req: Request, res: Response) => {
    const permissions = await roleService.listPermissions();
    return sendSuccess(res, permissions, 'Permissions catalog retrieved');
  }),

  switchActiveRole: asyncHandler(async (req: Request, res: Response) => {
    const updated = await roleService.switchActiveRole(req.auth!.userId, req.body.activeRole);
    return sendSuccess(res, updated, 'Active role switched successfully');
  }),

  selfAssignRoles: asyncHandler(async (req: Request, res: Response) => {
    const updated = await roleService.selfAssignRoles(req.auth!.userId, req.body.roles);
    return sendSuccess(res, updated, 'Account roles updated successfully');
  }),
};
