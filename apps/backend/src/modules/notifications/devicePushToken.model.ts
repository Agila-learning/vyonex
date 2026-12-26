import mongoose, { Document, Schema } from 'mongoose';

export type PushPlatform = 'ANDROID' | 'IOS' | 'WEB';
export type PushAppTarget = 'USER_MOBILE' | 'ADMIN_MOBILE' | 'ADMIN_WEB';
export type PushTokenProvider = 'FCM' | 'EXPO';

export interface DevicePushTokenDocument extends Document {
  userId: mongoose.Types.ObjectId;
  token: string;
  platform: PushPlatform;
  appTarget: PushAppTarget;
  provider: PushTokenProvider;
  deviceName?: string;
  isActive: boolean;
  lastSeenAt: Date;
  failureCount: number;
  lastErrorCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

const devicePushTokenSchema = new Schema<DevicePushTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    token: { type: String, required: true, unique: true, trim: true, maxlength: 4096 },
    platform: { type: String, enum: ['ANDROID', 'IOS', 'WEB'], required: true },
    appTarget: {
      type: String,
      enum: ['USER_MOBILE', 'ADMIN_MOBILE', 'ADMIN_WEB'],
      required: true,
    },
    provider: { type: String, enum: ['FCM', 'EXPO'], default: 'FCM' },
    deviceName: { type: String, trim: true, maxlength: 120 },
    isActive: { type: Boolean, default: true, index: true },
    lastSeenAt: { type: Date, default: Date.now },
    failureCount: { type: Number, default: 0, min: 0 },
    lastErrorCode: { type: String, trim: true, maxlength: 120 },
  },
  {
    collection: 'devicePushTokens',
    timestamps: true,
  },
);

devicePushTokenSchema.index({ userId: 1, isActive: 1, appTarget: 1 });

export const DevicePushTokenModel = mongoose.model<DevicePushTokenDocument>(
  'DevicePushToken',
  devicePushTokenSchema,
);
