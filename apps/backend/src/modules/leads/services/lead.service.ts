import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  BusinessLeadItem,
  BusinessTeamMemberItem,
  ConversationItem,
  CreateEnquiryPayload,
  CustomerEnquiryItem,
  LEAD_SOURCE_LABELS,
  LeadActivityItem,
  LeadAssignmentItem,
  LeadDetailResponse,
  LeadEnquirySettingsItem,
  LeadFollowUpType,
  LeadPriority,
  LeadReportItem,
  LeadSource,
  LeadStatus,
  LeadStatusHistoryItem,
  PaginatedResponse,
} from '@vyonex/shared-types';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../../common/errors/AppError';
import { logger } from '../../../config/logger';
import { messagingService } from '../../messaging/messaging.service';
import { ConversationModel } from '../../messaging/models/conversation.model';
import { ConversationMemberModel } from '../../messaging/models/conversationMember.model';
import { notificationService } from '../../notifications/notification.service';
import { blockService } from '../../interactions/block.service';
import { ProfileModel } from '../../profiles/profile.model';
import { ProjectModel } from '../../projects/models/project.model';
import { entitlementService } from '../../subscriptions/entitlement.service';
import { UserModel } from '../../users/user.model';
import { VideoModel } from '../../videos/video.model';
import {
  BusinessLeadDocument,
  BusinessLeadModel,
} from '../models/businessLead.model';
import {
  BusinessTeamMemberDocument,
  BusinessTeamMemberModel,
} from '../models/businessTeamMember.model';
import { LeadActivityDocument, LeadActivityModel } from '../models/leadActivity.model';
import {
  LeadAssignmentDocument,
  LeadAssignmentModel,
} from '../models/leadAssignment.model';
import {
  LeadEnquirySettingDocument,
  LeadEnquirySettingModel,
} from '../models/leadEnquirySetting.model';
import { LeadReportDocument, LeadReportModel } from '../models/leadReport.model';
import {
  LeadStatusHistoryDocument,
  LeadStatusHistoryModel,
} from '../models/leadStatusHistory.model';

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function normalizeIndianPhone(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/[\s\-()]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digitsOnly)) return digitsOnly;
  if (/^91[6-9]\d{9}$/.test(digitsOnly)) return `+${digitsOnly}`;
  if (/^[6-9]\d{9}$/.test(digitsOnly)) return `+91${digitsOnly}`;
  throw new BadRequestError(
    'Enter a valid 10-digit Indian mobile number (+91XXXXXXXXXX)',
    'INVALID_INDIAN_PHONE',
  );
}

function generateEnquiryReference(): string {
  return `VX-ENQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function generateLeadNumber(): string {
  const year = new Date().getUTCFullYear();
  return `LD-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function toCustomerEnquiryDTO(
  doc: BusinessLeadDocument,
  businessInfo?: { businessName: string; username?: string; responseWindowNote?: string },
): CustomerEnquiryItem {
  // Strict projection: never leak internalNotes, deal values, team discussions, or employee info
  return {
    id: doc._id.toString(),
    referenceNumber: doc.referenceNumber,
    businessUserId: doc.businessUserId.toString(),
    businessName: businessInfo?.businessName ?? 'VYONEX Business',
    businessUsername: businessInfo?.username,
    source: doc.source,
    sourceLabel: doc.sourceLabel ?? LEAD_SOURCE_LABELS[doc.source],
    productOrService: doc.productOrService,
    enquiryCategory: doc.enquiryCategory,
    budgetRange: doc.budgetRange,
    requirementDescription: doc.requirementDescription,
    preferredContactMethod: doc.preferredContactMethod,
    preferredContactTime: doc.preferredContactTime,
    status: doc.status,
    customerVisibleResponse: doc.customerVisibleResponse,
    respondedAt: doc.respondedAt?.toISOString(),
    linkedConversationId: doc.linkedConversationId?.toString(),
    expectedResponseWindowNote: businessInfo?.responseWindowNote,
    isGuestSubmission: doc.isGuestSubmission,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toBusinessLeadDTO(doc: BusinessLeadDocument): BusinessLeadItem {
  return {
    id: doc._id.toString(),
    leadNumber: doc.leadNumber,
    referenceNumber: doc.referenceNumber,
    businessUserId: doc.businessUserId.toString(),
    customerUserId: doc.customerUserId?.toString(),
    customerName: doc.customerName,
    customerPhone: doc.customerPhone,
    customerEmail: doc.customerEmail,
    customerCompany: doc.customerCompany,
    location: {
      country: doc.location?.country ?? 'India',
      state: doc.location?.state,
      district: doc.location?.district,
      city: doc.location?.city,
      pinCode: doc.location?.pinCode,
    },
    enquiryTitle: doc.enquiryTitle,
    enquiryCategory: doc.enquiryCategory,
    productOrService: doc.productOrService,
    budgetRange: doc.budgetRange,
    requirementDescription: doc.requirementDescription,
    preferredContactMethod: doc.preferredContactMethod,
    preferredContactTime: doc.preferredContactTime,
    source: doc.source,
    sourceEntityId: doc.sourceEntityId,
    sourceLabel: doc.sourceLabel,
    assignedToUserId: doc.assignedToUserId?.toString(),
    assignedToName: doc.assignedToName,
    priority: doc.priority,
    status: doc.status,
    estimatedDealValuePaise: doc.estimatedDealValuePaise,
    actualConvertedValuePaise: doc.actualConvertedValuePaise,
    nextFollowUpAt: doc.nextFollowUpAt?.toISOString(),
    lastContactAt: doc.lastContactAt?.toISOString(),
    convertedAt: doc.convertedAt?.toISOString(),
    lostReason: doc.lostReason,
    internalNotes: doc.internalNotes,
    customerVisibleResponse: doc.customerVisibleResponse,
    linkedProjectId: doc.linkedProjectId,
    linkedPaymentReference: doc.linkedPaymentReference,
    linkedConversationId: doc.linkedConversationId?.toString(),
    isDuplicateFlagged: doc.isDuplicateFlagged,
    duplicateOfLeadId: doc.duplicateOfLeadId?.toString(),
    isGuestSubmission: doc.isGuestSubmission,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toActivityDTO(doc: LeadActivityDocument): LeadActivityItem {
  return {
    id: doc._id.toString(),
    leadId: doc.leadId.toString(),
    businessUserId: doc.businessUserId.toString(),
    activityType: doc.activityType,
    description: doc.description,
    outcome: doc.outcome,
    scheduledAt: doc.scheduledAt?.toISOString(),
    completedAt: doc.completedAt?.toISOString(),
    isCompleted: doc.isCompleted,
    responsibleUserId: doc.responsibleUserId.toString(),
    responsibleUserName: doc.responsibleUserName,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toStatusHistoryDTO(doc: LeadStatusHistoryDocument): LeadStatusHistoryItem {
  return {
    id: doc._id.toString(),
    leadId: doc.leadId.toString(),
    fromStatus: doc.fromStatus,
    toStatus: doc.toStatus,
    changedByUserId: doc.changedByUserId.toString(),
    changedByName: doc.changedByName,
    reason: doc.reason,
    createdAt: doc.createdAt.toISOString(),
  };
}

function toAssignmentDTO(doc: LeadAssignmentDocument): LeadAssignmentItem {
  return {
    id: doc._id.toString(),
    leadId: doc.leadId.toString(),
    fromUserId: doc.fromUserId?.toString(),
    toUserId: doc.toUserId?.toString(),
    toUserName: doc.toUserName,
    assignedByUserId: doc.assignedByUserId.toString(),
    note: doc.note,
    createdAt: doc.createdAt.toISOString(),
  };
}

function toSettingDTO(doc: LeadEnquirySettingDocument): LeadEnquirySettingsItem {
  return {
    id: doc._id.toString(),
    businessUserId: doc.businessUserId.toString(),
    enquiriesEnabled: doc.enquiriesEnabled,
    allowVideoEnquiriesByDefault: doc.allowVideoEnquiriesByDefault,
    duplicateWindowHours: doc.duplicateWindowHours,
    maxEnquiriesPerSenderPerDay: doc.maxEnquiriesPerSenderPerDay,
    responseWindowNote: doc.responseWindowNote,
    autoNotifyTeamOnNewLead: doc.autoNotifyTeamOnNewLead,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toTeamMemberDTO(doc: BusinessTeamMemberDocument): BusinessTeamMemberItem {
  return {
    id: doc._id.toString(),
    businessUserId: doc.businessUserId.toString(),
    memberUserId: doc.memberUserId.toString(),
    memberName: doc.memberName,
    memberEmail: doc.memberEmail,
    memberRoleTitle: doc.memberRoleTitle,
    canViewAllLeads: doc.canViewAllLeads,
    canEditAssignedLeads: doc.canEditAssignedLeads,
    canAssignLeads: doc.canAssignLeads,
    canViewAnalytics: doc.canViewAnalytics,
    isActive: doc.isActive,
    addedAt: doc.createdAt.toISOString(),
    revokedAt: doc.revokedAt?.toISOString(),
  };
}

export function toLeadReportDTO(doc: LeadReportDocument): LeadReportItem {
  return {
    id: doc._id.toString(),
    leadId: doc.leadId.toString(),
    leadReference: doc.leadReference,
    businessUserId: doc.businessUserId.toString(),
    reporterUserId: doc.reporterUserId.toString(),
    reason: doc.reason,
    details: doc.details,
    status: doc.status,
    resolutionNotes: doc.resolutionNotes,
    createdAt: doc.createdAt.toISOString(),
  };
}

export interface BusinessCrmAccessContext {
  isOwner: boolean;
  businessUserId: string;
  canViewAllLeads: boolean;
  canEditAssignedLeads: boolean;
  canAssignLeads: boolean;
  canViewAnalytics: boolean;
}

const VALID_STATUS_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'CONVERTED', 'LOST', 'ON_HOLD', 'SPAM', 'ARCHIVED'],
  CONTACTED: ['QUALIFIED', 'PROPOSAL_SENT', 'CONVERTED', 'LOST', 'ON_HOLD', 'SPAM', 'ARCHIVED'],
  QUALIFIED: ['CONTACTED', 'PROPOSAL_SENT', 'CONVERTED', 'LOST', 'ON_HOLD', 'SPAM', 'ARCHIVED'],
  PROPOSAL_SENT: ['QUALIFIED', 'CONVERTED', 'LOST', 'ON_HOLD', 'SPAM', 'ARCHIVED'],
  CONVERTED: ['ARCHIVED'],
  LOST: ['NEW', 'CONTACTED', 'QUALIFIED', 'ON_HOLD', 'ARCHIVED'],
  ON_HOLD: ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'CONVERTED', 'LOST', 'ARCHIVED'],
  SPAM: ['NEW', 'ARCHIVED'],
  ARCHIVED: ['NEW', 'CONTACTED', 'QUALIFIED'],
};

export const leadService = {
  async getOrCreateSettings(businessUserId: string): Promise<LeadEnquirySettingDocument> {
    if (!mongoose.isValidObjectId(businessUserId)) {
      throw new NotFoundError('Business account not found', 'BUSINESS_NOT_FOUND');
    }
    const existing = await LeadEnquirySettingModel.findOne({ businessUserId });
    if (existing) return existing;
    return LeadEnquirySettingModel.create({ businessUserId });
  },

  async resolveBusinessAccess(
    requesterId: string,
    businessUserId: string,
  ): Promise<BusinessCrmAccessContext> {
    if (requesterId === businessUserId) {
      return {
        isOwner: true,
        businessUserId,
        canViewAllLeads: true,
        canEditAssignedLeads: true,
        canAssignLeads: true,
        canViewAnalytics: true,
      };
    }

    const membership = await BusinessTeamMemberModel.findOne({
      businessUserId,
      memberUserId: requesterId,
      isActive: true,
      revokedAt: { $exists: false },
    });

    if (!membership) {
      throw new ForbiddenError(
        'Access denied: you are not an active team member of this business',
        'CRM_ACCESS_DENIED',
      );
    }

    // Ensure the owning business itself has active CRM entitlement
    await entitlementService.assertFeatureAccess(businessUserId, 'BUSINESS_LEAD_CRM');

    return {
      isOwner: false,
      businessUserId,
      canViewAllLeads: membership.canViewAllLeads,
      canEditAssignedLeads: membership.canEditAssignedLeads,
      canAssignLeads: membership.canAssignLeads,
      canViewAnalytics: membership.canViewAnalytics,
    };
  },

  async assertLeadAccess(
    leadId: string,
    requesterId: string,
    requirement: 'VIEW' | 'EDIT' | 'ASSIGN' = 'VIEW',
  ): Promise<{ lead: BusinessLeadDocument; access: BusinessCrmAccessContext }> {
    if (!mongoose.isValidObjectId(leadId)) {
      throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');
    }
    const lead = await BusinessLeadModel.findById(leadId);
    if (!lead) throw new NotFoundError('Lead not found', 'LEAD_NOT_FOUND');

    const access = await this.resolveBusinessAccess(
      requesterId,
      lead.businessUserId.toString(),
    );

    if (!access.isOwner) {
      const isAssigned = lead.assignedToUserId?.toString() === requesterId;
      if (!access.canViewAllLeads && !isAssigned) {
        throw new ForbiddenError(
          'You only have access to leads explicitly assigned to you',
          'CRM_LEAD_SCOPE_DENIED',
        );
      }
      if (requirement === 'EDIT' && !access.canEditAssignedLeads) {
        throw new ForbiddenError(
          'Your team role does not permit editing leads',
          'CRM_EDIT_DENIED',
        );
      }
      if (requirement === 'ASSIGN' && !access.canAssignLeads) {
        throw new ForbiddenError(
          'Your team role does not permit assigning leads',
          'CRM_ASSIGN_DENIED',
        );
      }
    }

    return { lead, access };
  },

  async submitEnquiry(params: {
    payload: CreateEnquiryPayload;
    customerUserId?: string;
    submitterIp?: string;
  }): Promise<CustomerEnquiryItem> {
    const { payload, customerUserId, submitterIp } = params;
    if (!mongoose.isValidObjectId(payload.businessUserId)) {
      throw new NotFoundError('Business account not found', 'BUSINESS_NOT_FOUND');
    }
    if (customerUserId && customerUserId === payload.businessUserId) {
      throw new BadRequestError(
        'You cannot submit an enquiry to your own business account',
        'SELF_ENQUIRY_NOT_ALLOWED',
      );
    }
    if (customerUserId) {
      await blockService.assertNotBlocked(
        customerUserId,
        payload.businessUserId,
        'Enquiry cannot be sent because a user block is active between these accounts',
      );
    }

    const [businessUser, businessProfile, settings] = await Promise.all([
      UserModel.findById(payload.businessUserId).lean(),
      ProfileModel.findOne({ userId: payload.businessUserId }).lean(),
      this.getOrCreateSettings(payload.businessUserId),
    ]);

    if (!businessUser || businessUser.status === 'BLOCKED' || businessUser.status === 'SUSPENDED') {
      throw new NotFoundError('Receiving business is unavailable', 'BUSINESS_UNAVAILABLE');
    }

    if (!settings.enquiriesEnabled) {
      throw new BadRequestError(
        'This business has temporarily paused incoming enquiries',
        'ENQUIRIES_DISABLED',
      );
    }

    const businessDisplayName = businessUser.businessName || businessUser.fullName;

    // Validate source entity when supplied
    let derivedLabel = payload.sourceLabel;
    if (payload.source === 'BUSINESS_VIDEO' && payload.sourceEntityId) {
      if (!mongoose.isValidObjectId(payload.sourceEntityId)) {
        throw new BadRequestError('Invalid source video identifier', 'INVALID_SOURCE_ID');
      }
      const video = await VideoModel.findById(payload.sourceEntityId).lean();
      if (!video || video.creatorId.toString() !== payload.businessUserId) {
        throw new NotFoundError('Referenced video was not found for this business', 'VIDEO_NOT_FOUND');
      }
      if (video.enquiriesEnabled === false) {
        throw new BadRequestError(
          'Enquiries are disabled on this video',
          'VIDEO_ENQUIRIES_DISABLED',
        );
      }
      if (!derivedLabel) derivedLabel = `Video: ${video.title}`;
    } else if (payload.source === 'PROJECT_MARKETPLACE' && payload.sourceEntityId) {
      if (!mongoose.isValidObjectId(payload.sourceEntityId)) {
        throw new BadRequestError('Invalid source project identifier', 'INVALID_SOURCE_ID');
      }
      const project = await ProjectModel.findById(payload.sourceEntityId).lean();
      if (!project) {
        throw new NotFoundError('Referenced project not found', 'PROJECT_NOT_FOUND');
      }
      if (!derivedLabel) derivedLabel = `Project: ${project.title}`;
    } else if (!derivedLabel) {
      derivedLabel = payload.productOrService
        ? `${LEAD_SOURCE_LABELS[payload.source]}: ${payload.productOrService}`
        : LEAD_SOURCE_LABELS[payload.source];
    }

    // Idempotency return if client retries the same submission
    if (payload.idempotencyKey) {
      const existingIdem = await BusinessLeadModel.findOne({
        businessUserId: payload.businessUserId,
        idempotencyKey: payload.idempotencyKey,
      });
      if (existingIdem) {
        return toCustomerEnquiryDTO(existingIdem, {
          businessName: businessDisplayName,
          username: businessProfile?.username,
          responseWindowNote: settings.responseWindowNote,
        });
      }
    }

    const normalizedPhone = normalizeIndianPhone(payload.customerPhone);
    const submitterIpHash = submitterIp ? sha256Hex(submitterIp) : undefined;

    // Anti-spam per-sender 24h cap (per business)
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const senderRecentCount = await BusinessLeadModel.countDocuments({
      businessUserId: payload.businessUserId,
      customerPhone: normalizedPhone,
      createdAt: { $gte: dayAgo },
    });
    if (senderRecentCount >= settings.maxEnquiriesPerSenderPerDay) {
      throw new AppError({
        message: 'Enquiry submission limit reached for this business today. Please await a response.',
        statusCode: 429,
        code: 'ENQUIRY_DAILY_LIMIT_EXCEEDED',
      });
    }

    // Configurable duplicate detection while still recording legitimate enquiries
    const dupWindowMs = settings.duplicateWindowHours * 60 * 60 * 1000;
    const dupSince = new Date(Date.now() - dupWindowMs);
    const priorDuplicate = await BusinessLeadModel.findOne({
      businessUserId: payload.businessUserId,
      customerPhone: normalizedPhone,
      source: payload.source,
      ...(payload.sourceEntityId ? { sourceEntityId: payload.sourceEntityId } : {}),
      createdAt: { $gte: dupSince },
      status: { $nin: ['SPAM', 'ARCHIVED'] },
    })
      .sort({ createdAt: -1 })
      .lean();

    const isGuestSubmission = !customerUserId;
    const rawLookupToken = crypto.randomBytes(24).toString('hex');
    const guestLookupTokenHash = sha256Hex(rawLookupToken);

    const enquiryTitle = payload.productOrService
      ? `${payload.productOrService} — ${payload.customerName}`
      : `${LEAD_SOURCE_LABELS[payload.source]} Enquiry — ${payload.customerName}`;

    let createdLead: BusinessLeadDocument | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        createdLead = await BusinessLeadModel.create({
          leadNumber: generateLeadNumber(),
          referenceNumber: generateEnquiryReference(),
          guestLookupTokenHash,
          businessUserId: payload.businessUserId,
          customerUserId: customerUserId ? new mongoose.Types.ObjectId(customerUserId) : undefined,
          customerName: payload.customerName,
          customerPhone: normalizedPhone,
          customerEmail: payload.customerEmail,
          customerCompany: payload.customerCompany,
          location: {
            country: payload.location?.country || 'India',
            state: payload.location?.state,
            district: payload.location?.district,
            city: payload.location?.city,
            pinCode: payload.location?.pinCode,
          },
          enquiryTitle,
          enquiryCategory: payload.enquiryCategory || businessProfile?.businessCategorySlug,
          productOrService: payload.productOrService,
          budgetRange: payload.budgetRange,
          requirementDescription: payload.requirementDescription,
          preferredContactMethod: payload.preferredContactMethod ?? 'VYONEX_CHAT',
          preferredContactTime: payload.preferredContactTime,
          source: payload.source,
          sourceEntityId: payload.sourceEntityId,
          sourceLabel: derivedLabel,
          priority: 'MEDIUM',
          status: 'NEW',
          isDuplicateFlagged: Boolean(priorDuplicate),
          duplicateOfLeadId: priorDuplicate?._id,
          isGuestSubmission,
          idempotencyKey: payload.idempotencyKey,
          submitterIpHash,
        });
        break;
      } catch (err: unknown) {
        const code = (err as { code?: number })?.code;
        if (code === 11000 && attempt < 2) continue;
        throw err;
      }
    }

    if (!createdLead) {
      throw new ConflictError('Could not generate unique enquiry reference', 'ENQUIRY_COLLISION');
    }

    await LeadStatusHistoryModel.create({
      leadId: createdLead._id,
      businessUserId: createdLead.businessUserId,
      toStatus: 'NEW',
      changedByUserId: customerUserId
        ? new mongoose.Types.ObjectId(customerUserId)
        : createdLead.businessUserId,
      changedByName: payload.customerName,
      reason: `Enquiry submitted via ${LEAD_SOURCE_LABELS[payload.source]}`,
    });

    // Notify business owner without leaking private phone/email in notification text
    await notificationService.notify({
      recipientId: payload.businessUserId,
      actorId: customerUserId,
      actorName: payload.customerName,
      type: 'LEAD_ENQUIRY_RECEIVED',
      title: 'New Business Enquiry Received',
      message: `${createdLead.referenceNumber}: ${payload.customerName} submitted an enquiry via ${LEAD_SOURCE_LABELS[payload.source]}.`,
      entityType: 'LEAD',
      entityId: createdLead._id.toString(),
      idempotencyKey: `lead_created_owner_${createdLead._id.toString()}`,
    });

    if (settings.autoNotifyTeamOnNewLead) {
      const managers = await BusinessTeamMemberModel.find({
        businessUserId: payload.businessUserId,
        isActive: true,
        canViewAllLeads: true,
      }).lean();
      await Promise.all(
        managers.map((m) =>
          notificationService.notify({
            recipientId: m.memberUserId.toString(),
            actorId: customerUserId,
            actorName: payload.customerName,
            type: 'LEAD_ENQUIRY_RECEIVED',
            title: 'New Team Lead Available',
            message: `${createdLead!.referenceNumber} via ${LEAD_SOURCE_LABELS[payload.source]} is waiting in your business inbox.`,
            entityType: 'LEAD',
            entityId: createdLead!._id.toString(),
            idempotencyKey: `lead_created_mgr_${createdLead!._id.toString()}_${m.memberUserId.toString()}`,
          }),
        ),
      );
    }

    const dto = toCustomerEnquiryDTO(createdLead, {
      businessName: businessDisplayName,
      username: businessProfile?.username,
      responseWindowNote: settings.responseWindowNote,
    });

    // Return raw guestLookupToken ONLY at creation time for guest/reference tracking
    dto.guestLookupToken = rawLookupToken;
    return dto;
  },

  async listMySubmittedEnquiries(
    customerUserId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<CustomerEnquiryItem>> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const filter = { customerUserId: new mongoose.Types.ObjectId(customerUserId) };

    const [docs, total] = await Promise.all([
      BusinessLeadModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      BusinessLeadModel.countDocuments(filter),
    ]);

    const businessIds = Array.from(new Set(docs.map((d) => d.businessUserId.toString())));
    const [users, profiles, settings] = await Promise.all([
      UserModel.find({ _id: { $in: businessIds } }).select('fullName businessName').lean(),
      ProfileModel.find({ userId: { $in: businessIds } }).select('userId username').lean(),
      LeadEnquirySettingModel.find({ businessUserId: { $in: businessIds } }).lean(),
    ]);
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
    const settingMap = new Map(settings.map((s) => [s.businessUserId.toString(), s]));

    return {
      items: docs.map((doc) => {
        const bid = doc.businessUserId.toString();
        const u = userMap.get(bid);
        const p = profileMap.get(bid);
        const s = settingMap.get(bid);
        return toCustomerEnquiryDTO(doc, {
          businessName: u?.businessName || u?.fullName || 'VYONEX Business',
          username: p?.username,
          responseWindowNote: s?.responseWindowNote,
        });
      }),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async getEnquiryByReference(params: {
    referenceNumber: string;
    viewerUserId?: string;
    lookupToken?: string;
  }): Promise<CustomerEnquiryItem> {
    const normalizedRef = params.referenceNumber.trim().toUpperCase();
    const doc = await BusinessLeadModel.findOne({ referenceNumber: normalizedRef }).select(
      '+guestLookupTokenHash',
    );
    if (!doc) {
      throw new NotFoundError('Enquiry reference not found', 'ENQUIRY_NOT_FOUND');
    }

    const isOwnerCustomer =
      Boolean(params.viewerUserId) && doc.customerUserId?.toString() === params.viewerUserId;

    let tokenVerified = false;
    if (params.lookupToken && doc.guestLookupTokenHash) {
      const candidate = sha256Hex(params.lookupToken.trim());
      const a = Buffer.from(candidate, 'hex');
      const b = Buffer.from(doc.guestLookupTokenHash, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        tokenVerified = true;
      }
    }

    if (!isOwnerCustomer && !tokenVerified) {
      throw new ForbiddenError(
        'Valid enquiry lookup token or sender sign-in is required to view enquiry details',
        'ENQUIRY_LOOKUP_DENIED',
      );
    }

    const [businessUser, businessProfile, setting] = await Promise.all([
      UserModel.findById(doc.businessUserId).select('fullName businessName').lean(),
      ProfileModel.findOne({ userId: doc.businessUserId }).select('username').lean(),
      LeadEnquirySettingModel.findOne({ businessUserId: doc.businessUserId }).lean(),
    ]);

    return toCustomerEnquiryDTO(doc, {
      businessName: businessUser?.businessName || businessUser?.fullName || 'VYONEX Business',
      username: businessProfile?.username,
      responseWindowNote: setting?.responseWindowNote,
    });
  },

  async listBusinessLeads(
    requesterId: string,
    query: {
      businessUserId?: string;
      status?: LeadStatus;
      source?: LeadSource;
      priority?: LeadPriority;
      assignedTo?: string;
      state?: string;
      productOrService?: string;
      followUpOverdue?: boolean;
      q?: string;
      sort?: 'recent' | 'priority' | 'follow_up' | 'value';
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedResponse<BusinessLeadItem>> {
    const safePage = Math.max(1, query.page ?? 1);
    const safeLimit = Math.min(50, Math.max(1, query.limit ?? 20));

    let scopeFilter: Record<string, unknown>;
    if (query.businessUserId && query.businessUserId !== requesterId) {
      const ctx = await this.resolveBusinessAccess(requesterId, query.businessUserId);
      scopeFilter = ctx.canViewAllLeads
        ? { businessUserId: new mongoose.Types.ObjectId(ctx.businessUserId) }
        : {
            businessUserId: new mongoose.Types.ObjectId(ctx.businessUserId),
            assignedToUserId: new mongoose.Types.ObjectId(requesterId),
          };
    } else {
      const memberships = await BusinessTeamMemberModel.find({
        memberUserId: requesterId,
        isActive: true,
        revokedAt: { $exists: false },
      }).lean();

      if (memberships.length === 0) {
        scopeFilter = { businessUserId: new mongoose.Types.ObjectId(requesterId) };
      } else {
        const scopes: Array<Record<string, unknown>> = [
          { businessUserId: new mongoose.Types.ObjectId(requesterId) },
        ];
        for (const m of memberships) {
          const snap = await entitlementService.getUserEntitlementSnapshot(
            m.businessUserId.toString(),
          );
          if (!snap.features.BUSINESS_LEAD_CRM?.allowed) continue;
          scopes.push(
            m.canViewAllLeads
              ? { businessUserId: m.businessUserId }
              : {
                  businessUserId: m.businessUserId,
                  assignedToUserId: new mongoose.Types.ObjectId(requesterId),
                },
          );
        }
        scopeFilter = { $or: scopes };
      }
    }

    const andConditions: Array<Record<string, unknown>> = [scopeFilter];
    if (query.status) andConditions.push({ status: query.status });
    if (query.source) andConditions.push({ source: query.source });
    if (query.priority) andConditions.push({ priority: query.priority });
    if (query.assignedTo && mongoose.isValidObjectId(query.assignedTo)) {
      andConditions.push({ assignedToUserId: new mongoose.Types.ObjectId(query.assignedTo) });
    }
    if (query.state) {
      andConditions.push({ 'location.state': new RegExp(`^${query.state.trim()}$`, 'i') });
    }
    if (query.productOrService) {
      andConditions.push({
        productOrService: new RegExp(query.productOrService.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      });
    }
    if (query.followUpOverdue) {
      andConditions.push({
        nextFollowUpAt: { $lte: new Date() },
        status: { $nin: ['CONVERTED', 'LOST', 'SPAM', 'ARCHIVED'] },
      });
    }
    if (query.q && query.q.trim()) {
      const rx = new RegExp(query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      andConditions.push({
        $or: [
          { referenceNumber: rx },
          { leadNumber: rx },
          { customerName: rx },
          { customerCompany: rx },
          { productOrService: rx },
          { requirementDescription: rx },
        ],
      });
    }

    const finalFilter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
    const sortSpec: Record<string, 1 | -1> =
      query.sort === 'follow_up'
        ? { nextFollowUpAt: 1, createdAt: -1 }
        : query.sort === 'value'
          ? { estimatedDealValuePaise: -1, createdAt: -1 }
          : { createdAt: -1 };

    const [docs, total] = await Promise.all([
      BusinessLeadModel.find(finalFilter)
        .sort(sortSpec)
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      BusinessLeadModel.countDocuments(finalFilter),
    ]);

    return {
      items: docs.map(toBusinessLeadDTO),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async getLeadDetail(leadId: string, requesterId: string): Promise<LeadDetailResponse> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'VIEW');
    const [activities, history, assignments] = await Promise.all([
      LeadActivityModel.find({ leadId: lead._id }).sort({ createdAt: -1 }),
      LeadStatusHistoryModel.find({ leadId: lead._id }).sort({ createdAt: -1 }),
      LeadAssignmentModel.find({ leadId: lead._id }).sort({ createdAt: -1 }),
    ]);

    return {
      lead: toBusinessLeadDTO(lead),
      activities: activities.map(toActivityDTO),
      statusHistory: history.map(toStatusHistoryDTO),
      assignments: assignments.map(toAssignmentDTO),
    };
  },

  async updateLead(
    leadId: string,
    requesterId: string,
    input: {
      enquiryTitle?: string;
      enquiryCategory?: string;
      productOrService?: string;
      budgetRange?: string;
      estimatedDealValuePaise?: number;
      nextFollowUpAt?: string | null;
      internalNotes?: string;
      customerVisibleResponse?: string;
      linkedProjectId?: string;
      linkedPaymentReference?: string;
    },
  ): Promise<BusinessLeadItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');

    if (input.enquiryTitle !== undefined) lead.enquiryTitle = input.enquiryTitle;
    if (input.enquiryCategory !== undefined) lead.enquiryCategory = input.enquiryCategory;
    if (input.productOrService !== undefined) lead.productOrService = input.productOrService;
    if (input.budgetRange !== undefined) lead.budgetRange = input.budgetRange;
    if (input.estimatedDealValuePaise !== undefined) {
      lead.estimatedDealValuePaise = Math.round(input.estimatedDealValuePaise);
    }
    if (input.nextFollowUpAt !== undefined) {
      lead.nextFollowUpAt = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : undefined;
    }
    if (input.internalNotes !== undefined) lead.internalNotes = input.internalNotes;
    if (input.customerVisibleResponse !== undefined) {
      lead.customerVisibleResponse = input.customerVisibleResponse;
      lead.respondedAt = new Date();
    }
    if (input.linkedProjectId !== undefined) lead.linkedProjectId = input.linkedProjectId;
    if (input.linkedPaymentReference !== undefined) {
      lead.linkedPaymentReference = input.linkedPaymentReference;
    }

    await lead.save();
    return toBusinessLeadDTO(lead);
  },

  async updateLeadStatus(
    leadId: string,
    requesterId: string,
    input: {
      status: LeadStatus;
      reason?: string;
      lostReason?: string;
      customerVisibleResponse?: string;
      actualConvertedValuePaise?: number;
    },
  ): Promise<BusinessLeadItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    const prevStatus = lead.status;

    if (prevStatus !== input.status) {
      const allowed = VALID_STATUS_TRANSITIONS[prevStatus] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestError(
          `Cannot transition lead directly from ${prevStatus} to ${input.status}`,
          'INVALID_LEAD_STATUS_TRANSITION',
        );
      }
    }

    if (input.status === 'CONVERTED') {
      const dealValue = input.actualConvertedValuePaise ?? lead.actualConvertedValuePaise;
      if (!dealValue || dealValue < 1) {
        throw new BadRequestError(
          'Converted deal value in paise is required to mark a lead CONVERTED',
          'CONVERTED_VALUE_REQUIRED',
        );
      }
      lead.actualConvertedValuePaise = Math.round(dealValue);
      lead.convertedAt = lead.convertedAt ?? new Date();
    }

    if (input.status === 'LOST' && input.lostReason) {
      lead.lostReason = input.lostReason;
    }

    if (input.customerVisibleResponse !== undefined) {
      lead.customerVisibleResponse = input.customerVisibleResponse;
      lead.respondedAt = new Date();
    }

    lead.status = input.status;
    if (['CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'CONVERTED'].includes(input.status)) {
      lead.lastContactAt = new Date();
    }
    await lead.save();

    if (prevStatus !== input.status) {
      const actor = await UserModel.findById(requesterId).select('fullName').lean();
      await LeadStatusHistoryModel.create({
        leadId: lead._id,
        businessUserId: lead.businessUserId,
        fromStatus: prevStatus,
        toStatus: input.status,
        changedByUserId: new mongoose.Types.ObjectId(requesterId),
        changedByName: actor?.fullName,
        reason: input.reason || input.lostReason,
      });

      if (lead.customerUserId && input.status !== 'SPAM') {
        await notificationService.notify({
          recipientId: lead.customerUserId.toString(),
          actorId: requesterId,
          type: input.status === 'CONVERTED' ? 'LEAD_CONVERTED' : 'LEAD_STATUS_UPDATED',
          title: `Enquiry ${lead.referenceNumber} Updated`,
          message: input.customerVisibleResponse
            ? `Your enquiry status is now ${input.status}: ${input.customerVisibleResponse}`
            : `Your enquiry status is now ${input.status}.`,
          entityType: 'LEAD',
          entityId: lead._id.toString(),
          idempotencyKey: `lead_status_${lead._id.toString()}_${input.status}_${lead.updatedAt.getTime()}`,
        });
      }
    }

    return toBusinessLeadDTO(lead);
  },

  async updateLeadPriority(
    leadId: string,
    requesterId: string,
    priority: LeadPriority,
  ): Promise<BusinessLeadItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    lead.priority = priority;
    await lead.save();
    return toBusinessLeadDTO(lead);
  },

  async assignLead(
    leadId: string,
    requesterId: string,
    assignedToUserId: string | null,
    note?: string,
  ): Promise<BusinessLeadItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'ASSIGN');
    const businessIdStr = lead.businessUserId.toString();
    const prevAssigned = lead.assignedToUserId;

    let toUserName: string | undefined;
    let targetObjectId: mongoose.Types.ObjectId | undefined;

    if (assignedToUserId !== null) {
      if (!mongoose.isValidObjectId(assignedToUserId)) {
        throw new BadRequestError('Valid assignee user ID is required', 'INVALID_ASSIGNEE');
      }
      if (assignedToUserId !== businessIdStr) {
        const activeMember = await BusinessTeamMemberModel.findOne({
          businessUserId: lead.businessUserId,
          memberUserId: assignedToUserId,
          isActive: true,
          revokedAt: { $exists: false },
        }).lean();
        if (!activeMember) {
          throw new ForbiddenError(
            'Lead can only be assigned to the business owner or an active team member',
            'INVALID_TEAM_ASSIGNEE',
          );
        }
        toUserName = activeMember.memberName;
      } else {
        const owner = await UserModel.findById(businessIdStr).select('fullName').lean();
        toUserName = owner?.fullName;
      }
      targetObjectId = new mongoose.Types.ObjectId(assignedToUserId);
    }

    lead.assignedToUserId = targetObjectId;
    lead.assignedToName = toUserName;
    await lead.save();

    await LeadAssignmentModel.create({
      leadId: lead._id,
      businessUserId: lead.businessUserId,
      fromUserId: prevAssigned,
      toUserId: targetObjectId,
      toUserName,
      assignedByUserId: new mongoose.Types.ObjectId(requesterId),
      note,
    });

    if (targetObjectId && targetObjectId.toString() !== requesterId) {
      await notificationService.notify({
        recipientId: targetObjectId.toString(),
        actorId: requesterId,
        type: 'LEAD_ASSIGNED',
        title: 'Lead Assigned to You',
        message: `${lead.referenceNumber} (${lead.enquiryTitle}) was assigned to you.`,
        entityType: 'LEAD',
        entityId: lead._id.toString(),
        idempotencyKey: `lead_assign_${lead._id.toString()}_${targetObjectId.toString()}_${Date.now()}`,
      });
    }

    return toBusinessLeadDTO(lead);
  },

  async addLeadActivity(
    leadId: string,
    requesterId: string,
    input: {
      activityType: LeadFollowUpType;
      description: string;
      outcome?: string;
      scheduledAt?: string;
      isCompleted?: boolean;
    },
  ): Promise<LeadActivityItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    const actor = await UserModel.findById(requesterId).select('fullName').lean();
    const isCompleted = Boolean(input.isCompleted);
    const scheduledDate = input.scheduledAt ? new Date(input.scheduledAt) : undefined;

    const activity = await LeadActivityModel.create({
      leadId: lead._id,
      businessUserId: lead.businessUserId,
      activityType: input.activityType,
      description: input.description,
      outcome: input.outcome,
      scheduledAt: scheduledDate,
      isCompleted,
      completedAt: isCompleted ? new Date() : undefined,
      responsibleUserId: new mongoose.Types.ObjectId(requesterId),
      responsibleUserName: actor?.fullName,
    });

    if (isCompleted) {
      lead.lastContactAt = new Date();
    } else if (scheduledDate) {
      if (!lead.nextFollowUpAt || scheduledDate.getTime() < lead.nextFollowUpAt.getTime()) {
        lead.nextFollowUpAt = scheduledDate;
      }
    }
    await lead.save();

    return toActivityDTO(activity);
  },

  async updateFollowUp(
    leadId: string,
    activityId: string,
    requesterId: string,
    input: { isCompleted: boolean; outcome?: string; nextFollowUpAt?: string | null },
  ): Promise<LeadActivityItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    if (!mongoose.isValidObjectId(activityId)) {
      throw new NotFoundError('Follow-up activity not found', 'ACTIVITY_NOT_FOUND');
    }
    const activity = await LeadActivityModel.findOne({ _id: activityId, leadId: lead._id });
    if (!activity) {
      throw new NotFoundError('Follow-up activity not found', 'ACTIVITY_NOT_FOUND');
    }

    activity.isCompleted = input.isCompleted;
    activity.completedAt = input.isCompleted ? new Date() : undefined;
    if (input.outcome !== undefined) activity.outcome = input.outcome;
    await activity.save();

    if (input.isCompleted) {
      lead.lastContactAt = new Date();
    }
    if (input.nextFollowUpAt !== undefined) {
      lead.nextFollowUpAt = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : undefined;
    } else if (input.isCompleted) {
      const nextOpen = await LeadActivityModel.findOne({
        leadId: lead._id,
        isCompleted: false,
        scheduledAt: { $exists: true },
      })
        .sort({ scheduledAt: 1 })
        .lean();
      lead.nextFollowUpAt = nextOpen?.scheduledAt;
    }
    await lead.save();

    return toActivityDTO(activity);
  },

  async convertLead(
    leadId: string,
    requesterId: string,
    input: {
      actualConvertedValuePaise: number;
      customerVisibleResponse?: string;
      linkedProjectId?: string;
      linkedPaymentReference?: string;
      note?: string;
    },
  ): Promise<BusinessLeadItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    if (input.linkedProjectId !== undefined) lead.linkedProjectId = input.linkedProjectId;
    if (input.linkedPaymentReference !== undefined) {
      lead.linkedPaymentReference = input.linkedPaymentReference;
    }
    await lead.save();

    // Note: CRM conversion NEVER creates Phase 2 project commission or reward points
    return this.updateLeadStatus(leadId, requesterId, {
      status: 'CONVERTED',
      actualConvertedValuePaise: input.actualConvertedValuePaise,
      customerVisibleResponse: input.customerVisibleResponse,
      reason: input.note || 'Lead marked as converted',
    });
  },

  async openLeadChat(leadId: string, requesterId: string): Promise<ConversationItem> {
    const { lead } = await this.assertLeadAccess(leadId, requesterId, 'EDIT');
    if (!lead.customerUserId) {
      throw new BadRequestError(
        'This enquiry was submitted by a guest without a VYONEX account. Use their phone or email to follow up.',
        'CUSTOMER_NOT_REGISTERED',
      );
    }

    const conversation = await messagingService.createOrGetDirectConversation(
      requesterId,
      lead.customerUserId.toString(),
      lead._id.toString(),
    );

    lead.linkedConversationId = new mongoose.Types.ObjectId(conversation.id);
    lead.lastContactAt = new Date();
    await lead.save();

    return conversation;
  },

  async getSettings(businessUserId: string): Promise<LeadEnquirySettingsItem> {
    const doc = await this.getOrCreateSettings(businessUserId);
    return toSettingDTO(doc);
  },

  async updateSettings(
    businessUserId: string,
    input: Partial<
      Pick<
        LeadEnquirySettingDocument,
        | 'enquiriesEnabled'
        | 'allowVideoEnquiriesByDefault'
        | 'duplicateWindowHours'
        | 'maxEnquiriesPerSenderPerDay'
        | 'responseWindowNote'
        | 'autoNotifyTeamOnNewLead'
      >
    >,
  ): Promise<LeadEnquirySettingsItem> {
    const doc = await this.getOrCreateSettings(businessUserId);
    if (input.enquiriesEnabled !== undefined) doc.enquiriesEnabled = input.enquiriesEnabled;
    if (input.allowVideoEnquiriesByDefault !== undefined) {
      doc.allowVideoEnquiriesByDefault = input.allowVideoEnquiriesByDefault;
    }
    if (input.duplicateWindowHours !== undefined) {
      doc.duplicateWindowHours = input.duplicateWindowHours;
    }
    if (input.maxEnquiriesPerSenderPerDay !== undefined) {
      doc.maxEnquiriesPerSenderPerDay = input.maxEnquiriesPerSenderPerDay;
    }
    if (input.responseWindowNote !== undefined) doc.responseWindowNote = input.responseWindowNote;
    if (input.autoNotifyTeamOnNewLead !== undefined) {
      doc.autoNotifyTeamOnNewLead = input.autoNotifyTeamOnNewLead;
    }
    await doc.save();
    return toSettingDTO(doc);
  },

  async listTeamMembers(businessUserId: string): Promise<BusinessTeamMemberItem[]> {
    const docs = await BusinessTeamMemberModel.find({
      businessUserId,
      isActive: true,
      revokedAt: { $exists: false },
    }).sort({ createdAt: -1 });
    return docs.map(toTeamMemberDTO);
  },

  async addTeamMember(
    businessUserId: string,
    input: {
      memberUserId?: string;
      memberEmail?: string;
      memberRoleTitle?: string;
      canViewAllLeads: boolean;
      canEditAssignedLeads: boolean;
      canAssignLeads: boolean;
      canViewAnalytics: boolean;
    },
  ): Promise<BusinessTeamMemberItem> {
    let targetUser = null;
    if (input.memberUserId) {
      if (!mongoose.isValidObjectId(input.memberUserId)) {
        throw new BadRequestError('Invalid member user ID', 'INVALID_USER_ID');
      }
      targetUser = await UserModel.findById(input.memberUserId).lean();
    } else if (input.memberEmail) {
      targetUser = await UserModel.findOne({ email: input.memberEmail.toLowerCase() }).lean();
    } else {
      throw new BadRequestError('Provide memberUserId or memberEmail', 'MEMBER_IDENTIFIER_REQUIRED');
    }

    if (!targetUser) {
      throw new NotFoundError('Team member user not found', 'USER_NOT_FOUND');
    }
    if (targetUser._id.toString() === businessUserId) {
      throw new BadRequestError('You are already the business owner', 'OWNER_SELF_TEAM_MEMBER');
    }
    if (targetUser.status === 'BLOCKED' || targetUser.status === 'SUSPENDED') {
      throw new ForbiddenError('Cannot add a suspended or blocked user', 'USER_UNAVAILABLE');
    }

    const doc = await BusinessTeamMemberModel.findOneAndUpdate(
      { businessUserId, memberUserId: targetUser._id },
      {
        $set: {
          memberName: targetUser.fullName,
          memberEmail: targetUser.email,
          memberRoleTitle: input.memberRoleTitle,
          canViewAllLeads: input.canViewAllLeads,
          canEditAssignedLeads: input.canEditAssignedLeads,
          canAssignLeads: input.canAssignLeads,
          canViewAnalytics: input.canViewAnalytics,
          isActive: true,
          addedByUserId: new mongoose.Types.ObjectId(businessUserId),
        },
        $unset: { revokedAt: '', revokedByUserId: '' },
      },
      { upsert: true, new: true },
    );

    return toTeamMemberDTO(doc);
  },

  async revokeTeamMember(businessUserId: string, memberUserId: string): Promise<void> {
    if (!mongoose.isValidObjectId(memberUserId)) {
      throw new NotFoundError('Team member not found', 'TEAM_MEMBER_NOT_FOUND');
    }
    const updated = await BusinessTeamMemberModel.findOneAndUpdate(
      { businessUserId, memberUserId, isActive: true },
      {
        $set: {
          isActive: false,
          revokedAt: new Date(),
          revokedByUserId: new mongoose.Types.ObjectId(businessUserId),
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new NotFoundError('Active team member not found', 'TEAM_MEMBER_NOT_FOUND');
    }

    // Unassign open leads currently held by the revoked member
    await BusinessLeadModel.updateMany(
      {
        businessUserId,
        assignedToUserId: memberUserId,
        status: { $nin: ['CONVERTED', 'LOST', 'ARCHIVED', 'SPAM'] },
      },
      { $unset: { assignedToUserId: '', assignedToName: '' } },
    );

    // Immediately remove revoked member from any CRM lead-linked conversations owned by this business
    const bizLeadIds = await BusinessLeadModel.find({ businessUserId }).distinct('_id');
    if (bizLeadIds.length > 0) {
      const leadConvs = await ConversationModel.find({ leadId: { $in: bizLeadIds } })
        .select('_id')
        .lean();
      if (leadConvs.length > 0) {
        const convIds = leadConvs.map((c) => c._id);
        await Promise.all([
          ConversationMemberModel.deleteMany({
            conversationId: { $in: convIds },
            userId: memberUserId,
          }),
          ConversationModel.updateMany(
            { _id: { $in: convIds } },
            { $pull: { participantIds: memberUserId } },
          ),
        ]);
      }
    }
  },

  async reportLead(
    leadId: string,
    reporterUserId: string,
    input: { reason: string; details?: string },
  ): Promise<LeadReportItem> {
    const { lead } = await this.assertLeadAccess(leadId, reporterUserId, 'VIEW');
    const report = await LeadReportModel.create({
      leadId: lead._id,
      leadReference: lead.referenceNumber,
      businessUserId: lead.businessUserId,
      reporterUserId: new mongoose.Types.ObjectId(reporterUserId),
      reason: input.reason,
      details: input.details,
      status: 'OPEN',
    });

    lead.spamReportedCount = (lead.spamReportedCount ?? 0) + 1;
    await lead.save();

    return toLeadReportDTO(report);
  },

  async dispatchDueFollowUpReminders(): Promise<number> {
    const now = new Date();
    const dueActivities = await LeadActivityModel.find({
      isCompleted: false,
      scheduledAt: { $lte: now },
      reminderNotifiedAt: { $exists: false },
    }).limit(100);

    let sent = 0;
    for (const act of dueActivities) {
      try {
        const idempKey = `lead_followup_${act._id.toString()}`;
        await notificationService.notify({
          recipientId: act.responsibleUserId.toString(),
          type: 'LEAD_FOLLOWUP_REMINDER',
          title: 'Lead Follow-Up Due',
          message: `Scheduled ${act.activityType.toLowerCase().replace('_', ' ')} follow-up: ${act.description.slice(0, 120)}`,
          entityType: 'LEAD',
          entityId: act.leadId.toString(),
          idempotencyKey: idempKey,
        });
        act.reminderNotifiedAt = new Date();
        await act.save();
        sent += 1;
      } catch (err) {
        // Leave reminderNotifiedAt unset so failed reminder dispatches remain recoverable on retry
        logger.error('Failed to dispatch lead follow-up reminder', {
          activityId: act._id.toString(),
          leadId: act.leadId.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return sent;
  },
};
