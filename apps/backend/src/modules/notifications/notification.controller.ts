import { Request, Response } from 'express';
import { NotFoundError } from '../../common/errors/AppError';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { notificationService } from './notification.service';

export const notificationController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const result = await notificationService.listForUser(req.auth!.userId, page, limit);
    return sendSuccess(res, result, 'Notifications retrieved');
  }),

  unreadCount: asyncHandler(async (req: Request, res: Response) => {
    const unreadCount = await notificationService.getUnreadCount(req.auth!.userId);
    return sendSuccess(res, { unreadCount }, 'Unread notification count retrieved');
  }),

  markRead: asyncHandler(async (req: Request, res: Response) => {
    const updated = await notificationService.markAsRead(
      req.auth!.userId,
      String(req.params.id),
    );
    if (!updated) throw new NotFoundError('Notification not found', 'NOTIFICATION_NOT_FOUND');
    return sendSuccess(res, updated, 'Notification marked as read');
  }),

  markAllRead: asyncHandler(async (req: Request, res: Response) => {
    const updatedCount = await notificationService.markAllAsRead(req.auth!.userId);
    return sendSuccess(res, { updatedCount }, 'All notifications marked as read');
  }),

  getPreferences: asyncHandler(async (req: Request, res: Response) => {
    const prefs = await notificationService.getPreferences(req.auth!.userId);
    return sendSuccess(res, prefs, 'Notification preferences retrieved');
  }),

  updatePreferences: asyncHandler(async (req: Request, res: Response) => {
    const prefs = await notificationService.updatePreferences(req.auth!.userId, req.body);
    return sendSuccess(res, prefs, 'Notification preferences updated');
  }),

  listDevices: asyncHandler(async (req: Request, res: Response) => {
    const devices = await notificationService.listUserDevices(req.auth!.userId);
    return sendSuccess(res, devices, 'Registered push devices retrieved');
  }),

  getPushStatus: asyncHandler(async (req: Request, res: Response) => {
    const status = await notificationService.getPushStatus(req.auth!.userId);
    return sendSuccess(res, status, 'Push notification readiness retrieved');
  }),

  registerDevice: asyncHandler(async (req: Request, res: Response) => {
    const result = await notificationService.registerDeviceToken(req.auth!.userId, req.body);
    return sendSuccess(res, result, 'Device registered for push notifications', 201);
  }),

  unregisterDevice: asyncHandler(async (req: Request, res: Response) => {
    const token = String(req.body?.token ?? req.params?.token ?? '');
    const result = await notificationService.unregisterDeviceToken(req.auth!.userId, token);
    return sendSuccess(res, result, 'Device unregistered from push notifications');
  }),
};
