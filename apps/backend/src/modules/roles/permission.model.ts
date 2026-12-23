import mongoose, { Document, Schema } from 'mongoose';
import { PERMISSIONS, PermissionKey } from '@vyonex/shared-types';

export interface PermissionDocument extends Document {
  key: PermissionKey;
  module: string;
  description: string;
  createdAt: Date;
  updatedAt: Date;
}

const permissionSchema = new Schema<PermissionDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      enum: Object.values(PERMISSIONS),
      trim: true,
    },
    module: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    collection: 'permissions',
    timestamps: true,
  },
);

export const PermissionModel = mongoose.model<PermissionDocument>('Permission', permissionSchema);
