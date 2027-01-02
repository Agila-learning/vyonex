import mongoose, { Document, Schema } from 'mongoose';
import { ConnectionRequestStatus } from '@vyonex/shared-types';

export function buildConnectionPairKey(userIdA: string, userIdB: string): string {
  return [userIdA, userIdB].sort().join(':');
}

export interface ConnectionRequestDocument extends Document {
  senderId: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  pairKey: string;
  note?: string;
  status: ConnectionRequestStatus;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const connectionRequestSchema = new Schema<ConnectionRequestDocument>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pairKey: { type: String, required: true, trim: true },
    note: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
      default: 'PENDING',
      index: true,
    },
    respondedAt: { type: Date },
  },
  {
    collection: 'connectionRequests',
    timestamps: true,
  },
);

connectionRequestSchema.index(
  { pairKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'PENDING' },
  },
);
connectionRequestSchema.index({ recipientId: 1, status: 1, createdAt: -1 });
connectionRequestSchema.index({ senderId: 1, status: 1, createdAt: -1 });

export const ConnectionRequestModel = mongoose.model<ConnectionRequestDocument>(
  'ConnectionRequest',
  connectionRequestSchema,
);

export interface ConnectionDocument extends Document {
  userAId: mongoose.Types.ObjectId;
  userBId: mongoose.Types.ObjectId;
  pairKey: string;
  originRequestId?: mongoose.Types.ObjectId;
  connectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const connectionSchema = new Schema<ConnectionDocument>(
  {
    userAId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userBId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pairKey: { type: String, required: true, unique: true, trim: true },
    originRequestId: { type: Schema.Types.ObjectId, ref: 'ConnectionRequest' },
    connectedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'connections',
    timestamps: true,
  },
);

connectionSchema.index({ userAId: 1, connectedAt: -1 });
connectionSchema.index({ userBId: 1, connectedAt: -1 });

export const ConnectionModel = mongoose.model<ConnectionDocument>('Connection', connectionSchema);
