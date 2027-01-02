import mongoose, { Document, Schema } from 'mongoose';
import {
  JobApplicationStatus,
  JobEmploymentType,
  JobExperienceLevel,
  JobSalaryPeriod,
  JobStatus,
  JobWorkMode,
  UserLocation,
} from '@vyonex/shared-types';

export interface JobPostingDocument extends Document {
  posterId: mongoose.Types.ObjectId;
  companyName: string;
  title: string;
  description: string;
  workMode: JobWorkMode;
  employmentType: JobEmploymentType;
  experienceLevel: JobExperienceLevel;
  category: string;
  requiredSkills: string[];
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency: string;
  salaryPeriod: JobSalaryPeriod;
  location: UserLocation;
  status: JobStatus;
  applicantsCount: number;
  moderationReason?: string;
  moderatedBy?: mongoose.Types.ObjectId;
  moderatedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const jobPostingSchema = new Schema<JobPostingDocument>(
  {
    posterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    companyName: { type: String, required: true, trim: true, maxlength: 120 },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    workMode: {
      type: String,
      enum: ['ONSITE', 'HYBRID', 'REMOTE'],
      default: 'HYBRID',
      index: true,
    },
    employmentType: {
      type: String,
      enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'FREELANCE_RETAINER', 'INTERNSHIP'],
      default: 'FULL_TIME',
      index: true,
    },
    experienceLevel: {
      type: String,
      enum: ['ENTRY', 'MID', 'SENIOR', 'LEAD', 'EXECUTIVE'],
      default: 'MID',
    },
    category: { type: String, required: true, trim: true, maxlength: 80, index: true },
    requiredSkills: { type: [String], default: [] },
    salaryMin: { type: Number, min: 0 },
    salaryMax: { type: Number, min: 0 },
    salaryCurrency: { type: String, default: 'INR', trim: true, maxlength: 6 },
    salaryPeriod: {
      type: String,
      enum: ['MONTHLY', 'ANNUAL', 'PROJECT', 'HOURLY'],
      default: 'MONTHLY',
    },
    location: {
      country: { type: String, default: 'India', trim: true },
      state: { type: String, trim: true },
      district: { type: String, trim: true },
      city: { type: String, trim: true },
    },
    status: {
      type: String,
      enum: ['OPEN', 'PAUSED', 'CLOSED', 'REMOVED_BY_ADMIN'],
      default: 'OPEN',
      index: true,
    },
    applicantsCount: { type: Number, default: 0, min: 0 },
    moderationReason: { type: String, trim: true, maxlength: 500 },
    moderatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
    expiresAt: { type: Date },
  },
  {
    collection: 'jobPostings',
    timestamps: true,
  },
);

jobPostingSchema.index({ status: 1, createdAt: -1 });
jobPostingSchema.index({ posterId: 1, createdAt: -1 });
jobPostingSchema.index({ category: 1, status: 1 });
jobPostingSchema.index({ title: 'text', description: 'text', companyName: 'text' });

export const JobPostingModel = mongoose.model<JobPostingDocument>('JobPosting', jobPostingSchema);

export interface JobApplicationDocument extends Document {
  jobId: mongoose.Types.ObjectId;
  applicantId: mongoose.Types.ObjectId;
  coverNote?: string;
  portfolioUrl?: string;
  expectedCompensation?: string;
  resumeFileName?: string;
  resumeMimeType?: string;
  resumeSizeBytes?: number;
  resumeStorageKey?: string;
  status: JobApplicationStatus;
  posterNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const jobApplicationSchema = new Schema<JobApplicationDocument>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'JobPosting', required: true, index: true },
    applicantId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    coverNote: { type: String, trim: true, maxlength: 2000 },
    portfolioUrl: { type: String, trim: true, maxlength: 500 },
    expectedCompensation: { type: String, trim: true, maxlength: 100 },
    resumeFileName: { type: String, trim: true, maxlength: 200 },
    resumeMimeType: { type: String, trim: true, maxlength: 120 },
    resumeSizeBytes: { type: Number, min: 1 },
    resumeStorageKey: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'HIRED', 'WITHDRAWN'],
      default: 'APPLIED',
      index: true,
    },
    posterNotes: { type: String, trim: true, maxlength: 500 },
  },
  {
    collection: 'jobApplications',
    timestamps: true,
  },
);

jobApplicationSchema.index({ jobId: 1, applicantId: 1 }, { unique: true });
jobApplicationSchema.index({ applicantId: 1, createdAt: -1 });
jobApplicationSchema.index({ jobId: 1, status: 1, createdAt: -1 });

export const JobApplicationModel = mongoose.model<JobApplicationDocument>(
  'JobApplication',
  jobApplicationSchema,
);
