import {
  ApplicationStatus,
  PaginatedResponse,
  ProjectApplicationItem,
  ProjectAttachment,
  ProjectInvitationItem,
  ProjectParticipationRole,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { messagingService } from '../../messaging/messaging.service';
import { notificationService } from '../../notifications/notification.service';
import { ProfileModel } from '../../profiles/profile.model';
import { profileService } from '../../profiles/profile.service';
import { UserModel } from '../../users/user.model';
import { ProjectModel } from '../models/project.model';
import { ProjectCommissionAgreementModel } from '../models/projectCommissionAgreement.model';
import { projectCommissionService } from './projectCommission.service';
import {
  ProjectApplicationDocument,
  ProjectApplicationModel,
} from '../models/projectApplication.model';
import { ProjectCollaboratorModel } from '../models/projectCollaborator.model';
import {
  ProjectInvitationDocument,
  ProjectInvitationModel,
} from '../models/projectInvitation.model';

const ALLOWED_OWNER_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'ACCEPTED', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'INTERVIEW', 'ACCEPTED', 'REJECTED'],
  SHORTLISTED: ['INTERVIEW', 'ACCEPTED', 'REJECTED'],
  INTERVIEW: ['SHORTLISTED', 'ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: ['UNDER_REVIEW', 'SHORTLISTED'],
  WITHDRAWN: [],
};

async function hydrateApplications(
  docs: ProjectApplicationDocument[],
): Promise<ProjectApplicationItem[]> {
  if (docs.length === 0) return [];

  const applicantIds = Array.from(new Set(docs.map((d) => d.applicantId.toString())));
  const projectIds = Array.from(new Set(docs.map((d) => d.projectId.toString())));

  const [users, profiles, projects] = await Promise.all([
    UserModel.find({ _id: { $in: applicantIds } }).lean(),
    ProfileModel.find({ userId: { $in: applicantIds } }).lean(),
    ProjectModel.find({ _id: { $in: projectIds } }).select('title').lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const projectMap = new Map(projects.map((p) => [p._id.toString(), p.title]));

  return docs.map((doc) => {
    const aid = doc.applicantId.toString();
    const user = userMap.get(aid);
    const profile = profileMap.get(aid);
    return {
      id: doc._id.toString(),
      projectId: doc.projectId.toString(),
      projectTitle: projectMap.get(doc.projectId.toString()),
      applicantId: aid,
      applicant: {
        userId: aid,
        fullName: user?.fullName ?? 'Applicant',
        username: profile?.username ?? aid.slice(-8),
        avatarUrl: user?.avatarUrl,
        industry: user?.industry,
        skills: user?.skills ?? [],
        isVerified: Boolean(user?.isVerified),
      },
      appliedRole: doc.appliedRole,
      introduction: doc.introduction,
      relevantExperience: doc.relevantExperience,
      portfolioLinks: doc.portfolioLinks ?? [],
      attachments: doc.attachments ?? [],
      expectedCompensation: doc.expectedCompensation,
      availability: doc.availability,
      status: doc.status,
      ownerNotes: doc.ownerNotes,
      requestedInfoMessage: doc.requestedInfoMessage,
      history: (doc.history ?? []).map((h) => ({
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actorId: h.actorId.toString(),
        note: h.note,
        changedAt: h.changedAt.toISOString(),
      })),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

async function hydrateInvitations(
  docs: ProjectInvitationDocument[],
): Promise<ProjectInvitationItem[]> {
  if (docs.length === 0) return [];
  const userIds = Array.from(
    new Set(docs.flatMap((d) => [d.inviterId.toString(), d.inviteeId.toString()])),
  );
  const projectIds = Array.from(new Set(docs.map((d) => d.projectId.toString())));

  const [users, projects] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select('fullName email').lean(),
    ProjectModel.find({ _id: { $in: projectIds } }).select('title').lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const projectMap = new Map(projects.map((p) => [p._id.toString(), p.title]));

  return docs.map((doc) => {
    const inviter = userMap.get(doc.inviterId.toString());
    const invitee = userMap.get(doc.inviteeId.toString());
    return {
      id: doc._id.toString(),
      projectId: doc.projectId.toString(),
      projectTitle: projectMap.get(doc.projectId.toString()),
      inviterId: doc.inviterId.toString(),
      inviterName: inviter?.fullName,
      inviteeId: doc.inviteeId.toString(),
      inviteeName: invitee?.fullName,
      inviteeEmail: invitee?.email,
      role: doc.role,
      message: doc.message,
      status: doc.status,
      respondedAt: doc.respondedAt?.toISOString(),
      createdAt: doc.createdAt.toISOString(),
    };
  });
}

export const projectProposalService = {
  async submitApplication(params: {
    projectId: string;
    applicantId: string;
    appliedRole: ProjectParticipationRole;
    introduction: string;
    relevantExperience: string;
    portfolioLinks?: string[];
    attachments?: ProjectAttachment[];
    expectedCompensation?: string;
    availability: string;
  }): Promise<ProjectApplicationItem> {
    const project = await ProjectModel.findById(params.projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    if (!['PUBLISHED', 'IN_PROGRESS'].includes(project.status)) {
      throw new BadRequestError(
        'Applications can only be submitted to published or active projects',
        'PROJECT_NOT_ACCEPTING_APPLICATIONS',
      );
    }

    if (project.ownerId.toString() === params.applicantId) {
      throw new BadRequestError(
        'Project owners cannot apply to their own project',
        'CANNOT_APPLY_OWN_PROJECT',
      );
    }

    if (project.applicationDeadline && project.applicationDeadline.getTime() < Date.now()) {
      throw new BadRequestError(
        'The application deadline for this project has passed',
        'APPLICATION_DEADLINE_PASSED',
      );
    }

    const existingActiveFilter: Record<string, unknown> = {
      projectId: project._id,
      applicantId: params.applicantId,
      status: { $nin: ['WITHDRAWN', 'REJECTED'] },
    };
    if (project.allowMultipleApplicationsPerUser) {
      existingActiveFilter.appliedRole = params.appliedRole;
    }

    const duplicate = await ProjectApplicationModel.findOne(existingActiveFilter);
    if (duplicate) {
      throw new ConflictError(
        project.allowMultipleApplicationsPerUser
          ? `You already have an active application for ${params.appliedRole}`
          : 'You have already submitted an active application for this project',
        'DUPLICATE_APPLICATION',
      );
    }

    const applicant = await UserModel.findById(params.applicantId);
    if (!applicant) throw new NotFoundError('Applicant account not found', 'USER_NOT_FOUND');
    await profileService.ensureProfileForUser(applicant);

    const appDoc = await ProjectApplicationModel.create({
      projectId: project._id,
      applicantId: applicant._id,
      appliedRole: params.appliedRole,
      introduction: params.introduction,
      relevantExperience: params.relevantExperience,
      portfolioLinks: params.portfolioLinks ?? [],
      attachments: params.attachments ?? [],
      expectedCompensation: params.expectedCompensation,
      availability: params.availability,
      status: 'SUBMITTED',
      history: [
        {
          toStatus: 'SUBMITTED',
          actorId: applicant._id,
          note: `Submitted proposal for ${params.appliedRole}`,
          changedAt: new Date(),
        },
      ],
    });

    await ProjectModel.updateOne({ _id: project._id }, { $inc: { applicantsCount: 1 } });

    await notificationService.notify({
      recipientId: project.ownerId.toString(),
      actorId: applicant._id.toString(),
      actorName: applicant.fullName,
      actorAvatarUrl: applicant.avatarUrl,
      type: 'PROPOSAL_RECEIVED',
      title: 'New Project Proposal',
      message: `${applicant.fullName} applied for ${params.appliedRole} on "${project.title}".`,
      entityType: 'APPLICATION',
      entityId: appDoc._id.toString(),
    });

    const [hydrated] = await hydrateApplications([appDoc]);
    return hydrated;
  },

  async listProjectApplications(
    projectId: string,
    requesterId: string,
    isAdmin: boolean,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ProjectApplicationItem>> {
    const project = await ProjectModel.findById(projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    if (project.ownerId.toString() !== requesterId && !isAdmin) {
      throw new ForbiddenError(
        'Only the project owner or Super Admin can view project applications',
        'FORBIDDEN',
      );
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      ProjectApplicationModel.find({ projectId: project._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ProjectApplicationModel.countDocuments({ projectId: project._id }),
    ]);

    return {
      items: await hydrateApplications(docs),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async listMyApplications(
    applicantId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<ProjectApplicationItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      ProjectApplicationModel.find({ applicantId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      ProjectApplicationModel.countDocuments({ applicantId }),
    ]);

    return {
      items: await hydrateApplications(docs),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async updateMyApplication(
    applicationId: string,
    applicantId: string,
    input: Partial<{
      appliedRole: ProjectParticipationRole;
      introduction: string;
      relevantExperience: string;
      portfolioLinks: string[];
      expectedCompensation: string;
      availability: string;
    }>,
  ): Promise<ProjectApplicationItem> {
    const appDoc = await ProjectApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');

    if (appDoc.applicantId.toString() !== applicantId) {
      throw new ForbiddenError('You can only edit your own applications', 'FORBIDDEN');
    }

    if (!['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'].includes(appDoc.status)) {
      throw new BadRequestError(
        `Application in ${appDoc.status} status can no longer be edited`,
        'APPLICATION_LOCKED',
      );
    }

    if (input.appliedRole !== undefined) appDoc.appliedRole = input.appliedRole;
    if (input.introduction !== undefined) appDoc.introduction = input.introduction;
    if (input.relevantExperience !== undefined) appDoc.relevantExperience = input.relevantExperience;
    if (input.portfolioLinks !== undefined) appDoc.portfolioLinks = input.portfolioLinks;
    if (input.expectedCompensation !== undefined) {
      appDoc.expectedCompensation = input.expectedCompensation;
    }
    if (input.availability !== undefined) appDoc.availability = input.availability;

    await appDoc.save();
    const [hydrated] = await hydrateApplications([appDoc]);
    return hydrated;
  },

  async withdrawApplication(
    applicationId: string,
    applicantId: string,
  ): Promise<ProjectApplicationItem> {
    const appDoc = await ProjectApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');

    if (appDoc.applicantId.toString() !== applicantId) {
      throw new ForbiddenError('You can only withdraw your own applications', 'FORBIDDEN');
    }

    if (['ACCEPTED', 'WITHDRAWN'].includes(appDoc.status)) {
      throw new BadRequestError(
        `Application in ${appDoc.status} status cannot be withdrawn`,
        'INVALID_APPLICATION_TRANSITION',
      );
    }

    const fromStatus = appDoc.status;
    appDoc.status = 'WITHDRAWN';
    appDoc.history.push({
      fromStatus,
      toStatus: 'WITHDRAWN',
      actorId: appDoc.applicantId,
      note: 'Withdrawn by applicant',
      changedAt: new Date(),
    });
    await appDoc.save();

    const [hydrated] = await hydrateApplications([appDoc]);
    return hydrated;
  },

  async updateApplicationStatus(params: {
    applicationId: string;
    ownerId: string;
    status: ApplicationStatus;
    ownerNotes?: string;
    requestedInfoMessage?: string;
    acceptCommissionAgreement?: boolean;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ProjectApplicationItem> {
    const appDoc = await ProjectApplicationModel.findById(params.applicationId);
    if (!appDoc) throw new NotFoundError('Application not found', 'APPLICATION_NOT_FOUND');

    const project = await ProjectModel.findById(appDoc.projectId);
    if (!project) throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');

    if (project.ownerId.toString() !== params.ownerId) {
      throw new ForbiddenError(
        'Only the project owner can review or update application status',
        'FORBIDDEN',
      );
    }

    const currentStatus = appDoc.status;
    const allowed = ALLOWED_OWNER_TRANSITIONS[currentStatus] ?? [];
    if (params.status !== currentStatus && !allowed.includes(params.status)) {
      throw new BadRequestError(
        `Invalid status transition from ${currentStatus} to ${params.status}`,
        'INVALID_APPLICATION_TRANSITION',
      );
    }

    // Commission agreement check before accepting an eligible project arrangement
    if (params.status === 'ACCEPTED') {
      if (params.acceptCommissionAgreement === false) {
        throw new BadRequestError(
          'Explicit acceptance of the VYONEX 5% project commission agreement is required',
          'COMMISSION_AGREEMENT_REQUIRED',
        );
      }
      if (params.acceptCommissionAgreement === true) {
        await projectCommissionService.acceptCommissionAgreement({
          projectId: project._id.toString(),
          acceptingUserId: params.ownerId,
          applicationId: appDoc._id.toString(),
          participatingUserIds: [appDoc.applicantId.toString()],
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        });
      } else if (project.commissionRequiredForAcceptance) {
        const activeAgreement = await ProjectCommissionAgreementModel.findOne({
          projectId: project._id,
          status: 'ACTIVE',
        });
        if (!activeAgreement) {
          throw new BadRequestError(
            'Accept the project commission disclosure agreement before accepting this proposal',
            'COMMISSION_AGREEMENT_REQUIRED',
          );
        }
      }
    }

    appDoc.status = params.status;
    if (params.ownerNotes !== undefined) appDoc.ownerNotes = params.ownerNotes;
    if (params.requestedInfoMessage !== undefined) {
      appDoc.requestedInfoMessage = params.requestedInfoMessage;
    }

    appDoc.history.push({
      fromStatus: currentStatus,
      toStatus: params.status,
      actorId: project.ownerId,
      note: params.requestedInfoMessage || params.ownerNotes || `Status updated to ${params.status}`,
      changedAt: new Date(),
    });
    await appDoc.save();

    // When accepted, add applicant to project collaborator workspace
    if (params.status === 'ACCEPTED') {
      const existingMember = await ProjectCollaboratorModel.findOne({
        projectId: project._id,
        userId: appDoc.applicantId,
      });
      if (!existingMember) {
        await ProjectCollaboratorModel.create({
          projectId: project._id,
          userId: appDoc.applicantId,
          role: appDoc.appliedRole,
          isOwner: false,
          canManageTasks: true,
          canManageMilestones: false,
          canInviteMembers: false,
        });
        await ProjectModel.updateOne(
          { _id: project._id },
          {
            $inc: { membersCount: 1 },
            ...(project.status === 'PUBLISHED' ? { $set: { status: 'IN_PROGRESS' } } : {}),
          },
        );
        const acceptedUser = await UserModel.findById(appDoc.applicantId)
          .select('fullName')
          .lean();
        await messagingService.syncProjectCollaboratorChange({
          projectId: project._id.toString(),
          userId: appDoc.applicantId.toString(),
          action: 'ADD',
          systemText: `${acceptedUser?.fullName ?? 'A collaborator'} joined the project as ${appDoc.appliedRole}.`,
        });
      }
    }

    const notifMap: Partial<
      Record<
        ApplicationStatus,
        {
          type:
            | 'PROPOSAL_SHORTLISTED'
            | 'INTERVIEW_REQUESTED'
            | 'PROPOSAL_ACCEPTED'
            | 'PROPOSAL_REJECTED';
          title: string;
          message: string;
        }
      >
    > = {
      SHORTLISTED: {
        type: 'PROPOSAL_SHORTLISTED',
        title: 'Proposal Shortlisted',
        message: `Your proposal for "${project.title}" has been shortlisted.`,
      },
      INTERVIEW: {
        type: 'INTERVIEW_REQUESTED',
        title: 'Interview Requested',
        message: `The owner of "${project.title}" requested an interview for your proposal.`,
      },
      ACCEPTED: {
        type: 'PROPOSAL_ACCEPTED',
        title: 'Proposal Accepted!',
        message: `Congratulations! You have been added to the workspace for "${project.title}".`,
      },
      REJECTED: {
        type: 'PROPOSAL_REJECTED',
        title: 'Proposal Update',
        message: `Your proposal for "${project.title}" was not selected at this time.`,
      },
    };

    const notifSpec = notifMap[params.status];
    if (notifSpec) {
      await notificationService.notify({
        recipientId: appDoc.applicantId.toString(),
        actorId: params.ownerId,
        type: notifSpec.type,
        title: notifSpec.title,
        message: notifSpec.message,
        entityType: 'APPLICATION',
        entityId: appDoc._id.toString(),
      });
    }

    const [hydrated] = await hydrateApplications([appDoc]);
    return hydrated;
  },

  // --- Collaboration Invitations ---
  async sendInvitation(params: {
    projectId: string;
    inviterId: string;
    inviteeId: string;
    role: ProjectParticipationRole;
    message?: string;
  }): Promise<ProjectInvitationItem> {
    const project = await ProjectModel.findById(params.projectId);
    if (!project || project.status === 'REMOVED') {
      throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
    }

    const inviterMembership = await ProjectCollaboratorModel.findOne({
      projectId: project._id,
      userId: params.inviterId,
    });
    if (
      project.ownerId.toString() !== params.inviterId &&
      !inviterMembership?.canInviteMembers
    ) {
      throw new ForbiddenError('You do not have permission to send invitations', 'FORBIDDEN');
    }

    if (params.inviterId === params.inviteeId) {
      throw new BadRequestError('Cannot invite yourself to your own project', 'INVALID_INVITEE');
    }

    const invitee = await UserModel.findById(params.inviteeId);
    if (!invitee) throw new NotFoundError('Invitee account not found', 'USER_NOT_FOUND');

    const alreadyMember = await ProjectCollaboratorModel.exists({
      projectId: project._id,
      userId: invitee._id,
    });
    if (alreadyMember) {
      throw new ConflictError('User is already a collaborator on this project', 'ALREADY_MEMBER');
    }

    const pending = await ProjectInvitationModel.findOne({
      projectId: project._id,
      inviteeId: invitee._id,
      status: 'PENDING',
    });
    if (pending) {
      throw new ConflictError('A pending invitation already exists for this user', 'DUPLICATE_INVITATION');
    }

    const inviter = await UserModel.findById(params.inviterId).select('fullName').lean();
    const invitation = await ProjectInvitationModel.create({
      projectId: project._id,
      inviterId: params.inviterId,
      inviteeId: invitee._id,
      role: params.role,
      message: params.message,
      status: 'PENDING',
    });

    await notificationService.notify({
      recipientId: invitee._id.toString(),
      actorId: params.inviterId,
      actorName: inviter?.fullName,
      type: 'INVITATION_RECEIVED',
      title: 'Project Collaboration Invitation',
      message: `${inviter?.fullName ?? 'A project owner'} invited you to join "${project.title}" as ${params.role}.`,
      entityType: 'PROJECT',
      entityId: project._id.toString(),
    });

    const [hydrated] = await hydrateInvitations([invitation]);
    return hydrated;
  },

  async listMyInvitations(userId: string): Promise<ProjectInvitationItem[]> {
    const docs = await ProjectInvitationModel.find({ inviteeId: userId }).sort({ createdAt: -1 });
    return hydrateInvitations(docs);
  },

  async respondInvitation(
    invitationId: string,
    userId: string,
    accept: boolean,
  ): Promise<ProjectInvitationItem> {
    const invitation = await ProjectInvitationModel.findById(invitationId);
    if (!invitation) throw new NotFoundError('Invitation not found', 'INVITATION_NOT_FOUND');

    if (invitation.inviteeId.toString() !== userId) {
      throw new ForbiddenError('Only the invited user can respond to this invitation', 'FORBIDDEN');
    }
    if (invitation.status !== 'PENDING') {
      throw new BadRequestError('Invitation has already been responded to', 'INVALID_INVITATION_STATE');
    }

    invitation.status = accept ? 'ACCEPTED' : 'DECLINED';
    invitation.respondedAt = new Date();
    await invitation.save();

    if (accept) {
      const exists = await ProjectCollaboratorModel.exists({
        projectId: invitation.projectId,
        userId,
      });
      if (!exists) {
        await ProjectCollaboratorModel.create({
          projectId: invitation.projectId,
          userId,
          role: invitation.role,
          isOwner: false,
          canManageTasks: true,
          canManageMilestones: false,
          canInviteMembers: false,
        });
        await ProjectModel.updateOne(
          { _id: invitation.projectId },
          { $inc: { membersCount: 1 } },
        );
        const acceptedUser = await UserModel.findById(userId).select('fullName').lean();
        await messagingService.syncProjectCollaboratorChange({
          projectId: invitation.projectId.toString(),
          userId,
          action: 'ADD',
          systemText: `${acceptedUser?.fullName ?? 'A collaborator'} accepted an invitation and joined as ${invitation.role}.`,
        });
      }
    }

    const [hydrated] = await hydrateInvitations([invitation]);
    return hydrated;
  },
};
