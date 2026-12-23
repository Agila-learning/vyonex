import mongoose, { Document, Schema } from 'mongoose';
import { ProjectAttachment } from '@vyonex/shared-types';

export interface ProjectUpdateDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  title: string;
  content: string;
  attachments: ProjectAttachment[];
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<ProjectAttachment>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    sizeBytes: { type: Number, required: true, min: 0 },
    storageKey: { type: String, trim: true },
  },
  { _id: false },
);

const projectUpdateSchema = new Schema<ProjectUpdateDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    content: { type: String, required: true, trim: true, maxlength: 3000 },
    attachments: { type: [attachmentSchema], default: [] },
  },
  {
    collection: 'projectUpdates',
    timestamps: true,
  },
);

projectUpdateSchema.index({ projectId: 1, createdAt: -1 });

export const ProjectUpdateModel = mongoose.model<ProjectUpdateDocument>(
  'ProjectUpdate',
  projectUpdateSchema,
);
