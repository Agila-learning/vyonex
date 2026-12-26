import { AccountRole, UserLocation } from './index';

export const SOCIAL_PLATFORMS = [
  'YOUTUBE',
  'INSTAGRAM',
  'FACEBOOK',
  'LINKEDIN',
  'X',
  'OTHER',
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const CAMPAIGN_COMPENSATION_TYPES = [
  'FIXED_PAYMENT',
  'PER_VIDEO',
  'PER_POST',
  'PERFORMANCE_BASED',
  'PRODUCT_EXCHANGE',
  'AFFILIATE_COMMISSION',
  'HYBRID',
] as const;
export type CampaignCompensationType = (typeof CAMPAIGN_COMPENSATION_TYPES)[number];

export const CAMPAIGN_COMPENSATION_LABELS: Record<CampaignCompensationType, string> = {
  FIXED_PAYMENT: 'Fixed Payment',
  PER_VIDEO: 'Per-Video Payment',
  PER_POST: 'Per-Post Payment',
  PERFORMANCE_BASED: 'Performance-Based',
  PRODUCT_EXCHANGE: 'Product Exchange',
  AFFILIATE_COMMISSION: 'Affiliate Commission',
  HYBRID: 'Hybrid Compensation',
};

export const CAMPAIGN_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_WORK_MODES = ['REMOTE', 'ONSITE', 'HYBRID'] as const;
export type CampaignWorkMode = (typeof CAMPAIGN_WORK_MODES)[number];

export const CAMPAIGN_APPLICATION_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'NEGOTIATION',
  'OFFER_SENT',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type CampaignApplicationStatus = (typeof CAMPAIGN_APPLICATION_STATUSES)[number];

export const CAMPAIGN_OBJECTIVES = [
  'BRAND_AWARENESS',
  'LEAD_GENERATION',
  'PRODUCT_LAUNCH',
  'SALES_CONVERSIONS',
  'APP_DOWNLOADS',
  'EVENT_PROMOTION',
  'COMMUNITY_GROWTH',
] as const;
export type CampaignObjective = (typeof CAMPAIGN_OBJECTIVES)[number];

export const CAMPAIGN_OBJECTIVE_LABELS: Record<CampaignObjective, string> = {
  BRAND_AWARENESS: 'Brand Awareness',
  LEAD_GENERATION: 'Lead Generation',
  PRODUCT_LAUNCH: 'Product Launch',
  SALES_CONVERSIONS: 'Sales & Conversions',
  APP_DOWNLOADS: 'App & Platform Adoption',
  EVENT_PROMOTION: 'Event Promotion',
  COMMUNITY_GROWTH: 'Community Growth',
};

export interface CampaignIndiaTarget {
  panIndia?: boolean;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
}

export interface CampaignOwnershipRights {
  usageLicense: 'NON_EXCLUSIVE_SOCIAL' | 'EXCLUSIVE_CAMPAIGN_WINDOW' | 'PERPETUAL_BRAND_REPOST';
  exclusivityDays?: number;
  allowPaidBoosting?: boolean;
  creatorRetainsIp: boolean;
  termsNote?: string;
}

export const DELIVERABLE_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNDER_REVIEW',
  'REVISION_REQUESTED',
  'APPROVED',
  'COMPLETED',
] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

export const CAMPAIGN_PAYMENT_STATUSES = [
  'NOT_INITIATED',
  'PENDING',
  'PROCESSING',
  'PAID',
  'FAILED',
  'REFUNDED',
  'DISPUTED',
] as const;
export type CampaignPaymentStatus = (typeof CAMPAIGN_PAYMENT_STATUSES)[number];

export const COMMISSION_STATUSES = [
  'PENDING',
  'APPROVED',
  'PAID',
  'DISPUTED',
  'REJECTED',
] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

export const CAMPAIGN_CATEGORIES = [
  'Technology & SaaS',
  'B2B Services',
  'Fintech & Finance',
  'E-commerce & D2C',
  'Education & EdTech',
  'Health & Wellness',
  'Entrepreneurship & Startups',
  'Manufacturing & Industrial',
  'Marketing & Growth',
  'Events & Conferences',
  'Other',
] as const;

export const CAMPAIGN_DISCOVERY_SECTIONS = [
  'all',
  'recommended',
  'featured',
  'recent',
  'trending',
  'nearby',
  'remote',
  'matching_interests',
  'matching_languages',
  'matching_categories',
] as const;
export type CampaignDiscoverySection = (typeof CAMPAIGN_DISCOVERY_SECTIONS)[number];

export interface CreatorSocialAccount {
  platform: SocialPlatform;
  handle: string;
  profileUrl: string;
  selfReportedFollowers: number;
  selfReportedAvgViews?: number;
  selfReportedEngagementRate?: number;
  verifiedFollowerCount?: number;
  verificationSource?: 'SELF_REPORTED' | 'ADMIN_VERIFIED';
  verifiedAt?: string;
}

export interface CreatorCollabHistoryItem {
  brandName: string;
  campaignTitle: string;
  year?: number;
  outcomeSummary?: string;
  referenceUrl?: string;
}

export interface CreatorProfileItem {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  bio?: string;
  categories: string[];
  niches: string[];
  languages: string[];
  location: UserLocation;
  serviceRegions: string[];
  socialAccounts: CreatorSocialAccount[];
  selfReportedTotalFollowers: number;
  selfReportedAvgViews: number;
  selfReportedEngagementRate: number;
  verifiedMetrics: {
    verifiedFollowers?: number;
    verifiedAvgViews?: number;
    verifiedEngagementRate?: number;
    verifiedByAdminId?: string;
    verifiedAt?: string;
    verificationNotes?: string;
  };
  audienceDemographics?: {
    primaryAgeRange?: string;
    topCountries: string[];
    topIndustries: string[];
    notes?: string;
    source: 'SELF_REPORTED' | 'ADMIN_VERIFIED';
  };
  portfolioItems: Array<{
    id: string;
    title: string;
    format: string;
    url: string;
    thumbnailUrl?: string;
    metricsNote?: string;
  }>;
  previousCollaborations: CreatorCollabHistoryItem[];
  pricingRates: {
    currency: string;
    perVideoRate?: number;
    perPostRate?: number;
    retainerMonthlyRate?: number;
    notes?: string;
  };
  availabilityStatus: 'AVAILABLE' | 'LIMITED' | 'BOOKED';
  preferredCampaignTypes: CampaignCompensationType[];
  collaborationPreferences?: string;
  isVerified: boolean;
  verificationRequested: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BrandProfileItem {
  id: string;
  userId: string;
  companyName: string;
  logoUrl?: string;
  coverImageUrl?: string;
  description?: string;
  industry?: string;
  website?: string;
  location: UserLocation;
  contactEmail?: string;
  contactPhone?: string;
  previousCampaignHighlights: string[];
  collaborationPreferences?: string;
  totalCampaignsCount: number;
  completedCampaignsCount: number;
  isVerified: boolean;
  verificationRequested: boolean;
  verifiedAt?: string;
  verificationNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SponsorshipCampaignItem {
  id: string;
  brandUserId: string;
  brandProfileId?: string;
  brand: {
    userId: string;
    companyName: string;
    logoUrl?: string;
    isVerified: boolean;
  };
  title: string;
  description: string;
  category: string;
  industry?: string;
  targetAudience?: string;
  preferredCreatorCategories: string[];
  requiredLanguages: string[];
  targetLocations: string[];
  workMode: CampaignWorkMode;
  minFollowers?: number;
  maxFollowers?: number;
  minEngagementRate?: number;
  budgetAmount: number;
  currency: string;
  compensationType: CampaignCompensationType;
  startDate?: string;
  applicationDeadline?: string;
  endDate?: string;
  deliverablesSummary: string[];
  creatorsRequired: number;
  acceptedCreatorsCount: number;
  applicantsCount: number;
  contentFormats: string[];
  platformRequirements: SocialPlatform[];
  guidelines?: string;
  objectives?: CampaignObjective[];
  promotedProductOrService?: string;
  promotedVideoId?: string;
  indiaTargets?: CampaignIndiaTarget;
  ownershipAndUsageRights?: CampaignOwnershipRights;
  attachments: CampaignAttachment[];
  isFeatured: boolean;
  status: CampaignStatus;
  statusHistory?: Array<{
    status: CampaignStatus;
    note?: string;
    changedBy: string;
    changedAt: string;
  }>;
  moderationReason?: string;
  approvedAt?: string;
  publishedAt?: string;
  pausedAt?: string;
  closedAt?: string;
  hasApplied?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignApplicationItem {
  id: string;
  campaignId: string;
  campaignTitle: string;
  creatorUserId: string;
  creatorName: string;
  creatorUsername: string;
  creatorIsVerified: boolean;
  creatorFollowers: number;
  creatorEngagementRate: number;
  introduction: string;
  suitabilityReason: string;
  proposedPrice: number;
  currency: string;
  expectedDeliverables: string[];
  portfolioLinks: string[];
  previousWorkNotes?: string;
  availability: string;
  attachments: CampaignAttachment[];
  status: CampaignApplicationStatus;
  brandNotes?: string;
  rejectionReason?: string;
  requestedInfoMessage?: string;
  statusHistory: Array<{
    status: CampaignApplicationStatus;
    note?: string;
    changedBy: string;
    changedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignInvitationItem {
  id: string;
  campaignId: string;
  campaignTitle: string;
  brandUserId: string;
  brandName: string;
  creatorUserId: string;
  creatorName: string;
  message?: string;
  proposedCompensation?: number;
  currency: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  respondedAt?: string;
  createdAt: string;
}

export interface NegotiationRevisionEntry {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole: 'BRAND' | 'CREATOR';
  message: string;
  proposedPrice?: number;
  proposedDeliverables?: string[];
  proposedDeadline?: string;
  isCounteroffer: boolean;
  createdAt: string;
}

export interface CampaignNegotiationItem {
  id: string;
  campaignId: string;
  applicationId: string;
  brandUserId: string;
  creatorUserId: string;
  currentProposedPrice: number;
  currency: string;
  currentDeliverables: string[];
  currentDeadline?: string;
  status: 'OPEN' | 'AGREED' | 'DECLINED';
  brandAcceptedTerms: boolean;
  creatorAcceptedTerms: boolean;
  brandAcceptedAt?: string;
  creatorAcceptedAt?: string;
  revisions: NegotiationRevisionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAgreementItem {
  id: string;
  campaignId: string;
  negotiationId: string;
  brandUserId: string;
  brandCompanyName: string;
  creatorUserId: string;
  creatorDisplayName: string;
  agreementVersion?: number;
  finalCompensation: number;
  currency: string;
  compensationType: CampaignCompensationType;
  deliverables: string[];
  startDate?: string;
  endDate?: string;
  contentRequirements?: string;
  ownershipAndUsageRights?: CampaignOwnershipRights;
  approvalRequirements: string;
  cancellationTerms: string;
  disclaimerNote: string;
  brandAcceptedAt: string;
  creatorAcceptedAt?: string;
  isFullyAccepted?: boolean;
  createdAt: string;
}

export interface CampaignDeliverableItem {
  id: string;
  collaborationId: string;
  campaignId: string;
  title: string;
  description?: string;
  format: string;
  platform: SocialPlatform;
  assignedToUserId: string;
  dueDate?: string;
  status: DeliverableStatus;
  latestSubmissionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignSubmissionItem {
  id: string;
  collaborationId: string;
  campaignId: string;
  deliverableId: string;
  creatorUserId: string;
  version: number;
  submissionType: 'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK';
  mediaUrl: string;
  linkedVideoId?: string;
  linkedVideoStatus?: string;
  publishedToPlatformAt?: string;
  caption?: string;
  notes?: string;
  reviewStatus: 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
  reviewFeedback?: string;
  reviewedByUserId?: string;
  reviewedAt?: string;
  adminFlagged: boolean;
  adminModerationStatus?: 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REMOVED';
  adminNotes?: string;
  moderatedByAdminId?: string;
  moderatedAt?: string;
  createdAt: string;
}

export interface CampaignCollaborationItem {
  id: string;
  campaignId: string;
  campaignTitle: string;
  applicationId: string;
  agreementId: string;
  brandUserId: string;
  brandName: string;
  creatorUserId: string;
  creatorName: string;
  agreedCompensation: number;
  currency: string;
  status: 'ACTIVE' | 'COMPLETED' | 'DISPUTED' | 'CANCELLED';
  tasks: Array<{
    id: string;
    title: string;
    assignedToUserId: string;
    dueDate?: string;
    completed: boolean;
  }>;
  updates: Array<{
    id: string;
    authorUserId: string;
    authorName: string;
    content: string;
    createdAt: string;
  }>;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPaymentItem {
  id: string;
  campaignId: string;
  collaborationId: string;
  brandUserId: string;
  creatorUserId: string;
  agreedAmount: number;
  platformCommissionAmount: number;
  netCreatorAmount: number;
  agreedAmountPaise?: number;
  platformCommissionPaise?: number;
  netCreatorAmountPaise?: number;
  refundedAmount?: number;
  refundedAmountPaise?: number;
  refundRequestedBy?: string;
  refundRequestedAt?: string;
  currency: string;
  status: CampaignPaymentStatus;
  paymentProvider: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
  verificationSource: 'UNVERIFIED' | 'MANUAL_EXTERNAL_RECORD' | 'RAZORPAY_WEBHOOK' | 'ADMIN_RECONCILED';
  externalReference?: string;
  disputeReason?: string;
  refundReason?: string;
  paidAt?: string;
  history: Array<{
    status: CampaignPaymentStatus;
    note: string;
    actorUserId: string;
    verificationSource: string;
    recordedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateProgramItem {
  id: string;
  campaignId: string;
  campaignTitle: string;
  brandUserId: string;
  commissionModel: 'PERCENTAGE' | 'FIXED_PER_CONVERSION';
  commissionValue: number;
  currency: string;
  eligibleProducts: string[];
  attributionWindowDays: number;
  conversionConditions: string;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AffiliateLinkItem {
  id: string;
  programId: string;
  campaignId: string;
  creatorUserId: string;
  code: string;
  referralUrl: string;
  destinationUrl: string;
  clicksCount: number;
  uniqueClicksCount: number;
  conversionsCount: number;
  totalCommissionEarned: number;
  createdAt: string;
}

export interface AffiliateCommissionItem {
  id: string;
  programId: string;
  campaignId: string;
  linkId: string;
  conversionId: string;
  creatorUserId: string;
  amount: number;
  currency: string;
  status: CommissionStatus;
  fraudFlagged: boolean;
  fraudReason?: string;
  disputeReason?: string;
  resolutionNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignReportItem {
  id: string;
  reporterId: string;
  reporterEmail?: string;
  targetType: 'CAMPAIGN' | 'CREATOR_PROFILE' | 'BRAND_PROFILE' | 'SUBMISSION';
  targetId: string;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  createdAt: string;
}

export interface SponsorshipPlatformConfigItem {
  categories: string[];
  platformCommissionPercent: number;
  minCampaignBudgetInr: number;
  maxCreatorsPerCampaign: number;
  requireBrandVerificationToPublish: boolean;
  autoFlagSuspiciousClicksPerHour: number;
  updatedAt?: string;
}

export interface CreatorAnalyticsDashboard {
  totalCampaignsApplied: number;
  activeCollaborations: number;
  completedCampaigns: number;
  applicationsAccepted: number;
  applicationSuccessRate: number;
  verifiedPaidEarnings: number;
  recordedManualEarnings: number;
  pendingPayments: number;
  totalSubmissions: number;
  approvedSubmissions: number;
  referralClicks: number;
  referralConversions: number;
  commissionEarningsApprovedOrPaid: number;
  commissionEarningsPending: number;
}

export interface BrandAnalyticsDashboard {
  totalCampaigns: number;
  activeCampaigns: number;
  completedCampaigns: number;
  totalApplicants: number;
  shortlistedCreators: number;
  acceptedCreators: number;
  totalDeliverables: number;
  approvedDeliverables: number;
  totalCommittedExpenditure: number;
  verifiedPaidExpenditure: number;
  manualRecordedExpenditure?: number;
  pendingPaymentsExpenditure?: number;
  refundedExpenditure?: number;
  recordedSelfReportedCreatorReach: number;
  verifiedCreatorReach: number;
  referralConversions: number;
  campaignEnquiriesCount?: number;
  campaignLeadConversionsCount?: number;
}

export interface CampaignAnalyticsDetail {
  campaignId: string;
  campaignTitle: string;
  status: CampaignStatus;
  impressionsCount: number;
  qualifiedViewsCount: number;
  engagementCount: number;
  ctrPercent: number;
  affiliateClicksTotal: number;
  affiliateUniqueClicks: number;
  affiliateSuspiciousClicksExcluded: number;
  affiliateConversions: number;
  enquiriesGenerated: number;
  leadConversions: number;
  convertedRevenueInr: number;
  verifiedSpendInr: number;
  manualRecordedSpendInr: number;
  pendingSpendInr: number;
  refundedSpendInr: number;
  costPerEnquiryInr: number | null;
  verifiedRoiPercent: number | null;
  estimatedAttributedRoiPercent: number | null;
}

export interface AdminSponsorshipAnalyticsSummary {
  totalCampaigns: number;
  pendingReviewCampaigns: number;
  activeCampaigns: number;
  completedCampaigns: number;
  totalCreators: number;
  verifiedCreators: number;
  totalBrands: number;
  verifiedBrands: number;
  activeCollaborations: number;
  openReports: number;
  disputedPayments: number;
  disputedCommissions: number;
  totalRecordedCampaignVolume: number;
}

export type SponsorshipParticipantRole = AccountRole;
