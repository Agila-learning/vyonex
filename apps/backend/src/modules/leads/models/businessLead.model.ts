import mongoose, { Document, Schema } from 'mongoose';
import {
  LEAD_CONTACT_METHODS,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LeadContactMethod,
  LeadLocationInfo,
  LeadPriority,
  LeadSource,
  LeadStatus,
} from '@vyonex/shared-types';

export interface BusinessLeadDocument extends Document {
  leadNumber: string;
  referenceNumber: string;
  guestLookupTokenHash?: string;
  businessUserId: mongoose.Types.ObjectId;
  customerUserId?: mongoose.Types.ObjectId;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerCompany?: string;
  location: LeadLocationInfo;
  enquiryTitle: string;
  enquiryCategory?: string;
  productOrService?: string;
  budgetRange?: string;
  requirementDescription: string;
  preferredContactMethod: LeadContactMethod;
  preferredContactTime?: string;
  source: LeadSource;
  sourceEntityId?: string;
  sourceLabel?: string;
  assignedToUserId?: mongoose.Types.ObjectId;
  assignedToName?: string;
  priority: LeadPriority;
  status: LeadStatus;
  estimatedDealValuePaise?: number;
  actualConvertedValuePaise?: number;
  nextFollowUpAt?: Date;
  lastContactAt?: Date;
  convertedAt?: Date;
  lostReason?: string;
  internalNotes?: string;
  customerVisibleResponse?: string;
  respondedAt?: Date;
  linkedProjectId?: string;
  linkedPaymentReference?: string;
  linkedConversationId?: mongoose.Types.ObjectId;
  isDuplicateFlagged: boolean;
  duplicateOfLeadId?: mongoose.Types.ObjectId;
  spamReportedCount: number;
  isGuestSubmission: boolean;
  idempotencyKey?: string;
  submitterIpHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

const businessLeadSchema = new Schema<BusinessLeadDocument>(
  {
    leadNumber: { type: String, required: true, trim: true, unique: true },
    referenceNumber: { type: String, required: true, trim: true, unique: true },
    guestLookupTokenHash: { type: String, trim: true, select: false },
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    customerUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    customerPhone: { type: String, required: true, trim: true, maxlength: 30 },
    customerEmail: { type: String, trim: true, lowercase: true, maxlength: 160 },
    customerCompany: { type: String, trim: true, maxlength: 160 },
    location: {
      country: { type: String, trim: true, default: 'India' },
      state: { type: String, trim: true, maxlength: 80 },
      district: { type: String, trim: true, maxlength: 80 },
      city: { type: String, trim: true, maxlength: 80 },
      pinCode: { type: String, trim: true, maxlength: 10 },
    },
    enquiryTitle: { type: String, required: true, trim: true, maxlength: 180 },
    enquiryCategory: { type: String, trim: true, maxlength: 100 },
    productOrService: { type: String, trim: true, maxlength: 160 },
    budgetRange: { type: String, trim: true, maxlength: 100 },
    requirementDescription: { type: String, required: true, trim: true, maxlength: 3000 },
    preferredContactMethod: {
      type: String,
      enum: LEAD_CONTACT_METHODS,
      default: 'VYONEX_CHAT',
    },
    preferredContactTime: { type: String, trim: true, maxlength: 120 },
    source: { type: String, enum: LEAD_SOURCES, required: true, index: true },
    sourceEntityId: { type: String, trim: true, maxlength: 120 },
    sourceLabel: { type: String, trim: true, maxlength: 180 },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    assignedToName: { type: String, trim: true, maxlength: 120 },
    priority: { type: String, enum: LEAD_PRIORITIES, default: 'MEDIUM', index: true },
    status: { type: String, enum: LEAD_STATUSES, default: 'NEW', index: true },
    estimatedDealValuePaise: { type: Number, min: 0 },
    actualConvertedValuePaise: { type: Number, min: 0 },
    nextFollowUpAt: { type: Date, index: true },
    lastContactAt: { type: Date },
    convertedAt: { type: Date },
    lostReason: { type: String, trim: true, maxlength: 600 },
    internalNotes: { type: String, trim: true, maxlength: 4000 },
    customerVisibleResponse: { type: String, trim: true, maxlength: 2000 },
    respondedAt: { type: Date },
    linkedProjectId: { type: String, trim: true, maxlength: 80 },
    linkedPaymentReference: { type: String, trim: true, maxlength: 160 },
    linkedConversationId: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    isDuplicateFlagged: { type: Boolean, default: false },
    duplicateOfLeadId: { type: Schema.Types.ObjectId, ref: 'BusinessLead' },
    spamReportedCount: { type: Number, default: 0, min: 0 },
    isGuestSubmission: { type: Boolean, default: false },
    idempotencyKey: { type: String, trim: true, maxlength: 120 },
    submitterIpHash: { type: String, trim: true, select: false },
  },
  {
    collection: 'business_leads',
    timestamps: true,
  },
);

businessLeadSchema.index({ businessUserId: 1, status: 1, createdAt: -1 });
businessLeadSchema.index({ businessUserId: 1, assignedToUserId: 1, status: 1 });
businessLeadSchema.index({ businessUserId: 1, source: 1, createdAt: -1 });
businessLeadSchema.index({ businessUserId: 1, nextFollowUpAt: 1 });
businessLeadSchema.index({ customerUserId: 1, createdAt: -1 });
businessLeadSchema.index({ businessUserId: 1, customerPhone: 1, source: 1, createdAt: -1 });
businessLeadSchema.index(
  { businessUserId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const BusinessLeadModel = mongoose.model<BusinessLeadDocument>(
  'BusinessLead',
  businessLeadSchema,
);
