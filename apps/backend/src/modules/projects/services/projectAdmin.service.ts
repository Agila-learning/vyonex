import {
  AdminProjectAnalyticsSummary,
  ContentReportStatus,
  PaginatedResponse,
  ProjectItem,
  ProjectPlatformConfig,
  ProjectReportItem,
  ProjectStatus,
  UserProfile,
} from '@vyonex/shared-types';
import { NotFoundError } from '../../../common/errors/AppError';
import {
  adminService,
  assertNotSelfTargetedPrivilegeChange,
  AuditActor,
} from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import { toUserProfileDTO } from '../../users/user.types';
import { ProjectModel } from '../models/project.model';
import { ProjectApplicationModel } from '../models/projectApplication.model';
import { ProjectCollaboratorModel } from '../models/projectCollaborator.model';
import { ProjectMilestoneModel } from '../models/projectMilestone.model';
import { ProjectReportModel } from '../models/projectReport.model';
import {
  getOrCreateProjectConfig,
  hydrateProjects,
  toConfigDTO,
  toProjectReportDTO,
} from './project.service';

export const projectAdminService = {
  async listProjects(query: {
    page: number;
    limit: number;
    search?: string;
    category?: string;
    status?: ProjectStatus;
  }): Promise<PaginatedResponse<ProjectItem>> {
    const filter: Record<string, unknown> = {};
    if (query.category) filter.category = query.category;
    if (query.status) filter.status = query.status;
    if (query.search) {
      const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { shortDescription: rx }, { category: rx }];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      ProjectModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateProjects(docs),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getProjectAnalytics(): Promise<AdminProjectAnalyticsSummary> {
    const [
      totalProjects,
      publishedProjects,
      draftProjects,
      inProgressProjects,
      completedProjects,
      removedProjects,
      totalApplications,
      acceptedApplications,
      totalCollaborators,
      totalMilestones,
      openReports,
      categoryAgg,
    ] = await Promise.all([
      ProjectModel.countDocuments(),
      ProjectModel.countDocuments({ status: 'PUBLISHED' }),
      ProjectModel.countDocuments({ status: 'DRAFT' }),
      ProjectModel.countDocuments({ status: 'IN_PROGRESS' }),
      ProjectModel.countDocuments({ status: 'COMPLETED' }),
      ProjectModel.countDocuments({ status: 'REMOVED' }),
      ProjectApplicationModel.countDocuments(),
      ProjectApplicationModel.countDocuments({ status: 'ACCEPTED' }),
      ProjectCollaboratorModel.countDocuments(),
      ProjectMilestoneModel.countDocuments(),
      ProjectReportModel.countDocuments({ status: 'OPEN' }),
      ProjectModel.aggregate<{ _id: string; count: number }>([
        { $match: { status: { $ne: 'REMOVED' } } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
    ]);

    return {
      totalProjects,
      publishedProjects,
      draftProjects,
      inProgressProjects,
      completedProjects,
      removedProjects,
      totalApplications,
      acceptedApplications,
      totalCollaborators,
      totalMilestones,
      openReports,
      topCategories: categoryAgg.map((c) => ({ category: c._id, count: c.count })),
    };
  },

  async removeProject(
    actor: AuditActor,
    projectId: string,
    reason: string,
  ): Promise<ProjectItem> {
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    const prevStatus = project.status;
    project.status = 'REMOVED';
    project.removalReason = reason;
    await project.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_PROJECT_REMOVED',
      targetType: 'PROJECT',
      targetId: project._id.toString(),
      metadata: { prevStatus, reason },
    });

    await notificationService.notify({
      recipientId: project.ownerId.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Governance',
      type: 'PROJECT_ADMIN_ACTION',
      title: 'Project Removed by Moderation',
      message: `Your project "${project.title}" was removed: ${reason}`,
      entityType: 'PROJECT',
      entityId: project._id.toString(),
    });

    const [hydrated] = await hydrateProjects([project]);
    return hydrated;
  },

  async listReports(
    status?: ContentReportStatus,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ProjectReportItem>> {
    const filter = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      ProjectReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      ProjectReportModel.countDocuments(filter),
    ]);

    const projectIds = Array.from(new Set(docs.map((d) => d.projectId)));
    const reporterIds = Array.from(new Set(docs.map((d) => d.reporterId)));

    const [projects, users] = await Promise.all([
      ProjectModel.find({ _id: { $in: projectIds } }).select('title').lean(),
      UserModel.find({ _id: { $in: reporterIds } }).select('email').lean(),
    ]);

    const titleMap = new Map(projects.map((p) => [p._id.toString(), p.title]));
    const emailMap = new Map(users.map((u) => [u._id.toString(), u.email]));

    return {
      items: docs.map((d) =>
        toProjectReportDTO(
          d,
          titleMap.get(d.projectId.toString()),
          emailMap.get(d.reporterId.toString()),
        ),
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async resolveReport(
    actor: AuditActor,
    reportId: string,
    status: ContentReportStatus,
    resolutionNotes?: string,
  ): Promise<ProjectReportItem> {
    const report = await ProjectReportModel.findByIdAndUpdate(
      reportId,
      {
        $set: {
          status,
          reviewedBy: actor.userId,
          resolutionNotes,
        },
      },
      { new: true },
    );
    if (!report) throw new NotFoundError('Project report not found', 'REPORT_NOT_FOUND');

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_PROJECT_REPORT_RESOLVED',
      targetType: 'PROJECT_REPORT',
      targetId: report._id.toString(),
      metadata: { status, resolutionNotes },
    });

    return toProjectReportDTO(report);
  },

  async getConfig(): Promise<ProjectPlatformConfig> {
    const doc = await getOrCreateProjectConfig();
    return toConfigDTO(doc);
  },

  async updateConfig(
    actor: AuditActor,
    input: Partial<ProjectPlatformConfig>,
  ): Promise<ProjectPlatformConfig> {
    const doc = await getOrCreateProjectConfig();
    if (input.categories !== undefined) doc.categories = input.categories;
    if (input.maxAttachmentsPerProject !== undefined) {
      doc.maxAttachmentsPerProject = input.maxAttachmentsPerProject;
    }
    if (input.maxAttachmentSizeMb !== undefined) {
      doc.maxAttachmentSizeMb = input.maxAttachmentSizeMb;
    }
    if (input.requireVerifiedToPublish !== undefined) {
      doc.requireVerifiedToPublish = input.requireVerifiedToPublish;
    }
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_PROJECT_CONFIG_UPDATED',
      targetType: 'PROJECT_CONFIG',
      targetId: doc._id.toString(),
      metadata: input as Record<string, unknown>,
    });

    return toConfigDTO(doc);
  },

  async setProjectPublishingPrivilege(
    actor: AuditActor,
    targetUserId: string,
    suspended: boolean,
    reason?: string,
  ): Promise<UserProfile> {
    const user = await UserModel.findById(targetUserId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    assertNotSelfTargetedPrivilegeChange(
      actor,
      user._id.toString(),
      suspended,
      'project publishing privileges',
    );

    user.projectPublishingSuspended = suspended;
    await user.save();

    await adminService.recordAuditLog({
      actor,
      action: suspended
        ? 'ADMIN_PROJECT_PRIVILEGE_SUSPENDED'
        : 'ADMIN_PROJECT_PRIVILEGE_RESTORED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: { suspended, reason },
    });

    await notificationService.notify({
      recipientId: user._id.toString(),
      actorId: actor.userId,
      actorName: 'VYONEX Governance',
      type: 'PROJECT_ADMIN_ACTION',
      title: suspended ? 'Project Publishing Suspended' : 'Project Publishing Restored',
      message: suspended
        ? `Your project publishing privileges were suspended${reason ? `: ${reason}` : '.'}`
        : 'Your project publishing privileges have been restored.',
      entityType: 'PROFILE',
      entityId: user._id.toString(),
    });

    return toUserProfileDTO(user);
  },
};
