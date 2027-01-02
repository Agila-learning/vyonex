import mongoose, { Document, Schema } from 'mongoose';

export interface UserPresenceDocument extends Document {
  userId: mongoose.Types.ObjectId;
  isOnline: boolean;
  availability: 'AVAILABLE' | 'BUSY' | 'DO_NOT_DISTURB' | 'AWAY' | 'ON_LEAVE' | 'OFFLINE';
  dndUntil?: Date | null;
  activeSocketCount: number;
  activeConversationId?: mongoose.Types.ObjectId | null;
  lastSeenAt: Date;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userPresenceSchema = new Schema<UserPresenceDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    isOnline: { type: Boolean, default: false, index: true },
    availability: {
      type: String,
      enum: ['AVAILABLE', 'BUSY', 'DO_NOT_DISTURB', 'AWAY', 'ON_LEAVE', 'OFFLINE'],
      default: 'OFFLINE',
    },
    dndUntil: { type: Date, default: null },
    activeSocketCount: { type: Number, default: 0, min: 0 },
    activeConversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
    lastSeenAt: { type: Date, default: Date.now },
    showOnlineStatus: { type: Boolean, default: true },
    showLastSeen: { type: Boolean, default: true },
  },
  {
    collection: 'userPresence',
    timestamps: true,
  },
);

export const UserPresenceModel = mongoose.model<UserPresenceDocument>(
  'UserPresence',
  userPresenceSchema,
);
