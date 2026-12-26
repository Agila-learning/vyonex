import mongoose, { Document, Schema } from 'mongoose';

export interface UserBlockDocument extends Document {
  blockerId: mongoose.Types.ObjectId;
  blockedId: mongoose.Types.ObjectId;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userBlockSchema = new Schema<UserBlockDocument>(
  {
    blockerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    blockedId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
  },
  {
    collection: 'userBlocks',
    timestamps: true,
  },
);

userBlockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });

export const UserBlockModel = mongoose.model<UserBlockDocument>('UserBlock', userBlockSchema);
