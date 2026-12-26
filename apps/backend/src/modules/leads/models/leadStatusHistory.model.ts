import mongoose, { Document, Schema } from 'mongoose';
import { LEAD_STATUSES, LeadStatus } from '@vyonex/shared-types';

export interface LeadStatusHistoryDocument extends Document {
  leadId: mongoose.Types.ObjectId;
  businessUserId: mongoose.Types.ObjectId;
  fromStatus?: LeadStatus;
  toStatus: LeadStatus;
  changedByUserId: mongoose.Types.ObjectId;
  changedByName?: string;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const leadStatusHistorySchema = new Schema<LeadStatusHistoryDocument>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead', required: true, index: true },
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fromStatus: { type: String, enum: LEAD_STATUSES },
    toStatus: { type: String, enum: LEAD_STATUSES, required: true },
    changedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    changedByName: { type: String, trim: true, maxlength: 120 },
    reason: { type: String, trim: true, maxlength: 600 },
  },
  {
    collection: 'lead_status_history',
    timestamps: true,
  },
);

leadStatusHistorySchema.index({ leadId: 1, createdAt: -1 });

export const LeadStatusHistoryModel = mongoose.model<LeadStatusHistoryDocument>(
  'LeadStatusHistory',
  leadStatusHistorySchema,
);
