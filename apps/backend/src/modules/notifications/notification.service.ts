import { NotificationItem, NotificationType, PaginatedResponse } from '@vyonex/shared-types';
import { NotificationDocument, NotificationModel } from './notification.model';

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

export interface PushNotificationProvider {
  sendPush(params: {
    recipientId: string;
    title: string;
    message: string;
    data?: Record<string, string>;
  }): Promise<void>;
}

class NoopPushProvider implements PushNotificationProvider {
  async sendPush(): Promise<void> {
    // Push gateway (FCM / APNs / Expo Push) integrates here when device tokens are registered.
  }
}

const pushProvider: PushNotificationProvider = new NoopPushProvider();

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

    void pushProvider.sendPush({
      recipientId: params.recipientId,
      title: params.title,
      message: params.message,
      ...(params.entityId ? { data: { entityId: params.entityId } } : {}),
    });

    return toNotificationDTO(doc);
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
};
