import mongoose, { Document, Schema } from 'mongoose';

export interface PushDispatchLogDocument extends Document {
  notificationId?: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  provider: 'fcm' | 'noop';
  notificationType: string;
  targetedCount: number;
  sentCount: number;
  failureCount: number;
  deactivatedCount: number;
  skippedReason?: 'DND_ACTIVE' | 'NO_ACTIVE_DEVICES';
  errorCodes: string[];
  idempotencyKey?: string;
  createdAt: Date;
}

const pushDispatchLogSchema = new Schema<PushDispatchLogDocument>(
  {
    notificationId: { type: Schema.Types.ObjectId, ref: 'Notification', index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: { type: String, enum: ['fcm', 'noop'], required: true },
    notificationType: { type: String, required: true, trim: true, maxlength: 80 },
    targetedCount: { type: Number, default: 0, min: 0 },
    sentCount: { type: Number, default: 0, min: 0 },
    failureCount: { type: Number, default: 0, min: 0 },
    deactivatedCount: { type: Number, default: 0, min: 0 },
    skippedReason: {
      type: String,
      enum: ['DND_ACTIVE', 'NO_ACTIVE_DEVICES'],
    },
    errorCodes: { type: [String], default: [] },
    idempotencyKey: { type: String, trim: true },
  },
  {
    collection: 'pushDispatchLogs',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

pushDispatchLogSchema.index({ recipientId: 1, createdAt: -1 });
pushDispatchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

export const PushDispatchLogModel = mongoose.model<PushDispatchLogDocument>(
  'PushDispatchLog',
  pushDispatchLogSchema,
);
