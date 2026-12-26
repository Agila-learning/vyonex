import {
  MilestoneStatus,
  ProjectAttachment,
  ProjectCollaboratorItem,
  ProjectMilestoneItem,
  ProjectParticipationRole,
  ProjectTaskItem,
  ProjectUpdateItem,
  ProjectWorkspaceResponse,
  TaskPriority,
  TaskStatus,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { messagingService } from '../../messaging/messaging.service';
import { ConversationModel } from '../../messaging/models/conversation.model';
import { notificationService } from '../../notifications/notification.service';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import { ProfileModel } from '../../profiles/profile.model';
import { UserModel } from '../../users/user.model';
import { ProjectDocument, ProjectModel } from '../models/project.model';
import {
  ProjectCollaboratorDocument,
  ProjectCollaboratorModel,
} from '../models/projectCollaborator.model';
import {
  ProjectMilestoneDocument,
  ProjectMilestoneModel,
} from '../models/projectMilestone.model';
import { ProjectTaskDocument, ProjectTaskModel } from '../models/projectTask.model';
import { ProjectUpdateDocument, ProjectUpdateModel } from '../models/projectUpdate.model';
import { hydrateProjects } from './project.service';

const ALLOWED_MILESTONE_TRANSITIONS: Record<MilestoneStatus, MilestoneStatus[]> = {
  PENDING: ['IN_PROGRESS', 'SUBMITTED'],
  IN_PROGRESS: ['SUBMITTED'],
  SUBMITTED: ['APPROVED', 'REJECTED'],
  REJECTED: ['IN_PROGRESS', 'SUBMITTED'],
  APPROVED: ['PAID'],
  PAID: [],
};

async function assertWorkspaceMember(
  projectId: string,
  userId: string,
): Promise<{
  project: ProjectDocument;
  membership: ProjectCollaboratorDocument;
}> {
  const project = await ProjectModel.findById(projectId);
  if (!project || project.status === 'REMOVED') {
    throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
  }

  let membership = await ProjectCollaboratorModel.findOne({ projectId: project._id, userId });
  if (!membership && project.ownerId.toString() === userId) {
    membership = await ProjectCollaboratorModel.create({
      projectId: project._id,
      userId,
      role: 'PROJECT_OWNER',
      isOwner: true,
      canManageTasks: true,
      canManageMilestones: true,
      canInviteMembers: true,
    });
  }

  if (!membership) {
    throw new ForbiddenError(
      'You must be an authorized collaborator of this project to access its workspace',
      'WORKSPACE_ACCESS_DENIED',
    );
  }

  return { project, membership };
}

async function hydrateCollaborators(
  docs: ProjectCollaboratorDocument[],
): Promise<ProjectCollaboratorItem[]> {
  if (docs.length === 0) return [];
  const userIds = docs.map((d) => d.userId);
  const [users, profiles] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).lean(),
    ProfileModel.find({ userId: { $in: userIds } }).lean(),
  ]);
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

  return docs.map((doc) => {
    const uid = doc.userId.toString();
    const user = userMap.get(uid);
    const profile = profileMap.get(uid);
    return {
      id: doc._id.toString(),
      projectId: doc.projectId.toString(),
      userId: uid,
      fullName: user?.fullName ?? 'Collaborator',
      username: profile?.username ?? uid.slice(-8),
      avatarUrl: user?.avatarUrl,
      isVerified: Boolean(user?.isVerified),
      role: doc.role,
      isOwner: doc.isOwner,
      canManageTasks: doc.canManageTasks,
      canManageMilestones: doc.canManageMilestones,
      canInviteMembers: doc.canInviteMembers,
      joinedAt: doc.joinedAt.toISOString(),
    };
  });
}

async function hydrateTasks(docs: ProjectTaskDocument[]): Promise<ProjectTaskItem[]> {
  if (docs.length === 0) return [];
  const assigneeIds = Array.from(
    new Set(docs.map((d) => d.assignedToId?.toString()).filter((id): id is string => Boolean(id))),
  );
  const users = assigneeIds.length
    ? await UserModel.find({ _id: { $in: assigneeIds } }).select('fullName').lean()
    : [];
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

  return docs.map((doc) => ({
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    title: doc.title,
    description: doc.description,
    status: doc.status,
    priority: doc.priority,
    assignedToId: doc.assignedToId?.toString(),
    assignedToName: doc.assignedToId ? nameMap.get(doc.assignedToId.toString()) : undefined,
    createdById: doc.createdById.toString(),
    dueDate: doc.dueDate?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  }));
}

async function hydrateMilestones(
  docs: ProjectMilestoneDocument[],
): Promise<ProjectMilestoneItem[]> {
  if (docs.length === 0) return [];
  const memberIds = Array.from(
    new Set(
      docs.map((d) => d.assignedMemberId?.toString()).filter((id): id is string => Boolean(id)),
    ),
  );
  const users = memberIds.length
    ? await UserModel.find({ _id: { $in: memberIds } }).select('fullName').lean()
    : [];
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

  return docs.map((doc) => ({
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    title: doc.title,
    description: doc.description,
    amount: doc.amount,
    currency: doc.currency,
    dueDate: doc.dueDate?.toISOString(),
    assignedMemberId: doc.assignedMemberId?.toString(),
    assignedMemberName: doc.assignedMemberId
      ? nameMap.get(doc.assignedMemberId.toString())
      : undefined,
    deliverables: doc.deliverables,
    submissionNotes: doc.submissionNotes,
    status: doc.status,
    approvalNotes: doc.approvalNotes,
    paymentProvider: doc.paymentProvider,
    paymentTrackingStatus: doc.paymentTrackingStatus,
    externalPaymentRef: doc.externalPaymentRef,
    verifiedTransactionId: doc.verifiedTransactionId?.toString(),
    paidAmountPaise: doc.paidAmountPaise,
    commissionAmountPaise: doc.commissionAmountPaise,
    netOwnerAmountPaise: doc.netOwnerAmountPaise,
    approvedAt: doc.approvedAt?.toISOString(),
    paidRecordedAt: doc.paidRecordedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  }));
}

async function hydrateUpdates(docs: ProjectUpdateDocument[]): Promise<ProjectUpdateItem[]> {
  if (docs.length === 0) return [];
  const authorIds = Array.from(new Set(docs.map((d) => d.authorId.toString())));
  const users = await UserModel.find({ _id: { $in: authorIds } })
    .select('fullName avatarUrl')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return docs.map((doc) => {
    const author = userMap.get(doc.authorId.toString());
    return {
      id: doc._id.toString(),
      projectId: doc.projectId.toString(),
      authorId: doc.authorId.toString(),
      authorName: author?.fullName ?? 'Member',
      authorAvatarUrl: author?.avatarUrl,
      title: doc.title,
      content: doc.content,
      attachments: doc.attachments ?? [],
      createdAt: doc.createdAt.toISOString(),
    };
  });
}

async function recalculateProjectProgress(projectId: unknown): Promise<void> {
  const [totalTasks, doneTasks, totalMilestones, doneMilestones] = await Promise.all([
    ProjectTaskModel.countDocuments({ projectId }),
    ProjectTaskModel.countDocuments({ projectId, status: 'COMPLETED' }),
    ProjectMilestoneModel.countDocuments({ projectId }),
    ProjectMilestoneModel.countDocuments({ projectId, status: { $in: ['APPROVED', 'PAID'] } }),
  ]);

  const totalUnits = totalTasks + totalMilestones;
  if (totalUnits === 0) return;
  const completedUnits = doneTasks + doneMilestones;
  const pct = Math.round((completedUnits / totalUnits) * 100);
  await ProjectModel.updateOne({ _id: projectId }, { $set: { progressPercent: pct } });
}

export const projectWorkspaceService = {
  async getWorkspace(projectId: string, userId: string): Promise<ProjectWorkspaceResponse> {
    const { project, membership } = await assertWorkspaceMember(projectId, userId);

    const [memberDocs, taskDocs, milestoneDocs, updateDocs] = await Promise.all([
      ProjectCollaboratorModel.find({ projectId: project._id }).sort({ isOwner: -1, joinedAt: 1 }),
      ProjectTaskModel.find({ projectId: project._id }).sort({ createdAt: -1 }),
      ProjectMilestoneModel.find({ projectId: project._id }).sort({ createdAt: 1 }),
      ProjectUpdateModel.find({ projectId: project._id }).sort({ createdAt: -1 }),
    ]);

    const [[hydratedProject], members, tasks, milestones, updates] = await Promise.all([
      hydrateProjects([project], userId),
      hydrateCollaborators(memberDocs),
      hydrateTasks(taskDocs),
      hydrateMilestones(milestoneDocs),
      hydrateUpdates(updateDocs),
    ]);

    const myMembership =
      members.find((m) => m.userId === userId) ?? (await hydrateCollaborators([membership]))[0];

    return {
      project: hydratedProject,
      members,
      tasks,
      milestones,
      updates,
      myMembership,
    };
  },

  async listMembers(projectId: string, userId: string): Promise<ProjectCollaboratorItem[]> {
    const { project } = await assertWorkspaceMember(projectId, userId);
    const docs = await ProjectCollaboratorModel.find({ projectId: project._id }).sort({
      isOwner: -1,
      joinedAt: 1,
    });
    return hydrateCollaborators(docs);
  },

  async updateMemberPermissions(
    projectId: string,
    ownerId: string,
    memberUserId: string,
    input: {
      role?: ProjectParticipationRole;
      canManageTasks?: boolean;
      canManageMilestones?: boolean;
      canInviteMembers?: boolean;
    },
  ): Promise<ProjectCollaboratorItem> {
    const { project } = await assertWorkspaceMember(projectId, ownerId);
    if (project.ownerId.toString() !== ownerId) {
      throw new ForbiddenError('Only the project owner can manage team permissions', 'FORBIDDEN');
    }

    const member = await ProjectCollaboratorModel.findOne({
      projectId: project._id,
      userId: memberUserId,
    });
    if (!member) throw new NotFoundError('Project collaborator not found', 'MEMBER_NOT_FOUND');
    if (member.isOwner) {
      throw new BadRequestError('Owner permissions cannot be restricted', 'OWNER_LOCKED');
    }

    if (input.role !== undefined) member.role = input.role;
    if (input.canManageTasks !== undefined) member.canManageTasks = input.canManageTasks;
    if (input.canManageMilestones !== undefined) {
      member.canManageMilestones = input.canManageMilestones;
    }
    if (input.canInviteMembers !== undefined) member.canInviteMembers = input.canInviteMembers;
    await member.save();

    const [hydrated] = await hydrateCollaborators([member]);
    return hydrated;
  },

  // --- Tasks ---
  async createTask(
    projectId: string,
    userId: string,
    input: {
      title: string;
      description?: string;
      priority?: TaskPriority;
      assignedToId?: string;
      dueDate?: string;
    },
  ): Promise<ProjectTaskItem> {
    const { project, membership } = await assertWorkspaceMember(projectId, userId);
    if (!membership.isOwner && !membership.canManageTasks) {
      throw new ForbiddenError('You do not have permission to create tasks', 'FORBIDDEN');
    }

    if (input.assignedToId) {
      const isMember = await ProjectCollaboratorModel.exists({
        projectId: project._id,
        userId: input.assignedToId,
      });
      if (!isMember) {
        throw new BadRequestError(
          'Assigned user must be a collaborator on this project',
          'INVALID_ASSIGNEE',
        );
      }
    }

    const task = await ProjectTaskModel.create({
      projectId: project._id,
      title: input.title,
      description: input.description,
      priority: input.priority ?? 'MEDIUM',
      assignedToId: input.assignedToId,
      createdById: userId,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
      status: 'TODO',
    });

    await recalculateProjectProgress(project._id);

    if (input.assignedToId) {
      await notificationService.notify({
        recipientId: input.assignedToId,
        actorId: userId,
        type: 'TASK_ASSIGNED',
        title: 'Task Assigned',
        message: `You were assigned "${task.title}" in "${project.title}".`,
        entityType: 'TASK',
        entityId: task._id.toString(),
      });
    }

    const [hydrated] = await hydrateTasks([task]);
    return hydrated;
  },

  async updateTask(
    projectId: string,
    taskId: string,
    userId: string,
    input: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      assignedToId?: string | null;
      dueDate?: string | null;
    },
  ): Promise<ProjectTaskItem> {
    const { project, membership } = await assertWorkspaceMember(projectId, userId);
    const task = await ProjectTaskModel.findOne({ _id: taskId, projectId: project._id });
    if (!task) throw new NotFoundError('Task not found', 'TASK_NOT_FOUND');

    const isAssignee = task.assignedToId?.toString() === userId;
    if (!membership.isOwner && !membership.canManageTasks && !isAssignee) {
      throw new ForbiddenError('Not authorized to update this task', 'FORBIDDEN');
    }

    const previousAssignee = task.assignedToId?.toString();

    if (input.title !== undefined) task.title = input.title;
    if (input.description !== undefined) task.description = input.description;
    if (input.status !== undefined) task.status = input.status;
    if (input.priority !== undefined) task.priority = input.priority;
    if (input.dueDate !== undefined) {
      task.dueDate = input.dueDate ? new Date(input.dueDate) : undefined;
    }

    if (input.assignedToId !== undefined) {
      if (input.assignedToId) {
        const isMember = await ProjectCollaboratorModel.exists({
          projectId: project._id,
          userId: input.assignedToId,
        });
        if (!isMember) {
          throw new BadRequestError('Assignee must be a project collaborator', 'INVALID_ASSIGNEE');
        }
        task.assignedToId = input.assignedToId as unknown as typeof task.assignedToId;
      } else {
        task.assignedToId = undefined;
      }
    }

    await task.save();
    await recalculateProjectProgress(project._id);

    if (input.assignedToId && input.assignedToId !== previousAssignee) {
      await notificationService.notify({
        recipientId: input.assignedToId,
        actorId: userId,
        type: 'TASK_ASSIGNED',
        title: 'Task Assigned',
        message: `You were assigned "${task.title}" in "${project.title}".`,
        entityType: 'TASK',
        entityId: task._id.toString(),
      });
    }

    const [hydrated] = await hydrateTasks([task]);
    return hydrated;
  },

  // --- Milestones & Payment Tracking ---
  async createMilestone(
    projectId: string,
    userId: string,
    input: {
      title: string;
      description?: string;
      amount?: number;
      currency?: string;
      dueDate?: string;
      assignedMemberId?: string;
      deliverables?: string;
    },
  ): Promise<ProjectMilestoneItem> {
    const { project, membership } = await assertWorkspaceMember(projectId, userId);
    if (!membership.isOwner && !membership.canManageMilestones) {
      throw new ForbiddenError('Only the project owner or milestone manager can create milestones', 'FORBIDDEN');
    }

    if (input.assignedMemberId) {
      const isMember = await ProjectCollaboratorModel.exists({
        projectId: project._id,
        userId: input.assignedMemberId,
      });
      if (!isMember) {
        throw new BadRequestError('Assigned member must belong to the project', 'INVALID_MEMBER');
      }
    }

    const milestone = await ProjectMilestoneModel.create({
      projectId: project._id,
      title: input.title,
      description: input.description,
      amount: input.amount ?? 0,
      currency: input.currency ?? project.budgetRange?.currency ?? 'INR',
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
      assignedMemberId: input.assignedMemberId,
      deliverables: input.deliverables,
      status: 'PENDING',
      paymentProvider: 'NONE',
      paymentTrackingStatus: 'NOT_APPLICABLE',
    });

    await recalculateProjectProgress(project._id);
    const [hydrated] = await hydrateMilestones([milestone]);
    return hydrated;
  },

  async updateMilestone(
    projectId: string,
    milestoneId: string,
    userId: string,
    input: {
      title?: string;
      description?: string;
      amount?: number;
      dueDate?: string | null;
      assignedMemberId?: string | null;
      deliverables?: string;
      submissionNotes?: string;
      status?: MilestoneStatus;
      approvalNotes?: string;
      paymentProvider?: 'NONE' | 'MANUAL_RECORD' | 'RAZORPAY';
    paymentTrackingStatus?: ProjectMilestoneDocument['paymentTrackingStatus'];
    externalPaymentRef?: string;
    },
  ): Promise<ProjectMilestoneItem> {
    const { project, membership } = await assertWorkspaceMember(projectId, userId);
    const milestone = await ProjectMilestoneModel.findOne({
      _id: milestoneId,
      projectId: project._id,
    });
    if (!milestone) throw new NotFoundError('Milestone not found', 'MILESTONE_NOT_FOUND');

    const isAssignee = milestone.assignedMemberId?.toString() === userId;
    const canApproveOrManage = membership.isOwner || membership.canManageMilestones;

    if (!canApproveOrManage && !isAssignee) {
      throw new ForbiddenError('Not authorized to update this milestone', 'FORBIDDEN');
    }

    if (input.status && input.status !== milestone.status) {
      const allowed = ALLOWED_MILESTONE_TRANSITIONS[milestone.status] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestError(
          `Invalid milestone status transition from ${milestone.status} to ${input.status}`,
          'INVALID_MILESTONE_TRANSITION',
        );
      }

      if (['APPROVED', 'REJECTED', 'PAID'].includes(input.status) && !canApproveOrManage) {
        throw new ForbiddenError(
          'Only project owners or milestone managers can approve, reject, or mark milestones paid',
          'FORBIDDEN',
        );
      }

      if (input.status === 'PAID') {
        if (!input.externalPaymentRef && input.paymentProvider !== 'MANUAL_RECORD') {
          throw new BadRequestError(
            'Provide an external payment reference or MANUAL_RECORD provider to log a payment',
            'PAYMENT_REFERENCE_REQUIRED',
          );
        }
        milestone.paidRecordedAt = new Date();
        milestone.paymentTrackingStatus = 'CONFIRMED_EXTERNALLY';
      }

      if (input.status === 'APPROVED') {
        milestone.approvedAt = new Date();
      }

      milestone.status = input.status;
    }

    if (input.title !== undefined && canApproveOrManage) milestone.title = input.title;
    if (input.description !== undefined && canApproveOrManage) {
      milestone.description = input.description;
    }
    if (input.amount !== undefined && canApproveOrManage) milestone.amount = input.amount;
    if (input.dueDate !== undefined && canApproveOrManage) {
      milestone.dueDate = input.dueDate ? new Date(input.dueDate) : undefined;
    }
    if (input.deliverables !== undefined) milestone.deliverables = input.deliverables;
    if (input.submissionNotes !== undefined) milestone.submissionNotes = input.submissionNotes;
    if (input.approvalNotes !== undefined && canApproveOrManage) {
      milestone.approvalNotes = input.approvalNotes;
    }
    if (input.paymentProvider !== undefined && canApproveOrManage) {
      milestone.paymentProvider = input.paymentProvider;
    }
    if (input.externalPaymentRef !== undefined && canApproveOrManage) {
      milestone.externalPaymentRef = input.externalPaymentRef;
    }
    if (input.paymentTrackingStatus !== undefined && canApproveOrManage) {
      milestone.paymentTrackingStatus = input.paymentTrackingStatus;
    }

    await milestone.save();
    await recalculateProjectProgress(project._id);

    // Notifications
    if (input.status === 'SUBMITTED') {
      await notificationService.notify({
        recipientId: project.ownerId.toString(),
        actorId: userId,
        type: 'MILESTONE_SUBMITTED',
        title: 'Milestone Submitted for Approval',
        message: `Milestone "${milestone.title}" was submitted on "${project.title}".`,
        entityType: 'MILESTONE',
        entityId: milestone._id.toString(),
      });
    } else if (input.status === 'APPROVED' && milestone.assignedMemberId) {
      await notificationService.notify({
        recipientId: milestone.assignedMemberId.toString(),
        actorId: userId,
        type: 'MILESTONE_APPROVED',
        title: 'Milestone Approved',
        message: `Milestone "${milestone.title}" on "${project.title}" was approved.`,
        entityType: 'MILESTONE',
        entityId: milestone._id.toString(),
      });

      if (milestone.assignedMemberId.toString() !== project.ownerId.toString()) {
        await rewardPointsService
          .awardActivityPoints({
            userId: milestone.assignedMemberId.toString(),
            activitySource: 'PROJECT_MILESTONE_APPROVED',
            entityType: 'MILESTONE',
            entityId: milestone._id.toString(),
            claimKey: `ms-app:${milestone._id.toString()}`,
            description: `Project milestone approved: "${milestone.title}"`,
          })
          .catch(() => {});
      }
    } else if (input.status === 'REJECTED' && milestone.assignedMemberId) {
      await notificationService.notify({
        recipientId: milestone.assignedMemberId.toString(),
        actorId: userId,
        type: 'MILESTONE_REJECTED',
        title: 'Milestone Needs Revisions',
        message: `Milestone "${milestone.title}" on "${project.title}" was returned for revision.`,
        entityType: 'MILESTONE',
        entityId: milestone._id.toString(),
      });
    }

    const [hydrated] = await hydrateMilestones([milestone]);
    return hydrated;
  },

  // --- Project Updates ---
  async postUpdate(
    projectId: string,
    userId: string,
    input: { title: string; content: string; attachments?: ProjectAttachment[] },
  ): Promise<ProjectUpdateItem> {
    const { project } = await assertWorkspaceMember(projectId, userId);
    const updateDoc = await ProjectUpdateModel.create({
      projectId: project._id,
      authorId: userId,
      title: input.title,
      content: input.content,
      attachments: input.attachments ?? [],
    });

    const projectChat = await ConversationModel.findOne({ projectId: project._id })
      .select('_id')
      .lean();
    if (projectChat) {
      await messagingService.postSystemMessage(
        projectChat._id.toString(),
        `${input.title}: ${input.content}`,
        'PROJECT_UPDATE',
      );
    }

    const [hydrated] = await hydrateUpdates([updateDoc]);
    return hydrated;
  },
};
