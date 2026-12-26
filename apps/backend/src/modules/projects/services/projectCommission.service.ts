import {
  CommissionPaymentType,
  DEFAULT_PROJECT_COMMISSION_BPS,
  DEFAULT_PROJECT_COMMISSION_PERCENT,
  PaginatedResponse,
  ProjectCommissionAgreementItem,
  ProjectCommissionConfigItem,
  ProjectCommissionDisclosureResponse,
} from '@vyonex/shared-types';
import { calculateProjectCommissionPaise } from '@vyonex/shared-utils';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { adminService, AuditActor } from '../../admin/admin.service';
import { notificationService } from '../../notifications/notification.service';
import { UserModel } from '../../users/user.model';
import { ProjectDocument, ProjectModel } from '../models/project.model';
import {
  ProjectCommissionAgreementDocument,
  ProjectCommissionAgreementModel,
} from '../models/projectCommissionAgreement.model';
import {
  ProjectCommissionConfigDocument,
  ProjectCommissionConfigModel,
} from '../models/projectCommissionConfig.model';
import { ProjectCollaboratorModel } from '../models/projectCollaborator.model';

function toConfigDTO(doc: ProjectCommissionConfigDocument): ProjectCommissionConfigItem {
  return {
    id: doc._id.toString(),
    policyVersion: doc.policyVersion,
    defaultRatePercent: doc.defaultRatePercent,
    defaultRateBps: doc.defaultRateBps,
    enabled: doc.enabled,
    effectiveStartDate: doc.effectiveStartDate.toISOString(),
    effectiveEndDate: doc.effectiveEndDate?.toISOString(),
    applicableCategories: doc.applicableCategories ?? [],
    applicablePaymentTypes: (doc.applicablePaymentTypes ?? []) as CommissionPaymentType[],
    requireAgreementBeforeAcceptance: doc.requireAgreementBeforeAcceptance,
    termsSummary: doc.termsSummary,
    updatedByAdminId: doc.updatedByAdminId?.toString(),
    auditHistory: (doc.auditHistory ?? []).map((entry) => ({
      policyVersion: entry.policyVersion,
      defaultRatePercent: entry.defaultRatePercent,
      defaultRateBps: entry.defaultRateBps,
      enabled: entry.enabled,
      effectiveStartDate: entry.effectiveStartDate.toISOString(),
      effectiveEndDate: entry.effectiveEndDate?.toISOString(),
      applicableCategories: entry.applicableCategories ?? [],
      applicablePaymentTypes: entry.applicablePaymentTypes ?? [],
      modifiedByAdminId: entry.modifiedByAdminId.toString(),
      modifiedByEmail: entry.modifiedByEmail,
      changeNote: entry.changeNote,
      changedAt: entry.changedAt.toISOString(),
    })),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toAgreementDTO(
  doc: ProjectCommissionAgreementDocument,
  namesMap?: Map<string, string>,
  projectTitle?: string,
): ProjectCommissionAgreementItem {
  const acceptorId = doc.acceptingUserId.toString();
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    projectTitle,
    projectOwnerId: doc.projectOwnerId.toString(),
    participatingUserIds: (doc.participatingUserIds ?? []).map((id) => id.toString()),
    applicationId: doc.applicationId?.toString(),
    agreementVersion: doc.agreementVersion,
    commissionRatePercent: doc.commissionRatePercent,
    commissionRateBps: doc.commissionRateBps,
    termsSnapshot: doc.termsSnapshot,
    acceptedAt: doc.acceptedAt.toISOString(),
    acceptingUserId: acceptorId,
    acceptingUserName: namesMap?.get(acceptorId),
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function isPolicyApplicableToProject(
  config: ProjectCommissionConfigDocument,
  project: ProjectDocument,
  atDate = new Date(),
): boolean {
  if (!config.enabled) return false;
  if (atDate < config.effectiveStartDate) return false;
  if (config.effectiveEndDate && atDate > config.effectiveEndDate) return false;

  if (
    project.compensationType === 'VOLUNTEER' &&
    project.commissionRequiredForAcceptance !== true
  ) {
    return false;
  }

  if (
    config.applicableCategories.length > 0 &&
    !config.applicableCategories.some(
      (c) => c.toLowerCase() === project.category.toLowerCase(),
    )
  ) {
    return false;
  }

  return true;
}

export const projectCommissionService = {
  async getOrCreateCommissionConfig(): Promise<ProjectCommissionConfigDocument> {
    let doc = await ProjectCommissionConfigModel.findOne({ configKey: 'GLOBAL' });
    if (!doc) {
      try {
        doc = await ProjectCommissionConfigModel.create({
          configKey: 'GLOBAL',
          policyVersion: 1,
          defaultRatePercent: DEFAULT_PROJECT_COMMISSION_PERCENT,
          defaultRateBps: DEFAULT_PROJECT_COMMISSION_BPS,
          enabled: true,
          effectiveStartDate: new Date('2026-01-01T00:00:00.000Z'),
          applicableCategories: [],
          applicablePaymentTypes: ['MILESTONE', 'FIXED_BUDGET', 'HOURLY', 'MONTHLY'],
          requireAgreementBeforeAcceptance: true,
        });
      } catch (err: unknown) {
        if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
          doc = await ProjectCommissionConfigModel.findOne({ configKey: 'GLOBAL' });
        } else {
          throw err;
        }
      }
    }
    return doc!;
  },

  async getAdminCommissionConfig(): Promise<ProjectCommissionConfigItem> {
    const doc = await this.getOrCreateCommissionConfig();
    return toConfigDTO(doc);
  },

  async updateCommissionConfig(
    actor: AuditActor,
    input: {
      defaultRatePercent?: number;
      defaultRateBps?: number;
      enabled?: boolean;
      effectiveStartDate?: string;
      effectiveEndDate?: string | null;
      applicableCategories?: string[];
      applicablePaymentTypes?: CommissionPaymentType[];
      requireAgreementBeforeAcceptance?: boolean;
      termsSummary?: string;
      changeNote: string;
    },
  ): Promise<ProjectCommissionConfigItem> {
    const doc = await this.getOrCreateCommissionConfig();

    const nextBps =
      input.defaultRateBps !== undefined
        ? Math.round(input.defaultRateBps)
        : input.defaultRatePercent !== undefined
          ? Math.round(input.defaultRatePercent * 100)
          : doc.defaultRateBps;
    const nextPercent = Number((nextBps / 100).toFixed(2));

    const nextEffectiveStart = input.effectiveStartDate
      ? new Date(input.effectiveStartDate)
      : doc.effectiveStartDate;
    const nextEffectiveEnd =
      input.effectiveEndDate === null
        ? undefined
        : input.effectiveEndDate
          ? new Date(input.effectiveEndDate)
          : doc.effectiveEndDate;

    if (nextEffectiveEnd && nextEffectiveEnd < nextEffectiveStart) {
      throw new BadRequestError(
        'Effective end date cannot precede effective start date',
        'INVALID_EFFECTIVE_DATES',
      );
    }

    doc.policyVersion += 1;
    doc.defaultRateBps = nextBps;
    doc.defaultRatePercent = nextPercent;
    if (input.enabled !== undefined) doc.enabled = input.enabled;
    doc.effectiveStartDate = nextEffectiveStart;
    doc.effectiveEndDate = nextEffectiveEnd;
    if (input.applicableCategories !== undefined) {
      doc.applicableCategories = input.applicableCategories;
    }
    if (input.applicablePaymentTypes !== undefined) {
      doc.applicablePaymentTypes = input.applicablePaymentTypes;
    }
    if (input.requireAgreementBeforeAcceptance !== undefined) {
      doc.requireAgreementBeforeAcceptance = input.requireAgreementBeforeAcceptance;
    }
    if (input.termsSummary !== undefined) {
      doc.termsSummary = input.termsSummary;
    }
    doc.updatedByAdminId = actor.userId as unknown as typeof doc.updatedByAdminId;

    // Historical agreements and ledger rows retain their snapshotted rate & version.
    doc.auditHistory.unshift({
      policyVersion: doc.policyVersion,
      defaultRatePercent: doc.defaultRatePercent,
      defaultRateBps: doc.defaultRateBps,
      enabled: doc.enabled,
      effectiveStartDate: doc.effectiveStartDate,
      effectiveEndDate: doc.effectiveEndDate,
      applicableCategories: doc.applicableCategories,
      applicablePaymentTypes: doc.applicablePaymentTypes,
      modifiedByAdminId: actor.userId as unknown as typeof doc.auditHistory[number]['modifiedByAdminId'],
      modifiedByEmail: actor.email,
      changeNote: input.changeNote,
      changedAt: new Date(),
    });

    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'PROJECT_COMMISSION_CONFIG_UPDATED',
      targetType: 'PROJECT_COMMISSION_CONFIG',
      targetId: doc._id.toString(),
      metadata: {
        policyVersion: doc.policyVersion,
        defaultRateBps: doc.defaultRateBps,
        defaultRatePercent: doc.defaultRatePercent,
        enabled: doc.enabled,
        changeNote: input.changeNote,
      },
    });

    return toConfigDTO(doc);
  },

  async getProjectCommissionDisclosure(
    projectId: string,
    userId: string,
  ): Promise<ProjectCommissionDisclosureResponse> {
    const project = await ProjectModel.findById(projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const isOwner = project.ownerId.toString() === userId;
    const isMember = Boolean(
      await ProjectCollaboratorModel.exists({ projectId: project._id, userId }),
    );
    const requester = !isOwner && !isMember ? await UserModel.findById(userId).select('roles').lean() : null;
    const isAdmin = Boolean(requester?.roles?.includes('SUPER_ADMIN'));

    if (!isOwner && !isMember && !isAdmin && project.visibility !== 'PUBLIC') {
      throw new ForbiddenError('Not authorized to view this project commission disclosure', 'FORBIDDEN');
    }

    const config = await this.getOrCreateCommissionConfig();
    const applicable = isPolicyApplicableToProject(config, project);

    const activeAgreementDoc = await ProjectCommissionAgreementModel.findOne({
      projectId: project._id,
      status: 'ACTIVE',
    }).sort({ agreementVersion: -1, createdAt: -1 });

    // Example calculation strictly in integer paise (₹1,00,000 = 10,000,000 paise)
    const sampleRateBps = applicable ? config.defaultRateBps : 0;
    const sample = calculateProjectCommissionPaise(10_000_000, sampleRateBps);

    const requiresNewAcceptance =
      Boolean(activeAgreementDoc) &&
      applicable &&
      activeAgreementDoc!.agreementVersion < config.policyVersion;

    return {
      projectId: project._id.toString(),
      projectTitle: project.title,
      commissionApplicable: applicable,
      commissionRatePercent: applicable ? config.defaultRatePercent : 0,
      commissionRateBps: sampleRateBps,
      policyVersion: config.policyVersion,
      effectiveStartDate: config.effectiveStartDate.toISOString(),
      effectiveEndDate: config.effectiveEndDate?.toISOString(),
      termsSnapshot: config.termsSummary,
      exampleBreakdown: {
        grossPaise: sample.grossPaise,
        commissionPaise: sample.commissionPaise,
        ownerNetPaise: sample.netOwnerPaise,
      },
      hasActiveAcceptedAgreement: Boolean(activeAgreementDoc),
      requiresNewAcceptanceForPolicyUpdate: requiresNewAcceptance,
      activeAgreement: activeAgreementDoc ? toAgreementDTO(activeAgreementDoc, undefined, project.title) : undefined,
    };
  },

  async acceptCommissionAgreement(params: {
    projectId: string;
    acceptingUserId: string;
    applicationId?: string;
    participatingUserIds?: string[];
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ProjectCommissionAgreementItem> {
    const project = await ProjectModel.findById(params.projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const isOwner = project.ownerId.toString() === params.acceptingUserId;
    if (!isOwner) {
      throw new ForbiddenError(
        'Only the project owner can accept the platform commission agreement for this project',
        'FORBIDDEN',
      );
    }

    const config = await this.getOrCreateCommissionConfig();
    if (!isPolicyApplicableToProject(config, project)) {
      throw new BadRequestError(
        'Project commission policy is not currently active or applicable for this project',
        'COMMISSION_NOT_APPLICABLE',
      );
    }

    // If an active agreement already matches the current policy version and participating set, return it cleanly (immutable)
    const existingLatest = await ProjectCommissionAgreementModel.findOne({
      projectId: project._id,
      status: 'ACTIVE',
      agreementVersion: config.policyVersion,
    }).sort({ createdAt: -1 });

    if (
      existingLatest &&
      (!params.applicationId || existingLatest.applicationId?.toString() === params.applicationId)
    ) {
      return toAgreementDTO(existingLatest, undefined, project.title);
    }

    // Preserve older accepted agreements immutably; only mark status as SUPERSEDED_FOR_FUTURE if a newer version is accepted
    await ProjectCommissionAgreementModel.updateMany(
      { projectId: project._id, status: 'ACTIVE', agreementVersion: { $lt: config.policyVersion } },
      { $set: { status: 'SUPERSEDED_FOR_FUTURE' } },
    );

    const collaborators = await ProjectCollaboratorModel.find({ projectId: project._id })
      .select('userId')
      .lean();
    const participantSet = new Set<string>([
      project.ownerId.toString(),
      ...collaborators.map((c) => c.userId.toString()),
      ...(params.participatingUserIds ?? []),
    ]);

    const agreement = await ProjectCommissionAgreementModel.create({
      projectId: project._id,
      projectOwnerId: project.ownerId,
      participatingUserIds: Array.from(participantSet),
      applicationId: params.applicationId,
      agreementVersion: config.policyVersion,
      commissionRatePercent: config.defaultRatePercent,
      commissionRateBps: config.defaultRateBps,
      termsSnapshot: config.termsSummary,
      policySnapshot: {
        policyVersion: config.policyVersion,
        defaultRatePercent: config.defaultRatePercent,
        defaultRateBps: config.defaultRateBps,
        effectiveStartDate: config.effectiveStartDate.toISOString(),
        effectiveEndDate: config.effectiveEndDate?.toISOString(),
        applicablePaymentTypes: config.applicablePaymentTypes,
      },
      acceptedAt: new Date(),
      acceptingUserId: params.acceptingUserId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      status: 'ACTIVE',
    });

    await ProjectModel.updateOne(
      { _id: project._id },
      {
        $set: {
          commissionAgreementAcceptedAt: agreement.acceptedAt,
          latestCommissionAgreementId: agreement._id,
        },
      },
    );

    await notificationService.notify({
      recipientId: project.ownerId.toString(),
      type: 'PROJECT_COMMISSION_AGREEMENT',
      title: 'Project Commission Agreement Accepted',
      message: `Commission agreement v${agreement.agreementVersion} (${agreement.commissionRatePercent}% on verified milestone payments) recorded for "${project.title}".`,
      entityType: 'PROJECT',
      entityId: project._id.toString(),
    });

    return toAgreementDTO(agreement, undefined, project.title);
  },

  async listProjectAgreements(
    projectId: string,
    requesterId: string,
  ): Promise<ProjectCommissionAgreementItem[]> {
    const project = await ProjectModel.findById(projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const isOwner = project.ownerId.toString() === requesterId;
    const isMember = Boolean(
      await ProjectCollaboratorModel.exists({ projectId: project._id, userId: requesterId }),
    );
    if (!isOwner && !isMember) {
      throw new ForbiddenError('Not authorized to inspect project agreements', 'FORBIDDEN');
    }

    const docs = await ProjectCommissionAgreementModel.find({ projectId: project._id }).sort({
      createdAt: -1,
    });
    const acceptorIds = Array.from(new Set(docs.map((d) => d.acceptingUserId.toString())));
    const users = acceptorIds.length
      ? await UserModel.find({ _id: { $in: acceptorIds } }).select('fullName').lean()
      : [];
    const nameMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));
    return docs.map((d) => toAgreementDTO(d, nameMap, project.title));
  },

  async listAdminAgreements(query: {
    page: number;
    limit: number;
    projectId?: string;
  }): Promise<PaginatedResponse<ProjectCommissionAgreementItem>> {
    const filter: Record<string, unknown> = {};
    if (query.projectId) filter.projectId = query.projectId;
    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      ProjectCommissionAgreementModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit),
      ProjectCommissionAgreementModel.countDocuments(filter),
    ]);

    const projectIds = Array.from(new Set(docs.map((d) => d.projectId.toString())));
    const userIds = Array.from(new Set(docs.map((d) => d.acceptingUserId.toString())));
    const [projects, users] = await Promise.all([
      projectIds.length ? ProjectModel.find({ _id: { $in: projectIds } }).select('title').lean() : [],
      userIds.length ? UserModel.find({ _id: { $in: userIds } }).select('fullName').lean() : [],
    ]);
    const projMap = new Map(projects.map((p) => [p._id.toString(), p.title]));
    const userMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

    return {
      items: docs.map((d) => toAgreementDTO(d, userMap, projMap.get(d.projectId.toString()))),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },
};
