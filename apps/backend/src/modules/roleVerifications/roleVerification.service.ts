import crypto from 'crypto';
import path from 'path';
import mongoose from 'mongoose';
import {
  ACCOUNT_ROLES,
  AccountRole,
  PaginatedResponse,
  PERMISSIONS,
  PublicRoleVerificationSummary,
  ROLE_VERIFICATION_POLICIES,
  RoleVerificationEvidenceRef,
  RoleVerificationPolicy,
  RoleVerificationRecordItem,
  RoleVerificationReviewAction,
  RoleVerificationStatus,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { isUserAssignableRole } from '@vyonex/shared-utils';
import { isSafeHttpUrl, SubmitRoleVerificationInput } from '@vyonex/validation';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { signLocalMediaToken } from '../../common/storage/mediaAccessToken';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import {
  ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS,
  ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES,
  verifySafeMediaMagicBytes,
} from '../../common/utils/fileValidation';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { getEnv } from '../../config/env';
import { adminService, AuditActor } from '../admin/admin.service';
import { rewardScratchCardService } from '../rewards/services/rewardScratchCard.service';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { BrandProfileModel, CreatorProfileModel } from '../sponsorships/models/profiles.model';
import { UserModel } from '../users/user.model';
import { RoleVerificationDocument, RoleVerificationModel } from './roleVerification.model';

function toRoleVerificationDTO(
  doc: RoleVerificationDocument,
  userMeta?: { fullName?: string; email?: string; roles?: AccountRole[] },
): RoleVerificationRecordItem {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    ...(userMeta?.fullName ? { userFullName: userMeta.fullName } : {}),
    ...(userMeta?.email ? { userEmail: userMeta.email } : {}),
    ...(userMeta?.roles ? { userRoles: userMeta.roles } : {}),
    accountRole: doc.accountRole,
    verificationStatus: doc.verificationStatus,
    evidenceType: doc.evidenceType,
    summary: doc.summary,
    organizationOrHandle: doc.organizationOrHandle,
    evidenceReferences: (doc.evidenceReferences ?? []).map((ref) => ({
      id: ref.id,
      fileName: ref.fileName,
      mimeType: ref.mimeType,
      sizeBytes: ref.sizeBytes,
      storageKey: ref.storageKey,
      externalUrl: ref.externalUrl,
      note: ref.note,
      uploadedAt: ref.uploadedAt.toISOString(),
    })),
    verificationVersion: doc.verificationVersion,
    submittedAt: doc.submittedAt?.toISOString(),
    reviewedAt: doc.reviewedAt?.toISOString(),
    reviewedBy: doc.reviewedBy?.toString(),
    reviewerEmail: doc.reviewerEmail,
    rejectionReason: doc.rejectionReason,
    expiryDate: doc.expiryDate?.toISOString(),
    history: (doc.history ?? []).map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorId: h.actorId.toString(),
      actorEmail: h.actorEmail,
      note: h.note,
      changedAt: h.changedAt.toISOString(),
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function getEffectiveStatus(doc: RoleVerificationDocument, now = new Date()): RoleVerificationStatus {
  if (
    doc.verificationStatus === 'VERIFIED' &&
    doc.expiryDate &&
    doc.expiryDate.getTime() <= now.getTime()
  ) {
    return 'EXPIRED';
  }
  return doc.verificationStatus;
}

async function syncDocExpiryIfNeeded(doc: RoleVerificationDocument, now = new Date()): Promise<void> {
  if (
    doc.verificationStatus === 'VERIFIED' &&
    doc.expiryDate &&
    doc.expiryDate.getTime() <= now.getTime()
  ) {
    doc.verificationStatus = 'EXPIRED';
    doc.history.push({
      fromStatus: 'VERIFIED',
      toStatus: 'EXPIRED',
      actorId: doc.userId,
      note: 'Verification validity period expired and requires renewal.',
      changedAt: now,
    });
    await doc.save();
  }
}

export function assertRoleSpecificEvidenceRequirements(
  role: AccountRole,
  input: SubmitRoleVerificationInput,
  normalizedRefs: RoleVerificationEvidenceRef[],
): void {
  const hasFile = normalizedRefs.some((r) => Boolean(r.storageKey));
  const hasUrl = normalizedRefs.some((r) => Boolean(r.externalUrl));
  const hasOrgOrHandle = Boolean(
    input.organizationOrHandle && input.organizationOrHandle.trim().length >= 2,
  );

  if (role === ACCOUNT_ROLES.INFLUENCER) {
    if (!hasOrgOrHandle) {
      throw new BadRequestError(
        'Influencer verification requires your primary public channel handle or creator name.',
        'ROLE_HANDLE_REQUIRED',
      );
    }
    if (!hasUrl) {
      throw new BadRequestError(
        'Influencer verification requires at least one valid public creator channel URL.',
        'PUBLIC_CHANNEL_URL_REQUIRED',
      );
    }
    return;
  }

  if (role === ACCOUNT_ROLES.CONTENT_CREATOR) {
    if (!hasOrgOrHandle || (!hasFile && !hasUrl)) {
      throw new BadRequestError(
        'Content Creator verification requires your channel/portfolio name plus a public channel URL or analytics/portfolio attachment.',
        'CREATOR_EVIDENCE_REQUIRED',
      );
    }
    return;
  }

  if (role === ACCOUNT_ROLES.FREELANCER) {
    if (!hasFile && !hasUrl) {
      throw new BadRequestError(
        'Freelancer verification requires at least one portfolio URL (GitHub/LinkedIn/Behance) or uploaded credential/work sample.',
        'PORTFOLIO_OR_CREDENTIAL_REQUIRED',
      );
    }
    return;
  }

  // Organizational / commercial roles (COMPANY_OWNER, BRAND_ADVERTISER, SPONSOR, PROJECT_OWNER, SPONSORSHIP_MANAGER, MARKETING_PARTNER, CAMPAIGN_MANAGER)
  if (!hasOrgOrHandle) {
    throw new BadRequestError(
      `${ROLE_VERIFICATION_POLICIES[role]?.title ?? role} requires a registered company, brand, agency, or organization name.`,
      'ROLE_ORGANIZATION_REQUIRED',
    );
  }
  if (!hasFile && !hasUrl) {
    throw new BadRequestError(
      `${ROLE_VERIFICATION_POLICIES[role]?.title ?? role} requires at least one uploaded business/authorization document or official website URL.`,
      'ROLE_EVIDENCE_ARTIFACT_REQUIRED',
    );
  }
}

export const roleVerificationService = {
  listPolicies(): RoleVerificationPolicy[] {
    return USER_ASSIGNABLE_ROLES.map((role) => ROLE_VERIFICATION_POLICIES[role]).filter(Boolean);
  },

  async uploadEvidenceFile(
    userId: string,
    file: Express.Multer.File,
  ): Promise<RoleVerificationEvidenceRef> {
    if (!file || !file.buffer) {
      throw new BadRequestError('Evidence file is required', 'NO_FILE_UPLOADED');
    }

    const maxBytes = (Number(process.env.MAX_IMAGE_SIZE_MB ?? 10) || 10) * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      throw new BadRequestError(
        `Evidence file size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB`,
        'INVALID_FILE_SIZE',
      );
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    if (
      !ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS.has(ext) ||
      !ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES.has(mime)
    ) {
      throw new BadRequestError(
        'Unsupported evidence file format. Upload JPG, PNG, WEBP, PDF, TXT, DOC, or DOCX.',
        'UNSUPPORTED_EVIDENCE_FORMAT',
      );
    }

    const kind = mime.startsWith('image/') ? 'image' : 'document';
    verifySafeMediaMagicBytes(file.buffer, kind);

    const storage = getStorageAdapter();
    const saved = await storage.saveFile({
      folder: 'role-verifications',
      originalName: `${userId}-${file.originalname}`,
      mimeType: mime,
      buffer: file.buffer,
    });

    return {
      id: crypto.randomUUID(),
      fileName: file.originalname,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
      storageKey: saved.key,
      uploadedAt: new Date().toISOString(),
    };
  },

  async getMyVerifications(userId: string): Promise<{
    identityVerificationStatus: string;
    records: RoleVerificationRecordItem[];
  }> {
    const [user, docs] = await Promise.all([
      UserModel.findById(userId).select('identityVerificationStatus isVerified').lean(),
      RoleVerificationModel.find({ userId }).sort({ updatedAt: -1 }),
    ]);

    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const now = new Date();
    for (const doc of docs) {
      await syncDocExpiryIfNeeded(doc, now);
    }

    return {
      identityVerificationStatus:
        user.identityVerificationStatus ?? (user.isVerified ? 'VERIFIED' : 'UNVERIFIED'),
      records: docs.map((d) => toRoleVerificationDTO(d)),
    };
  },

  async getPublicSummariesForUsers(
    userIds: string[],
  ): Promise<Map<string, PublicRoleVerificationSummary[]>> {
    const result = new Map<string, PublicRoleVerificationSummary[]>();
    if (userIds.length === 0) return result;

    const now = new Date();
    const docs = await RoleVerificationModel.find({
      userId: { $in: userIds },
    })
      .select('userId accountRole verificationStatus reviewedAt expiryDate')
      .lean();

    for (const doc of docs) {
      const uid = doc.userId.toString();
      const status =
        doc.verificationStatus === 'VERIFIED' &&
        doc.expiryDate &&
        new Date(doc.expiryDate).getTime() <= now.getTime()
          ? 'EXPIRED'
          : doc.verificationStatus;

      const list = result.get(uid) ?? [];
      list.push({
        accountRole: doc.accountRole,
        verificationStatus: status,
        verifiedAt: status === 'VERIFIED' && doc.reviewedAt ? new Date(doc.reviewedAt).toISOString() : undefined,
        expiryDate: doc.expiryDate ? new Date(doc.expiryDate).toISOString() : undefined,
      });
      result.set(uid, list);
    }
    return result;
  },

  async submitOrSave(
    userId: string,
    input: SubmitRoleVerificationInput,
    meta?: { ipAddress?: string; email?: string },
  ): Promise<RoleVerificationRecordItem> {
    const requestedRole = input.accountRole as AccountRole;
    if (
      requestedRole === ACCOUNT_ROLES.SUPER_ADMIN ||
      !isUserAssignableRole(requestedRole)
    ) {
      throw new ForbiddenError(
        `Role ${requestedRole} cannot be verified through user role verification`,
        'FORBIDDEN_ROLE_ASSIGNMENT',
      );
    }

    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User account not found', 'USER_NOT_FOUND');

    if (!user.roles.includes(input.accountRole)) {
      throw new BadRequestError(
        `Select ${input.accountRole} on your account before submitting role verification`,
        'ROLE_NOT_ASSIGNED',
      );
    }

    const policy = ROLE_VERIFICATION_POLICIES[input.accountRole];
    if (!policy) {
      throw new BadRequestError('Unsupported professional role policy', 'UNSUPPORTED_ROLE');
    }

    if (!policy.acceptedEvidenceTypes.includes(input.evidenceType)) {
      throw new BadRequestError(
        `Evidence type ${input.evidenceType} is not accepted for ${policy.title}`,
        'UNSUPPORTED_EVIDENCE_TYPE',
      );
    }

    const normalizedRefs: RoleVerificationEvidenceRef[] = [];
    const now = new Date();
    for (const ref of input.evidenceReferences) {
      if (ref.externalUrl) {
        if (!isSafeHttpUrl(ref.externalUrl)) {
          throw new BadRequestError(
            'Only http:// and https:// URLs are allowed in verification evidence',
            'UNSAFE_URL_SCHEME',
          );
        }
        assertSafeExternalUrl(ref.externalUrl);
      }
      if (ref.storageKey && !ref.storageKey.startsWith('role-verifications/')) {
        throw new BadRequestError(
          'Invalid private storage key for role verification evidence',
          'INVALID_STORAGE_KEY',
        );
      }
      normalizedRefs.push({
        id: ref.id || crypto.randomUUID(),
        fileName: ref.fileName,
        mimeType: ref.mimeType,
        sizeBytes: ref.sizeBytes,
        storageKey: ref.storageKey,
        externalUrl: ref.externalUrl,
        note: ref.note,
        uploadedAt: now.toISOString(),
      });
    }

    if (input.submitForReview) {
      assertRoleSpecificEvidenceRequirements(requestedRole, input, normalizedRefs);
    }

    let existing = await RoleVerificationModel.findOne({
      userId: user._id,
      accountRole: input.accountRole,
    });

    if (existing) {
      await syncDocExpiryIfNeeded(existing, now);
      const effectiveStatus = getEffectiveStatus(existing, now);

      if (effectiveStatus === 'SUBMITTED' || effectiveStatus === 'UNDER_REVIEW') {
        throw new ConflictError(
          'An active verification submission is already pending review for this role',
          'DUPLICATE_ACTIVE_SUBMISSION',
        );
      }

      if (effectiveStatus === 'VERIFIED') {
        throw new ConflictError(
          'This professional role is already verified until expiry',
          'ALREADY_VERIFIED',
        );
      }

      const prevStatus = existing.verificationStatus;
      const isNewCycle = prevStatus === 'REJECTED' || prevStatus === 'EXPIRED';
      const targetStatus: RoleVerificationStatus = input.submitForReview ? 'SUBMITTED' : 'DRAFT';

      existing.evidenceType = input.evidenceType;
      existing.summary = input.summary;
      existing.organizationOrHandle = input.organizationOrHandle;
      existing.evidenceReferences = normalizedRefs.map((r) => ({
        ...r,
        uploadedAt: now,
      }));
      existing.verificationStatus = targetStatus;
      if (isNewCycle) {
        existing.verificationVersion += 1;
        existing.rejectionReason = undefined;
      }
      if (input.submitForReview) {
        existing.submittedAt = now;
      }
      existing.auditMetadata = {
        ...existing.auditMetadata,
        lastSubmissionIp: meta?.ipAddress,
      };
      existing.history.push({
        fromStatus: prevStatus,
        toStatus: targetStatus,
        actorId: user._id,
        actorEmail: user.email,
        note:
          prevStatus === 'REJECTED'
            ? 'Corrected and resubmitted verification application'
            : prevStatus === 'EXPIRED'
              ? 'Submitted renewal application after verification expiry'
              : input.submitForReview
                ? 'Submitted for verification review'
                : 'Updated verification draft',
        changedAt: now,
      });

      await existing.save();
    } else {
      const targetStatus: RoleVerificationStatus = input.submitForReview ? 'SUBMITTED' : 'DRAFT';
      try {
        existing = await RoleVerificationModel.create({
          userId: user._id,
          accountRole: input.accountRole,
          verificationStatus: targetStatus,
          evidenceType: input.evidenceType,
          summary: input.summary,
          organizationOrHandle: input.organizationOrHandle,
          evidenceReferences: normalizedRefs.map((r) => ({
            ...r,
            uploadedAt: now,
          })),
          verificationVersion: 1,
          submittedAt: input.submitForReview ? now : undefined,
          history: [
            {
              toStatus: targetStatus,
              actorId: user._id,
              actorEmail: user.email,
              note: input.submitForReview
                ? 'Initial role verification submitted'
                : 'Saved initial role verification draft',
              changedAt: now,
            },
          ],
          auditMetadata: {
            lastSubmissionIp: meta?.ipAddress,
          },
        });
      } catch (err: unknown) {
        if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
          throw new ConflictError(
            'A verification record already exists for this role; refresh and update instead',
            'DUPLICATE_ACTIVE_SUBMISSION',
          );
        }
        throw err;
      }
    }

    if (
      input.submitForReview &&
      (!user.identityVerificationStatus || user.identityVerificationStatus === 'UNVERIFIED')
    ) {
      user.identityVerificationStatus = 'PENDING';
      await user.save();
    }

    if (input.submitForReview && existing.verificationStatus === 'SUBMITTED') {
      const roleTitle = ROLE_VERIFICATION_POLICIES[input.accountRole]?.title ?? input.accountRole;
      await notificationService
        .notifySuperAdmins({
          actorId: user._id.toString(),
          actorName: user.fullName,
          type: 'ADMIN_MODERATION',
          title: 'New Role Verification Request',
          message: `${user.fullName} submitted ${roleTitle} credentials for admin verification.`,
          entityType: 'ROLE_VERIFICATION',
          entityId: existing._id.toString(),
          idempotencyKey: `admin-role-verify:${existing._id.toString()}:v${existing.verificationVersion}`,
        })
        .catch(() => {});
    }

    return toRoleVerificationDTO(existing, {
      fullName: user.fullName,
      email: user.email,
      roles: user.roles,
    });
  },

  async generateSignedEvidenceLinks(
    verificationId: string,
    requester: {
      userId: string;
      scope: 'USER' | 'ADMIN';
      permissions: string[];
      email: string;
      ipAddress?: string;
      sid?: string;
    },
  ): Promise<Array<{ id: string; fileName?: string; downloadUrl: string; expiresAt?: string }>> {
    const doc = await RoleVerificationModel.findById(verificationId);
    if (!doc) {
      throw new NotFoundError('Role verification record not found', 'VERIFICATION_NOT_FOUND');
    }

    const isOwner = doc.userId.toString() === requester.userId;
    const isAuthorizedAdmin =
      requester.scope === 'ADMIN' &&
      (requester.permissions.includes(PERMISSIONS.ADMIN_USER_VERIFY) ||
        requester.permissions.includes(PERMISSIONS.ADMIN_USER_READ));

    if (!isOwner && !isAuthorizedAdmin) {
      throw new ForbiddenError(
        'Access denied: verification evidence belongs exclusively to the applicant and authorized reviewers',
        'EVIDENCE_FORBIDDEN',
      );
    }

    if (isAuthorizedAdmin && !isOwner) {
      await adminService.recordAuditLog({
        actor: {
          userId: requester.userId,
          email: requester.email,
          ipAddress: requester.ipAddress,
        },
        action: 'ADMIN_ROLE_VERIFICATION_EVIDENCE_ACCESSED',
        targetType: 'ROLE_VERIFICATION',
        targetId: doc._id.toString(),
        metadata: { applicantUserId: doc.userId.toString(), accountRole: doc.accountRole },
      });
    }

    const env = getEnv();
    const storage = getStorageAdapter();
    const links: Array<{ id: string; fileName?: string; downloadUrl: string; expiresAt?: string }> = [];

    for (const ref of doc.evidenceReferences) {
      if (ref.storageKey) {
        if (storage.provider === 'local') {
          const ttlSeconds = 300;
          const token = signLocalMediaToken({
            key: ref.storageKey,
            uid: requester.userId,
            scope: requester.scope,
            ...(requester.sid ? { sid: requester.sid } : {}),
            expiresInSeconds: ttlSeconds,
          });
          const base = `${env.PUBLIC_BASE_URL.replace(/\/+$/, '')}${env.API_PREFIX}/media/${ref.storageKey}`;
          links.push({
            id: ref.id,
            fileName: ref.fileName,
            downloadUrl: `${base}?token=${encodeURIComponent(token)}`,
            expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
          });
        } else {
          const signedUrl = await storage.getReadUrl(ref.storageKey, 300);
          links.push({
            id: ref.id,
            fileName: ref.fileName,
            downloadUrl: signedUrl,
            expiresAt: new Date(Date.now() + 300 * 1000).toISOString(),
          });
        }
      } else if (ref.externalUrl) {
        links.push({
          id: ref.id,
          fileName: ref.fileName ?? ref.externalUrl,
          downloadUrl: ref.externalUrl,
        });
      }
    }

    return links;
  },

  async adminListVerifications(query: {
    page: number;
    limit: number;
    accountRole?: AccountRole;
    status?: RoleVerificationStatus;
    search?: string;
  }): Promise<PaginatedResponse<RoleVerificationRecordItem>> {
    const filter: Record<string, unknown> = {};
    if (query.accountRole) filter.accountRole = query.accountRole;
    if (query.status) filter.verificationStatus = query.status;

    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const matchedUsers = await UserModel.find({
        $or: [{ fullName: rx }, { email: rx }, { businessName: rx }],
      })
        .select('_id')
        .lean();
      filter.$or = [
        { userId: { $in: matchedUsers.map((u) => u._id) } },
        { organizationOrHandle: rx },
        { summary: rx },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      RoleVerificationModel.find(filter)
        .sort({ submittedAt: -1, updatedAt: -1 })
        .skip(skip)
        .limit(query.limit),
      RoleVerificationModel.countDocuments(filter),
    ]);

    const now = new Date();
    for (const d of docs) {
      await syncDocExpiryIfNeeded(d, now);
    }

    const userIds = Array.from(new Set(docs.map((d) => d.userId.toString())));
    const users = await UserModel.find({ _id: { $in: userIds } })
      .select('fullName email roles')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return {
      items: docs.map((d) => {
        const u = userMap.get(d.userId.toString());
        return toRoleVerificationDTO(d, u);
      }),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async adminGetVerificationById(verificationId: string): Promise<RoleVerificationRecordItem> {
    const doc = await RoleVerificationModel.findById(verificationId);
    if (!doc) {
      throw new NotFoundError('Role verification record not found', 'VERIFICATION_NOT_FOUND');
    }
    await syncDocExpiryIfNeeded(doc);
    const u = await UserModel.findById(doc.userId).select('fullName email roles').lean();
    return toRoleVerificationDTO(doc, u ?? undefined);
  },

  async adminReviewVerification(
    actor: AuditActor,
    verificationId: string,
    input: { action: RoleVerificationReviewAction; reason?: string },
  ): Promise<RoleVerificationRecordItem> {
    const doc = await RoleVerificationModel.findById(verificationId);
    if (!doc) {
      throw new NotFoundError('Role verification record not found', 'VERIFICATION_NOT_FOUND');
    }

    // Strict governance control: Administrators may never review their own verification submission
    if (doc.userId.toString().toLowerCase() === actor.userId.toLowerCase()) {
      throw new ForbiddenError(
        'Administrators cannot review their own role verification submission',
        'SELF_REVIEW_BLOCKED',
      );
    }

    const now = new Date();
    await syncDocExpiryIfNeeded(doc, now);
    const prevStatus = doc.verificationStatus;

    if (prevStatus === 'DRAFT') {
      throw new BadRequestError(
        'Draft verifications cannot be reviewed until the applicant submits them',
        'DRAFT_NOT_SUBMITTED',
      );
    }

    const policy = ROLE_VERIFICATION_POLICIES[doc.accountRole];
    const validityDays = policy?.validityDays ?? 365;

    let nextStatus: RoleVerificationStatus = prevStatus;
    if (input.action === 'MARK_UNDER_REVIEW') {
      if (prevStatus !== 'SUBMITTED') {
        throw new BadRequestError(
          `Only SUBMITTED applications can move to UNDER_REVIEW (current: ${prevStatus})`,
          'INVALID_STATUS_TRANSITION',
        );
      }
      nextStatus = 'UNDER_REVIEW';
    } else if (input.action === 'APPROVE') {
      if (prevStatus !== 'SUBMITTED' && prevStatus !== 'UNDER_REVIEW') {
        throw new BadRequestError(
          `Cannot approve application in status ${prevStatus}`,
          'INVALID_STATUS_TRANSITION',
        );
      }
      nextStatus = 'VERIFIED';
      doc.expiryDate = new Date(now.getTime() + validityDays * 86400_000);
      doc.rejectionReason = undefined;
    } else if (input.action === 'REJECT' || input.action === 'REQUEST_RESUBMISSION') {
      if (!input.reason || input.reason.trim().length < 5) {
        throw new BadRequestError(
          'A clear rejection/resubmission reason is required',
          'REASON_REQUIRED',
        );
      }
      nextStatus = 'REJECTED';
      doc.rejectionReason = input.reason.trim();
      doc.expiryDate = undefined;
    }

    doc.verificationStatus = nextStatus;
    doc.reviewedAt = now;
    doc.reviewedBy = new mongoose.Types.ObjectId(actor.userId);
    doc.reviewerEmail = actor.email;
    doc.auditMetadata = {
      ...doc.auditMetadata,
      lastReviewIp: actor.ipAddress,
    };
    doc.history.push({
      fromStatus: prevStatus,
      toStatus: nextStatus,
      actorId: new mongoose.Types.ObjectId(actor.userId),
      actorEmail: actor.email,
      note:
        input.reason?.trim() ||
        (input.action === 'APPROVE'
          ? `Approved ${doc.accountRole} verification`
          : 'Moved application to UNDER_REVIEW'),
      changedAt: now,
    });

    await doc.save();

    // Update role-specific directory flags ONLY for the matching role without cross-verifying other roles
    if (nextStatus === 'VERIFIED') {
      if (doc.accountRole === ACCOUNT_ROLES.COMPANY_OWNER) {
        await ProfileModel.updateOne(
          { userId: doc.userId },
          {
            $set: {
              businessVerificationStatus: 'VERIFIED',
              businessVerificationNotes: 'Verified via Company Owner role verification',
              verifiedAt: now,
            },
          },
        );
      } else if (doc.accountRole === ACCOUNT_ROLES.INFLUENCER) {
        await CreatorProfileModel.updateOne(
          { userId: doc.userId },
          { $set: { isVerified: true, verificationRequested: false } },
        );
      } else if (doc.accountRole === ACCOUNT_ROLES.BRAND_ADVERTISER) {
        await BrandProfileModel.updateOne(
          { userId: doc.userId },
          {
            $set: {
              isVerified: true,
              verificationRequested: false,
              verifiedAt: now,
              verifiedByAdminId: new mongoose.Types.ObjectId(actor.userId),
            },
          },
        );
      }

      await rewardScratchCardService
        .triggerAutomatedCardsForEvent({
          userId: doc.userId.toString(),
          triggerType: 'ROLE_VERIFIED',
          uniqueEventKey: doc.accountRole,
          reason: `${policy?.title ?? doc.accountRole} role verified`,
        })
        .catch(() => {});
    }

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_ROLE_VERIFICATION_REVIEWED',
      targetType: 'ROLE_VERIFICATION',
      targetId: doc._id.toString(),
      metadata: {
        applicantUserId: doc.userId.toString(),
        accountRole: doc.accountRole,
        action: input.action,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        reason: input.reason,
      },
    });

    await notificationService
      .notify({
        recipientId: doc.userId.toString(),
        actorId: actor.userId,
        actorName: 'FIC VYONEX Verification',
        type: 'ADMIN_MODERATION',
        title:
          nextStatus === 'VERIFIED'
            ? `${policy?.title ?? doc.accountRole} Approved`
            : nextStatus === 'UNDER_REVIEW'
              ? `${policy?.title ?? doc.accountRole} Under Review`
              : `${policy?.title ?? doc.accountRole} Update`,
        message:
          nextStatus === 'VERIFIED'
            ? `Your ${policy?.title ?? doc.accountRole} is now verified.`
            : nextStatus === 'UNDER_REVIEW'
              ? `Your verification submission for ${doc.accountRole} is now under review.`
              : `Verification update: ${doc.rejectionReason || 'Please review feedback and resubmit.'}`,
        entityType: 'ROLE_VERIFICATION',
        entityId: doc._id.toString(),
      })
      .catch(() => {});

    const applicant = await UserModel.findById(doc.userId).select('fullName email roles').lean();
    return toRoleVerificationDTO(doc, applicant ?? undefined);
  },
};
