import { Request, Response } from 'express';
import { PERMISSIONS } from '@vyonex/shared-types';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { getRelationshipSummary, networkService } from './network.service';

export const networkController = {
  sendConnectionRequest: asyncHandler(async (req: Request, res: Response) => {
    const data = await networkService.sendConnectionRequest(
      req.auth!.userId,
      req.body.recipientId,
      req.body.note,
    );
    return sendSuccess(res, data, 'Connection request sent', 201);
  }),

  respondConnectionRequest: asyncHandler(async (req: Request, res: Response) => {
    const data = await networkService.respondConnectionRequest(
      String(req.params.id),
      req.auth!.userId,
      req.body.action,
    );
    return sendSuccess(res, data, `Connection request ${req.body.action.toLowerCase()}ed`);
  }),

  removeConnection: asyncHandler(async (req: Request, res: Response) => {
    const data = await networkService.removeConnection(
      req.auth!.userId,
      String(req.params.peerUserId),
    );
    return sendSuccess(res, data, 'Connection removed');
  }),

  listConnections: asyncHandler(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await networkService.listConnections(req.auth!.userId, { search, page, limit });
    return sendSuccess(res, data, 'Connections retrieved');
  }),

  listConnectionRequests: asyncHandler(async (req: Request, res: Response) => {
    const direction = req.query.direction === 'outgoing' ? 'outgoing' : 'incoming';
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await networkService.listConnectionRequests(
      req.auth!.userId,
      direction,
      page,
      limit,
    );
    return sendSuccess(res, data, 'Connection requests retrieved');
  }),

  listFollowers: asyncHandler(async (req: Request, res: Response) => {
    const targetUserId =
      typeof req.query.userId === 'string' && req.query.userId
        ? req.query.userId
        : req.auth!.userId;
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const isAdmin =
      req.auth!.scope === 'ADMIN' || req.auth!.permissions.includes(PERMISSIONS.ADMIN_USER_READ);
    const data = await networkService.listNetworkFollowers(
      targetUserId,
      req.auth!.userId,
      page,
      limit,
      isAdmin,
    );
    return sendSuccess(res, data, 'Followers retrieved');
  }),

  listFollowing: asyncHandler(async (req: Request, res: Response) => {
    const targetUserId =
      typeof req.query.userId === 'string' && req.query.userId
        ? req.query.userId
        : req.auth!.userId;
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const isAdmin =
      req.auth!.scope === 'ADMIN' || req.auth!.permissions.includes(PERMISSIONS.ADMIN_USER_READ);
    const data = await networkService.listNetworkFollowing(
      targetUserId,
      req.auth!.userId,
      page,
      limit,
      isAdmin,
    );
    return sendSuccess(res, data, 'Following retrieved');
  }),

  getStatus: asyncHandler(async (req: Request, res: Response) => {
    const data = await getRelationshipSummary(req.auth!.userId, String(req.params.peerUserId));
    return sendSuccess(res, data, 'Relationship status retrieved');
  }),

  recordProfileView: asyncHandler(async (req: Request, res: Response) => {
    const data = await networkService.recordProfileView(
      String(req.params.userId),
      req.auth!.userId,
    );
    return sendSuccess(res, data, 'Profile view processed');
  }),

  listMyProfileViews: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await networkService.listMyProfileViews(req.auth!.userId, page, limit);
    return sendSuccess(res, data, 'Profile views retrieved');
  }),
};
