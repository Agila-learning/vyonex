import mongoose, { Document, Schema } from 'mongoose';

export interface IndiaLocationDocument extends Document {
  code: string;
  name: string;
  type: 'STATE' | 'UNION_TERRITORY';
  districts: string[];
  majorCities: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const indiaLocationSchema = new Schema<IndiaLocationDocument>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 10,
    },
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 80,
    },
    type: {
      type: String,
      enum: ['STATE', 'UNION_TERRITORY'],
      required: true,
      index: true,
    },
    districts: {
      type: [String],
      default: [],
    },
    majorCities: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    collection: 'indiaLocations',
    timestamps: true,
  },
);

indiaLocationSchema.index({ isActive: 1, name: 1 });

export const IndiaLocationModel = mongoose.model<IndiaLocationDocument>(
  'IndiaLocation',
  indiaLocationSchema,
);
