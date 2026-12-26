import mongoose, { Document, Schema } from 'mongoose';
import {
  COMPENSATION_TYPES,
  CompensationType,
  EXPERIENCE_LEVELS,
  ExperienceLevel,
  PROJECT_PARTICIPATION_ROLES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  ProjectAttachment,
  ProjectBudgetRange,
  ProjectParticipationRole,
  ProjectStatus,
  ProjectVisibility,
  UserLocation,
  WORK_MODES,
  WorkMode,
} from '@vyonex/shared-types';

export interface ProjectDocument extends Document {
  ownerId: mongoose.Types.ObjectId;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  category: string;
  industry?: string;
  requiredSkills: string[];
  location: UserLocation;
  workMode: WorkMode;
  budgetRange: ProjectBudgetRange;
  compensationType: CompensationType;
  expectedDuration: string;
  collaboratorsNeeded: number;
  requiredRoles: ProjectParticipationRole[];
  experienceLevel: ExperienceLevel;
  startDate?: Date;
  applicationDeadline?: Date;
  attachments: ProjectAttachment[];
  visibility: ProjectVisibility;
  status: ProjectStatus;
  isFeatured: boolean;
  allowMultipleApplicationsPerUser: boolean;
  applicantsCount: number;
  membersCount: number;
  viewsCount: number;
  progressPercent: number;
  commissionRequiredForAcceptance?: boolean;
  commissionAgreementAcceptedAt?: Date;
  latestCommissionAgreementId?: mongoose.Types.ObjectId;
  removalReason?: string;
  publishedAt?: Date;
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

const projectSchema = new Schema<ProjectDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    shortDescription: { type: String, required: true, trim: true, maxlength: 280 },
    detailedDescription: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, required: true, trim: true, index: true },
    industry: { type: String, trim: true, index: true },
    requiredSkills: { type: [String], default: [], index: true },
    location: {
      country: { type: String, trim: true, default: 'India' },
      state: { type: String, trim: true },
      district: { type: String, trim: true },
      city: { type: String, trim: true },
      pinCode: { type: String, trim: true },
    },
    workMode: { type: String, enum: WORK_MODES, default: 'REMOTE', index: true },
    budgetRange: {
      min: { type: Number, min: 0 },
      max: { type: Number, min: 0 },
      currency: { type: String, default: 'INR' },
    },
    compensationType: {
      type: String,
      enum: COMPENSATION_TYPES,
      default: 'FIXED_BUDGET',
      index: true,
    },
    expectedDuration: { type: String, required: true, trim: true },
    collaboratorsNeeded: { type: Number, default: 1, min: 1 },
    requiredRoles: {
      type: [String],
      enum: PROJECT_PARTICIPATION_ROLES,
      required: true,
      index: true,
    },
    experienceLevel: { type: String, enum: EXPERIENCE_LEVELS, default: 'ANY' },
    startDate: { type: Date },
    applicationDeadline: { type: Date, index: true },
    attachments: { type: [attachmentSchema], default: [] },
    visibility: { type: String, enum: PROJECT_VISIBILITIES, default: 'PUBLIC', index: true },
    status: { type: String, enum: PROJECT_STATUSES, default: 'DRAFT', index: true },
    isFeatured: { type: Boolean, default: false, index: true },
    allowMultipleApplicationsPerUser: { type: Boolean, default: false },
    applicantsCount: { type: Number, default: 0, min: 0 },
    membersCount: { type: Number, default: 1, min: 0 },
    viewsCount: { type: Number, default: 0, min: 0 },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    commissionRequiredForAcceptance: { type: Boolean, default: false },
    commissionAgreementAcceptedAt: { type: Date },
    latestCommissionAgreementId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectCommissionAgreement',
    },
    removalReason: { type: String, trim: true },
    publishedAt: { type: Date, index: true },
  },
  {
    collection: 'projects',
    timestamps: true,
  },
);

projectSchema.index({ status: 1, visibility: 1, publishedAt: -1 });
projectSchema.index({ status: 1, category: 1, compensationType: 1 });
projectSchema.index({ title: 'text', shortDescription: 'text', detailedDescription: 'text' });

export const ProjectModel = mongoose.model<ProjectDocument>('Project', projectSchema);
