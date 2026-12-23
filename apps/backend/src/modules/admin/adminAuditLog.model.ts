import mongoose, { Document, Schema } from 'mongoose';

export interface AdminAuditLogDocument extends Document {
  actorId: mongoose.Types.ObjectId;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
  updatedAt: Date;
}

const adminAuditLogSchema = new Schema<AdminAuditLogDocument>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    actorEmail: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    targetType: {
      type: String,
      required: true,
      trim: true,
    },
    targetId: {
      type: String,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    ipAddress: {
      type: String,
    },
  },
  {
    collection: 'adminAuditLogs',
    timestamps: true,
  },
);

adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLogModel = mongoose.model<AdminAuditLogDocument>(
  'AdminAuditLog',
  adminAuditLogSchema,
);
