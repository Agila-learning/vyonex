import mongoose, { Document, Schema } from 'mongoose';

export interface EmailDispatchLogDocument extends Document {
  idempotencyKey?: string;
  recipientHash: string;
  templateType: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  provider: 'brevo' | 'noop';
  messageId?: string;
  errorCode?: string;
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
emailDispatchLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const EmailDispatchLogModel = mongoose.model<EmailDispatchLogDocument>(
  'EmailDispatchLog',
  emailDispatchLogSchema,
);
