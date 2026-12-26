import mongoose, { Document, Schema } from 'mongoose';
import { LEAD_FOLLOW_UP_TYPES, LeadFollowUpType } from '@vyonex/shared-types';

export interface LeadActivityDocument extends Document {
  leadId: mongoose.Types.ObjectId;
  businessUserId: mongoose.Types.ObjectId;
  activityType: LeadFollowUpType;
  description: string;
  outcome?: string;
  scheduledAt?: Date;
  completedAt?: Date;
  isCompleted: boolean;
  responsibleUserId: mongoose.Types.ObjectId;
  responsibleUserName?: string;
  reminderNotifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const leadActivitySchema = new Schema<LeadActivityDocument>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead', required: true, index: true },
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    activityType: { type: String, enum: LEAD_FOLLOW_UP_TYPES, required: true },
    description: { type: String, required: true, trim: true, maxlength: 1200 },
    outcome: { type: String, trim: true, maxlength: 600 },
    scheduledAt: { type: Date, index: true },
    completedAt: { type: Date },
    isCompleted: { type: Boolean, default: false, index: true },
    responsibleUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    responsibleUserName: { type: String, trim: true, maxlength: 120 },
    reminderNotifiedAt: { type: Date },
  },
  {
    collection: 'lead_activities',
    timestamps: true,
  },
);

leadActivitySchema.index({ leadId: 1, createdAt: -1 });
leadActivitySchema.index({ businessUserId: 1, isCompleted: 1, scheduledAt: 1 });

export const LeadActivityModel = mongoose.model<LeadActivityDocument>(
  'LeadActivity',
  leadActivitySchema,
);
