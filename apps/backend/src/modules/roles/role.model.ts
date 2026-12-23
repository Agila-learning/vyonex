import mongoose, { Document, Schema } from 'mongoose';
import { ACCOUNT_ROLES, AccountRole, PERMISSIONS, PermissionKey } from '@vyonex/shared-types';

export interface RoleDocument extends Document {
  key: AccountRole;
  name: string;
  description: string;
  permissions: PermissionKey[];
  isSystem: boolean;
  isAdminRole: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<RoleDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      enum: Object.values(ACCOUNT_ROLES),
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    permissions: {
      type: [String],
      enum: Object.values(PERMISSIONS),
      default: [],
    },
    isSystem: {
      type: Boolean,
      default: true,
    },
    isAdminRole: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: 'roles',
    timestamps: true,
  },
);

export const RoleModel = mongoose.model<RoleDocument>('Role', roleSchema);
