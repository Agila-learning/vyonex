import mongoose, { Document, Schema } from 'mongoose';
import { NotificationItem, NotificationType } from '@vyonex/shared-types';

export interface NotificationDocument extends Document {
  recipientId: mongoose.Types.ObjectId;
  actorId?: mongoose.Types.ObjectId;
  actorName?: string;
  actorAvatarUrl?: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: NotificationItem['entityType'];
  entityId?: string;
  idempotencyKey?: string;
  isRead: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<NotificationDocument>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String, trim: true },
    actorAvatarUrl: { type: String, trim: true },
    type: {
      type: String,
      required: true,
      enum: [
        'NEW_FOLLOWER',
        'VIDEO_LIKE',
        'VIDEO_COMMENT',
        'COMMENT_REPLY',
        'VIDEO_APPROVED',
        'VIDEO_REJECTED',
        'VIDEO_PUBLISHED',
        'VIDEO_REPORTED',
        'ADMIN_MODERATION',
        'PROPOSAL_RECEIVED',
        'PROPOSAL_SHORTLISTED',
        'PROPOSAL_ACCEPTED',
        'PROPOSAL_REJECTED',
        'INTERVIEW_REQUESTED',
        'INVITATION_RECEIVED',
        'LEAD_ENQUIRY_RECEIVED',
        'LEAD_ASSIGNED',
        'LEAD_FOLLOWUP_REMINDER',
        'LEAD_STATUS_UPDATED',
        'LEAD_CONVERTED',
        'TASK_ASSIGNED',
        'MILESTONE_SUBMITTED',
        'MILESTONE_APPROVED',
        'MILESTONE_REJECTED',
        'PROJECT_COMMISSION_AGREEMENT',
        'MILESTONE_PAYMENT_VERIFIED',
        'MILESTONE_REFUND_UPDATED',
        'PROJECT_COMPLETED',
        'PROJECT_ADMIN_ACTION',
        'NEW_DIRECT_MESSAGE',
        'NEW_PROJECT_MESSAGE',
        'MESSAGING_ADMIN_ACTION',
        'CAMPAIGN_APPROVED',
        'CAMPAIGN_REJECTED',
        'CAMPAIGN_PUBLISHED',
        'CAMPAIGN_APPLICATION_RECEIVED',
        'CAMPAIGN_APPLICATION_STATUS',
        'CAMPAIGN_INVITATION_RECEIVED',
        'CAMPAIGN_NEGOTIATION_UPDATE',
        'CAMPAIGN_AGREEMENT_ACCEPTED',
        'CAMPAIGN_DELIVERABLE_ASSIGNED',
        'CAMPAIGN_SUBMISSION_RECEIVED',
        'CAMPAIGN_SUBMISSION_REVIEWED',
        'CAMPAIGN_PAYMENT_UPDATED',
        'AFFILIATE_COMMISSION_UPDATED',
        'CAMPAIGN_COMPLETED',
        'CAMPAIGN_ADMIN_ACTION',
        'TRIAL_STARTED',
        'TRIAL_ENDING_SOON',
        'TRIAL_EXPIRED',
        'PAYMENT_AUTH_PENDING',
        'MANDATE_ACTIVATED',
        'SUBSCRIPTION_ACTIVATED',
        'PAYMENT_SUCCESS',
        'RENEWAL_SUCCESS',
        'PAYMENT_FAILED',
        'MANDATE_REVOKED',
        'RETRY_REQUIRED',
        'GRACE_PERIOD_STARTED',
        'CANCELLATION_REQUESTED',
        'SUBSCRIPTION_CANCELLED',
        'SUBSCRIPTION_EXPIRED',
        'REFUND_INITIATED',
        'REFUND_COMPLETED',
        'TRANSLATION_JOB_COMPLETED',
        'TRANSLATION_JOB_FAILED',
        'TRANSLATION_LOW_CONFIDENCE',
        'TRANSLATION_REPORTED',
        'TRANSLATION_ADMIN_ACTION',
        'REWARD_POINTS_EARNED',
        'REWARD_POINTS_PENDING',
        'REWARD_POINTS_APPROVED',
        'REWARD_LEVEL_UPGRADED',
        'ACHIEVEMENT_UNLOCKED',
        'REWARD_REDEMPTION_UPDATED',
        'REWARD_COUPON_ISSUED',
        'REFERRAL_QUALIFIED',
        'EXPERIENCE_APPLICATION_UPDATED',
        'REWARD_FRAUD_ALERT',
        'REWARD_POINTS_EXPIRING',
      ],
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    entityType: {
      type: String,
      enum: [
        'VIDEO',
        'COMMENT',
        'PROFILE',
        'REPORT',
        'PROJECT',
        'APPLICATION',
        'MILESTONE',
        'TASK',
        'CONVERSATION',
        'MESSAGE',
        'CAMPAIGN',
        'CAMPAIGN_APPLICATION',
        'CAMPAIGN_NEGOTIATION',
        'CAMPAIGN_SUBMISSION',
        'CAMPAIGN_PAYMENT',
        'AFFILIATE_COMMISSION',
        'SUBSCRIPTION',
        'SUBSCRIPTION_PAYMENT',
        'SUBSCRIPTION_MANDATE',
        'SUBSCRIPTION_REFUND',
        'SUBSCRIPTION_INVOICE',
        'VIDEO_TRANSLATION',
        'TRANSLATION_JOB',
        'REWARD_WALLET',
        'REWARD_REDEMPTION',
        'REWARD_COUPON',
        'REWARD_ACHIEVEMENT',
        'REFERRAL',
        'REWARD_EXPERIENCE',
        'LEAD',
        'ROLE_VERIFICATION',
      ],
    },
    entityId: { type: String, trim: true },
    idempotencyKey: { type: String, trim: true },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
  },
  {
    collection: 'notifications',
    timestamps: true,
  },
);

notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const NotificationModel = mongoose.model<NotificationDocument>(
  'Notification',
  notificationSchema,
);
