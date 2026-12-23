import mongoose, { Document, Schema } from 'mongoose';
import { PROJECT_CATEGORIES } from '@vyonex/shared-types';

export interface ProjectPlatformConfigDocument extends Document {
  key: string;
  categories: string[];
  maxAttachmentsPerProject: number;
  maxAttachmentSizeMb: number;
  requireVerifiedToPublish: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const projectConfigSchema = new Schema<ProjectPlatformConfigDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'GLOBAL' },
    categories: { type: [String], default: [...PROJECT_CATEGORIES] },
    maxAttachmentsPerProject: { type: Number, default: 10, min: 1, max: 25 },
    maxAttachmentSizeMb: { type: Number, default: 15, min: 1, max: 100 },
    requireVerifiedToPublish: { type: Boolean, default: false },
  },
  {
    collection: 'projectPlatformConfigs',
    timestamps: true,
  },
);

export const ProjectConfigModel = mongoose.model<ProjectPlatformConfigDocument>(
  'ProjectPlatformConfig',
  projectConfigSchema,
);
