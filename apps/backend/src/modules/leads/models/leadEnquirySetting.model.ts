import mongoose, { Document, Schema } from 'mongoose';

export interface LeadEnquirySettingDocument extends Document {
  businessUserId: mongoose.Types.ObjectId;
  enquiriesEnabled: boolean;
  allowVideoEnquiriesByDefault: boolean;
  duplicateWindowHours: number;
  maxEnquiriesPerSenderPerDay: number;
  responseWindowNote?: string;
  autoNotifyTeamOnNewLead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const leadEnquirySettingSchema = new Schema<LeadEnquirySettingDocument>(
  {
    businessUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    enquiriesEnabled: { type: Boolean, default: true },
    allowVideoEnquiriesByDefault: { type: Boolean, default: true },
    duplicateWindowHours: { type: Number, default: 24, min: 1, max: 720 },
    maxEnquiriesPerSenderPerDay: { type: Number, default: 5, min: 1, max: 50 },
    responseWindowNote: {
      type: String,
      trim: true,
      maxlength: 240,
      default: 'Typically responds within 24 business hours',
    },
    autoNotifyTeamOnNewLead: { type: Boolean, default: true },
  },
  {
    collection: 'lead_enquiry_settings',
    timestamps: true,
  },
);

export const LeadEnquirySettingModel = mongoose.model<LeadEnquirySettingDocument>(
  'LeadEnquirySetting',
  leadEnquirySettingSchema,
);
