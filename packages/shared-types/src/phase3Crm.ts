export const LEAD_SOURCES = [
  'BUSINESS_PROFILE',
  'BUSINESS_VIDEO',
  'PRODUCT_SERVICE',
  'PROJECT_MARKETPLACE',
  'REFERRAL',
  'DIRECT_ENQUIRY',
  'CAMPAIGN',
  'BUSINESS_INTRODUCTION',
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  BUSINESS_PROFILE: 'Business Profile',
  BUSINESS_VIDEO: 'Business Video',
  PRODUCT_SERVICE: 'Product / Service',
  PROJECT_MARKETPLACE: 'Project Marketplace',
  REFERRAL: 'Referral',
  DIRECT_ENQUIRY: 'Direct Enquiry',
  CAMPAIGN: 'Campaign',
  BUSINESS_INTRODUCTION: 'Business Introduction',
};

export const LEAD_STATUSES = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'PROPOSAL_SENT',
  'CONVERTED',
  'LOST',
  'ON_HOLD',
  'SPAM',
  'ARCHIVED',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export const LEAD_FOLLOW_UP_TYPES = [
  'PHONE_CALL',
  'EMAIL',
  'MEETING',
  'VIDEO_MEETING',
  'WHATSAPP',
  'OTHER',
] as const;

export type LeadFollowUpType = (typeof LEAD_FOLLOW_UP_TYPES)[number];

export const LEAD_CONTACT_METHODS = [
  'VYONEX_CHAT',
  'PHONE',
  'EMAIL',
  'WHATSAPP',
] as const;

export type LeadContactMethod = (typeof LEAD_CONTACT_METHODS)[number];

export interface LeadLocationInfo {
  country: string;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
}

export interface CreateEnquiryPayload {
  businessUserId: string;
  source: LeadSource;
  sourceEntityId?: string;
  sourceLabel?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerCompany?: string;
  location: {
    country?: string;
    state?: string;
    district?: string;
    city?: string;
    pinCode?: string;
  };
  enquiryCategory?: string;
  productOrService?: string;
  budgetRange?: string;
  requirementDescription: string;
  preferredContactMethod?: LeadContactMethod;
  preferredContactTime?: string;
  idempotencyKey?: string;
}

export interface CustomerEnquiryItem {
  id: string;
  referenceNumber: string;
  businessUserId: string;
  businessName: string;
  businessUsername?: string;
  source: LeadSource;
  sourceLabel?: string;
  productOrService?: string;
  enquiryCategory?: string;
  budgetRange?: string;
  requirementDescription: string;
  preferredContactMethod: LeadContactMethod;
  preferredContactTime?: string;
  status: LeadStatus;
  customerVisibleResponse?: string;
  respondedAt?: string;
  linkedConversationId?: string;
  guestLookupToken?: string;
  expectedResponseWindowNote?: string;
  isGuestSubmission: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessLeadItem {
  id: string;
  leadNumber: string;
  referenceNumber: string;
  businessUserId: string;
  customerUserId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerCompany?: string;
  location: LeadLocationInfo;
  enquiryTitle: string;
  enquiryCategory?: string;
  productOrService?: string;
  budgetRange?: string;
  requirementDescription: string;
  preferredContactMethod: LeadContactMethod;
  preferredContactTime?: string;
  source: LeadSource;
  sourceEntityId?: string;
  sourceLabel?: string;
  assignedToUserId?: string;
  assignedToName?: string;
  priority: LeadPriority;
  status: LeadStatus;
  estimatedDealValuePaise?: number;
  actualConvertedValuePaise?: number;
  nextFollowUpAt?: string;
  lastContactAt?: string;
  convertedAt?: string;
  lostReason?: string;
  internalNotes?: string;
  customerVisibleResponse?: string;
  linkedProjectId?: string;
  linkedPaymentReference?: string;
  linkedConversationId?: string;
  isDuplicateFlagged?: boolean;
  duplicateOfLeadId?: string;
  isGuestSubmission: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LeadActivityItem {
  id: string;
  leadId: string;
  businessUserId: string;
  activityType: LeadFollowUpType;
  description: string;
  outcome?: string;
  scheduledAt?: string;
  completedAt?: string;
  isCompleted: boolean;
  responsibleUserId: string;
  responsibleUserName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadStatusHistoryItem {
  id: string;
  leadId: string;
  fromStatus?: LeadStatus;
  toStatus: LeadStatus;
  changedByUserId: string;
  changedByName?: string;
  reason?: string;
  createdAt: string;
}

export interface LeadAssignmentItem {
  id: string;
  leadId: string;
  fromUserId?: string;
  toUserId?: string;
  toUserName?: string;
  assignedByUserId: string;
  note?: string;
  createdAt: string;
}

export interface LeadDetailResponse {
  lead: BusinessLeadItem;
  activities: LeadActivityItem[];
  statusHistory: LeadStatusHistoryItem[];
  assignments: LeadAssignmentItem[];
}

export interface LeadEnquirySettingsItem {
  id: string;
  businessUserId: string;
  enquiriesEnabled: boolean;
  allowVideoEnquiriesByDefault: boolean;
  duplicateWindowHours: number;
  maxEnquiriesPerSenderPerDay: number;
  responseWindowNote?: string;
  autoNotifyTeamOnNewLead: boolean;
  updatedAt: string;
}

export interface BusinessTeamMemberItem {
  id: string;
  businessUserId: string;
  memberUserId: string;
  memberName: string;
  memberEmail: string;
  memberRoleTitle?: string;
  canViewAllLeads: boolean;
  canEditAssignedLeads: boolean;
  canAssignLeads: boolean;
  canViewAnalytics: boolean;
  isActive: boolean;
  addedAt: string;
  revokedAt?: string;
}

export interface LeadAnalyticsOverviewResponse {
  period: string;
  overview: {
    totalLeads: number;
    newLeads: number;
    contactedLeads: number;
    qualifiedLeads: number;
    proposalsSent: number;
    convertedLeads: number;
    lostLeads: number;
    spamOrArchivedLeads: number;
    overdueFollowUps: number;
  };
  conversionRatePercent: number;
  revenue: {
    estimatedPipelineValuePaise: number;
    convertedDealValuePaise: number;
    averageConvertedDealPaise: number;
  };
  bySource: Array<{
    source: LeadSource;
    total: number;
    converted: number;
    conversionRatePercent: number;
    estimatedValuePaise: number;
    convertedValuePaise: number;
  }>;
  byProductOrService: Array<{
    productOrService: string;
    total: number;
    converted: number;
    convertedValuePaise: number;
  }>;
  byLocation: Array<{
    state: string;
    total: number;
    converted: number;
  }>;
  byPeriod: Array<{
    date: string;
    total: number;
    converted: number;
    convertedValuePaise: number;
  }>;
}

export interface AdminLeadSummaryItem {
  id: string;
  leadNumber: string;
  referenceNumber: string;
  businessUserId: string;
  businessName: string;
  businessCategory?: string;
  customerName: string;
  maskedPhone: string;
  maskedEmail?: string;
  location: LeadLocationInfo;
  source: LeadSource;
  status: LeadStatus;
  priority: LeadPriority;
  enquiryCategory?: string;
  productOrService?: string;
  spamReportedCount: number;
  isDuplicateFlagged: boolean;
  createdAt: string;
}

export interface AdminLeadAnalyticsSummary {
  totalLeads: number;
  convertedLeads: number;
  overallConversionRatePercent: number;
  spamFlaggedLeads: number;
  openSpamReports: number;
  activeBusinessesWithLeads: number;
  bySource: Array<{ source: LeadSource; count: number; converted: number }>;
  byStatus: Array<{ status: LeadStatus; count: number }>;
  byCategory: Array<{ category: string; count: number; converted: number }>;
  byState: Array<{ state: string; count: number }>;
}

export interface LeadReportItem {
  id: string;
  leadId: string;
  leadReference?: string;
  businessUserId: string;
  reporterUserId: string;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  createdAt: string;
}
