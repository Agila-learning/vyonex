import mongoose, { Document, Schema } from 'mongoose';

export interface ProjectSavedItemDocument extends Document {
  userId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const projectSavedItemSchema = new Schema<ProjectSavedItemDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  },
  {
    collection: 'projectSavedItems',
    timestamps: true,
  },
);

projectSavedItemSchema.index({ userId: 1, projectId: 1 }, { unique: true });

export const ProjectSavedItemModel = mongoose.model<ProjectSavedItemDocument>(
  'ProjectSavedItem',
  projectSavedItemSchema,
);
