import mongoose, { Document, Schema } from 'mongoose';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TaskPriority,
  TaskStatus,
} from '@vyonex/shared-types';

export interface ProjectTaskDocument extends Document {
  projectId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedToId?: mongoose.Types.ObjectId;
  createdById: mongoose.Types.ObjectId;
  dueDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectTaskSchema = new Schema<ProjectTaskDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: TASK_STATUSES, default: 'TODO', index: true },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'MEDIUM' },
    assignedToId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    createdById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueDate: { type: Date },
  },
  {
    collection: 'projectTasks',
    timestamps: true,
  },
);

projectTaskSchema.index({ projectId: 1, status: 1, createdAt: -1 });

export const ProjectTaskModel = mongoose.model<ProjectTaskDocument>(
  'ProjectTask',
  projectTaskSchema,
);
