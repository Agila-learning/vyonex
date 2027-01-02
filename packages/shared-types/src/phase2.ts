import { AccountRole, UserLocation } from './index';
import type {
  IdentityVerificationStatus,
  PublicRoleVerificationSummary,
} from './stage13Verification';
import type {
  BusinessCategoryItem,
  BusinessOperatingAddress,
  BusinessProfileType,
  BusinessServiceAreas,
  BusinessVerificationStatus,
  IndiaEligibilityStatus,
} from './phase1India';

export const VIDEO_CATEGORIES = [
  'Startup Ideas',
  'Business Opportunities',
  'Technology',
  'IT Projects',
  'Entrepreneurship',
  'Digital Marketing',
  'Finance',
  'Manufacturing',
  'Agriculture',
  'Education',
  'Freelancing',
  'Product Innovation',
  'Business Case Studies',
  'Franchise Opportunities',
  'Career Development',
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export const SUPPORTED_LANGUAGES = [
  'English',
  'Tamil',
  'Hindi',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Urdu',
  'Bengali',
  'Gujarati',
  'Punjabi',
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const VIDEO_STATUSES = [
  'DRAFT',
  'UPLOADING',
  'PROCESSING',
  'PENDING_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'REJECTED',
  'REMOVED',
  'ARCHIVED',
  'FAILED',
] as const;

export type VideoStatus = (typeof VIDEO_STATUSES)[number];
export type VideoProcessingStatus = 'NONE' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type VideoFeedTab =
  | 'for_you'
  | 'following'
  | 'trending'
  | 'business_ideas'
  | 'technology'
  | 'projects'
  | 'learning';

export interface SocialLinks {
  linkedin?: string;
  twitter?: string;
  youtube?: string;
  instagram?: string;
  github?: string;
  website?: string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  description?: string;
  url?: string;
  imageUrl?: string;
  category?: string;
  year?: number;
}

export interface CompanyDetails {
  companyName?: string;
  registrationType?: string;
  teamSize?: string;
  foundedYear?: number;
  headquarters?: string;
  gstOrTaxId?: string;
}

export const PROFILE_VISIBILITY_MODES = [
  'PUBLIC',
  'FOLLOWERS_ONLY',
  'CONNECTIONS_ONLY',
  'PRIVATE',
] as const;
export type ProfileVisibilityMode = (typeof PROFILE_VISIBILITY_MODES)[number];

export interface ProfilePrivacySettings {
  showEmail: boolean;
  showPhone: boolean;
  allowMessagesFrom: 'EVERYONE' | 'CONNECTIONS_ONLY' | 'FOLLOWERS' | 'NONE';
  profileViewVisibility?: 'FULL' | 'ROLE_SUMMARY' | 'PRIVATE';
  profileVisibility?: ProfileVisibilityMode;
  showPortfolio?: boolean;
  showServices?: boolean;
  showAvailability?: boolean;
  showLocationDetails?: boolean;
}

export interface ProfessionalProfile {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  headline?: string;
  about?: string;
  bio?: string;
  servicesOffered?: string[];
  openToWork?: boolean;
  location: UserLocation;
  professionalCategory?: string;
  industry?: string;
  skills: string[];
  companyDetails?: CompanyDetails;
  website?: string;
  socialLinks: SocialLinks;
  portfolio: PortfolioItem[];
  followersCount: number;
  followingCount: number;
  connectionsCount?: number;
  publishedVideosCount: number;
  roles: AccountRole[];
  activeRole: AccountRole;
  isVerified: boolean;
  identityVerificationStatus?: IdentityVerificationStatus;
  roleVerifications?: PublicRoleVerificationSummary[];
  businessProfileType?: BusinessProfileType;
  businessCategorySlug?: string;
  businessSubcategory?: string;
  productsAndServices?: string[];
  operatingAddress?: BusinessOperatingAddress;
  serviceAreas?: BusinessServiceAreas;
  businessIntroVideoId?: string;
  businessVerificationStatus?: BusinessVerificationStatus;
  businessVerificationNotes?: string;
  indiaEligibilityStatus?: IndiaEligibilityStatus;
  privacy: ProfilePrivacySettings;
  statusMessage?: string;
  statusEmoji?: string;
  statusUpdatedAt?: string;
  statusExpiresAt?: string;
  availability?: 'AVAILABLE' | 'BUSY' | 'DO_NOT_DISTURB' | 'AWAY' | 'ON_LEAVE' | 'OFFLINE';
  email?: string;
  phoneNumber?: string;
  isFollowing?: boolean;
  isBlockedByMe?: boolean;
  privacyRestricted?: boolean;
  connectionStatus?: 'NONE' | 'PENDING_SENT' | 'PENDING_RECEIVED' | 'CONNECTED';
  connectionRequestId?: string;
  mutualConnectionsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorSnippet {
  id: string;
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  businessName?: string;
  activeRole: AccountRole;
  isVerified: boolean;
  rewardLevel?: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM' | 'DIAMOND';
  rewardBadgeVisible?: boolean;
}

export interface VideoItem {
  id: string;
  creatorId: string;
  creator: CreatorSnippet;
  title: string;
  description: string;
  category: VideoCategory;
  hashtags: string[];
  originalLanguage: string;
  status: VideoStatus;
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSeconds: number;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  processingStatus?: VideoProcessingStatus;
  processingError?: string;
  processingAttempts?: number;
  fileSizeBytes: number;
  mimeType?: string;
  storageKey?: string;
  storageProvider: 'local' | 's3' | 'cloudinary';
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  viewsCount: number;
  impressionsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  isFollowingCreator: boolean;
  rejectionReason?: string;
  moderationNotes?: string;
  appealMessage?: string;
  enquiriesEnabled?: boolean;
  translationEnabled?: boolean;
  detectedLanguageCode?: string;
  availableSubtitleLanguages?: string[];
  availableAudioLanguages?: string[];
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CursorPaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ModerationHistoryEntry {
  id: string;
  videoId: string;
  actorId: string;
  actorEmail: string;
  fromStatus: VideoStatus;
  toStatus: VideoStatus;
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REMOVE' | 'APPEAL' | 'PROCESS_COMPLETE';
  reason?: string;
  notes?: string;
  createdAt: string;
}

export interface VideoCommentItem {
  id: string;
  videoId: string;
  authorId: string;
  author: {
    id: string;
    fullName: string;
    username: string;
    avatarUrl?: string;
    isVerified: boolean;
  };
  parentCommentId?: string | null;
  content: string;
  likesCount: number;
  repliesCount: number;
  isLiked: boolean;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUserItem {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  businessName?: string;
  industry?: string;
  activeRole: AccountRole;
  isVerified: boolean;
  followersCount: number;
  isFollowing: boolean;
  privacyRestricted?: boolean;
}

export interface BlockedUserItem {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  reason?: string;
  blockedAt: string;
}

export interface ChunkedUploadInitResponse {
  sessionId: string;
  videoId: string;
  chunkSizeBytes: number;
  totalChunks: number;
  maxFileSizeBytes: number;
  expiresAt: string;
}

export interface ChunkedUploadChunkResponse {
  sessionId: string;
  chunkIndex: number;
  receivedChunks: number;
  totalChunks: number;
  uploadedBytes: number;
  duplicate: boolean;
}

export type VideoAnalyticsEventType =
  | 'IMPRESSION'
  | 'START'
  | 'QUALIFIED_VIEW'
  | 'HEARTBEAT'
  | 'COMPLETE';

export interface VideoAnalyticsSummary {
  videoId: string;
  impressions: number;
  starts: number;
  qualifiedViews: number;
  totalWatchDurationSeconds: number;
  avgWatchDurationSeconds: number;
  completionRate: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
}

export interface PlatformVideoAnalyticsSummary {
  totalVideos: number;
  pendingReviewCount: number;
  publishedCount: number;
  rejectedCount: number;
  removedCount: number;
  totalImpressions: number;
  totalQualifiedViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgCompletionRate: number;
  topCategories: Array<{ category: string; count: number; views: number }>;
}

export type ContentReportTargetType = 'VIDEO' | 'COMMENT' | 'PROFILE' | 'STORY' | 'POST' | 'JOB';
export type ContentReportStatus = 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';

export interface ContentReportItem {
  id: string;
  reporterId: string;
  reporterEmail?: string;
  targetType: ContentReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
  status: ContentReportStatus;
  resolutionNotes?: string;
  createdAt: string;
}

export interface DiscoverResponse {
  videos: VideoItem[];
  trendingVideos: VideoItem[];
  popularCreators: ProfessionalProfile[];
  newBusinesses: ProfessionalProfile[];
  recommendedVideos: VideoItem[];
  recentVideos: VideoItem[];
  trendingHashtags: Array<{ tag: string; usageCount: number }>;
  categories: readonly VideoCategory[];
  businessCategories?: BusinessCategoryItem[];
  matchedBusinesses?: ProfessionalProfile[];
}

export type NotificationType =
  | 'NEW_FOLLOWER'
  | 'VIDEO_LIKE'
  | 'VIDEO_COMMENT'
  | 'COMMENT_REPLY'
  | 'VIDEO_APPROVED'
  | 'VIDEO_REJECTED'
  | 'VIDEO_PUBLISHED'
  | 'VIDEO_REPORTED'
  | 'ADMIN_MODERATION'
  | 'PROPOSAL_RECEIVED'
  | 'PROPOSAL_SHORTLISTED'
  | 'PROPOSAL_ACCEPTED'
  | 'PROPOSAL_REJECTED'
  | 'INTERVIEW_REQUESTED'
  | 'INVITATION_RECEIVED'
  | 'TASK_ASSIGNED'
  | 'MILESTONE_SUBMITTED'
  | 'MILESTONE_APPROVED'
  | 'MILESTONE_REJECTED'
  | 'PROJECT_COMMISSION_AGREEMENT'
  | 'MILESTONE_PAYMENT_VERIFIED'
  | 'MILESTONE_REFUND_UPDATED'
  | 'PROJECT_COMPLETED'
  | 'LEAD_ENQUIRY_RECEIVED'
  | 'LEAD_ASSIGNED'
  | 'LEAD_FOLLOWUP_REMINDER'
  | 'LEAD_STATUS_UPDATED'
  | 'LEAD_CONVERTED'
  | 'PROJECT_ADMIN_ACTION'
  | 'NEW_DIRECT_MESSAGE'
  | 'NEW_PROJECT_MESSAGE'
  | 'MESSAGING_ADMIN_ACTION'
  | 'CAMPAIGN_APPROVED'
  | 'CAMPAIGN_REJECTED'
  | 'CAMPAIGN_PUBLISHED'
  | 'CAMPAIGN_APPLICATION_RECEIVED'
  | 'CAMPAIGN_APPLICATION_STATUS'
  | 'CAMPAIGN_INVITATION_RECEIVED'
  | 'CAMPAIGN_NEGOTIATION_UPDATE'
  | 'CAMPAIGN_AGREEMENT_ACCEPTED'
  | 'CAMPAIGN_DELIVERABLE_ASSIGNED'
  | 'CAMPAIGN_SUBMISSION_RECEIVED'
  | 'CAMPAIGN_SUBMISSION_REVIEWED'
  | 'CAMPAIGN_PAYMENT_UPDATED'
  | 'AFFILIATE_COMMISSION_UPDATED'
  | 'CAMPAIGN_COMPLETED'
  | 'CAMPAIGN_ADMIN_ACTION'
  | 'TRIAL_STARTED'
  | 'TRIAL_ENDING_SOON'
  | 'TRIAL_EXPIRED'
  | 'PAYMENT_AUTH_PENDING'
  | 'MANDATE_ACTIVATED'
  | 'SUBSCRIPTION_ACTIVATED'
  | 'PAYMENT_SUCCESS'
  | 'RENEWAL_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'MANDATE_REVOKED'
  | 'RETRY_REQUIRED'
  | 'GRACE_PERIOD_STARTED'
  | 'CANCELLATION_REQUESTED'
  | 'SUBSCRIPTION_RENEWAL_REMINDER'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_EXPIRED'
  | 'REFUND_INITIATED'
  | 'REFUND_COMPLETED'
  | 'TRANSLATION_JOB_COMPLETED'
  | 'TRANSLATION_JOB_FAILED'
  | 'TRANSLATION_LOW_CONFIDENCE'
  | 'TRANSLATION_REPORTED'
  | 'TRANSLATION_ADMIN_ACTION'
  | 'REWARD_POINTS_EARNED'
  | 'REWARD_POINTS_PENDING'
  | 'REWARD_POINTS_APPROVED'
  | 'REWARD_LEVEL_UPGRADED'
  | 'ACHIEVEMENT_UNLOCKED'
  | 'REWARD_REDEMPTION_UPDATED'
  | 'REWARD_COUPON_ISSUED'
  | 'REFERRAL_QUALIFIED'
  | 'EXPERIENCE_APPLICATION_UPDATED'
  | 'REWARD_FRAUD_ALERT'
  | 'REWARD_POINTS_EXPIRING'
  | 'STORY_LIKE'
  | 'STORY_ADMIN_ACTION'
  | 'SCRATCH_CARD_UNLOCKED'
  | 'CONNECTION_REQUEST_RECEIVED'
  | 'CONNECTION_ACCEPTED'
  | 'PROFILE_VIEWED'
  | 'JOB_APPLICATION_RECEIVED'
  | 'JOB_APPLICATION_STATUS'
  | 'POST_LIKE'
  | 'POST_COMMENT'
  | 'POST_ADMIN_ACTION'
  | 'JOB_ADMIN_ACTION';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId?: string;
  actorName?: string;
  actorAvatarUrl?: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?:
    | 'VIDEO'
    | 'COMMENT'
    | 'PROFILE'
    | 'REPORT'
    | 'PROJECT'
    | 'APPLICATION'
    | 'MILESTONE'
    | 'TASK'
    | 'CONVERSATION'
    | 'MESSAGE'
    | 'CAMPAIGN'
    | 'CAMPAIGN_APPLICATION'
    | 'CAMPAIGN_NEGOTIATION'
    | 'CAMPAIGN_SUBMISSION'
    | 'CAMPAIGN_PAYMENT'
    | 'AFFILIATE_COMMISSION'
    | 'SUBSCRIPTION'
    | 'SUBSCRIPTION_PAYMENT'
    | 'SUBSCRIPTION_MANDATE'
    | 'SUBSCRIPTION_REFUND'
    | 'SUBSCRIPTION_INVOICE'
    | 'VIDEO_TRANSLATION'
    | 'TRANSLATION_JOB'
    | 'REWARD_WALLET'
    | 'REWARD_REDEMPTION'
    | 'REWARD_COUPON'
    | 'REWARD_ACHIEVEMENT'
    | 'REFERRAL'
    | 'REWARD_EXPERIENCE'
    | 'LEAD'
    | 'ROLE_VERIFICATION'
    | 'STORY'
    | 'SCRATCH_CARD'
    | 'CONNECTION_REQUEST'
    | 'PROFILE_VIEW'
    | 'JOB'
    | 'JOB_APPLICATION'
    | 'POST';
  entityId?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface VideoTranslationAsset {
  id: string;
  videoId: string;
  language: string;
  status: 'PENDING' | 'READY' | 'FAILED';
  transcriptUrl?: string;
  subtitleUrl?: string;
  translatedAudioUrl?: string;
}
