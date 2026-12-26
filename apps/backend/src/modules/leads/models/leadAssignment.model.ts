import mongoose, { Document, Schema } from 'mongoose';

export interface LeadAssignmentDocument extends Document {
  leadId: mongoose.Types.ObjectId;
  businessUserId: mongoose.Types.ObjectId;
  fromUserId?: mongoose.Types.ObjectId;
  toUserId?: mongoose.Types.ObjectId;
  toUserName?: string;
  assignedByUserId: mongoose.Types.ObjectId;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const leadAssignmentSchema = new Schema<LeadAssignmentDocument>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead', required: true, index: true },
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fromUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    toUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    toUserName: { type: String, trim: true, maxlength: 120 },
    assignedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, trim: true, maxlength: 400 },
  },
  {
    collection: 'lead_assignments',
    timestamps: true,
  },
);

leadAssignmentSchema.index({ leadId: 1, createdAt: -1 });

export const LeadAssignmentModel = mongoose.model<LeadAssignmentDocument>(
  'LeadAssignment',
  leadAssignmentSchema,
);
