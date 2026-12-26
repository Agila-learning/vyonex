import mongoose, { Document, Schema } from 'mongoose';

export interface ChunkUploadSessionDocument extends Document {
  sessionId: string;
  videoId: mongoose.Types.ObjectId;
  creatorId: mongoose.Types.ObjectId;
  originalName: string;
  mimeType: string;
  expectedTotalSizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  receivedChunkIndices: number[];
  chunkChecksums: Record<string, string>;
  chunkByteSizes: Record<string, number>;
  tempDir: string;
  status: 'ACTIVE' | 'COMPLETED' | 'ABORTED' | 'EXPIRED';
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const chunkUploadSessionSchema = new Schema<ChunkUploadSessionDocument>(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    originalName: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    expectedTotalSizeBytes: { type: Number, required: true, min: 1 },
    chunkSizeBytes: { type: Number, required: true, min: 1 },
    totalChunks: { type: Number, required: true, min: 1, max: 250 },
    receivedChunkIndices: { type: [Number], default: [] },
    chunkChecksums: { type: Schema.Types.Mixed, default: {} },
    chunkByteSizes: { type: Schema.Types.Mixed, default: {} },
    tempDir: { type: String, required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'COMPLETED', 'ABORTED', 'EXPIRED'],
      default: 'ACTIVE',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
  },
  {
    collection: 'chunkUploadSessions',
    timestamps: true,
  },
);

export const ChunkUploadSessionModel = mongoose.model<ChunkUploadSessionDocument>(
  'ChunkUploadSession',
  chunkUploadSessionSchema,
);
