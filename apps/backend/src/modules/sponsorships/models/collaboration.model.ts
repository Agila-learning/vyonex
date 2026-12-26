import mongoose, { Document, Schema } from 'mongoose';
import {
  DELIVERABLE_STATUSES,
  DeliverableStatus,
  SOCIAL_PLATFORMS,
  SocialPlatform,
} from '@vyonex/shared-types';

export interface CampaignCollaborationDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  applicationId: mongoose.Types.ObjectId;
  agreementId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  agreedCompensation: number;
  currency: string;
  status: 'ACTIVE' | 'COMPLETED' | 'DISPUTED' | 'CANCELLED';
  tasks: Array<{
    _id: mongoose.Types.ObjectId;
    title: string;
    assignedToUserId: mongoose.Types.ObjectId;
    dueDate?: Date;
    completed: boolean;
  }>;
  updates: Array<{
    _id: mongoose.Types.ObjectId;
    authorUserId: mongoose.Types.ObjectId;
    authorName: string;
    content: string;
    createdAt: Date;
  }>;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaignCollaborationSchema = new Schema<CampaignCollaborationDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'CampaignApplication', required: true },
    agreementId: { type: Schema.Types.ObjectId, ref: 'CampaignAgreement', required: true, unique: true },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    agreedCompensation: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      enum: ['ACTIVE', 'COMPLETED', 'DISPUTED', 'CANCELLED'],
      default: 'ACTIVE',
      index: true,
    },
    tasks: [
      {
        title: { type: String, required: true, trim: true },
        assignedToUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        dueDate: { type: Date },
        completed: { type: Boolean, default: false },
      },
    ],
    updates: [
      {
        authorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        authorName: { type: String, required: true },
        content: { type: String, required: true, trim: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    completedAt: { type: Date },
  },
  { collection: 'campaignCollaborations', timestamps: true },
);

campaignCollaborationSchema.index({ campaignId: 1, creatorUserId: 1 }, { unique: true });

export const CampaignCollaborationModel = mongoose.model<CampaignCollaborationDocument>(
  'CampaignCollaboration',
  campaignCollaborationSchema,
);

export interface CampaignDeliverableDocument extends Document {
  collaborationId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  format: string;
  platform: SocialPlatform;
  assignedToUserId: mongoose.Types.ObjectId;
  dueDate?: Date;
  status: DeliverableStatus;
  latestSubmissionId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const campaignDeliverableSchema = new Schema<CampaignDeliverableDocument>(
  {
    collaborationId: {
      type: Schema.Types.ObjectId,
      ref: 'CampaignCollaboration',
      required: true,
      index: true,
    },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 1000 },
    format: { type: String, required: true, trim: true, maxlength: 60 },
    platform: { type: String, enum: SOCIAL_PLATFORMS, default: 'YOUTUBE' },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueDate: { type: Date },
    status: { type: String, enum: DELIVERABLE_STATUSES, default: 'PENDING', index: true },
    latestSubmissionId: { type: Schema.Types.ObjectId, ref: 'CampaignSubmission' },
  },
  { collection: 'campaignDeliverables', timestamps: true },
);

campaignDeliverableSchema.index({ collaborationId: 1, dueDate: 1 });

export const CampaignDeliverableModel = mongoose.model<CampaignDeliverableDocument>(
  'CampaignDeliverable',
  campaignDeliverableSchema,
);

export interface CampaignSubmissionDocument extends Document {
  collaborationId: mongoose.Types.ObjectId;
  campaignId: mongoose.Types.ObjectId;
  deliverableId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  version: number;
  submissionType: 'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK';
  mediaUrl: string;
  linkedVideoId?: mongoose.Types.ObjectId;
  publishedToPlatformAt?: Date;
  caption?: string;
  notes?: string;
  reviewStatus: 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
  reviewFeedback?: string;
  reviewedByUserId?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  adminFlagged: boolean;
  adminModerationStatus: 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REMOVED';
  adminNotes?: string;
  moderatedByAdminId?: mongoose.Types.ObjectId;
  moderatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const campaignSubmissionSchema = new Schema<CampaignSubmissionDocument>(
  {
    collaborationId: {
      type: Schema.Types.ObjectId,
      ref: 'CampaignCollaboration',
      required: true,
      index: true,
    },
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    deliverableId: {
      type: Schema.Types.ObjectId,
      ref: 'CampaignDeliverable',
      required: true,
      index: true,
    },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    version: { type: Number, required: true, min: 1 },
    submissionType: {
      type: String,
      enum: ['VIDEO', 'IMAGE', 'DOCUMENT', 'EXTERNAL_LINK'],
      required: true,
    },
    mediaUrl: { type: String, required: true, trim: true },
    linkedVideoId: { type: Schema.Types.ObjectId, ref: 'Video', index: true },
    publishedToPlatformAt: { type: Date },
    caption: { type: String, trim: true, maxlength: 1500 },
    notes: { type: String, trim: true, maxlength: 1500 },
    reviewStatus: {
      type: String,
      enum: ['SUBMITTED', 'APPROVED', 'REVISION_REQUESTED', 'REJECTED'],
      default: 'SUBMITTED',
      index: true,
    },
    reviewFeedback: { type: String, trim: true },
    reviewedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    adminFlagged: { type: Boolean, default: false },
    adminModerationStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'FLAGGED', 'REMOVED'],
      default: 'PENDING',
      index: true,
    },
    adminNotes: { type: String, trim: true },
    moderatedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    moderatedAt: { type: Date },
  },
  { collection: 'campaignSubmissions', timestamps: true },
);

campaignSubmissionSchema.index({ deliverableId: 1, version: -1 });

export const CampaignSubmissionModel = mongoose.model<CampaignSubmissionDocument>(
  'CampaignSubmission',
  campaignSubmissionSchema,
);
