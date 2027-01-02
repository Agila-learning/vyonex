import mongoose, { Document, Schema } from 'mongoose';
import {
  RECOMMENDATION_DISMISS_TARGETS,
  RecommendationDismissTarget,
} from '@vyonex/shared-types';

export interface RecommendationFeedbackDocument extends Document {
  userId: mongoose.Types.ObjectId;
  targetType: RecommendationDismissTarget;
  targetId: mongoose.Types.ObjectId;
  action: 'DISMISSED';
  expiresAt: Date;
  createdAt: Date;
}

const recommendationFeedbackSchema = new Schema<RecommendationFeedbackDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: RECOMMENDATION_DISMISS_TARGETS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, enum: ['DISMISSED'], default: 'DISMISSED' },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  },
  {
    collection: 'recommendationFeedbacks',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

recommendationFeedbackSchema.index(
  { userId: 1, targetType: 1, targetId: 1 },
  { unique: true },
);
recommendationFeedbackSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RecommendationFeedbackModel = mongoose.model<RecommendationFeedbackDocument>(
  'RecommendationFeedback',
  recommendationFeedbackSchema,
);
