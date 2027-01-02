import {
  ACCOUNT_ROLES,
  NotificationItem,
  NotificationPreferences,
  NotificationType,
  PaginatedResponse,
  SOCKET_EVENTS,
} from '@vyonex/shared-types';
import { BadRequestError, NotFoundError } from '../../common/errors/AppError';
import { logger } from '../../config/logger';
import { emitToUser } from '../messaging/socketBus';
import { UserPresenceModel } from '../messaging/models/userPresence.model';
import { UserModel } from '../users/user.model';
import { DevicePushTokenModel, PushAppTarget, PushPlatform, PushTokenProvider } from './devicePushToken.model';
import { getActivePushProvider, isFirebaseConfigured, PushNotificationProvider } from './fcmPushProvider';
import { NotificationDocument, NotificationModel } from './notification.model';
import { PushDispatchLogModel } from './pushDispatchLog.model';

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  socialInteractions: true,
  projectUpdates: true,
  leadAlerts: true,
  sponsorshipUpdates: true,
  translationUpdates: true,
  rewardUpdates: true,
  billingAndSecurity: true,
  marketingEmails: false,
  hideLockScreenPreviews: false,
};

function getPreferenceKeyForNotification(
  type: NotificationType,
): keyof NotificationPreferences | null {
  if (
    [
      'NEW_FOLLOWER',
      'VIDEO_LIKE',
      'VIDEO_COMMENT',
      'COMMENT_REPLY',
      'STORY_LIKE',
      'NEW_DIRECT_MESSAGE',
      'NEW_PROJECT_MESSAGE',
      'CONNECTION_REQUEST_RECEIVED',
      'CONNECTION_ACCEPTED',
      'PROFILE_VIEWED',
      'POST_LIKE',
      'POST_COMMENT',
    ].includes(type)
  ) {
    return 'socialInteractions';
  }
  if (
    type.startsWith('PROPOSAL_') ||
    type.startsWith('MILESTONE_') ||
    type.startsWith('TASK_') ||
    type.startsWith('JOB_APPLICATION_') ||
    type === 'INVITATION_RECEIVED' ||
    type === 'INTERVIEW_REQUESTED' ||
    type === 'PROJECT_COMPLETED' ||
    type === 'PROJECT_COMMISSION_AGREEMENT'
  ) {
    return 'projectUpdates';
  }
  if (type.startsWith('LEAD_')) {
    return 'leadAlerts';
  }
  if (
    (type.startsWith('CAMPAIGN_') && type !== 'CAMPAIGN_ADMIN_ACTION') ||
    type === 'AFFILIATE_COMMISSION_UPDATED'
  ) {
    return 'sponsorshipUpdates';
  }
  if (type.startsWith('TRANSLATION_') && type !== 'TRANSLATION_ADMIN_ACTION') {
    return 'translationUpdates';
  }
  if (
    (type.startsWith('REWARD_') && type !== 'REWARD_FRAUD_ALERT') ||
    type.startsWith('SCRATCH_') ||
    type === 'ACHIEVEMENT_UNLOCKED' ||
    type === 'REFERRAL_QUALIFIED' ||
    type === 'EXPERIENCE_APPLICATION_UPDATED'
  ) {
    return 'rewardUpdates';
  }
  // Security, admin moderation (including STORY_ADMIN_ACTION / REWARD_FRAUD_ALERT), subscription billing, and refund alerts cannot be silenced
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
    const recipient = await UserModel.findById(params.recipientId)
      .select('notificationPreferences status deletionRequestedAt privacyAnonymizedAt')
      .lean();

    if (prefKey && recipient?.notificationPreferences && recipient.notificationPreferences[prefKey] === false) {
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
      // Handle concurrent idempotency race safely (never re-dispatch push on duplicate)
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

    // Do not send pushes to restricted/deleted accounts
    if (
      recipient &&
      (recipient.status === 'BLOCKED' ||
        recipient.status === 'SUSPENDED' ||
        Boolean(recipient.deletionRequestedAt) ||
        Boolean(recipient.privacyAnonymizedAt))
    ) {
      return notificationDto;
    }

    const activeProvider = getActivePushProvider();

    // Respect active Do-Not-Disturb status for optional notifications (never silence billing/admin notices)
    let skipPushForDnd = false;
    if (prefKey !== null) {
      const presence = await UserPresenceModel.findOne({ userId: params.recipientId })
        .select('availability dndUntil')
        .lean();
      if (
        presence?.availability === 'DO_NOT_DISTURB' &&
        (!presence.dndUntil || presence.dndUntil.getTime() > Date.now())
      ) {
        skipPushForDnd = true;
      }
    }

    if (skipPushForDnd) {
      await PushDispatchLogModel.create({
        notificationId: doc._id,
        recipientId: params.recipientId,
        provider: activeProvider.providerName,
        notificationType: params.type,
        targetedCount: 0,
        sentCount: 0,
        failureCount: 0,
        deactivatedCount: 0,
        skippedReason: 'DND_ACTIVE',
        errorCodes: [],
        ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
      }).catch(() => {});
      return notificationDto;
    }

    const maskPreview =
      prefKey !== null && Boolean(recipient?.notificationPreferences?.hideLockScreenPreviews);
    const pushTitle = maskPreview ? 'FIC VYONEX' : params.title;
    const pushBody = maskPreview
      ? 'You have a new notification. Open FIC VYONEX to view details.'
      : params.message;

    void activeProvider
      .sendPush({
        recipientId: params.recipientId,
        title: pushTitle,
        message: pushBody,
        data: {
          notificationId: notificationDto.id,
          type: params.type,
          ...(params.entityType ? { entityType: params.entityType } : {}),
          ...(params.entityId ? { entityId: params.entityId } : {}),
        },
      })
      .then((outcome) =>
        PushDispatchLogModel.create({
          notificationId: doc._id,
          recipientId: params.recipientId,
          provider: activeProvider.providerName,
          notificationType: params.type,
          targetedCount: outcome.targetedCount,
          sentCount: outcome.sentCount,
          failureCount: outcome.failureCount,
          deactivatedCount: outcome.deactivatedCount,
          ...(outcome.targetedCount === 0 ? { skippedReason: 'NO_ACTIVE_DEVICES' } : {}),
          errorCodes: outcome.errorCodes,
          ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        }),
      )
      .catch((err) => {
        const errMsg = err instanceof Error ? err.message : 'PUSH_DISPATCH_ERROR';
        logger.error('Unexpected push dispatch failure', {
          recipientId: params.recipientId,
          notificationType: params.type,
          provider: activeProvider.providerName,
          error: errMsg,
        });
        return PushDispatchLogModel.create({
          notificationId: doc._id,
          recipientId: params.recipientId,
          provider: activeProvider.providerName,
          notificationType: params.type,
          targetedCount: 0,
          sentCount: 0,
          failureCount: 1,
          deactivatedCount: 0,
          errorCodes: ['PROVIDER_EXCEPTION'],
          ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        });
      });

    return notificationDto;
  },

  async notifySuperAdmins(params: {
    actorId?: string;
    actorName?: string;
    actorAvatarUrl?: string;
    type?: NotificationType;
    title: string;
    message: string;
    entityType: NotificationItem['entityType'];
    entityId?: string;
    idempotencyKey?: string;
  }): Promise<number> {
    const admins = await UserModel.find({
      roles: ACCOUNT_ROLES.SUPER_ADMIN,
      status: 'ACTIVE',
      deletionRequestedAt: { $exists: false },
      privacyAnonymizedAt: { $exists: false },
    })
      .select('_id')
      .lean();

    let notifiedCount = 0;
    for (const admin of admins) {
      const adminId = admin._id.toString();
      if (params.actorId && params.actorId === adminId) continue;
      const delivered = await this.notify({
        recipientId: adminId,
        actorId: params.actorId,
        actorName: params.actorName,
        actorAvatarUrl: params.actorAvatarUrl,
        type: params.type ?? 'ADMIN_MODERATION',
        title: params.title,
        message: params.message,
        entityType: params.entityType,
        entityId: params.entityId,
        ...(params.idempotencyKey
          ? { idempotencyKey: `${params.idempotencyKey}:${adminId}` }
          : {}),
      }).catch(() => null);
      if (delivered) notifiedCount += 1;
    }
    return notifiedCount;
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
    const trimmed = input.token.trim();
    const provider = input.provider ?? 'FCM';
    const isExpoFormat = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(trimmed);
    const isRawApnsHex = /^[a-fA-F0-9]{64}$/.test(trimmed);

    if (provider === 'EXPO' && !isExpoFormat) {
      throw new BadRequestError('Expo push provider requires an ExponentPushToken[...] token', 'INVALID_PUSH_TOKEN_FORMAT');
    }
    if (provider === 'FCM' && isExpoFormat) {
      throw new BadRequestError('Expo push tokens cannot be sent via native FCM', 'INCOMPATIBLE_PUSH_TOKEN_PROVIDER');
    }
    if (provider === 'FCM' && isRawApnsHex) {
      throw new BadRequestError(
        'Raw APNs hex device tokens require a native Firebase Messaging FCM registration token',
        'APNS_TOKEN_REQUIRES_FCM_BRIDGE',
      );
    }

    const doc = await DevicePushTokenModel.findOneAndUpdate(
      { token: trimmed },
      {
        $set: {
          userId,
          platform: input.platform,
          appTarget: input.appTarget,
          provider,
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
      { $set: { isActive: false, lastErrorCode: 'USER_LOGOUT' } },
    );
    return { unregistered: res.modifiedCount > 0 };
  },

  async deactivateAllUserPushTokens(
    userId: string,
    reason = 'SESSION_REVOKED',
  ): Promise<{ deactivatedCount: number }> {
    const res = await DevicePushTokenModel.updateMany(
      { userId, isActive: true },
      { $set: { isActive: false, lastErrorCode: reason } },
    );
    return { deactivatedCount: res.modifiedCount };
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

  async getPushStatus(userId: string): Promise<{
    fcmConfigured: boolean;
    activeDeviceCount: number;
    devices: Array<{
      id: string;
      platform: PushPlatform;
      appTarget: PushAppTarget;
      provider: PushTokenProvider;
      isActive: boolean;
      lastSeenAt: string;
    }>;
  }> {
    const devices = await this.listUserDevices(userId);
    return {
      fcmConfigured: isFirebaseConfigured(),
      activeDeviceCount: devices.filter((d) => d.isActive).length,
      devices,
    };
  },
};
