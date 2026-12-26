import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  ProjectAttachment,
  ProjectDetailResponse,
  ProjectItem,
  ProjectOwnerSnippet,
  ProjectPlatformConfig,
  ProjectReportItem,
  PaginatedResponse,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { getStorageAdapter } from '../../../common/storage/storage.factory';
import { appendLocalMediaTokenIfNeeded } from '../../../common/storage/mediaAccessToken';
import {
  ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS,
  ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES,
  validateUploadedMediaFile,
} from '../../../common/utils/fileValidation';
import { notificationService } from '../../notifications/notification.service';
import { ProfileModel } from '../../profiles/profile.model';
import { profileService } from '../../profiles/profile.service';
import { UserModel } from '../../users/user.model';
import { ProjectDocument, ProjectModel } from '../models/project.model';
import { ProjectApplicationModel } from '../models/projectApplication.model';
import { rewardPointsService } from '../../rewards/services/rewardPoints.service';
import { ProjectCollaboratorModel } from '../models/projectCollaborator.model';
import {
  ProjectPlatformConfigDocument,
  ProjectConfigModel,
} from '../models/projectConfig.model';
import { ProjectInvitationModel } from '../models/projectInvitation.model';
import { ProjectPaymentTransactionModel } from '../models/projectPaymentTransaction.model';
import { ProjectReportDocument, ProjectReportModel } from '../models/projectReport.model';
import { ProjectSavedItemModel } from '../models/projectSavedItem.model';

export function toConfigDTO(doc: ProjectPlatformConfigDocument): ProjectPlatformConfig {
  return {
    id: doc._id.toString(),
    categories: doc.categories,
    maxAttachmentsPerProject: doc.maxAttachmentsPerProject,
    maxAttachmentSizeMb: doc.maxAttachmentSizeMb,
    requireVerifiedToPublish: doc.requireVerifiedToPublish,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function getOrCreateProjectConfig(): Promise<ProjectPlatformConfigDocument> {
  let config = await ProjectConfigModel.findOne({ key: 'GLOBAL' });
  if (!config) {
    config = await ProjectConfigModel.create({ key: 'GLOBAL' });
  }
  return config;
}

export async function hydrateProjects(
  docs: ProjectDocument[],
  viewerUserId?: string,
): Promise<ProjectItem[]> {
  if (docs.length === 0) return [];

  const ownerIds = Array.from(new Set(docs.map((d) => d.ownerId.toString())));
  const projectIds = docs.map((d) => d._id);

  const [users, profiles, savedDocs, appDocs, memberDocs] = await Promise.all([
    UserModel.find({ _id: { $in: ownerIds } }).lean(),
    ProfileModel.find({ userId: { $in: ownerIds } }).lean(),
    viewerUserId
      ? ProjectSavedItemModel.find({ userId: viewerUserId, projectId: { $in: projectIds } }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? ProjectApplicationModel.find({
          applicantId: viewerUserId,
          projectId: { $in: projectIds },
          status: { $ne: 'WITHDRAWN' },
        }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? ProjectCollaboratorModel.find({
          userId: viewerUserId,
          projectId: { $in: projectIds },
        }).lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const savedSet = new Set(savedDocs.map((s) => s.projectId.toString()));
  const appliedSet = new Set(appDocs.map((a) => a.projectId.toString()));
  const memberSet = new Set(memberDocs.map((m) => m.projectId.toString()));

  return docs.map((doc) => {
    const oid = doc.ownerId.toString();
    const user = userMap.get(oid);
    const profile = profileMap.get(oid);
    const owner: ProjectOwnerSnippet = {
      userId: oid,
      fullName: user?.fullName ?? 'VYONEX Owner',
      username: profile?.username ?? oid.slice(-8),
      avatarUrl: user?.avatarUrl,
      businessName: user?.businessName,
      activeRole: user?.activeRole ?? 'PROJECT_OWNER',
      isVerified: Boolean(user?.isVerified),
    };

    const pid = doc._id.toString();
    return {
      id: pid,
      ownerId: oid,
      owner,
      title: doc.title,
      shortDescription: doc.shortDescription,
      detailedDescription: doc.detailedDescription,
      category: doc.category,
      industry: doc.industry,
      requiredSkills: doc.requiredSkills ?? [],
      location: doc.location ?? {},
      workMode: doc.workMode,
      budgetRange: doc.budgetRange ?? { currency: 'INR' },
      compensationType: doc.compensationType,
      expectedDuration: doc.expectedDuration,
      collaboratorsNeeded: doc.collaboratorsNeeded,
      requiredRoles: doc.requiredRoles,
      experienceLevel: doc.experienceLevel,
      startDate: doc.startDate?.toISOString(),
      applicationDeadline: doc.applicationDeadline?.toISOString(),
      attachments: (doc.attachments ?? []).map((att) => {
        const isPrivateProj =
          doc.visibility !== 'PUBLIC' ||
          !['PUBLISHED', 'IN_PROGRESS', 'COMPLETED'].includes(doc.status);
        const canAccess = isPrivateProj && (viewerUserId === oid || memberSet.has(pid));
        return {
          ...att,
          url: canAccess
            ? appendLocalMediaTokenIfNeeded(att.url, att.storageKey, {
                userId: viewerUserId,
                scope: 'USER',
              }) ?? att.url
            : att.url,
        };
      }),
      visibility: doc.visibility,
      status: doc.status,
      isFeatured: doc.isFeatured,
      allowMultipleApplicationsPerUser: doc.allowMultipleApplicationsPerUser,
      applicantsCount: doc.applicantsCount,
      membersCount: doc.membersCount,
      viewsCount: doc.viewsCount,
      progressPercent: doc.progressPercent,
      isSaved: savedSet.has(pid),
      hasApplied: appliedSet.has(pid),
      isMember: memberSet.has(pid) || viewerUserId === oid,
      commissionRequiredForAcceptance: Boolean(doc.commissionRequiredForAcceptance),
      commissionAgreementAcceptedAt: doc.commissionAgreementAcceptedAt?.toISOString(),
      latestCommissionAgreementId: doc.latestCommissionAgreementId?.toString(),
      removalReason: doc.removalReason,
      publishedAt: doc.publishedAt?.toISOString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

export const projectService = {
  async getPublicConfig(): Promise<ProjectPlatformConfig> {
    const config = await getOrCreateProjectConfig();
    return toConfigDTO(config);
  },

  async createProject(
    ownerId: string,
    input: {
      title: string;
      shortDescription: string;
      detailedDescription: string;
      category: string;
      industry?: string;
      requiredSkills?: string[];
      location?: { country?: string; state?: string; city?: string };
      workMode?: 'REMOTE' | 'HYBRID' | 'ONSITE';
      budgetRange?: { min?: number; max?: number; currency?: string };
      compensationType?: string;
      expectedDuration: string;
      collaboratorsNeeded?: number;
      requiredRoles: string[];
      experienceLevel?: string;
      startDate?: string;
      applicationDeadline?: string;
      attachments?: Array<Omit<ProjectAttachment, 'id'> & { id?: string }>;
      visibility?: 'PUBLIC' | 'INVITE_ONLY' | 'PRIVATE';
      status?: 'DRAFT' | 'PUBLISHED';
      allowMultipleApplicationsPerUser?: boolean;
    },
  ): Promise<ProjectItem> {
    const user = await UserModel.findById(ownerId);
    if (!user) throw new NotFoundError('User account not found', 'USER_NOT_FOUND');

    if (user.projectPublishingSuspended && input.status === 'PUBLISHED') {
      throw new ForbiddenError(
        'Your project publishing privileges are currently suspended by an administrator',
        'PROJECT_PUBLISHING_SUSPENDED',
      );
    }

    const config = await getOrCreateProjectConfig();
    if (config.requireVerifiedToPublish && input.status === 'PUBLISHED' && !user.isVerified) {
      throw new ForbiddenError(
        'Account verification is required to publish public projects',
        'VERIFICATION_REQUIRED',
      );
    }

    await profileService.ensureProfileForUser(user);

    const status = input.status ?? 'DRAFT';
    const attachments: ProjectAttachment[] = (input.attachments ?? []).map((att) => ({
      ...att,
      id: att.id || crypto.randomUUID(),
    }));

    const project = await ProjectModel.create({
      ownerId: user._id,
      title: input.title,
      shortDescription: input.shortDescription,
      detailedDescription: input.detailedDescription,
      category: input.category,
      industry: input.industry,
      requiredSkills: input.requiredSkills ?? [],
      location: input.location ?? {},
      workMode: input.workMode ?? 'REMOTE',
      budgetRange: {
        min: input.budgetRange?.min,
        max: input.budgetRange?.max,
        currency: input.budgetRange?.currency ?? 'INR',
      },
      compensationType: input.compensationType ?? 'FIXED_BUDGET',
      expectedDuration: input.expectedDuration,
      collaboratorsNeeded: input.collaboratorsNeeded ?? 1,
      requiredRoles: input.requiredRoles,
      experienceLevel: input.experienceLevel ?? 'ANY',
      startDate: input.startDate ? new Date(input.startDate) : undefined,
      applicationDeadline: input.applicationDeadline ? new Date(input.applicationDeadline) : undefined,
      attachments,
      visibility: input.visibility ?? 'PUBLIC',
      status,
      allowMultipleApplicationsPerUser: Boolean(input.allowMultipleApplicationsPerUser),
      commissionRequiredForAcceptance: Boolean(
        (input as { commissionRequiredForAcceptance?: boolean }).commissionRequiredForAcceptance,
      ),
      membersCount: 1,
      publishedAt: status === 'PUBLISHED' ? new Date() : undefined,
    });

    await ProjectCollaboratorModel.create({
      projectId: project._id,
      userId: user._id,
      role: 'PROJECT_OWNER',
      isOwner: true,
      canManageTasks: true,
      canManageMilestones: true,
      canInviteMembers: true,
    });

    if (status === 'PUBLISHED') {
      await rewardPointsService
        .awardActivityPoints({
          userId: user._id.toString(),
          activitySource: 'PROJECT_PUBLISHED',
          entityType: 'PROJECT',
          entityId: project._id.toString(),
          claimKey: `proj-pub:${project._id.toString()}`,
          description: `Published business project: "${project.title}"`,
          achievementCondition: 'PROJECTS_PUBLISHED',
          achievementIncrement: 1,
        })
        .catch(() => {});
    }

    const [hydrated] = await hydrateProjects([project], ownerId);
    return hydrated;
  },

  async uploadAttachment(
    projectId: string,
    userId: string,
    file: Express.Multer.File,
  ): Promise<ProjectAttachment> {
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    const isOwner = project.ownerId.toString() === userId;
    const isMember = Boolean(
      await ProjectCollaboratorModel.exists({ projectId: project._id, userId }),
    );
    if (!isOwner && !isMember) {
      throw new ForbiddenError('Only project collaborators can upload attachments', 'FORBIDDEN');
    }

    const config = await getOrCreateProjectConfig();
    if (project.attachments.length >= config.maxAttachmentsPerProject) {
      throw new BadRequestError(
        `Maximum ${config.maxAttachmentsPerProject} attachments allowed per project`,
        'ATTACHMENT_LIMIT_REACHED',
      );
    }

    validateUploadedMediaFile(file, {
      allowedExtensions: ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS,
      allowedMimeTypes: ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES,
      maxSizeBytes: 15 * 1024 * 1024,
    });

    const storage = getStorageAdapter();
    const stored = await storage.saveFile({
      folder: 'projects',
      originalName: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    const attachment: ProjectAttachment = {
      id: crypto.randomUUID(),
      name: file.originalname,
      url: stored.url,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      storageKey: stored.key,
    };

    project.attachments.push(attachment);
    await project.save();
    return attachment;
  },

  async updateProject(
    projectId: string,
    ownerId: string,
    input: Record<string, unknown>,
  ): Promise<ProjectItem> {
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    if (project.ownerId.toString() !== ownerId) {
      throw new ForbiddenError('Only the project owner can update this project', 'FORBIDDEN');
    }
    if (project.status === 'REMOVED') {
      throw new BadRequestError('Removed projects cannot be modified', 'PROJECT_REMOVED');
    }

    const user = await UserModel.findById(ownerId);
    if (input.status === 'PUBLISHED' && user?.projectPublishingSuspended) {
      throw new ForbiddenError(
        'Your project publishing privileges are suspended',
        'PROJECT_PUBLISHING_SUSPENDED',
      );
    }

    const prevStatus = project.status;
    const updatableFields = [
      'title',
      'shortDescription',
      'detailedDescription',
      'category',
      'industry',
      'requiredSkills',
      'location',
      'workMode',
      'budgetRange',
      'compensationType',
      'expectedDuration',
      'collaboratorsNeeded',
      'requiredRoles',
      'experienceLevel',
      'visibility',
      'allowMultipleApplicationsPerUser',
      'progressPercent',
    ] as const;

    for (const field of updatableFields) {
      if (input[field] !== undefined) {
        (project as unknown as Record<string, unknown>)[field] = input[field];
      }
    }

    if (typeof input.startDate === 'string') {
      project.startDate = new Date(input.startDate);
    }
    if (typeof input.applicationDeadline === 'string') {
      project.applicationDeadline = new Date(input.applicationDeadline);
    }
    if (typeof input.status === 'string') {
      project.status = input.status as ProjectDocument['status'];
      if (input.status === 'PUBLISHED' && !project.publishedAt) {
        project.publishedAt = new Date();
      }
      if (input.status === 'COMPLETED') {
        project.progressPercent = 100;
      }
    }

    await project.save();

    if (prevStatus !== 'COMPLETED' && project.status === 'COMPLETED') {
      const members = await ProjectCollaboratorModel.find({
        projectId: project._id,
        userId: { $ne: project.ownerId },
      }).lean();
      await Promise.all(
        members.map((m) =>
          notificationService.notify({
            recipientId: m.userId.toString(),
            actorId: ownerId,
            actorName: user?.fullName,
            type: 'PROJECT_COMPLETED',
            title: 'Project Completed',
            message: `"${project.title}" has been marked as completed.`,
            entityType: 'PROJECT',
            entityId: project._id.toString(),
          }),
        ),
      );

      // Guard against solo project-completion point farming: require real accepted collaborators
      if (members.length > 0) {
        await rewardPointsService
          .awardActivityPoints({
            userId: project.ownerId.toString(),
            activitySource: 'PROJECT_COMPLETED',
            entityType: 'PROJECT',
            entityId: project._id.toString(),
            claimKey: `proj-done:${project._id.toString()}:${project.ownerId.toString()}`,
            description: `Completed collaborative project "${project.title}"`,
            achievementCondition: 'PROJECTS_COMPLETED',
            achievementIncrement: 1,
          })
          .catch(() => {});

        const hasVerifiedCollabSettlement = Boolean(
          await ProjectPaymentTransactionModel.exists({
            projectId: project._id,
            status: { $in: ['VERIFIED', 'PARTIALLY_REFUNDED'] },
          }),
        );

        for (const m of members) {
          await rewardPointsService
            .awardActivityPoints({
              userId: m.userId.toString(),
              activitySource: 'PROJECT_COMPLETED',
              entityType: 'PROJECT',
              entityId: project._id.toString(),
              claimKey: `proj-done:${project._id.toString()}:${m.userId.toString()}`,
              description: `Collaborated & completed project "${project.title}"`,
              achievementCondition: 'PROJECTS_COMPLETED',
              achievementIncrement: 1,
            })
            .catch(() => {});

          if (hasVerifiedCollabSettlement) {
            await rewardPointsService
              .awardActivityPoints({
                userId: m.userId.toString(),
                activitySource: 'BUSINESS_COLLABORATION_COMPLETED',
                entityType: 'PROJECT',
                entityId: project._id.toString(),
                claimKey: `collab-done:${project._id.toString()}:${m.userId.toString()}`,
                description: `Completed verified business collaboration on "${project.title}"`,
              })
              .catch(() => {});
          }
        }

        if (hasVerifiedCollabSettlement) {
          await rewardPointsService
            .awardActivityPoints({
              userId: project.ownerId.toString(),
              activitySource: 'BUSINESS_COLLABORATION_COMPLETED',
              entityType: 'PROJECT',
              entityId: project._id.toString(),
              claimKey: `collab-done:${project._id.toString()}:${project.ownerId.toString()}`,
              description: `Completed verified business collaboration as owner of "${project.title}"`,
            })
            .catch(() => {});
        }
      }
    }

    const [hydrated] = await hydrateProjects([project], ownerId);
    return hydrated;
  },

  async deleteOrArchiveProject(projectId: string, ownerId: string): Promise<{ deleted: boolean }> {
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    if (project.ownerId.toString() !== ownerId) {
      throw new ForbiddenError('Only the project owner can delete this project', 'FORBIDDEN');
    }

    // Archive if collaborators or applications exist; otherwise delete cleanly
    const hasActivity = project.applicantsCount > 0 || project.membersCount > 1;
    if (hasActivity) {
      project.status = 'ARCHIVED';
      await project.save();
      return { deleted: false };
    }

    await ProjectCollaboratorModel.deleteMany({ projectId: project._id });
    await ProjectModel.deleteOne({ _id: project._id });
    return { deleted: true };
  },

  async discoverProjects(
    query: {
      section?: string;
      q?: string;
      category?: string;
      industry?: string;
      location?: string;
      state?: string;
      district?: string;
      pinCode?: string;
      workMode?: string;
      compensationType?: string;
      experienceLevel?: string;
      skill?: string;
      duration?: string;
      minBudget?: number;
      maxBudget?: number;
      status?: string;
      sort?: string;
      page: number;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<PaginatedResponse<ProjectItem>> {
    const filter: Record<string, unknown> = {
      visibility: 'PUBLIC',
      status: query.status ? query.status : { $in: ['PUBLISHED', 'IN_PROGRESS'] },
    };

    if (query.category) filter.category = query.category;
    if (query.industry) {
      filter.industry = new RegExp(query.industry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    if (query.workMode) filter.workMode = query.workMode;
    if (query.compensationType) filter.compensationType = query.compensationType;
    if (query.experienceLevel) filter.experienceLevel = query.experienceLevel;
    if (query.skill) {
      filter.requiredSkills = new RegExp(query.skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    if (query.duration) {
      filter.expectedDuration = new RegExp(
        query.duration.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
    }
    if (query.minBudget !== undefined) {
      filter['budgetRange.max'] = { $gte: query.minBudget };
    }
    if (query.maxBudget !== undefined) {
      filter['budgetRange.min'] = { $lte: query.maxBudget };
    }
    if (query.state) {
      filter['location.state'] = new RegExp(
        query.state.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
    }
    if (query.district) {
      filter['location.district'] = new RegExp(
        query.district.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
    }
    if (query.pinCode) {
      filter['location.pinCode'] = query.pinCode.trim();
    }
    if (query.location) {
      const locRx = new RegExp(query.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { 'location.city': locRx },
        { 'location.district': locRx },
        { 'location.state': locRx },
        { 'location.country': locRx },
        { 'location.pinCode': locRx },
      ];
    }

    if (query.q) {
      const qRx = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const searchOr = [
        { title: qRx },
        { shortDescription: qRx },
        { detailedDescription: qRx },
        { requiredSkills: qRx },
        { category: qRx },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    // Section-specific discovery slices
    if (query.section === 'featured') filter.isFeatured = true;
    if (query.section === 'remote') filter.workMode = 'REMOTE';
    if (query.section === 'seeking_partners') filter.requiredRoles = 'BUSINESS_PARTNER';
    if (query.section === 'seeking_freelancers') {
      filter.requiredRoles = { $in: ['FREELANCER', 'DEVELOPER', 'DESIGNER', 'CONSULTANT'] };
    }
    if (query.section === 'seeking_investors') {
      filter.requiredRoles = { $in: ['INVESTOR', 'SPONSOR'] };
    }

    if (
      viewerUserId &&
      (query.section === 'recommended' ||
        query.section === 'matching_skills' ||
        query.section === 'nearby')
    ) {
      const viewer = await UserModel.findById(viewerUserId)
        .select('skills interests industry location')
        .lean();

      if (viewer) {
        if (query.section === 'matching_skills' && viewer.skills?.length) {
          filter.requiredSkills = { $in: viewer.skills.map((s) => new RegExp(s, 'i')) };
        } else if (query.section === 'nearby' && (viewer.location?.city || viewer.location?.state)) {
          const locTarget = viewer.location.city || viewer.location.state;
          if (locTarget) {
            const locRx = new RegExp(locTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [{ 'location.city': locRx }, { 'location.state': locRx }];
          }
        } else if (query.section === 'recommended') {
          const terms = [...(viewer.skills ?? []), ...(viewer.interests ?? [])];
          if (terms.length > 0) {
            const rx = terms.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
            filter.$or = [{ requiredSkills: { $in: rx } }, { category: { $in: rx } }];
          }
        }
      }
    }

    let sortObj: Record<string, 1 | -1> = { publishedAt: -1, createdAt: -1 };
    if (query.section === 'trending' || query.sort === 'applicants') {
      sortObj = { applicantsCount: -1, viewsCount: -1, publishedAt: -1 };
    } else if (query.sort === 'budget_high') {
      sortObj = { 'budgetRange.max': -1, publishedAt: -1 };
    } else if (query.sort === 'deadline') {
      sortObj = { applicationDeadline: 1, publishedAt: -1 };
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectModel.find(filter).sort(sortObj).skip(skip).limit(query.limit),
      ProjectModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateProjects(docs, viewerUserId),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getMyProjects(
    ownerId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ProjectItem>> {
    const filter = { ownerId, status: { $ne: 'REMOVED' } };
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      ProjectModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      ProjectModel.countDocuments(filter),
    ]);
    return {
      items: await hydrateProjects(docs, ownerId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getProjectDetail(
    projectId: string,
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<ProjectDetailResponse> {
    if (!mongoose.isValidObjectId(projectId)) {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    const isOwner = viewer?.userId === project.ownerId.toString();
    const isAdmin = Boolean(viewer?.isAdmin);
    const isMember = viewer?.userId
      ? Boolean(
          await ProjectCollaboratorModel.exists({ projectId: project._id, userId: viewer.userId }),
        )
      : false;
    const hasInvitation = viewer?.userId
      ? Boolean(
          await ProjectInvitationModel.exists({
            projectId: project._id,
            inviteeId: viewer.userId,
            status: { $in: ['PENDING', 'ACCEPTED'] },
          }),
        )
      : false;

    const canAccessPrivate = isOwner || isAdmin || isMember || hasInvitation;

    if (
      (project.status === 'DRAFT' ||
        project.status === 'REMOVED' ||
        project.visibility === 'PRIVATE') &&
      !canAccessPrivate
    ) {
      throw new ForbiddenError('You are not authorized to view this project', 'PROJECT_PRIVATE');
    }

    if (project.visibility === 'INVITE_ONLY' && !canAccessPrivate) {
      throw new ForbiddenError(
        'This project is invite-only',
        'PROJECT_INVITE_ONLY',
      );
    }

    await ProjectModel.updateOne({ _id: project._id }, { $inc: { viewsCount: 1 } });

    const similarDocs = await ProjectModel.find({
      _id: { $ne: project._id },
      category: project.category,
      visibility: 'PUBLIC',
      status: { $in: ['PUBLISHED', 'IN_PROGRESS'] },
    })
      .sort({ publishedAt: -1 })
      .limit(4);

    const [hydratedProject] = await hydrateProjects([project], viewer?.userId);
    const similarProjects = await hydrateProjects(similarDocs, viewer?.userId);

    return {
      project: hydratedProject,
      similarProjects,
      interestedCount: project.applicantsCount,
      canManage: isOwner || isAdmin,
      canAccessWorkspace: isOwner || isMember,
    };
  },

  async saveProject(projectId: string, userId: string): Promise<{ saved: boolean }> {
    const project = await ProjectModel.findById(projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }
    await ProjectSavedItemModel.updateOne(
      { userId, projectId: project._id },
      { $setOnInsert: { userId, projectId: project._id } },
      { upsert: true },
    );
    return { saved: true };
  },

  async unsaveProject(projectId: string, userId: string): Promise<{ saved: boolean }> {
    await ProjectSavedItemModel.deleteOne({ userId, projectId });
    return { saved: false };
  },

  async getSavedProjects(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ProjectItem>> {
    const skip = (page - 1) * limit;
    const [savedDocs, total] = await Promise.all([
      ProjectSavedItemModel.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ProjectSavedItemModel.countDocuments({ userId }),
    ]);

    const projectIds = savedDocs.map((s) => s.projectId);
    const docs = await ProjectModel.find({
      _id: { $in: projectIds },
      status: { $ne: 'REMOVED' },
    });
    const map = new Map(docs.map((d) => [d._id.toString(), d]));
    const ordered = projectIds
      .map((id) => map.get(id.toString()))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));

    return {
      items: await hydrateProjects(ordered, userId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async reportProject(params: {
    projectId: string;
    reporterId: string;
    reason: string;
    details?: string;
  }): Promise<ProjectReportItem> {
    const project = await ProjectModel.findById(params.projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    const existing = await ProjectReportModel.findOne({
      projectId: project._id,
      reporterId: params.reporterId,
    });
    if (existing) {
      throw new ConflictError('You have already reported this project', 'ALREADY_REPORTED');
    }

    const report = await ProjectReportModel.create({
      projectId: project._id,
      reporterId: params.reporterId,
      reason: params.reason,
      details: params.details,
      status: 'OPEN',
    });

    return toProjectReportDTO(report, project.title);
  },
};

export function toProjectReportDTO(
  doc: ProjectReportDocument,
  projectTitle?: string,
  reporterEmail?: string,
): ProjectReportItem {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    projectTitle,
    reporterId: doc.reporterId.toString(),
    reporterEmail,
    reason: doc.reason,
    details: doc.details,
    status: doc.status,
    resolutionNotes: doc.resolutionNotes,
    createdAt: doc.createdAt.toISOString(),
  };
}
