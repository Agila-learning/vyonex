import mongoose, { Document, Schema } from 'mongoose';

export interface BusinessTeamMemberDocument extends Document {
  businessUserId: mongoose.Types.ObjectId;
  memberUserId: mongoose.Types.ObjectId;
  memberName: string;
  memberEmail: string;
  memberRoleTitle?: string;
  canViewAllLeads: boolean;
  canEditAssignedLeads: boolean;
  canAssignLeads: boolean;
  canViewAnalytics: boolean;
  isActive: boolean;
  addedByUserId: mongoose.Types.ObjectId;
  revokedAt?: Date;
  revokedByUserId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const businessTeamMemberSchema = new Schema<BusinessTeamMemberDocument>(
  {
    businessUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    memberUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    memberName: { type: String, required: true, trim: true, maxlength: 120 },
    memberEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
    memberRoleTitle: { type: String, trim: true, maxlength: 80 },
    canViewAllLeads: { type: Boolean, default: false },
    canEditAssignedLeads: { type: Boolean, default: true },
    canAssignLeads: { type: Boolean, default: false },
    canViewAnalytics: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    addedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revokedAt: { type: Date },
    revokedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  {
    collection: 'business_team_members',
    timestamps: true,
  },
);

businessTeamMemberSchema.index({ businessUserId: 1, memberUserId: 1 }, { unique: true });

export const BusinessTeamMemberModel = mongoose.model<BusinessTeamMemberDocument>(
  'BusinessTeamMember',
  businessTeamMemberSchema,
);
