import mongoose, { Document, Schema } from 'mongoose';
import {
  APPLICATION_STATUSES,
  ApplicationStatus,
  PROJECT_PARTICIPATION_ROLES,
  ProjectAttachment,
  ProjectParticipationRole,
} from '@vyonex/shared-types';

export interface ApplicationHistorySubdoc {
  fromStatus?: ApplicationStatus;
  toStatus: ApplicationStatus;
  actorId: mongoose.Types.ObjectId;
  note?: string;
  changedAt: Date;
}

export interface ProjectApplicationDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  applicantId: mongoose.Types.ObjectId;
  appliedRole: ProjectParticipationRole;
  introduction: string;
  relevantExperience: string;
  portfolioLinks: string[];
  attachments: ProjectAttachment[];
  expectedCompensation?: string;
  availability: string;
  status: ApplicationStatus;
  ownerNotes?: string;
  requestedInfoMessage?: string;
  history: ApplicationHistorySubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

const historySchema = new Schema<ApplicationHistorySubdoc>(
  {
    fromStatus: { type: String, enum: APPLICATION_STATUSES },
    toStatus: { type: String, enum: APPLICATION_STATUSES, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, trim: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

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

const projectApplicationSchema = new Schema<ProjectApplicationDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    applicantId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    appliedRole: {
      type: String,
      enum: PROJECT_PARTICIPATION_ROLES,
      required: true,
    },
    introduction: { type: String, required: true, trim: true, maxlength: 2000 },
    relevantExperience: { type: String, required: true, trim: true, maxlength: 3000 },
    portfolioLinks: { type: [String], default: [] },
    attachments: { type: [attachmentSchema], default: [] },
    expectedCompensation: { type: String, trim: true, maxlength: 120 },
    availability: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      default: 'SUBMITTED',
      index: true,
    },
    ownerNotes: { type: String, trim: true, maxlength: 1000 },
    requestedInfoMessage: { type: String, trim: true, maxlength: 1000 },
    history: { type: [historySchema], default: [] },
  },
  {
    collection: 'projectApplications',
    timestamps: true,
  },
);

projectApplicationSchema.index({ projectId: 1, applicantId: 1, appliedRole: 1 });
projectApplicationSchema.index({ applicantId: 1, createdAt: -1 });
projectApplicationSchema.index({ projectId: 1, status: 1, createdAt: -1 });

export const ProjectApplicationModel = mongoose.model<ProjectApplicationDocument>(
  'ProjectApplication',
  projectApplicationSchema,
);
