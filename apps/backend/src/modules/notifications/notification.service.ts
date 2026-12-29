import {
  NotificationItem,
  NotificationPreferences,
  NotificationType,
  PaginatedResponse,
  SOCKET_EVENTS,
} from '@vyonex/shared-types';
import { NotFoundError } from '../../common/errors/AppError';
import { emitToUser } from '../messaging/socketBus';
import { UserModel } from '../users/user.model';
import { DevicePushTokenModel, PushAppTarget, PushPlatform, PushTokenProvider } from './devicePushToken.model';
import { getActivePushProvider, PushNotificationProvider } from './fcmPushProvider';
import { NotificationDocument, NotificationModel } from './notification.model';

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  socialInteractions: true,
  projectUpdates: true,
  leadAlerts: true,
  sponsorshipUpdates: true,
  translationUpdates: true,
  rewardUpdates: true,
  billingAndSecurity: true,
  marketingEmails: false,
};

function getPreferenceKeyForNotification(
  type: NotificationType,
): keyof NotificationPreferences | null {
  if (['NEW_FOLLOWER', 'VIDEO_LIKE', 'VIDEO_COMMENT', 'COMMENT_REPLY', 'NEW_DIRECT_MESSAGE', 'NEW_PROJECT_MESSAGE'].includes(type)) {
    return 'socialInteractions';
  }
  if (type.startsWith('PROPOSAL_') || type.startsWith('MILESTONE_') || type.startsWith('TASK_') || type === 'INVITATION_RECEIVED' || type === 'INTERVIEW_REQUESTED' || type === 'PROJECT_COMPLETED') {
    return 'projectUpdates';
  }
  if (type.startsWith('LEAD_')) {
    return 'leadAlerts';
  }
  if (type.startsWith('CAMPAIGN_') || type === 'AFFILIATE_COMMISSION_UPDATED') {
    return 'sponsorshipUpdates';
  }
  if (type.startsWith('TRANSLATION_')) {
    return 'translationUpdates';
  }
  if (type.startsWith('REWARD_')) {
    return 'rewardUpdates';
  }
  // Security, admin moderation, subscription billing, and refund alerts cannot be silenced
  return null;
}

export function toNotificationDTO(doc: NotificationDocument): NotificationItem {
  return {
    id: doc._id.toString(),
    recipientId: doc.recipientId.toString(),
    actorId: doc.actorId?.toString(),
    actorName: doc.actorName,
    actorAvatarUrl: doc.actorAvatarUrl,
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType,
    entityId: doc.entityId,
    isRead: doc.isRead,
    readAt: doc.readAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export type { PushNotificationProvider };

export const notificationService = {
  async notify(params: {
    recipientId: string;
    actorId?: string;
    actorName?: string;
    actorAvatarUrl?: string;
    type: NotificationType;
    title: string;
    message: string;
    entityType?: NotificationItem['entityType'];
    entityId?: string;
    idempotencyKey?: string;
  }): Promise<NotificationItem | null> {
    if (params.actorId && params.actorId === params.recipientId) {
      return null;
    }

    const prefKey = getPreferenceKeyForNotification(params.type);
    if (prefKey) {
      const recipient = await UserModel.findById(params.recipientId)
        .select('notificationPreferences')
        .lean();
      if (recipient?.notificationPreferences && recipient.notificationPreferences[prefKey] === false) {
        return null;
      }
    }

    if (params.idempotencyKey) {
      const existing = await NotificationModel.findOne({ idempotencyKey: params.idempotencyKey });
      if (existing) {
        return toNotificationDTO(existing);
      }
    }

    let doc: NotificationDocument;
    try {
      doc = await NotificationModel.create({
        recipientId: params.recipientId,
        actorId: params.actorId,
        actorName: params.actorName,
        actorAvatarUrl: params.actorAvatarUrl,
        type: params.type,
        title: params.title,
        message: params.message,
        entityType: params.entityType,
        entityId: params.entityId,
        ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        isRead: false,
      });
    } catch (err: unknown) {
      // Handle concurrent idempotency race safely
      if (
        params.idempotencyKey &&
        typeof err === 'object' &&
        err !== null &&
        (err as { code?: number }).code === 11000
      ) {
        const dup = await NotificationModel.findOne({ idempotencyKey: params.idempotencyKey });
        if (dup) return toNotificationDTO(dup);
      }
      throw err;
    }

    const notificationDto = toNotificationDTO(doc);
    emitToUser(params.recipientId, SOCKET_EVENTS.NOTIFICATION_NEW, notificationDto);

    void getActivePushProvider()
      .sendPush({
        recipientId: params.recipientId,
        title: params.title,
        message: params.message,
        data: {
          notificationId: notificationDto.id,
          type: params.type,
          ...(params.entityType ? { entityType: params.entityType } : {}),
          ...(params.entityId ? { entityId: params.entityId } : {}),
        },
      })
      .catch(() => {});

    return notificationDto;
  },

  async listForUser(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<NotificationItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      NotificationModel.find({ recipientId: userId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      NotificationModel.countDocuments({ recipientId: userId }),
    ]);

    return {
      items: docs.map(toNotificationDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getUnreadCount(userId: string): Promise<number> {
    return NotificationModel.countDocuments({ recipientId: userId, isRead: false });
  },

  async markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null> {
    const updated = await NotificationModel.findOneAndUpdate(
      { _id: notificationId, recipientId: userId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true },
    );
    return updated ? toNotificationDTO(updated) : null;
  },

  async markAllAsRead(userId: string): Promise<number> {
    const result = await NotificationModel.updateMany(
      { recipientId: userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );
    return result.modifiedCount;
  },

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const user = await UserModel.findById(userId).select('notificationPreferences').lean();
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...(user.notificationPreferences ?? {}),
      billingAndSecurity: true,
    };
  },

  async updatePreferences(
    userId: string,
    patch: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(userId);
    const next: NotificationPreferences = {
      ...current,
      ...patch,
      billingAndSecurity: true,
    };
    await UserModel.updateOne(
      { _id: userId },
      { $set: { notificationPreferences: next } },
    );
    return next;
  },

  async registerDeviceToken(
    userId: string,
    input: {
      token: string;
      platform: PushPlatform;
      appTarget: PushAppTarget;
      provider?: PushTokenProvider;
      deviceName?: string;
    },
  ): Promise<{ id: string; registered: boolean }> {
    const doc = await DevicePushTokenModel.findOneAndUpdate(
      { token: input.token.trim() },
      {
        $set: {
          userId,
          platform: input.platform,
          appTarget: input.appTarget,
          provider: input.provider ?? 'FCM',
          ...(input.deviceName ? { deviceName: input.deviceName.trim() } : {}),
          isActive: true,
          lastSeenAt: new Date(),
          failureCount: 0,
        },
        $unset: { lastErrorCode: 1 },
      },
      { upsert: true, new: true },
    );
    return { id: doc._id.toString(), registered: true };
  },

  async unregisterDeviceToken(userId: string, token: string): Promise<{ unregistered: boolean }> {
    const res = await DevicePushTokenModel.updateOne(
      { userId, token: token.trim() },
      { $set: { isActive: false } },
    );
    return { unregistered: res.modifiedCount > 0 };
  },

  async listUserDevices(userId: string): Promise<
    Array<{
      id: string;
      platform: PushPlatform;
      appTarget: PushAppTarget;
      provider: PushTokenProvider;
      isActive: boolean;
      lastSeenAt: string;
    }>
  > {
    const docs = await DevicePushTokenModel.find({ userId }).sort({ lastSeenAt: -1 }).lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      platform: d.platform,
      appTarget: d.appTarget,
      provider: d.provider,
      isActive: d.isActive,
      lastSeenAt: d.lastSeenAt.toISOString(),
    }));
  },
};
