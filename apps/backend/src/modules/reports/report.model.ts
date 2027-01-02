import mongoose, { Document, Schema } from 'mongoose';
import { ContentReportStatus, ContentReportTargetType } from '@vyonex/shared-types';

export interface ReportDocument extends Document {
  reporterId: mongoose.Types.ObjectId;
  targetType: ContentReportTargetType;
  targetId: mongoose.Types.ObjectId;
  reason: string;
  details?: string;
  status: ContentReportStatus;
  reviewedBy?: mongoose.Types.ObjectId;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<ReportDocument>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: {
      type: String,
      enum: ['VIDEO', 'COMMENT', 'PROFILE', 'STORY', 'POST', 'JOB'],
      required: true,
      index: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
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
    collection: 'reports',
    timestamps: true,
  },
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });

export const ReportModel = mongoose.model<ReportDocument>('Report', reportSchema);
