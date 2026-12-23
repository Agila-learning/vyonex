import mongoose, { Document, Schema } from 'mongoose';
import { PROJECT_PARTICIPATION_ROLES, ProjectParticipationRole } from '@vyonex/shared-types';

export interface ProjectCollaboratorDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  role: ProjectParticipationRole;
  isOwner: boolean;
  canManageTasks: boolean;
  canManageMilestones: boolean;
  canInviteMembers: boolean;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectCollaboratorSchema = new Schema<ProjectCollaboratorDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: PROJECT_PARTICIPATION_ROLES, required: true },
    isOwner: { type: Boolean, default: false },
    canManageTasks: { type: Boolean, default: true },
    canManageMilestones: { type: Boolean, default: false },
    canInviteMembers: { type: Boolean, default: false },
    joinedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'projectCollaborators',
    timestamps: true,
  },
);

projectCollaboratorSchema.index({ projectId: 1, userId: 1 }, { unique: true });

export const ProjectCollaboratorModel = mongoose.model<ProjectCollaboratorDocument>(
  'ProjectCollaborator',
  projectCollaboratorSchema,
);
