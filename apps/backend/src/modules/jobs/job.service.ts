import mongoose from 'mongoose';
import {
  CreatorSnippet,
  JobApplicationItem,
  JobApplicationStatus,
  JobPostingItem,
  JobStatus,
  PaginatedResponse,
} from '@vyonex/shared-types';
import { isSafeHttpUrl } from '@vyonex/validation';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { appendLocalMediaTokenIfNeeded } from '../../common/storage/mediaAccessToken';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  validateUploadedMediaFile,
} from '../../common/utils/fileValidation';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { getEnv } from '../../config/env';
import { AdminAuditLogModel } from '../admin/adminAuditLog.model';
import { blockService } from '../interactions/block.service';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { UserModel } from '../users/user.model';
import {
  JobApplicationDocument,
  JobApplicationModel,
  JobPostingDocument,
  JobPostingModel,
} from './job.model';

function validateOptionalUrl(url: string | undefined, label: string): void {
  if (!url) return;
  if (!isSafeHttpUrl(url)) {
    throw new BadRequestError(`Only http:// and https:// URLs are allowed for ${label}`, 'UNSAFE_URL_SCHEME');
  }
  assertSafeExternalUrl(url);
}

export async function hydrateJobPostings(
  docs: JobPostingDocument[],
  viewerUserId?: string,
): Promise<JobPostingItem[]> {
  if (docs.length === 0) return [];
  const posterIds = Array.from(new Set(docs.map((d) => d.posterId.toString())));
  const jobIds = docs.map((d) => d._id);

  const [users, profiles, myApps] = await Promise.all([
    UserModel.find({ _id: { $in: posterIds } }).lean(),
    ProfileModel.find({ userId: { $in: posterIds } }).lean(),
    viewerUserId
      ? JobApplicationModel.find({ jobId: { $in: jobIds }, applicantId: viewerUserId }).lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const appMap = new Map(myApps.map((a) => [a.jobId.toString(), a]));

  return docs.map((d) => {
    const pid = d.posterId.toString();
    const u = userMap.get(pid);
    const prof = profileMap.get(pid);
    const poster: CreatorSnippet = {
      id: pid,
      userId: pid,
      fullName: u?.fullName ?? 'FIC VYONEX Employer',
      username: prof?.username ?? pid.slice(-8),
      avatarUrl: u?.avatarUrl,
      businessName: u?.businessName ?? d.companyName,
      activeRole: u?.activeRole ?? 'COMPANY_OWNER',
      isVerified: Boolean(u?.isVerified),
    };
    const app = appMap.get(d._id.toString());
    return {
      id: d._id.toString(),
      posterId: pid,
      poster,
      companyName: d.companyName,
      title: d.title,
      description: d.description,
      workMode: d.workMode,
      employmentType: d.employmentType,
      experienceLevel: d.experienceLevel,
      category: d.category,
      requiredSkills: d.requiredSkills ?? [],
      salaryMin: d.salaryMin,
      salaryMax: d.salaryMax,
      salaryCurrency: d.salaryCurrency,
      salaryPeriod: d.salaryPeriod,
      location: d.location ?? { country: 'India' },
      status: d.status,
      applicantsCount: d.applicantsCount ?? 0,
      hasApplied: Boolean(app),
      myApplicationStatus: app?.status,
      moderationReason: d.moderationReason,
      expiresAt: d.expiresAt?.toISOString(),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

async function hydrateJobApplications(
  docs: JobApplicationDocument[],
  viewerUserId: string,
  viewerSessionFamily?: string,
): Promise<JobApplicationItem[]> {
  if (docs.length === 0) return [];
  const applicantIds = Array.from(new Set(docs.map((d) => d.applicantId.toString())));
  const jobIds = Array.from(new Set(docs.map((d) => d.jobId.toString())));

  const [users, profiles, jobs] = await Promise.all([
    UserModel.find({ _id: { $in: applicantIds } }).lean(),
    ProfileModel.find({ userId: { $in: applicantIds } }).lean(),
    JobPostingModel.find({ _id: { $in: jobIds } }).select('title companyName').lean(),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const jobMap = new Map(jobs.map((j) => [j._id.toString(), j]));
  const env = getEnv();

  return docs.map((d) => {
    const aid = d.applicantId.toString();
    const u = userMap.get(aid);
    const prof = profileMap.get(aid);
    const job = jobMap.get(d.jobId.toString());

    const applicant: CreatorSnippet | undefined = u
      ? {
          id: aid,
          userId: aid,
          fullName: u.fullName,
          username: prof?.username ?? aid.slice(-8),
          avatarUrl: u.avatarUrl,
          businessName: u.businessName,
          activeRole: u.activeRole,
          isVerified: u.isVerified,
        }
      : undefined;

    let resumeDownloadUrl: string | undefined;
    if (d.resumeStorageKey && (d.status !== 'WITHDRAWN' || aid === viewerUserId)) {
      const basePath = `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}${env.API_PREFIX}/media/${d.resumeStorageKey}`;
      resumeDownloadUrl =
        appendLocalMediaTokenIfNeeded(
          basePath,
          d.resumeStorageKey,
          { userId: viewerUserId, scope: 'USER', ...(viewerSessionFamily ? { sid: viewerSessionFamily } : {}) },
          900,
        ) ?? basePath;
    }

    return {
      id: d._id.toString(),
      jobId: d.jobId.toString(),
      jobTitle: job?.title,
      companyName: job?.companyName,
      applicantId: aid,
      applicant,
      coverNote: d.coverNote,
      portfolioUrl: d.portfolioUrl,
      expectedCompensation: d.expectedCompensation,
      resumeFileName: d.resumeFileName,
      resumeMimeType: d.resumeMimeType,
      resumeSizeBytes: d.resumeSizeBytes,
      resumeStorageKey: d.resumeStorageKey,
      resumeDownloadUrl,
      status: d.status,
      posterNotes: d.posterNotes,
      appliedAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

export const jobService = {
  async createJob(
    posterId: string,
    input: {
      companyName: string;
      title: string;
      description: string;
      workMode: 'ONSITE' | 'HYBRID' | 'REMOTE';
      employmentType: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'FREELANCE_RETAINER' | 'INTERNSHIP';
      experienceLevel: 'ENTRY' | 'MID' | 'SENIOR' | 'LEAD' | 'EXECUTIVE';
      category: string;
      requiredSkills: string[];
      salaryMin?: number;
      salaryMax?: number;
      salaryCurrency: string;
      salaryPeriod: 'MONTHLY' | 'ANNUAL' | 'PROJECT' | 'HOURLY';
      location?: { country?: string; state?: string; district?: string; city?: string };
      expiresInDays?: number;
    },
  ): Promise<JobPostingItem> {
    const user = await UserModel.findById(posterId);
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenError('Active account required to post jobs', 'USER_UNAVAILABLE');
    }

    const expiresAt = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 86400_000)
      : new Date(Date.now() + 45 * 86400_000);

    const doc = await JobPostingModel.create({
      posterId,
      companyName: input.companyName,
      title: input.title,
      description: input.description,
      workMode: input.workMode,
      employmentType: input.employmentType,
      experienceLevel: input.experienceLevel,
      category: input.category,
      requiredSkills: input.requiredSkills,
      salaryMin: input.salaryMin,
      salaryMax: input.salaryMax,
      salaryCurrency: input.salaryCurrency,
      salaryPeriod: input.salaryPeriod,
      location: {
        country: input.location?.country ?? user.location?.country ?? 'India',
        state: input.location?.state ?? user.location?.state,
        district: input.location?.district ?? user.location?.district,
        city: input.location?.city ?? user.location?.city,
      },
      status: 'OPEN',
      expiresAt,
    });

    const [hydrated] = await hydrateJobPostings([doc], posterId);
    return hydrated;
  },

  async listJobs(
    query: {
      q?: string;
      workMode?: string;
      employmentType?: string;
      experienceLevel?: string;
      category?: string;
      location?: string;
      skill?: string;
      page: number;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<PaginatedResponse<JobPostingItem>> {
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const filter: Record<string, unknown> = {
      status: 'OPEN',
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }],
      ...(blockedIds.length > 0 ? { posterId: { $nin: blockedIds } } : {}),
    };
    if (query.workMode) filter.workMode = query.workMode;
    if (query.employmentType) filter.employmentType = query.employmentType;
    if (query.experienceLevel) filter.experienceLevel = query.experienceLevel;
    if (query.category) filter.category = new RegExp(query.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (query.skill) filter.requiredSkills = new RegExp(query.skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (query.location) {
      const locRx = new RegExp(query.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { 'location.city': locRx },
            { 'location.district': locRx },
            { 'location.state': locRx },
          ],
        },
      ];
    }
    if (query.q) {
      const rx = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [{ title: rx }, { companyName: rx }, { description: rx }, { requiredSkills: rx }],
        },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      JobPostingModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      JobPostingModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateJobPostings(docs, viewerUserId),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getJobById(jobId: string, viewerUserId?: string): Promise<JobPostingItem> {
    if (!mongoose.isValidObjectId(jobId)) {
      throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    }
    const job = await JobPostingModel.findById(jobId);
    if (!job || job.status === 'REMOVED_BY_ADMIN') {
      throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    }
    if (viewerUserId && job.posterId.toString() !== viewerUserId) {
      const blocked = await blockService.isBlockedEitherWay(viewerUserId, job.posterId.toString());
      if (blocked) {
        throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
      }
    }
    const [hydrated] = await hydrateJobPostings([job], viewerUserId);
    return hydrated;
  },

  async updateJob(
    jobId: string,
    actorId: string,
    input: Partial<{
      title: string;
      description: string;
      workMode: JobPostingDocument['workMode'];
      employmentType: JobPostingDocument['employmentType'];
      experienceLevel: JobPostingDocument['experienceLevel'];
      category: string;
      requiredSkills: string[];
      salaryMin: number;
      salaryMax: number;
      salaryPeriod: JobPostingDocument['salaryPeriod'];
      status: 'OPEN' | 'PAUSED' | 'CLOSED';
    }>,
  ): Promise<JobPostingItem> {
    const job = await JobPostingModel.findById(jobId);
    if (!job || job.status === 'REMOVED_BY_ADMIN') {
      throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    }
    if (job.posterId.toString() !== actorId) {
      throw new ForbiddenError('Only the employer who posted this job can edit it', 'FORBIDDEN');
    }
    if (
      input.salaryMin !== undefined &&
      input.salaryMax !== undefined &&
      input.salaryMax < input.salaryMin
    ) {
      throw new BadRequestError('Maximum salary cannot be lower than minimum salary', 'INVALID_SALARY_RANGE');
    }

    Object.assign(job, input);
    await job.save();
    const [hydrated] = await hydrateJobPostings([job], actorId);
    return hydrated;
  },

  async listMyPostedJobs(userId: string, page = 1, limit = 20): Promise<PaginatedResponse<JobPostingItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      JobPostingModel.find({ posterId: userId, status: { $ne: 'REMOVED_BY_ADMIN' } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      JobPostingModel.countDocuments({ posterId: userId, status: { $ne: 'REMOVED_BY_ADMIN' } }),
    ]);
    return {
      items: await hydrateJobPostings(docs, userId),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listMyAppliedJobs(
    userId: string,
    page = 1,
    limit = 20,
    viewerSessionFamily?: string,
  ): Promise<PaginatedResponse<JobApplicationItem>> {
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      JobApplicationModel.find({ applicantId: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      JobApplicationModel.countDocuments({ applicantId: userId }),
    ]);
    return {
      items: await hydrateJobApplications(docs, userId, viewerSessionFamily),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async uploadResume(file?: Express.Multer.File): Promise<{
    resumeFileName: string;
    resumeMimeType: string;
    resumeSizeBytes: number;
    resumeStorageKey: string;
  }> {
    if (!file) {
      throw new BadRequestError('Resume file is required', 'NO_FILE_UPLOADED');
    }
    validateUploadedMediaFile(file, {
      allowedExtensions: ALLOWED_DOCUMENT_EXTENSIONS,
      allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
      maxSizeBytes: 5 * 1024 * 1024,
      expectedKind: 'document',
    });

    const storage = getStorageAdapter();
    const stored = await storage.saveFile({
      folder: 'job-resumes',
      originalName: file.originalname || `resume-${Date.now()}.pdf`,
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    return {
      resumeFileName: file.originalname.slice(0, 180) || 'resume.pdf',
      resumeMimeType: stored.mimeType,
      resumeSizeBytes: stored.sizeBytes,
      resumeStorageKey: stored.key,
    };
  },

  async applyForJob(
    jobId: string,
    applicantId: string,
    input: {
      coverNote?: string;
      portfolioUrl?: string;
      expectedCompensation?: string;
      resumeFileName?: string;
      resumeMimeType?: string;
      resumeSizeBytes?: number;
      resumeStorageKey?: string;
    },
    viewerSessionFamily?: string,
  ): Promise<JobApplicationItem> {
    if (!mongoose.isValidObjectId(jobId)) {
      throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    }

    const [job, applicant] = await Promise.all([
      JobPostingModel.findById(jobId),
      UserModel.findById(applicantId),
    ]);
    if (!job || job.status === 'REMOVED_BY_ADMIN') {
      throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    }
    if (!applicant || applicant.status !== 'ACTIVE') {
      throw new ForbiddenError('Active user account required to apply', 'USER_UNAVAILABLE');
    }
    if (job.posterId.toString() === applicantId) {
      throw new BadRequestError('You cannot apply to your own job posting', 'CANNOT_APPLY_OWN_JOB');
    }
    if (job.status !== 'OPEN' || (job.expiresAt && job.expiresAt.getTime() <= Date.now())) {
      throw new BadRequestError('This job is no longer accepting applications', 'JOB_CLOSED');
    }

    await blockService.assertNotBlocked(
      applicantId,
      job.posterId.toString(),
      'Cannot apply due to a block between accounts',
    );

    validateOptionalUrl(input.portfolioUrl, 'portfolioUrl');

    if (input.resumeStorageKey) {
      if (!input.resumeStorageKey.startsWith('job-resumes/') || input.resumeStorageKey.includes('..')) {
        throw new BadRequestError('Invalid resume storage reference', 'INVALID_RESUME_KEY');
      }
      const stolenKey = await JobApplicationModel.exists({
        resumeStorageKey: input.resumeStorageKey,
        applicantId: { $ne: applicantId },
      });
      if (stolenKey) {
        throw new ForbiddenError('Unauthorized resume reference', 'FORBIDDEN_RESUME_KEY');
      }
    }

    let appDoc: JobApplicationDocument;
    try {
      appDoc = await JobApplicationModel.create({
        jobId: job._id,
        applicantId,
        coverNote: input.coverNote,
        portfolioUrl: input.portfolioUrl,
        expectedCompensation: input.expectedCompensation,
        resumeFileName: input.resumeFileName,
        resumeMimeType: input.resumeMimeType,
        resumeSizeBytes: input.resumeSizeBytes,
        resumeStorageKey: input.resumeStorageKey,
        status: 'APPLIED',
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        throw new ConflictError('You have already applied for this job', 'ALREADY_APPLIED');
      }
      throw err;
    }

    await JobPostingModel.updateOne({ _id: job._id }, { $inc: { applicantsCount: 1 } });

    await notificationService.notify({
      recipientId: job.posterId.toString(),
      actorId: applicantId,
      actorName: applicant.fullName,
      actorAvatarUrl: applicant.avatarUrl,
      type: 'JOB_APPLICATION_RECEIVED',
      title: 'New Job Application',
      message: `${applicant.fullName} applied for "${job.title}"`,
      entityType: 'JOB',
      entityId: job._id.toString(),
    });

    const [hydrated] = await hydrateJobApplications([appDoc], applicantId, viewerSessionFamily);
    return hydrated;
  },

  async listApplicationsForJob(
    jobId: string,
    posterId: string,
    page = 1,
    limit = 20,
    viewerSessionFamily?: string,
  ): Promise<PaginatedResponse<JobApplicationItem>> {
    const job = await JobPostingModel.findById(jobId);
    if (!job) throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');
    if (job.posterId.toString() !== posterId) {
      throw new ForbiddenError('Only the job owner can review applicants', 'FORBIDDEN');
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      JobApplicationModel.find({ jobId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
      JobApplicationModel.countDocuments({ jobId }),
    ]);

    return {
      items: await hydrateJobApplications(docs, posterId, viewerSessionFamily),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async updateApplicationStatus(
    applicationId: string,
    actorId: string,
    status: JobApplicationStatus,
    posterNotes?: string,
    viewerSessionFamily?: string,
  ): Promise<JobApplicationItem> {
    if (!mongoose.isValidObjectId(applicationId)) {
      throw new NotFoundError('Job application not found', 'APPLICATION_NOT_FOUND');
    }
    const appDoc = await JobApplicationModel.findById(applicationId);
    if (!appDoc) throw new NotFoundError('Job application not found', 'APPLICATION_NOT_FOUND');
    const job = await JobPostingModel.findById(appDoc.jobId);
    if (!job) throw new NotFoundError('Associated job posting not found', 'JOB_NOT_FOUND');

    const isApplicant = appDoc.applicantId.toString() === actorId;
    const isPoster = job.posterId.toString() === actorId;

    if (status === 'WITHDRAWN') {
      if (!isApplicant) {
        throw new ForbiddenError('Only the applicant can withdraw an application', 'FORBIDDEN');
      }
    } else {
      if (!isPoster) {
        throw new ForbiddenError('Only the employer can update application review status', 'FORBIDDEN');
      }
    }

    appDoc.status = status;
    if (isPoster && posterNotes !== undefined) appDoc.posterNotes = posterNotes;
    await appDoc.save();

    if (isPoster) {
      await notificationService.notify({
        recipientId: appDoc.applicantId.toString(),
        actorId,
        type: 'JOB_APPLICATION_STATUS',
        title: 'Job Application Update',
        message: `Your application for "${job.title}" is now ${status}`,
        entityType: 'JOB',
        entityId: job._id.toString(),
      });
    }

    const [hydrated] = await hydrateJobApplications([appDoc], actorId, viewerSessionFamily);
    return hydrated;
  },

  async adminListJobs(
    status?: JobStatus,
    page = 1,
    limit = 25,
    q?: string,
  ): Promise<PaginatedResponse<JobPostingItem>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    if (q?.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { title: rx },
        { companyName: rx },
        { description: rx },
        { category: rx },
        { requiredSkills: rx },
      ];
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      JobPostingModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      JobPostingModel.countDocuments(filter),
    ]);
    return {
      items: await hydrateJobPostings(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async adminModerateJob(
    jobId: string,
    input: { action: 'REMOVE' | 'RESTORE'; reason: string },
    actor: { userId: string; email: string; ipAddress?: string },
  ): Promise<JobPostingItem> {
    const job = await JobPostingModel.findById(jobId);
    if (!job) throw new NotFoundError('Job posting not found', 'JOB_NOT_FOUND');

    const prevStatus = job.status;
    job.status = input.action === 'REMOVE' ? 'REMOVED_BY_ADMIN' : 'OPEN';
    job.moderationReason = input.reason;
    job.moderatedBy = new mongoose.Types.ObjectId(actor.userId);
    job.moderatedAt = new Date();
    await job.save();

    await AdminAuditLogModel.create({
      actorId: actor.userId,
      actorEmail: actor.email,
      action: input.action === 'REMOVE' ? 'ADMIN_JOB_REMOVED' : 'ADMIN_JOB_RESTORED',
      targetType: 'JOB',
      targetId: job._id.toString(),
      metadata: { previousStatus: prevStatus, newStatus: job.status, reason: input.reason },
      ...(actor.ipAddress ? { ipAddress: actor.ipAddress } : {}),
    });

    await notificationService.notify({
      recipientId: job.posterId.toString(),
      type: 'JOB_ADMIN_ACTION',
      title: input.action === 'REMOVE' ? 'Job Posting Removed' : 'Job Posting Restored',
      message:
        input.action === 'REMOVE'
          ? `Your job listing "${job.title}" was removed by moderation: ${input.reason}`
          : `Your job listing "${job.title}" was restored.`,
      entityType: 'JOB',
      entityId: job._id.toString(),
    });

    const [hydrated] = await hydrateJobPostings([job]);
    return hydrated;
  },
};
