import type { AccountRole, UserLocation, PaginatedResponse, CursorPaginatedResponse } from './index';
import type { CreatorSnippet, VideoItem } from './phase2';
import type { ProjectItem } from './phase3';

export const AVAILABILITY_STATUSES = [
  'AVAILABLE',
  'BUSY',
  'DO_NOT_DISTURB',
  'AWAY',
  'ON_LEAVE',
  'OFFLINE',
] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

export const USER_SELECTABLE_AVAILABILITIES = [
  'AVAILABLE',
  'BUSY',
  'DO_NOT_DISTURB',
  'AWAY',
  'ON_LEAVE',
] as const;
export type UserSelectableAvailability = (typeof USER_SELECTABLE_AVAILABILITIES)[number];

export const PROFILE_VIEW_VISIBILITIES = ['FULL', 'ROLE_SUMMARY', 'PRIVATE'] as const;
export type ProfileViewVisibility = (typeof PROFILE_VIEW_VISIBILITIES)[number];

export const CONNECTION_STATUSES = [
  'NONE',
  'PENDING_SENT',
  'PENDING_RECEIVED',
  'CONNECTED',
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const CONNECTION_REQUEST_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type ConnectionRequestStatus = (typeof CONNECTION_REQUEST_STATUSES)[number];

export interface NetworkUserItem {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  headline?: string;
  businessName?: string;
  industry?: string;
  activeRole: AccountRole;
  roles?: AccountRole[];
  isVerified: boolean;
  openToWork?: boolean;
  availability?: AvailabilityStatus;
  statusMessage?: string;
  statusEmoji?: string;
  followersCount: number;
  connectionsCount: number;
  isFollowing: boolean;
  isConnected: boolean;
  privacyRestricted?: boolean;
  connectionStatus: ConnectionStatus;
  connectionRequestId?: string;
  mutualConnectionsCount?: number;
  connectedAt?: string;
}

export interface ConnectionRequestItem {
  id: string;
  senderId: string;
  recipientId: string;
  note?: string;
  status: ConnectionRequestStatus;
  peer: NetworkUserItem;
  createdAt: string;
  respondedAt?: string;
}

export interface ProfileViewItem {
  id: string;
  viewerId?: string;
  viewerVisibilityMode: ProfileViewVisibility;
  viewerName: string;
  viewerUsername?: string;
  viewerAvatarUrl?: string;
  viewerRole?: AccountRole;
  viewerIndustry?: string;
  dayBucket: string;
  viewedAt: string;
  connectionStatus?: ConnectionStatus;
}

export interface ProfileViewsOverviewResponse {
  totalViewsLast30d: number;
  uniqueViewersLast30d: number;
  myVisibilityMode: ProfileViewVisibility;
  items: ProfileViewItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const JOB_WORK_MODES = ['ONSITE', 'HYBRID', 'REMOTE'] as const;
export type JobWorkMode = (typeof JOB_WORK_MODES)[number];

export const JOB_EMPLOYMENT_TYPES = [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'FREELANCE_RETAINER',
  'INTERNSHIP',
] as const;
export type JobEmploymentType = (typeof JOB_EMPLOYMENT_TYPES)[number];

export const JOB_EXPERIENCE_LEVELS = [
  'ENTRY',
  'MID',
  'SENIOR',
  'LEAD',
  'EXECUTIVE',
] as const;
export type JobExperienceLevel = (typeof JOB_EXPERIENCE_LEVELS)[number];

export const JOB_STATUSES = ['OPEN', 'PAUSED', 'CLOSED', 'REMOVED_BY_ADMIN'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_SALARY_PERIODS = ['MONTHLY', 'ANNUAL', 'PROJECT', 'HOURLY'] as const;
export type JobSalaryPeriod = (typeof JOB_SALARY_PERIODS)[number];

export const JOB_APPLICATION_STATUSES = [
  'APPLIED',
  'SHORTLISTED',
  'INTERVIEW',
  'REJECTED',
  'HIRED',
  'WITHDRAWN',
] as const;
export type JobApplicationStatus = (typeof JOB_APPLICATION_STATUSES)[number];

export interface JobPostingItem {
  id: string;
  posterId: string;
  poster: CreatorSnippet;
  companyName: string;
  title: string;
  description: string;
  workMode: JobWorkMode;
  employmentType: JobEmploymentType;
  experienceLevel: JobExperienceLevel;
  category: string;
  requiredSkills: string[];
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency: string;
  salaryPeriod: JobSalaryPeriod;
  location: UserLocation;
  status: JobStatus;
  applicantsCount: number;
  hasApplied: boolean;
  myApplicationStatus?: JobApplicationStatus;
  moderationReason?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobApplicationItem {
  id: string;
  jobId: string;
  jobTitle?: string;
  companyName?: string;
  applicantId: string;
  applicant?: CreatorSnippet;
  coverNote?: string;
  portfolioUrl?: string;
  expectedCompensation?: string;
  resumeFileName?: string;
  resumeMimeType?: string;
  resumeSizeBytes?: number;
  resumeStorageKey?: string;
  resumeDownloadUrl?: string;
  status: JobApplicationStatus;
  posterNotes?: string;
  appliedAt: string;
  updatedAt: string;
}

export const FEED_POST_FORMATS = ['TEXT', 'MEDIA'] as const;
export type FeedPostFormat = (typeof FEED_POST_FORMATS)[number];

export const FEED_POST_MEDIA_TYPES = ['IMAGE', 'VIDEO'] as const;
export type FeedPostMediaType = (typeof FEED_POST_MEDIA_TYPES)[number];

export const FEED_POST_STATUSES = ['PUBLISHED', 'REMOVED_BY_ADMIN'] as const;
export type FeedPostStatus = (typeof FEED_POST_STATUSES)[number];

export interface FeedPostAttachment {
  id: string;
  mediaType: FeedPostMediaType;
  storageKey: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  url: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface FeedPostItem {
  id: string;
  authorId: string;
  author: CreatorSnippet;
  format: FeedPostFormat;
  title?: string;
  content: string;
  category?: string;
  hashtags: string[];
  externalUrl?: string;
  attachments: FeedPostAttachment[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  isLiked: boolean;
  isFollowingAuthor: boolean;
  status: FeedPostStatus;
  moderationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeedPostCommentItem {
  id: string;
  postId: string;
  authorId: string;
  author: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl?: string;
    isVerified: boolean;
  };
  content: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export const RECOMMENDATION_SECTIONS = [
  'professionals',
  'jobs',
  'projects',
  'business_ideas',
  'reels',
  'posts',
] as const;
export type RecommendationSection = (typeof RECOMMENDATION_SECTIONS)[number];

export const RECOMMENDATION_DISMISS_TARGETS = [
  'PROFILE',
  'JOB',
  'PROJECT',
  'VIDEO',
  'POST',
] as const;
export type RecommendationDismissTarget = (typeof RECOMMENDATION_DISMISS_TARGETS)[number];

export interface RecommendationSectionPage<T = unknown> {
  section: RecommendationSection;
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface RecommendationOverviewResponse {
  profiles: NetworkUserItem[];
  jobs: JobPostingItem[];
  projects: ProjectItem[];
  businessIdeas: VideoItem[];
  posts: FeedPostItem[];
}

export type JobFeedPage = PaginatedResponse<JobPostingItem>;
export type PostFeedCursorPage = CursorPaginatedResponse<FeedPostItem>;
