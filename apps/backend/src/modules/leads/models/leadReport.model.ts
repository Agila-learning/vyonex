import mongoose, { Document, Schema } from 'mongoose';

export type LeadReportStatus = 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';

export interface LeadReportDocument extends Document {
  leadId: mongoose.Types.ObjectId;
  leadReference?: string;
  businessUserId: mongoose.Types.ObjectId;
  reporterUserId: mongoose.Types.ObjectId;
  reason: string;
  details?: string;
  status: LeadReportStatus;
  resolutionNotes?: string;
  resolvedByUserId?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const leadReportSchema = new Schema<LeadReportDocument>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead', required: true, index: true },
    leadReference: { type: String, trim: true, maxlength: 40 },
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reporterUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 120 },
    details: { type: String, trim: true, maxlength: 1200 },
    status: {
      type: String,
      enum: ['OPEN', 'REVIEWED', 'DISMISSED', 'ACTION_TAKEN'],
      default: 'OPEN',
      index: true,
    },
    resolutionNotes: { type: String, trim: true, maxlength: 800 },
    resolvedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
  },
  {
    collection: 'lead_reports',
    timestamps: true,
  },
);

leadReportSchema.index({ status: 1, createdAt: -1 });

export const LeadReportModel = mongoose.model<LeadReportDocument>(
  'LeadReport',
  leadReportSchema,
);
