import mongoose, { Document, Schema } from 'mongoose';

export interface ProjectReportDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  reviewedBy?: mongoose.Types.ObjectId;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const projectReportSchema = new Schema<ProjectReportDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reason: { type: String, required: true, trim: true, maxlength: 150 },
    details: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ['OPEN', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN'],
      default: 'OPEN',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNotes: { type: String, trim: true, maxlength: 500 },
  },
  {
    collection: 'projectReports',
    timestamps: true,
  },
);

projectReportSchema.index({ reporterId: 1, projectId: 1 }, { unique: true });
projectReportSchema.index({ status: 1, createdAt: -1 });

export const ProjectReportModel = mongoose.model<ProjectReportDocument>(
  'ProjectReport',
  projectReportSchema,
);
