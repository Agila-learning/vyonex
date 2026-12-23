import mongoose, { Document, Schema } from 'mongoose';
import {
  InvitationStatus,
  PROJECT_PARTICIPATION_ROLES,
  ProjectParticipationRole,
} from '@vyonex/shared-types';

export interface ProjectInvitationDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  inviterId: mongoose.Types.ObjectId;
  inviteeId: mongoose.Types.ObjectId;
  role: ProjectParticipationRole;
  message?: string;
  status: InvitationStatus;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectInvitationSchema = new Schema<ProjectInvitationDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    inviterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    inviteeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: PROJECT_PARTICIPATION_ROLES, required: true },
    message: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED'],
      default: 'PENDING',
      index: true,
    },
    respondedAt: { type: Date },
  },
  {
    collection: 'projectInvitations',
    timestamps: true,
  },
);

projectInvitationSchema.index({ projectId: 1, inviteeId: 1, status: 1 });

export const ProjectInvitationModel = mongoose.model<ProjectInvitationDocument>(
  'ProjectInvitation',
  projectInvitationSchema,
);
