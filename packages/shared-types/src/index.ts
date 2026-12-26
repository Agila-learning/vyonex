export const ACCOUNT_ROLES = {
  COMPANY_OWNER: 'COMPANY_OWNER',
  PROJECT_OWNER: 'PROJECT_OWNER',
  FREELANCER: 'FREELANCER',
  INFLUENCER: 'INFLUENCER',
  SPONSOR: 'SPONSOR',
  CONTENT_CREATOR: 'CONTENT_CREATOR',
  BRAND_ADVERTISER: 'BRAND_ADVERTISER',
  SPONSORSHIP_MANAGER: 'SPONSORSHIP_MANAGER',
  MARKETING_PARTNER: 'MARKETING_PARTNER',
  CAMPAIGN_MANAGER: 'CAMPAIGN_MANAGER',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[keyof typeof ACCOUNT_ROLES];

export const USER_ASSIGNABLE_ROLES: readonly AccountRole[] = [
  ACCOUNT_ROLES.COMPANY_OWNER,
  ACCOUNT_ROLES.PROJECT_OWNER,
  ACCOUNT_ROLES.FREELANCER,
  ACCOUNT_ROLES.INFLUENCER,
  ACCOUNT_ROLES.SPONSOR,
  ACCOUNT_ROLES.CONTENT_CREATOR,
  ACCOUNT_ROLES.BRAND_ADVERTISER,
  ACCOUNT_ROLES.SPONSORSHIP_MANAGER,
  ACCOUNT_ROLES.MARKETING_PARTNER,
  ACCOUNT_ROLES.CAMPAIGN_MANAGER,
] as const;

export const ROLE_METADATA: Record<
  AccountRole,
  { label: string; description: string; isAdmin: boolean }
> = {
  COMPANY_OWNER: {
    label: 'Company Owner',
    description: 'Manage business presence, publish company updates, and hire talent.',
    isAdmin: false,
  },
  PROJECT_OWNER: {
    label: 'Project Owner',
    description: 'Post business projects, review proposals, and manage project milestones.',
    isAdmin: false,
  },
  FREELANCER: {
    label: 'Freelancer',
    description: 'Discover business projects, submit proposals, and build client portfolios.',
    isAdmin: false,
  },
  INFLUENCER: {
    label: 'Influencer / Creator',
    description: 'Share business videos, collaborate with sponsors, and earn creator rewards.',
    isAdmin: false,
  },
  SPONSOR: {
    label: 'Sponsor / Advertiser',
    description: 'Launch targeted business campaigns and partner with industry creators.',
    isAdmin: false,
  },
  CONTENT_CREATOR: {
    label: 'Content Creator',
    description: 'Produce business media, showcase creator portfolios, and partner with brands.',
    isAdmin: false,
  },
  BRAND_ADVERTISER: {
    label: 'Brand / Advertiser',
    description: 'Operate an official brand presence, publish sponsorship briefs, and hire creators.',
    isAdmin: false,
  },
  SPONSORSHIP_MANAGER: {
    label: 'Sponsorship Manager',
    description: 'Manage brand-creator negotiations, deliverables, approvals, and payouts.',
    isAdmin: false,
  },
  MARKETING_PARTNER: {
    label: 'Marketing Partner',
    description: 'Collaborate on growth campaigns, affiliate distribution, and co-marketing.',
    isAdmin: false,
  },
  CAMPAIGN_MANAGER: {
    label: 'Campaign Manager',
    description: 'Coordinate sponsorship execution, timelines, submissions, and reporting.',
    isAdmin: false,
  },
  SUPER_ADMIN: {
    label: 'Super Admin',
    description: 'Platform-wide governance, moderation, RBAC, and operational oversight.',
    isAdmin: true,
  },
};

export const PERMISSIONS = {
  USER_READ_SELF: 'user:read:self',
  USER_UPDATE_SELF: 'user:update:self',
  ROLE_SWITCH_SELF: 'role:switch:self',
  ROLE_SELF_ASSIGN: 'role:self_assign',
  VIDEO_CREATE: 'video:create',
  VIDEO_MODERATE: 'video:moderate',
  PROJECT_CREATE: 'project:create',
  PROJECT_APPLY: 'project:apply',
  PROJECT_MANAGE: 'project:manage',
  CAMPAIGN_CREATE: 'campaign:create',
  CAMPAIGN_APPLY: 'campaign:apply',
  CAMPAIGN_MANAGE: 'campaign:manage',
  CAMPAIGN_MODERATE: 'campaign:moderate',
  AFFILIATE_MANAGE: 'affiliate:manage',
  ADMIN_DASHBOARD_VIEW: 'admin:dashboard:view',
  ADMIN_USER_READ: 'admin:user:read',
  ADMIN_USER_UPDATE: 'admin:user:update',
  ADMIN_USER_SUSPEND: 'admin:user:suspend',
  ADMIN_USER_VERIFY: 'admin:user:verify',
  ADMIN_ROLE_MANAGE: 'admin:role:manage',
  ADMIN_AUDIT_VIEW: 'admin:audit:view',
  ADMIN_SETTINGS_MANAGE: 'admin:settings:manage',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'PENDING_VERIFICATION';
export type AuthProviderType = 'EMAIL' | 'MOBILE_OTP' | 'GOOGLE' | 'APPLE';
export type TokenScope = 'USER' | 'ADMIN';

import type { IndiaEligibilityStatus } from './phase1India';

export interface UserLocation {
  country?: string;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  avatarUrl?: string;
  businessName?: string;
  industry?: string;
  bio?: string;
  website?: string;
  location: UserLocation;
  preferredLanguage: string;
  interests: string[];
  skills: string[];
  roles: AccountRole[];
  activeRole: AccountRole;
  status: AccountStatus;
  isVerified: boolean;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  onboardingCompleted: boolean;
  indiaEligibilityStatus?: IndiaEligibilityStatus;
  projectPublishingSuspended?: boolean;
  campaignPublishingSuspended?: boolean;
  messagingSuspended?: boolean;
  privacyConsentVersion?: string;
  privacyConsentAcceptedAt?: string;
  deletionRequestedAt?: string;
  deletionScheduledAt?: string;
  adminMfaEnabled?: boolean;
  authProviders: AuthProviderType[];
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface AuthSessionResponse {
  user: UserProfile;
  tokens: AuthTokens;
  scope: TokenScope;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T;
  requestId?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  code: string;
  errors?: ApiErrorDetail[];
  requestId?: string;
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  database: {
    status: 'connected' | 'connecting' | 'disconnected' | 'disconnecting';
    readyState: number;
  };
  timestamp: string;
}

export interface RoleDefinition {
  id: string;
  key: AccountRole;
  name: string;
  description: string;
  permissions: PermissionKey[];
  isSystem: boolean;
  isAdminRole: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PermissionDefinition {
  id: string;
  key: PermissionKey;
  module: string;
  description: string;
}

export interface AdminDashboardSummary {
  users: {
    total: number;
    active: number;
    suspended: number;
    blocked: number;
    verified: number;
    newLast7Days: number;
    byRole: Record<AccountRole, number>;
  };
  security: {
    activeSessions: number;
    recentAuditEvents24h: number;
  };
  upcomingModules: {
    note: string;
    videosReady: boolean;
    projectsReady: boolean;
    subscriptionsReady: boolean;
    rewardsReady: boolean;
  };
}

export interface AdminAuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface PlatformPoliciesSummary {
  versions: {
    privacyPolicy: string;
    termsAndConditions: string;
    communityGuidelines: string;
    refundPolicy: string;
    aiDisclosure: string;
  };
  legalReviewNotice: string;
  subscriptionTerms: string;
  aiDisclosure: string;
  dataRetention: string;
}

export interface PrivacyConsentRecord {
  privacyConsentVersion?: string;
  privacyConsentAcceptedAt?: string;
}

export interface AccountDeletionResponse {
  requested: boolean;
  deletionRequestedAt: string;
  deletionScheduledAt: string;
  complianceNote: string;
}

export interface AdminMfaSetupResponse {
  secret: string;
  otpauthUrl: string;
  enabled: boolean;
}

export interface AdminOperationsHealthResponse {
  environment: string;
  instanceId: string;
  uptimeSeconds: number;
  memoryMb: {
    rss: number;
    heapUsed: number;
  };
  database: {
    status: string;
    readyState: number;
  };
  storage?: {
    driver: 'local' | 's3';
    status: 'ok' | 'degraded';
  };
  monitoring: {
    totalRequests: number;
    total5xxErrors: number;
    authFailuresLast15m: number;
    paymentFailuresLast1h: number;
    lastErrorAt?: string;
  };
  workers: Array<{
    workerKey: string;
    instanceId: string;
    status: string;
    lastHeartbeatAt: string;
    processedCount: number;
    failedCount: number;
    lastErrorMessage?: string;
  }>;
  queues: {
    translationQueued: number;
    translationFailed: number;
  };
}

export interface NotificationPreferences {
  socialInteractions: boolean;
  projectUpdates: boolean;
  leadAlerts: boolean;
  sponsorshipUpdates: boolean;
  translationUpdates: boolean;
  rewardUpdates: boolean;
  billingAndSecurity: boolean;
  marketingEmails: boolean;
}

export * from './phase1India';
export * from './phase2';
export * from './phase2Commission';
export * from './phase3';
export * from './phase3Crm';
export * from './phase4';
export * from './phase5';
export * from './phase6a';
export * from './phase6b';
export * from './phase6c';
