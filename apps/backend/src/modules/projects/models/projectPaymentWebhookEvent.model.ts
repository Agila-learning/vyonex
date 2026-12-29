import mongoose, { Document, Schema } from 'mongoose';

export interface ProjectPaymentWebhookEventDocument extends Document {
  eventId: string;
  eventName: string;
  provider: 'RAZORPAY';
  providerOrderId?: string;
  providerPaymentId?: string;
  providerRefundId?: string;
  providerDisputeId?: string;
  processingStatus:
    | 'RECEIVED'
    | 'PROCESSED'
    | 'IGNORED_DUPLICATE'
    | 'IGNORED_STALE'
    | 'IGNORED_NOT_FOUND'
    | 'FAILED';
  errorMessage?: string;
  eventCreatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectPaymentWebhookEventSchema = new Schema<ProjectPaymentWebhookEventDocument>(
  {
    eventId: { type: String, required: true, unique: true, trim: true },
    eventName: { type: String, required: true, trim: true },
    provider: { type: String, enum: ['RAZORPAY'], default: 'RAZORPAY' },
    providerOrderId: { type: String, trim: true },
    providerPaymentId: { type: String, trim: true },
    providerRefundId: { type: String, trim: true },
    providerDisputeId: { type: String, trim: true },
    processingStatus: {
      type: String,
      enum: [
        'RECEIVED',
        'PROCESSED',
        'IGNORED_DUPLICATE',
        'IGNORED_STALE',
        'IGNORED_NOT_FOUND',
        'FAILED',
      ],
      default: 'RECEIVED',
    },
    errorMessage: { type: String, trim: true },
    eventCreatedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'projectPaymentWebhookEvents',
    timestamps: true,
  },
);

export const ProjectPaymentWebhookEventModel = mongoose.model<ProjectPaymentWebhookEventDocument>(
  'ProjectPaymentWebhookEvent',
  projectPaymentWebhookEventSchema,
);
