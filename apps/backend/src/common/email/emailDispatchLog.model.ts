import mongoose, { Document, Schema } from 'mongoose';

export interface EmailDispatchLogDocument extends Document {
  idempotencyKey?: string;
  recipientHash: string;
  templateType: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  provider: 'brevo' | 'noop';
  messageId?: string;
  errorCode?: string;
  retryCount?: number;
  maxRetries?: number;
  nextRetryAt?: Date;
  retryExhausted?: boolean;
  resolvedAt?: Date;
  retryEntityId?: string;
  createdAt: Date;
}

const emailDispatchLogSchema = new Schema<EmailDispatchLogDocument>(
  {
    idempotencyKey: { type: String, trim: true },
    recipientHash: { type: String, required: true, index: true },
    templateType: { type: String, required: true, trim: true },
    status: { type: String, enum: ['SENT', 'FAILED', 'SKIPPED'], required: true },
    provider: { type: String, enum: ['brevo', 'noop'], required: true },
    messageId: { type: String, trim: true },
    errorCode: { type: String, trim: true },
    retryCount: { type: Number, default: 0, min: 0 },
    maxRetries: { type: Number, default: 0, min: 0 },
    nextRetryAt: { type: Date },
    retryExhausted: { type: Boolean, default: false },
    resolvedAt: { type: Date },
    retryEntityId: { type: String, trim: true },
  },
  {
    collection: 'emailDispatchLogs',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

emailDispatchLogSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' }, status: 'SENT' },
  },
);
emailDispatchLogSchema.index({ status: 1, templateType: 1, retryExhausted: 1, nextRetryAt: 1 });
emailDispatchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const EmailDispatchLogModel = mongoose.model<EmailDispatchLogDocument>(
  'EmailDispatchLog',
  emailDispatchLogSchema,
);
