import mongoose, { Document, Schema } from 'mongoose';

export interface BusinessCategoryDocument extends Document {
  slug: string;
  name: string;
  description?: string;
  subcategories: string[];
  icon?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const businessCategorySchema = new Schema<BusinessCategoryDocument>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 100,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    subcategories: {
      type: [String],
      default: [],
    },
    icon: {
      type: String,
      trim: true,
      default: 'briefcase-outline',
    },
    sortOrder: {
      type: Number,
      default: 100,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    collection: 'businessCategories',
    timestamps: true,
  },
);

businessCategorySchema.index({ name: 1 });
businessCategorySchema.index({ isActive: 1, sortOrder: 1 });

export const BusinessCategoryModel = mongoose.model<BusinessCategoryDocument>(
  'BusinessCategory',
  businessCategorySchema,
);
