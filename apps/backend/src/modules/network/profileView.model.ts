import mongoose, { Document, Schema } from 'mongoose';
import { ProfileViewVisibility } from '@vyonex/shared-types';

export interface ProfileViewDocument extends Document {
  profileOwnerId: mongoose.Types.ObjectId;
  viewerId: mongoose.Types.ObjectId;
  viewerVisibilityMode: ProfileViewVisibility;
  dayBucket: string;
  viewedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const profileViewSchema = new Schema<ProfileViewDocument>(
  {
    profileOwnerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    viewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    viewerVisibilityMode: {
      type: String,
      enum: ['FULL', 'ROLE_SUMMARY', 'PRIVATE'],
      default: 'FULL',
    },
    dayBucket: { type: String, required: true, trim: true },
    viewedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'profileViews',
    timestamps: true,
  },
);

profileViewSchema.index({ profileOwnerId: 1, viewerId: 1, dayBucket: 1 }, { unique: true });
profileViewSchema.index({ profileOwnerId: 1, viewedAt: -1 });

export const ProfileViewModel = mongoose.model<ProfileViewDocument>(
  'ProfileView',
  profileViewSchema,
);
