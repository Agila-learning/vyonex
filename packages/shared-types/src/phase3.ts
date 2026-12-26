import { AccountRole, UserLocation } from './index';

export const PROJECT_PARTICIPATION_ROLES = [
  'PROJECT_OWNER',
  'BUSINESS_PARTNER',
  'FREELANCER',
  'DEVELOPER',
  'DESIGNER',
  'INVESTOR',
  'SPONSOR',
  'CONSULTANT',
  'MARKETING_PARTNER',
  'CONTENT_CREATOR',
] as const;

export type ProjectParticipationRole = (typeof PROJECT_PARTICIPATION_ROLES)[number];

export const PARTICIPATION_ROLE_LABELS: Record<ProjectParticipationRole, string> = {
  PROJECT_OWNER: 'Project Owner',
  BUSINESS_PARTNER: 'Business Partner',
  FREELANCER: 'Freelancer',
  DEVELOPER: 'Developer',
  DESIGNER: 'Designer',
  INVESTOR: 'Investor',
  SPONSOR: 'Sponsor',
  CONSULTANT: 'Consultant',
  MARKETING_PARTNER: 'Marketing Partner',
  CONTENT_CREATOR: 'Content Creator',
};

export const PROJECT_CATEGORIES = [
  'Technology & Software',
  'Startup & Entrepreneurship',
  'Business Development',
  'Marketing & Advertising',
  'Finance & Investment',
  'Education',
  'Manufacturing',
  'Retail & E-commerce',
  'Healthcare',
  'Media & Content',
  'Design & Creative',
  'Other',
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const COMPENSATION_TYPES = [
  'FIXED_BUDGET',
  'HOURLY',
  'MONTHLY',
  'EQUITY_BASED',
  'REVENUE_SHARING',
  'VOLUNTEER',
  'NEGOTIABLE',
] as const;

export type CompensationType = (typeof COMPENSATION_TYPES)[number];

export const COMPENSATION_LABELS: Record<CompensationType, string> = {
  FIXED_BUDGET: 'Fixed Budget',
  HOURLY: 'Hourly',
  MONTHLY: 'Monthly',
  EQUITY_BASED: 'Equity Based',
  REVENUE_SHARING: 'Revenue Sharing',
  VOLUNTEER: 'Volunteer',
  NEGOTIABLE: 'Negotiable',
};

export const WORK_MODES = ['REMOTE', 'HYBRID', 'ONSITE'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const EXPERIENCE_LEVELS = ['ENTRY', 'INTERMEDIATE', 'EXPERT', 'ANY'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const PROJECT_VISIBILITIES = ['PUBLIC', 'INVITE_ONLY', 'PRIVATE'] as const;
export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];

export const PROJECT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'IN_PROGRESS',
  'PAUSED',
  'COMPLETED',
  'ARCHIVED',
  'REMOVED',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const APPLICATION_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'COMPLETED', 'BLOCKED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const MILESTONE_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'PAID',
] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export type ProjectDiscoverySection =
  | 'all'
  | 'featured'
  | 'recent'
  | 'recommended'
  | 'trending'
  | 'nearby'
  | 'remote'
  | 'matching_skills'
  | 'seeking_partners'
  | 'seeking_freelancers'
  | 'seeking_investors';

export interface ProjectAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  storageKey?: string;
}

export interface ProjectBudgetRange {
  min?: number;
  max?: number;
  currency: string;
}

export interface ProjectOwnerSnippet {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  businessName?: string;
  activeRole: AccountRole;
  isVerified: boolean;
}

export interface ProjectItem {
  id: string;
  ownerId: string;
  owner: ProjectOwnerSnippet;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  category: string;
  industry?: string;
  requiredSkills: string[];
  location: UserLocation;
  workMode: WorkMode;
  budgetRange: ProjectBudgetRange;
  compensationType: CompensationType;
  expectedDuration: string;
  collaboratorsNeeded: number;
  requiredRoles: ProjectParticipationRole[];
  experienceLevel: ExperienceLevel;
  startDate?: string;
  applicationDeadline?: string;
  attachments: ProjectAttachment[];
  visibility: ProjectVisibility;
  status: ProjectStatus;
  isFeatured: boolean;
  allowMultipleApplicationsPerUser: boolean;
  applicantsCount: number;
  membersCount: number;
  viewsCount: number;
  progressPercent: number;
  isSaved: boolean;
  hasApplied: boolean;
  isMember: boolean;
  commissionRequiredForAcceptance?: boolean;
  commissionAgreementAcceptedAt?: string;
  latestCommissionAgreementId?: string;
  removalReason?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailResponse {
  project: ProjectItem;
  similarProjects: ProjectItem[];
  interestedCount: number;
  canManage: boolean;
  canAccessWorkspace: boolean;
}

export interface ApplicationStatusHistoryEntry {
  fromStatus?: ApplicationStatus;
  toStatus: ApplicationStatus;
  actorId: string;
  note?: string;
  changedAt: string;
}

export interface ProjectApplicationItem {
  id: string;
  projectId: string;
  projectTitle?: string;
  applicantId: string;
  applicant: {
    userId: string;
    fullName: string;
    username: string;
    avatarUrl?: string;
    industry?: string;
    skills: string[];
    isVerified: boolean;
  };
  appliedRole: ProjectParticipationRole;
  introduction: string;
  relevantExperience: string;
  portfolioLinks: string[];
  attachments: ProjectAttachment[];
  expectedCompensation?: string;
  availability: string;
  status: ApplicationStatus;
  ownerNotes?: string;
  requestedInfoMessage?: string;
  history: ApplicationStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';

export interface ProjectInvitationItem {
  id: string;
  projectId: string;
  projectTitle?: string;
  inviterId: string;
  inviterName?: string;
  inviteeId: string;
  inviteeName?: string;
  inviteeEmail?: string;
  role: ProjectParticipationRole;
  message?: string;
  status: InvitationStatus;
  respondedAt?: string;
  createdAt: string;
}

export interface ProjectCollaboratorItem {
  id: string;
  projectId: string;
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  isVerified: boolean;
  role: ProjectParticipationRole;
  isOwner: boolean;
  canManageTasks: boolean;
  canManageMilestones: boolean;
  canInviteMembers: boolean;
  joinedAt: string;
}

export interface ProjectTaskItem {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedToId?: string;
  assignedToName?: string;
  createdById: string;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestoneItem {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  amount: number;
  currency: string;
  dueDate?: string;
  assignedMemberId?: string;
  assignedMemberName?: string;
  deliverables?: string;
  submissionNotes?: string;
  status: MilestoneStatus;
  approvalNotes?: string;
  // Payment tracking metadata (legacy MANUAL_RECORD preserved alongside verified Razorpay transactions)
  paymentProvider: 'NONE' | 'MANUAL_RECORD' | 'RAZORPAY';
  paymentTrackingStatus:
    | 'NOT_APPLICABLE'
    | 'PENDING_CONFIRMATION'
    | 'CONFIRMED_EXTERNALLY'
    | 'PROCESSING'
    | 'VERIFIED'
    | 'FAILED'
    | 'REFUND_PENDING'
    | 'PARTIALLY_REFUNDED'
    | 'REFUNDED'
    | 'REVERSED';
  externalPaymentRef?: string;
  verifiedTransactionId?: string;
  paidAmountPaise?: number;
  commissionAmountPaise?: number;
  netOwnerAmountPaise?: number;
  approvedAt?: string;
  paidRecordedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectUpdateItem {
  id: string;
  projectId: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  title: string;
  content: string;
  attachments: ProjectAttachment[];
  createdAt: string;
}

export interface ProjectWorkspaceResponse {
  project: ProjectItem;
  members: ProjectCollaboratorItem[];
  tasks: ProjectTaskItem[];
  milestones: ProjectMilestoneItem[];
  updates: ProjectUpdateItem[];
  myMembership: ProjectCollaboratorItem;
}

export interface ProjectReportItem {
  id: string;
  projectId: string;
  projectTitle?: string;
  reporterId: string;
  reporterEmail?: string;
  reason: string;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
  resolutionNotes?: string;
  createdAt: string;
}

export interface ProjectPlatformConfig {
  id: string;
  categories: string[];
  maxAttachmentsPerProject: number;
  maxAttachmentSizeMb: number;
  requireVerifiedToPublish: boolean;
  updatedAt: string;
}

export interface AdminProjectAnalyticsSummary {
  totalProjects: number;
  publishedProjects: number;
  draftProjects: number;
  inProgressProjects: number;
  completedProjects: number;
  removedProjects: number;
  totalApplications: number;
  acceptedApplications: number;
  totalCollaborators: number;
  totalMilestones: number;
  openReports: number;
  topCategories: Array<{ category: string; count: number }>;
}
