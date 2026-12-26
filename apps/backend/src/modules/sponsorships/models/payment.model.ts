import mongoose, { Document, Schema } from 'mongoose';
import { CAMPAIGN_PAYMENT_STATUSES, CampaignPaymentStatus } from '@vyonex/shared-types';

export interface CampaignPaymentDocument extends Document {
  campaignId: mongoose.Types.ObjectId;
  collaborationId: mongoose.Types.ObjectId;
  brandUserId: mongoose.Types.ObjectId;
  creatorUserId: mongoose.Types.ObjectId;
  agreedAmount: number;
  platformCommissionAmount: number;
  netCreatorAmount: number;
  agreedAmountPaise?: number;
  platformCommissionPaise?: number;
  netCreatorAmountPaise?: number;
  refundedAmount?: number;
  refundedAmountPaise?: number;
  refundRequestedBy?: mongoose.Types.ObjectId;
  refundRequestedAt?: Date;
  currency: string;
  status: CampaignPaymentStatus;
  paymentProvider: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
  verificationSource:
    | 'UNVERIFIED'
    | 'MANUAL_EXTERNAL_RECORD'
    | 'RAZORPAY_WEBHOOK'
    | 'ADMIN_RECONCILED';
  externalReference?: string;
  disputeReason?: string;
  refundReason?: string;
  paidAt?: Date;
  history: Array<{
    status: CampaignPaymentStatus;
    note: string;
    actorUserId: mongoose.Types.ObjectId;
    verificationSource: string;
    recordedAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const campaignPaymentSchema = new Schema<CampaignPaymentDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'SponsorshipCampaign', required: true, index: true },
    collaborationId: {
      type: Schema.Types.ObjectId,
      ref: 'CampaignCollaboration',
      required: true,
      unique: true,
    },
    brandUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    agreedAmount: { type: Number, required: true, min: 0 },
    platformCommissionAmount: { type: Number, required: true, min: 0 },
    netCreatorAmount: { type: Number, required: true, min: 0 },
    agreedAmountPaise: { type: Number, min: 0 },
    platformCommissionPaise: { type: Number, min: 0 },
    netCreatorAmountPaise: { type: Number, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    refundedAmountPaise: { type: Number, default: 0, min: 0 },
    refundRequestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    refundRequestedAt: { type: Date },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      enum: CAMPAIGN_PAYMENT_STATUSES,
      default: 'NOT_INITIATED',
      index: true,
    },
    paymentProvider: {
      type: String,
      enum: ['NONE', 'MANUAL_EXTERNAL', 'RAZORPAY'],
      default: 'NONE',
    },
    verificationSource: {
      type: String,
      enum: ['UNVERIFIED', 'MANUAL_EXTERNAL_RECORD', 'RAZORPAY_WEBHOOK', 'ADMIN_RECONCILED'],
      default: 'UNVERIFIED',
    },
    externalReference: { type: String, trim: true },
    disputeReason: { type: String, trim: true },
    refundReason: { type: String, trim: true },
    paidAt: { type: Date },
    history: [
      {
        status: { type: String, enum: CAMPAIGN_PAYMENT_STATUSES, required: true },
        note: { type: String, required: true },
        actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        verificationSource: { type: String, required: true },
        recordedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { collection: 'campaignPayments', timestamps: true },
);

export const CampaignPaymentModel = mongoose.model<CampaignPaymentDocument>(
  'CampaignPayment',
  campaignPaymentSchema,
);
