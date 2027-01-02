import {
  AccountDeletionResponse,
  AccountRole,
  AccountStatus,
  AdminAuditLogEntry,
  AdminDashboardSummary,
  AdminVisualAnalyticsResponse,
  AdminAnalyticsRange,
  AdminLeadAnalyticsSummary,
  AdminLeadSummaryItem,
  AdminMessagingAnalyticsSummary,
  AdminMfaSetupResponse,
  AdminOperationsHealthResponse,
  AdminProjectAnalyticsSummary,
  AdminRewardAnalyticsSummary,
  AdminSponsorshipAnalyticsSummary,
  AdminSubscriptionAnalyticsSummary,
  AdminTranslationAnalyticsSummary,
  AffiliateCommissionItem,
  AffiliateLinkItem,
  AffiliateProgramItem,
  ApiErrorDetail,
  ApiErrorResponse,
  ApiResponse,
  ApplicationStatus,
  AuthSessionResponse,
  AuthTokens,
  BlockedUserItem,
  BrandAnalyticsDashboard,
  BrandProfileItem,
  BusinessCategoryItem,
  BusinessLeadItem,
  BusinessProfileType,
  BusinessTeamMemberItem,
  BusinessVerificationStatus,
  CampaignAgreementItem,
  CampaignAnalyticsDetail,
  CampaignApplicationItem,
  CampaignApplicationStatus,
  CampaignAttachment,
  CampaignCollaborationItem,
  CampaignCompensationType,
  CampaignDeliverableItem,
  CampaignDiscoverySection,
  CampaignInvitationItem,
  CampaignNegotiationItem,
  CampaignPaymentItem,
  CampaignPaymentStatus,
  CampaignReportItem,
  CampaignStatus,
  CampaignSubmissionItem,
  CampaignWorkMode,
  ChunkedUploadChunkResponse,
  ChunkedUploadInitResponse,
  CommissionPaymentType,
  CommissionStatus,
  CompensationType,
  ContentReportItem,
  ContentReportStatus,
  ContentReportTargetType,
  ConversationItem,
  CreateEnquiryPayload,
  CreateSubscriptionCheckoutResult,
  CreatorAnalyticsDashboard,
  CreatorProfileItem,
  CursorPaginatedResponse,
  CustomerEnquiryItem,
  DeliverableStatus,
  DiscoverResponse,
  ExperienceLevel,
  ExperienceAppStatus,
  FeatureEntitlementRule,
  FollowUserItem,
  FraudCaseStatus,
  HealthCheckResponse,
  IndiaEligibilityStatus,
  IndiaLocationItem,
  InitiateMilestonePaymentResult,
  LanguagePreferenceItem,
  LeadActivityItem,
  LeadAnalyticsOverviewResponse,
  LeadDetailResponse,
  LeadEnquirySettingsItem,
  LeadFollowUpType,
  LeadPriority,
  LeadReportItem,
  LeadSource,
  LeadStatus,
  MessageAttachment,
  MessageDeleteMode,
  MessageItem,
  MessageReportItem,
  MessageType,
  MilestoneStatus,
  ModerationHistoryEntry,
  NotificationItem,
  NotificationPreferences,
  PaginatedResponse,
  PaymentMethodCategory,
  PermissionDefinition,
  PermissionKey,
  PlatformPoliciesConfig,
  PlatformPoliciesSummary,
  PlatformVideoAnalyticsSummary,
  PredefinedReaction,
  PrivacyConsentRecord,
  ProfessionalProfile,
  ProjectApplicationItem,
  ProjectAttachment,
  ProjectCollaboratorItem,
  ProjectCommissionAgreementItem,
  ProjectCommissionConfigItem,
  ProjectCommissionDisclosureResponse,
  ProjectCommissionLedgerItem,
  ProjectDetailResponse,
  ProjectDiscoverySection,
  ProjectFinancialSummaryResponse,
  ProjectInvitationItem,
  ProjectItem,
  ProjectMilestoneItem,
  ProjectParticipationRole,
  ProjectPaymentRefundItem,
  ProjectPaymentStatus,
  ProjectPaymentTransactionItem,
  ProjectPlatformConfig,
  ProjectRefundStatus,
  ProjectReportItem,
  ProjectStatus,
  ProjectTaskItem,
  ProjectUpdateItem,
  ProjectWorkspaceResponse,
  RedemptionStatus,
  ReferralCampaign,
  ReferralRecord,
  ReferralSummaryResponse,
  RewardAchievement,
  RewardCatalogCategory,
  RewardCatalogItem,
  RewardCoupon,
  RewardDashboardResponse,
  RewardExperienceApplication,
  RewardFraudCase,
  RewardLevelConfig,
  RewardLevelKey,
  RewardPlatformConfig,
  RewardPointRule,
  RewardRedemption,
  RewardScratchCampaignItem,
  RewardTransaction,
  RewardWallet,
  RoleDefinition,
  RoleVerificationEvidenceRef,
  RoleVerificationEvidenceType,
  RoleVerificationPolicy,
  RoleVerificationRecordItem,
  RoleVerificationReviewAction,
  RoleVerificationStatus,
  SocialPlatform,
  SponsorshipCampaignItem,
  SponsorshipPlatformConfigItem,
  StoryFeedGroup,
  StoryHighlightItem,
  StoryItem,
  StoryMediaType,
  StoryPrivacy,
  StoryStatus,
  StoryViewerItem,
  SubscriptionHistoryEntry,
  SubscriptionInvoiceItem,
  SubscriptionMandateItem,
  SubscriptionPaymentItem,
  SubscriptionPlanItem,
  SubscriptionPlanTier,
  SubscriptionPlatformConfigItem,
  SubscriptionRefundItem,
  SubscriptionStatus,
  SubscriptionTrialItem,
  TaskPriority,
  TaskStatus,
  TranscriptVersionItem,
  TranslationJobItem,
  TranslationJobStatus,
  TranslationLanguage,
  TranslationLanguageCode,
  TranslationProviderConfigItem,
  TranslationReportItem,
  TranslationStyle,
  TranslationUsageHistoryItem,
  TranslationUsageSummary,
  TtsVoiceProfile,
  UserAnalyticsOverviewResponse,
  UserEntitlementSnapshot,
  UserPresenceInfo,
  UserProfile,
  UserRewardAchievement,
  UserScratchCardItem,
  UserSubscriptionItem,
  AvailabilityStatus,
  ConnectionRequestItem,
  ConnectionStatus,
  FeedPostAttachment,
  FeedPostCommentItem,
  FeedPostFormat,
  FeedPostItem,
  FeedPostStatus,
  JobApplicationItem,
  JobApplicationStatus,
  JobEmploymentType,
  JobExperienceLevel,
  JobPostingItem,
  JobSalaryPeriod,
  JobStatus,
  JobWorkMode,
  NetworkUserItem,
  ProfileViewVisibility,
  ProfileViewsOverviewResponse,
  ProfileVisibilityMode,
  RecommendationDismissTarget,
  RecommendationOverviewResponse,
  RecommendationSection,
  RecommendationSectionPage,
  UserSelectableAvailability,
  VideoAnalyticsEventType,
  VideoAnalyticsSummary,
  VideoCategory,
  VideoCommentItem,
  VideoFeedTab,
  VideoItem,
  VideoStatus,
  VideoTranscriptItem,
  VideoTranslationItem,
  VideoTranslationOverviewResponse,
  SubtitleCue,
  WorkMode,
} from '@vyonex/shared-types';

export type { AuthTokens };

export interface TokenStorage {
  getTokens(): Promise<AuthTokens | null> | AuthTokens | null;
  setTokens(tokens: AuthTokens): Promise<void> | void;
  clearTokens(): Promise<void> | void;
}

export class MemoryTokenStorage implements TokenStorage {
  private tokens: AuthTokens | null = null;

  getTokens(): AuthTokens | null {
    return this.tokens;
  }

  setTokens(tokens: AuthTokens): void {
    this.tokens = tokens;
  }

  clearTokens(): void {
    this.tokens = null;
  }
}

export class VyonexApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly errors?: ApiErrorDetail[];
  public readonly requestId?: string;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    errors?: ApiErrorDetail[];
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'VyonexApiError';
    this.status = params.status;
    this.code = params.code;
    this.errors = params.errors;
    this.requestId = params.requestId;
  }
}

export interface VyonexClientConfig {
  baseUrl: string;
  timeoutMs?: number;
  tokenStorage?: TokenStorage;
  onAuthFailure?: () => void;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  phoneNumber?: string;
  preferredLanguage?: string;
  referralCode?: string;
  sendEmailOtp?: boolean;
  roles?: AccountRole[];
}

export interface LoginPayload {
  email: string;
  password: string;
  mfaCode?: string;
}

export interface AdminRegisterPayload {
  fullName: string;
  email: string;
  password: string;
  inviteCode?: string;
}

export interface AdminBootstrapStatusResponse {
  hasSuperAdmin: boolean;
  inviteRequired: boolean;
}

export interface UpdateProfilePayload {
  fullName?: string;
  phoneNumber?: string;
  businessName?: string;
  industry?: string;
  bio?: string;
  website?: string;
  preferredLanguage?: string;
  location?: {
    country?: string;
    state?: string;
    district?: string;
    city?: string;
    pinCode?: string;
  };
  interests?: string[];
  skills?: string[];
  onboardingCompleted?: boolean;
}

export interface AdminUserQuery {
  page?: number;
  limit?: number;
  search?: string;
  role?: AccountRole;
  status?: AccountStatus;
}

export interface AdminUpdateUserPayload {
  fullName?: string;
  status?: AccountStatus;
  isVerified?: boolean;
  roles?: AccountRole[];
  reason?: string;
}

export interface CreateVideoPayload {
  title: string;
  description: string;
  category: VideoCategory;
  hashtags?: string[];
  originalLanguage?: string;
  durationSeconds?: number;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  enquiriesEnabled?: boolean;
}

export interface UpdateVideoPayload {
  title?: string;
  description?: string;
  category?: VideoCategory;
  hashtags?: string[];
  originalLanguage?: string;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  status?: 'ARCHIVED';
  enquiriesEnabled?: boolean;
}

export interface VideoFeedQuery {
  tab?: VideoFeedTab;
  cursor?: string;
  limit?: number;
  category?: VideoCategory;
  language?: string;
}

export interface DiscoverQueryParams {
  q?: string;
  type?: 'all' | 'videos' | 'users' | 'companies' | 'businesses' | 'hashtags';
  category?: VideoCategory;
  businessCategory?: string;
  businessProfileType?: BusinessProfileType;
  productOrService?: string;
  industry?: string;
  location?: string;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
  indiaOnly?: boolean;
  language?: string;
  role?: AccountRole;
  limit?: number;
}

export interface ProjectDiscoveryQuery {
  section?: ProjectDiscoverySection;
  q?: string;
  category?: string;
  industry?: string;
  location?: string;
  state?: string;
  district?: string;
  pinCode?: string;
  workMode?: WorkMode;
  compensationType?: CompensationType;
  experienceLevel?: ExperienceLevel;
  skill?: string;
  duration?: string;
  minBudget?: number;
  maxBudget?: number;
  status?: 'PUBLISHED' | 'IN_PROGRESS' | 'COMPLETED';
  sort?: 'recent' | 'budget_high' | 'applicants' | 'deadline';
  page?: number;
  limit?: number;
}

export interface CreateProjectPayload {
  title: string;
  shortDescription: string;
  detailedDescription: string;
  category: string;
  industry?: string;
  requiredSkills?: string[];
  location?: { country?: string; state?: string; district?: string; city?: string; pinCode?: string };
  workMode?: WorkMode;
  budgetRange?: { min?: number; max?: number; currency?: string };
  compensationType?: CompensationType;
  expectedDuration: string;
  collaboratorsNeeded?: number;
  requiredRoles: ProjectParticipationRole[];
  experienceLevel?: ExperienceLevel;
  startDate?: string;
  applicationDeadline?: string;
  attachments?: Array<Omit<ProjectAttachment, 'id'> & { id?: string }>;
  visibility?: 'PUBLIC' | 'INVITE_ONLY' | 'PRIVATE';
  status?: 'DRAFT' | 'PUBLISHED';
  allowMultipleApplicationsPerUser?: boolean;
  commissionRequiredForAcceptance?: boolean;
}

export interface SubmitProjectApplicationPayload {
  appliedRole: ProjectParticipationRole;
  introduction: string;
  relevantExperience: string;
  portfolioLinks?: string[];
  attachments?: Array<Omit<ProjectAttachment, 'id'> & { id?: string }>;
  expectedCompensation?: string;
  availability: string;
}

export class VyonexApiClient {
  private baseUrl: string;
  private timeoutMs: number;
  private tokenStorage: TokenStorage;
  private onAuthFailure?: () => void;
  private refreshInFlight: Promise<AuthTokens | null> | null = null;

  constructor(config: VyonexClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? 25000;
    this.tokenStorage = config.tokenStorage ?? new MemoryTokenStorage();
    this.onAuthFailure = config.onAuthFailure;
  }

  public setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public async setTokens(tokens: AuthTokens): Promise<void> {
    await this.tokenStorage.setTokens(tokens);
  }

  public async getTokens(): Promise<AuthTokens | null> {
    return this.tokenStorage.getTokens();
  }

  public async clearTokens(): Promise<void> {
    await this.tokenStorage.clearTokens();
  }

  private async request<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
      body?: unknown;
      auth?: boolean;
      retryOnUnauthorized?: boolean;
      headers?: Record<string, string>;
    } = {},
  ): Promise<ApiResponse<T>> {
    const method = options.method ?? 'GET';
    const requiresAuth = options.auth ?? true;
    const retryOnUnauthorized = options.retryOnUnauthorized ?? true;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...options.headers,
      };

      const isFormData =
        typeof FormData !== 'undefined' && options.body instanceof FormData;

      if (options.body !== undefined && !isFormData) {
        headers['Content-Type'] = 'application/json';
      }

      if (requiresAuth) {
        const tokens = await this.tokenStorage.getTokens();
        if (tokens?.accessToken) {
          headers.Authorization = `Bearer ${tokens.accessToken}`;
        }
      }

      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body:
          options.body === undefined
            ? undefined
            : isFormData
              ? (options.body as FormData)
              : JSON.stringify(options.body),
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsed: ApiResponse<T> | ApiErrorResponse | null = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as ApiResponse<T> | ApiErrorResponse;
        } catch {
          parsed = null;
        }
      }

      if (response.status === 401 && requiresAuth && retryOnUnauthorized) {
        const refreshed = await this.tryRefreshTokens();
        if (refreshed) {
          return this.request<T>(path, { ...options, retryOnUnauthorized: false });
        }
      }

      if (!response.ok) {
        const errPayload = parsed as ApiErrorResponse | null;
        throw new VyonexApiError({
          status: response.status,
          code: errPayload?.code ?? 'API_ERROR',
          message: errPayload?.message ?? `Request failed with status ${response.status}`,
          errors: errPayload?.errors,
          requestId: errPayload?.requestId,
        });
      }

      if (!parsed) {
        throw new VyonexApiError({
          status: response.status,
          code: 'INVALID_RESPONSE',
          message: 'Server returned an empty or invalid JSON response.',
        });
      }

      return parsed as ApiResponse<T>;
    } catch (error) {
      if (error instanceof VyonexApiError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new VyonexApiError({
          status: 408,
          code: 'REQUEST_TIMEOUT',
          message: `Request timed out after ${this.timeoutMs}ms`,
        });
      }
      throw new VyonexApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Unable to reach VYONEX backend',
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  public async uploadFormData<T>(
    path: string,
    formData: FormData,
    onProgress?: (percent: number) => void,
  ): Promise<ApiResponse<T>> {
    if (typeof XMLHttpRequest !== 'undefined' && onProgress) {
      const tokens = await this.tokenStorage.getTokens();
      return new Promise<ApiResponse<T>>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${this.baseUrl}${path}`);
        if (tokens?.accessToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${tokens.accessToken}`);
        }
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText) as ApiResponse<T> | ApiErrorResponse;
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed as ApiResponse<T>);
            } else {
              const err = parsed as ApiErrorResponse;
              reject(
                new VyonexApiError({
                  status: xhr.status,
                  code: err.code ?? 'UPLOAD_FAILED',
                  message: err.message ?? 'Upload failed',
                  errors: err.errors,
                }),
              );
            }
          } catch {
            reject(
              new VyonexApiError({
                status: xhr.status,
                code: 'INVALID_RESPONSE',
                message: 'Invalid upload response from server',
              }),
            );
          }
        };
        xhr.onerror = () =>
          reject(
            new VyonexApiError({
              status: 0,
              code: 'NETWORK_ERROR',
              message: 'Network error during file upload',
            }),
          );
        xhr.send(formData);
      });
    }

    return this.request<T>(path, { method: 'POST', body: formData });
  }

  private async tryRefreshTokens(): Promise<AuthTokens | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      try {
        const existing = await this.tokenStorage.getTokens();
        if (!existing?.refreshToken) {
          await this.tokenStorage.clearTokens();
          this.onAuthFailure?.();
          return null;
        }

        const res = await this.request<AuthTokens>('/auth/refresh', {
          method: 'POST',
          body: { refreshToken: existing.refreshToken },
          auth: false,
          retryOnUnauthorized: false,
        });

        await this.tokenStorage.setTokens(res.data);
        return res.data;
      } catch {
        await this.tokenStorage.clearTokens();
        this.onAuthFailure?.();
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  public readonly health = {
    check: () => this.request<HealthCheckResponse>('/health', { auth: false }),
  };

  public readonly auth = {
    register: async (payload: RegisterPayload) => {
      const res = await this.request<AuthSessionResponse>('/auth/register', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      await this.tokenStorage.setTokens(res.data.tokens);
      return res;
    },
    login: async (payload: LoginPayload) => {
      const res = await this.request<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      await this.tokenStorage.setTokens(res.data.tokens);
      return res;
    },
    refresh: async (refreshToken: string) => {
      const res = await this.request<AuthTokens>('/auth/refresh', {
        method: 'POST',
        body: { refreshToken },
        auth: false,
        retryOnUnauthorized: false,
      });
      await this.tokenStorage.setTokens(res.data);
      return res;
    },
    logout: async (pushToken?: string) => {
      const existing = await this.tokenStorage.getTokens();
      try {
        return await this.request<{ loggedOut: boolean }>('/auth/logout', {
          method: 'POST',
          body: {
            ...(existing?.refreshToken ? { refreshToken: existing.refreshToken } : {}),
            ...(pushToken ? { pushToken } : {}),
          },
        });
      } finally {
        await this.tokenStorage.clearTokens();
      }
    },
    logoutAll: async () => {
      try {
        return await this.request<{ revokedSessions: number }>('/auth/logout-all', {
          method: 'POST',
        });
      } finally {
        await this.tokenStorage.clearTokens();
      }
    },
    me: () => this.request<{ user: UserProfile; permissions: PermissionKey[] }>('/auth/me'),
    forgotPassword: (email: string) =>
      this.request<{ accepted: boolean; resetTokenPreview?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        auth: false,
      }),
    resetPassword: (token: string, newPassword: string) =>
      this.request<{ reset: boolean }>('/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword },
        auth: false,
      }),
    verifyEmail: (token: string) =>
      this.request<{ verified: boolean }>('/auth/verify-email', {
        method: 'POST',
        body: { token },
        auth: false,
      }),
    resendVerification: (email?: string) =>
      this.request<{ accepted: boolean; alreadyVerified: boolean; cooldownActive?: boolean }>(
        '/auth/resend-verification',
        {
          method: 'POST',
          body: email ? { email } : {},
        },
      ),
    requestEmailOtp: () =>
      this.request<{
        accepted: boolean;
        alreadyVerified: boolean;
        cooldownActive?: boolean;
        expiresMinutes?: number;
      }>('/auth/email-otp/request', {
        method: 'POST',
        body: { purpose: 'EMAIL_VERIFICATION' },
      }),
    verifyEmailOtp: (otp: string) =>
      this.request<{ verified: boolean }>('/auth/email-otp/verify', {
        method: 'POST',
        body: { otp },
      }),
  };

  public readonly users = {
    getMyProfile: () => this.request<UserProfile>('/users/me'),
    updateMyProfile: (payload: UpdateProfilePayload) =>
      this.request<UserProfile>('/users/me', { method: 'PATCH', body: payload }),
    getPolicies: () =>
      this.request<PlatformPoliciesSummary>('/users/policies', { auth: false }),
    acceptConsent: (version: string) =>
      this.request<PrivacyConsentRecord>('/users/me/consent', {
        method: 'POST',
        body: { version },
      }),
    exportMyData: () =>
      this.request<Record<string, unknown>>('/users/me/export'),
    deleteMyAccount: (reason?: string) =>
      this.request<AccountDeletionResponse>('/users/me/delete-account', {
        method: 'POST',
        body: reason ? { reason } : {},
      }),
  };

  public readonly profiles = {
    getMine: () => this.request<ProfessionalProfile>('/profiles/me'),
    updateMine: (payload: Record<string, unknown>) =>
      this.request<ProfessionalProfile>('/profiles/me', { method: 'PATCH', body: payload }),
    uploadMedia: (formData: FormData) =>
      this.uploadFormData<ProfessionalProfile>('/profiles/me/media', formData),
    getByIdOrUsername: (identifier: string) =>
      this.request<ProfessionalProfile>(`/users/${encodeURIComponent(identifier)}/profile`),
    checkUsername: (username: string) =>
      this.request<{ username: string; available: boolean }>(
        `/profiles/check-username?username=${encodeURIComponent(username)}`,
      ),
    requestBusinessVerification: (notes?: string) =>
      this.request<ProfessionalProfile>('/profiles/me/request-verification', {
        method: 'POST',
        body: notes ? { notes } : {},
      }),
    updateStatusNote: (payload: {
      statusMessage?: string;
      statusEmoji?: string;
      expiresInHours?: number;
      clear?: boolean;
    }) =>
      this.request<ProfessionalProfile>('/profiles/me/status-note', {
        method: 'PATCH',
        body: payload,
      }),
    updateViewPrivacy: (profileViewVisibility: ProfileViewVisibility) =>
      this.request<ProfessionalProfile>('/profiles/me/view-privacy', {
        method: 'PATCH',
        body: { profileViewVisibility },
      }),
  };

  public readonly platform = {
    getIndiaLocations: (state?: string) => {
      const qs = state ? `?state=${encodeURIComponent(state)}` : '';
      return this.request<IndiaLocationItem[]>(`/platform/india-locations${qs}`, { auth: false });
    },
    getBusinessCategories: (q?: string) => {
      const qs = q ? `?q=${encodeURIComponent(q)}` : '';
      return this.request<BusinessCategoryItem[]>(`/platform/business-categories${qs}`, {
        auth: false,
      });
    },
    getPolicies: () => this.request<PlatformPoliciesConfig>('/platform/policies', { auth: false }),
  };

  public readonly roles = {
    listRoles: () => this.request<RoleDefinition[]>('/roles'),
    listPermissions: () => this.request<PermissionDefinition[]>('/roles/permissions'),
    switchActiveRole: (activeRole: AccountRole) =>
      this.request<UserProfile>('/roles/switch', {
        method: 'POST',
        body: { activeRole },
      }),
    selfAssignRoles: (roles: AccountRole[]) =>
      this.request<UserProfile>('/roles/self-assign', {
        method: 'POST',
        body: { roles },
      }),
  };

  public readonly videos = {
    createDraft: (payload: CreateVideoPayload) =>
      this.request<VideoItem>('/videos', { method: 'POST', body: payload }),
    uploadMedia: (
      videoId: string,
      formData: FormData,
      onProgress?: (percent: number) => void,
    ) => this.uploadFormData<VideoItem>(`/videos/${videoId}/upload`, formData, onProgress),
    initChunkUpload: (
      videoId: string,
      payload: {
        originalName: string;
        mimeType: string;
        totalSizeBytes: number;
        chunkSizeBytes?: number;
      },
    ) =>
      this.request<ChunkedUploadInitResponse>(`/videos/${videoId}/upload-chunks/init`, {
        method: 'POST',
        body: payload,
      }),
    uploadChunkPart: (
      sessionId: string,
      chunkIndex: number,
      formData: FormData,
      sha256?: string,
    ) =>
      this.uploadFormData<ChunkedUploadChunkResponse>(
        `/videos/upload-chunks/${sessionId}/part?chunkIndex=${chunkIndex}${sha256 ? `&sha256=${encodeURIComponent(sha256)}` : ''}`,
        formData,
        undefined,
      ),
    completeChunkUpload: (
      sessionId: string,
      payload: {
        submitForReview?: boolean;
        trimStartSeconds?: number;
        trimEndSeconds?: number;
        applyServerTrim?: boolean;
      } = {},
    ) =>
      this.request<VideoItem>(`/videos/upload-chunks/${sessionId}/complete`, {
        method: 'POST',
        body: payload,
      }),
    abortChunkUpload: (sessionId: string) =>
      this.request<{ aborted: boolean }>(`/videos/upload-chunks/${sessionId}`, {
        method: 'DELETE',
      }),
    retryProcessing: (
      videoId: string,
      payload: { trimStartSeconds?: number; trimEndSeconds?: number; submitForReview?: boolean } = {},
    ) =>
      this.request<VideoItem>(`/videos/${videoId}/retry-processing`, {
        method: 'POST',
        body: payload,
      }),
    submitForReview: (videoId: string) =>
      this.request<VideoItem>(`/videos/${videoId}/submit`, { method: 'POST' }),
    appeal: (videoId: string, appealMessage: string) =>
      this.request<VideoItem>(`/videos/${videoId}/appeal`, {
        method: 'POST',
        body: { appealMessage },
      }),
    getFeed: (query: VideoFeedQuery = {}) => {
      const params = new URLSearchParams();
      if (query.tab) params.set('tab', query.tab);
      if (query.cursor) params.set('cursor', query.cursor);
      if (query.limit) params.set('limit', String(query.limit));
      if (query.category) params.set('category', query.category);
      if (query.language) params.set('language', query.language);
      const qs = params.toString();
      return this.request<CursorPaginatedResponse<VideoItem>>(`/videos/feed${qs ? `?${qs}` : ''}`);
    },
    getTrending: (limit = 10) =>
      this.request<VideoItem[]>(`/videos/trending?limit=${limit}`),
    getMine: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<VideoItem>>(`/videos/mine?page=${page}&limit=${limit}`),
    getSaved: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<VideoItem>>(`/videos/saved?page=${page}&limit=${limit}`),
    getById: (videoId: string) => this.request<VideoItem>(`/videos/${videoId}`),
    update: (videoId: string, payload: UpdateVideoPayload) =>
      this.request<VideoItem>(`/videos/${videoId}`, { method: 'PATCH', body: payload }),
    remove: (videoId: string) =>
      this.request<{ deleted: boolean }>(`/videos/${videoId}`, { method: 'DELETE' }),
    like: (videoId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/videos/${videoId}/like`, {
        method: 'POST',
      }),
    unlike: (videoId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/videos/${videoId}/like`, {
        method: 'DELETE',
      }),
    save: (videoId: string) =>
      this.request<{ saved: boolean; savesCount: number }>(`/videos/${videoId}/save`, {
        method: 'POST',
      }),
    unsave: (videoId: string) =>
      this.request<{ saved: boolean; savesCount: number }>(`/videos/${videoId}/save`, {
        method: 'DELETE',
      }),
    trackShare: (videoId: string) =>
      this.request<{ videoId: string; shareUrl: string; sharesCount: number }>(
        `/videos/${videoId}/share`,
        { method: 'POST' },
      ),
    recordAnalytics: (
      videoId: string,
      payload: { eventType: VideoAnalyticsEventType; watchDurationSeconds?: number; sessionKey: string },
    ) =>
      this.request<{ recorded: boolean; qualifiedViewCounted: boolean }>(
        `/videos/${videoId}/analytics`,
        { method: 'POST', body: payload },
      ),
    getAnalytics: (videoId: string) =>
      this.request<VideoAnalyticsSummary>(`/videos/${videoId}/analytics`),
  };

  public readonly comments = {
    list: (videoId: string, page = 1, limit = 20, parentCommentId?: string) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (parentCommentId) params.set('parentCommentId', parentCommentId);
      return this.request<PaginatedResponse<VideoCommentItem>>(
        `/videos/${videoId}/comments?${params.toString()}`,
      );
    },
    create: (videoId: string, content: string, parentCommentId?: string) =>
      this.request<VideoCommentItem>(`/videos/${videoId}/comments`, {
        method: 'POST',
        body: { content, ...(parentCommentId ? { parentCommentId } : {}) },
      }),
    update: (commentId: string, content: string) =>
      this.request<VideoCommentItem>(`/comments/${commentId}`, {
        method: 'PATCH',
        body: { content },
      }),
    remove: (commentId: string) =>
      this.request<{ deleted: boolean }>(`/comments/${commentId}`, { method: 'DELETE' }),
    like: (commentId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/comments/${commentId}/like`, {
        method: 'POST',
      }),
    unlike: (commentId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/comments/${commentId}/like`, {
        method: 'DELETE',
      }),
  };

  public readonly social = {
    follow: (userId: string) =>
      this.request<{ following: boolean; followersCount: number }>(`/users/${userId}/follow`, {
        method: 'POST',
      }),
    unfollow: (userId: string) =>
      this.request<{ following: boolean; followersCount: number }>(`/users/${userId}/follow`, {
        method: 'DELETE',
      }),
    getFollowers: (userId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<FollowUserItem>>(
        `/users/${userId}/followers?page=${page}&limit=${limit}`,
      ),
    getFollowing: (userId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<FollowUserItem>>(
        `/users/${userId}/following?page=${page}&limit=${limit}`,
      ),
    block: (userId: string, reason?: string) =>
      this.request<{ blocked: boolean; blockedUserId: string }>(`/users/${userId}/block`, {
        method: 'POST',
        body: reason ? { reason } : {},
      }),
    unblock: (userId: string) =>
      this.request<{ blocked: boolean; blockedUserId: string }>(`/users/${userId}/block`, {
        method: 'DELETE',
      }),
    getBlockedUsers: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<BlockedUserItem>>(
        `/users/me/blocked?page=${page}&limit=${limit}`,
      ),
  };

  public readonly discover = {
    search: (query: DiscoverQueryParams = {}) => {
      const params = new URLSearchParams();
      if (query.q) params.set('q', query.q);
      if (query.type) params.set('type', query.type);
      if (query.category) params.set('category', query.category);
      if (query.businessCategory) params.set('businessCategory', query.businessCategory);
      if (query.businessProfileType) params.set('businessProfileType', query.businessProfileType);
      if (query.productOrService) params.set('productOrService', query.productOrService);
      if (query.industry) params.set('industry', query.industry);
      if (query.location) params.set('location', query.location);
      if (query.state) params.set('state', query.state);
      if (query.district) params.set('district', query.district);
      if (query.city) params.set('city', query.city);
      if (query.pinCode) params.set('pinCode', query.pinCode);
      if (query.indiaOnly !== undefined) params.set('indiaOnly', String(query.indiaOnly));
      if (query.language) params.set('language', query.language);
      if (query.role) params.set('role', query.role);
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<DiscoverResponse>(`/discover${qs ? `?${qs}` : ''}`);
    },
  };

  public readonly reports = {
    create: (payload: {
      targetType: ContentReportTargetType;
      targetId: string;
      reason: string;
      details?: string;
    }) => this.request<ContentReportItem>('/reports', { method: 'POST', body: payload }),
  };

  public readonly notifications = {
    list: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<NotificationItem>>(
        `/notifications?page=${page}&limit=${limit}`,
      ),
    unreadCount: () => this.request<{ unreadCount: number }>('/notifications/unread-count'),
    markRead: (notificationId: string) =>
      this.request<NotificationItem>(`/notifications/${notificationId}/read`, { method: 'PATCH' }),
    markAllRead: () =>
      this.request<{ updatedCount: number }>('/notifications/read-all', { method: 'PATCH' }),
    getPreferences: () =>
      this.request<NotificationPreferences>('/notifications/preferences'),
    updatePreferences: (payload: Partial<NotificationPreferences>) =>
      this.request<NotificationPreferences>('/notifications/preferences', {
        method: 'PATCH',
        body: payload,
      }),
    listDevices: () =>
      this.request<
        Array<{
          id: string;
          platform: 'ANDROID' | 'IOS' | 'WEB';
          appTarget: 'USER_MOBILE' | 'ADMIN_MOBILE' | 'ADMIN_WEB';
          provider: 'FCM' | 'EXPO';
          isActive: boolean;
          lastSeenAt: string;
        }>
      >('/notifications/devices'),
    getPushStatus: () =>
      this.request<{
        fcmConfigured: boolean;
        activeDeviceCount: number;
        devices?: Array<{
          id: string;
          platform: 'ANDROID' | 'IOS' | 'WEB';
          appTarget: 'USER_MOBILE' | 'ADMIN_MOBILE' | 'ADMIN_WEB';
          provider: 'FCM' | 'EXPO';
          isActive: boolean;
          lastSeenAt: string;
        }>;
      }>('/notifications/push-status'),
    registerDevice: (payload: {
      token: string;
      platform: 'ANDROID' | 'IOS' | 'WEB';
      appTarget: 'USER_MOBILE' | 'ADMIN_MOBILE' | 'ADMIN_WEB';
      provider?: 'FCM' | 'EXPO';
      deviceName?: string;
    }) =>
      this.request<{ id: string; registered: boolean }>('/notifications/devices', {
        method: 'POST',
        body: payload,
      }),
    unregisterDevice: (token: string) =>
      this.request<{ unregistered: boolean }>('/notifications/devices/unregister', {
        method: 'POST',
        body: { token },
      }),
  };

  public readonly admin = {
    getBootstrapStatus: () =>
      this.request<AdminBootstrapStatusResponse>('/admin/auth/bootstrap-status', {
        auth: false,
      }),
    register: async (payload: AdminRegisterPayload) => {
      const res = await this.request<AuthSessionResponse>('/admin/auth/register', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      await this.tokenStorage.setTokens(res.data.tokens);
      return res;
    },
    login: async (payload: LoginPayload) => {
      const res = await this.request<AuthSessionResponse>('/admin/auth/login', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      await this.tokenStorage.setTokens(res.data.tokens);
      return res;
    },
    getDashboard: () => this.request<AdminDashboardSummary>('/admin/dashboard'),
    getAnalyticsOverview: (params: {
      range?: AdminAnalyticsRange;
      startDate?: string;
      endDate?: string;
    } = {}) => {
      const qs = new URLSearchParams();
      if (params.range) qs.set('range', params.range);
      if (params.startDate) qs.set('startDate', params.startDate);
      if (params.endDate) qs.set('endDate', params.endDate);
      const query = qs.toString();
      return this.request<AdminVisualAnalyticsResponse>(
        `/admin/analytics/overview${query ? `?${query}` : ''}`,
      );
    },
    listUsers: (query: AdminUserQuery = {}) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.search) params.set('search', query.search);
      if (query.role) params.set('role', query.role);
      if (query.status) params.set('status', query.status);
      const qs = params.toString();
      return this.request<PaginatedResponse<UserProfile>>(`/admin/users${qs ? `?${qs}` : ''}`);
    },
    getUserById: (userId: string) => this.request<UserProfile>(`/admin/users/${userId}`),
    updateUser: (userId: string, payload: AdminUpdateUserPayload) =>
      this.request<UserProfile>(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listRoles: () => this.request<RoleDefinition[]>('/admin/roles'),
    updateRolePermissions: (roleKey: AccountRole, permissions: PermissionKey[]) =>
      this.request<RoleDefinition>(`/admin/roles/${roleKey}/permissions`, {
        method: 'PATCH',
        body: { permissions },
      }),
    listAuditLogs: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<AdminAuditLogEntry>>(
        `/admin/audit-logs?page=${page}&limit=${limit}`,
      ),
    listPendingVideos: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<VideoItem>>(
        `/admin/videos/pending?page=${page}&limit=${limit}`,
      ),
    listVideos: (status?: VideoStatus, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<VideoItem>>(`/admin/videos?${params.toString()}`);
    },
    getModerationHistory: (videoId: string) =>
      this.request<ModerationHistoryEntry[]>(`/admin/videos/${videoId}/history`),
    approveVideo: (videoId: string, notes?: string, publishImmediately = true) =>
      this.request<VideoItem>(`/admin/videos/${videoId}/approve`, {
        method: 'POST',
        body: { notes, publishImmediately },
      }),
    rejectVideo: (videoId: string, reason: string, notes?: string) =>
      this.request<VideoItem>(`/admin/videos/${videoId}/reject`, {
        method: 'POST',
        body: { reason, notes },
      }),
    removeVideo: (videoId: string, reason: string) =>
      this.request<VideoItem>(`/admin/videos/${videoId}/remove`, {
        method: 'POST',
        body: { reason },
      }),
    getVideoAnalyticsOverview: () =>
      this.request<PlatformVideoAnalyticsSummary>('/admin/videos/analytics'),
    listReports: (status?: ContentReportStatus, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<ContentReportItem>>(
        `/admin/reports?${params.toString()}`,
      );
    },
    resolveReport: (reportId: string, status: ContentReportStatus, resolutionNotes?: string) =>
      this.request<ContentReportItem>(`/admin/reports/${reportId}/resolve`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
      }),
    removeComment: (commentId: string, reason: string, reportId?: string) =>
      this.request<{
        commentId: string;
        videoId: string;
        isDeleted: boolean;
        moderationReason: string;
        resolvedReportIds: string[];
      }>(`/admin/comments/${commentId}/remove`, {
        method: 'POST',
        body: { reason, ...(reportId ? { reportId } : {}) },
      }),
    listProjects: (
      query: { page?: number; limit?: number; search?: string; category?: string; status?: ProjectStatus } = {},
    ) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.search) params.set('search', query.search);
      if (query.category) params.set('category', query.category);
      if (query.status) params.set('status', query.status);
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectItem>>(`/admin/projects${qs ? `?${qs}` : ''}`);
    },
    getProjectAnalytics: () =>
      this.request<AdminProjectAnalyticsSummary>('/admin/projects/analytics'),
    removeProject: (projectId: string, reason: string) =>
      this.request<ProjectItem>(`/admin/projects/${projectId}/remove`, {
        method: 'POST',
        body: { reason },
      }),
    listProjectReports: (status?: ContentReportStatus, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<ProjectReportItem>>(
        `/admin/projects/reports?${params.toString()}`,
      );
    },
    resolveProjectReport: (
      reportId: string,
      status: ContentReportStatus,
      resolutionNotes?: string,
    ) =>
      this.request<ProjectReportItem>(`/admin/projects/reports/${reportId}/resolve`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
      }),
    getProjectConfig: () => this.request<ProjectPlatformConfig>('/admin/projects/config'),
    updateProjectConfig: (payload: Partial<ProjectPlatformConfig>) =>
      this.request<ProjectPlatformConfig>('/admin/projects/config', {
        method: 'PATCH',
        body: payload,
      }),
    setProjectPublishingPrivilege: (userId: string, suspended: boolean, reason?: string) =>
      this.request<UserProfile>(`/admin/users/${userId}/project-privileges`, {
        method: 'PATCH',
        body: { suspended, reason },
      }),
    getMessagingAnalytics: () =>
      this.request<AdminMessagingAnalyticsSummary>('/admin/messages/analytics'),
    listMessageReports: (status?: ContentReportStatus, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<MessageReportItem>>(
        `/admin/messages/reports?${params.toString()}`,
      );
    },
    inspectReportedConversation: (reportId: string, reason?: string) =>
      this.request<{ report: MessageReportItem; contextMessages: MessageItem[] }>(
        `/admin/messages/reports/${reportId}/context${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`,
      ),
    resolveMessageReport: (
      reportId: string,
      status: ContentReportStatus,
      resolutionNotes?: string,
    ) =>
      this.request<MessageReportItem>(`/admin/messages/reports/${reportId}`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
      }),
    setMessagingPrivilege: (userId: string, suspended: boolean, reason?: string) =>
      this.request<UserProfile>(`/admin/users/${userId}/messaging-privileges`, {
        method: 'PATCH',
        body: { suspended, reason },
      }),
    getSponsorshipAnalytics: () =>
      this.request<AdminSponsorshipAnalyticsSummary>('/admin/sponsorships/analytics'),
    listAdminCampaigns: (query: {
      page?: number;
      limit?: number;
      search?: string;
      status?: CampaignStatus;
      category?: string;
    } = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<SponsorshipCampaignItem>>(
        `/admin/sponsorships/campaigns${qs ? `?${qs}` : ''}`,
      );
    },
    moderateCampaign: (
      campaignId: string,
      action: 'APPROVE' | 'REJECT' | 'REMOVE' | 'FEATURE' | 'UNFEATURE',
      reason?: string,
    ) =>
      this.request<SponsorshipCampaignItem>(
        `/admin/sponsorships/campaigns/${campaignId}/moderate`,
        { method: 'POST', body: { action, reason } },
      ),
    listAdminCreators: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<CreatorProfileItem>>(
        `/admin/sponsorships/creators?page=${page}&limit=${limit}`,
      ),
    verifyCreator: (
      userId: string,
      payload: {
        verified: boolean;
        verifiedFollowers?: number;
        verifiedAvgViews?: number;
        verifiedEngagementRate?: number;
        notes?: string;
      },
    ) =>
      this.request<CreatorProfileItem>(`/admin/sponsorships/creators/${userId}/verify`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminBrands: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<BrandProfileItem>>(
        `/admin/sponsorships/brands?page=${page}&limit=${limit}`,
      ),
    verifyBrand: (userId: string, payload: { verified: boolean; notes?: string }) =>
      this.request<BrandProfileItem>(`/admin/sponsorships/brands/${userId}/verify`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminCampaignPayments: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<CampaignPaymentItem>>(
        `/admin/sponsorships/payments?page=${page}&limit=${limit}`,
      ),
    reconcileCampaignPayment: (
      paymentId: string,
      payload: {
        status: CampaignPaymentStatus;
        paymentProvider?: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
        verificationSource?:
          | 'UNVERIFIED'
          | 'MANUAL_EXTERNAL_RECORD'
          | 'RAZORPAY_WEBHOOK'
          | 'ADMIN_RECONCILED';
        externalReference?: string;
        note: string;
      },
    ) =>
      this.request<CampaignPaymentItem>(`/admin/sponsorships/payments/${paymentId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminAffiliateCommissions: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<AffiliateCommissionItem>>(
        `/admin/sponsorships/commissions?page=${page}&limit=${limit}`,
      ),
    resolveAffiliateCommission: (
      commissionId: string,
      status: CommissionStatus,
      resolutionNotes?: string,
    ) =>
      this.request<AffiliateCommissionItem>(`/admin/sponsorships/commissions/${commissionId}`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
      }),
    listAdminCampaignReports: (status?: ContentReportStatus, page = 1, limit = 25) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<CampaignReportItem>>(
        `/admin/sponsorships/reports?${params.toString()}`,
      );
    },
    resolveAdminCampaignReport: (
      reportId: string,
      status: ContentReportStatus,
      resolutionNotes?: string,
    ) =>
      this.request<CampaignReportItem>(`/admin/sponsorships/reports/${reportId}`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
      }),
    listAdminSubmissions: (page = 1, limit = 25, status?: 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REMOVED') => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set('status', status);
      return this.request<PaginatedResponse<CampaignSubmissionItem>>(
        `/admin/sponsorships/submissions?${params.toString()}`,
      );
    },
    moderateSubmission: (
      submissionId: string,
      payload: { adminModerationStatus: 'APPROVED' | 'FLAGGED' | 'REMOVED'; adminNotes: string },
    ) =>
      this.request<CampaignSubmissionItem>(`/admin/sponsorships/submissions/${submissionId}/moderate`, {
        method: 'PATCH',
        body: payload,
      }),
    reconcileCampaignRefund: (
      paymentId: string,
      payload: {
        status: CampaignPaymentStatus;
        refundedAmount?: number;
        refundReason?: string;
        externalReference?: string;
        note: string;
      },
    ) =>
      this.request<CampaignPaymentItem>(`/admin/sponsorships/payments/${paymentId}`, {
        method: 'PATCH',
        body: {
          ...payload,
          paymentProvider: 'MANUAL_EXTERNAL',
          verificationSource: 'ADMIN_RECONCILED',
        },
      }),
    setCampaignPublishingPrivilege: (userId: string, suspended: boolean, reason?: string) =>
      this.request<UserProfile>(`/admin/users/${userId}/campaign-privileges`, {
        method: 'PATCH',
        body: { suspended, reason },
      }),
    getSponsorshipConfig: () =>
      this.request<SponsorshipPlatformConfigItem>('/admin/sponsorships/config'),
    updateSponsorshipConfig: (payload: Partial<SponsorshipPlatformConfigItem>) =>
      this.request<SponsorshipPlatformConfigItem>('/admin/sponsorships/config', {
        method: 'PATCH',
        body: payload,
      }),
    getSubscriptionAnalytics: () =>
      this.request<AdminSubscriptionAnalyticsSummary>('/admin/subscriptions/analytics'),
    listAdminSubscriptions: (query: {
      page?: number;
      limit?: number;
      search?: string;
      status?: SubscriptionStatus;
    } = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<UserSubscriptionItem & { userEmail?: string; userName?: string }>>(
        `/admin/subscriptions${qs ? `?${qs}` : ''}`,
      );
    },
    getAdminSubscriptionDetail: (subscriptionId: string) =>
      this.request<{
        subscription: UserSubscriptionItem;
        user: { fullName: string; email: string; roles: AccountRole[]; status: AccountStatus } | null;
        trial: SubscriptionTrialItem | null;
        mandates: SubscriptionMandateItem[];
        payments: SubscriptionPaymentItem[];
        history: SubscriptionHistoryEntry[];
      }>(`/admin/subscriptions/${subscriptionId}`),
    updateAdminSubscriptionStatus: (
      subscriptionId: string,
      status: SubscriptionStatus,
      reason: string,
    ) =>
      this.request<UserSubscriptionItem>(`/admin/subscriptions/${subscriptionId}/status`, {
        method: 'PATCH',
        body: { status, reason },
      }),
    listAdminSubscriptionPayments: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<SubscriptionPaymentItem>>(
        `/admin/subscriptions/payments?page=${page}&limit=${limit}`,
      ),
    listAdminSubscriptionMandates: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<SubscriptionMandateItem>>(
        `/admin/subscriptions/mandates?page=${page}&limit=${limit}`,
      ),
    listAdminSubscriptionRefunds: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<SubscriptionRefundItem>>(
        `/admin/subscriptions/refunds?page=${page}&limit=${limit}`,
      ),
    processAdminSubscriptionRefund: (
      refundId: string,
      action: 'APPROVE' | 'REJECT',
      adminNotes: string,
    ) =>
      this.request<SubscriptionRefundItem>(`/admin/subscriptions/refunds/${refundId}/process`, {
        method: 'POST',
        body: { action, adminNotes },
      }),
    getSubscriptionConfig: () =>
      this.request<SubscriptionPlatformConfigItem>('/admin/subscriptions/config'),
    updateSubscriptionConfig: (payload: Partial<SubscriptionPlatformConfigItem>) =>
      this.request<SubscriptionPlatformConfigItem>('/admin/subscriptions/config', {
        method: 'PATCH',
        body: payload,
      }),
    listAdminSubscriptionPlans: () =>
      this.request<SubscriptionPlanItem[]>('/admin/subscriptions/plans'),
    updateAdminSubscriptionPlan: (
      planId: string,
      payload: Partial<Pick<SubscriptionPlanItem, 'name' | 'description' | 'amountPaise' | 'trialDays' | 'razorpayPlanId' | 'benefits' | 'isActive'>>,
    ) =>
      this.request<SubscriptionPlanItem>(`/admin/subscriptions/plans/${planId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminEntitlements: () =>
      this.request<FeatureEntitlementRule[]>('/admin/subscriptions/entitlements'),
    updateAdminEntitlement: (
      featureKey: string,
      payload: { requiredTier: SubscriptionPlanTier; isEnforced: boolean },
    ) =>
      this.request<FeatureEntitlementRule>(`/admin/subscriptions/entitlements/${featureKey}`, {
        method: 'PATCH',
        body: payload,
      }),
    exportSubscriptionReport: () =>
      this.request<{ csv: string }>('/admin/subscriptions/reports'),
    getTranslationAnalytics: () =>
      this.request<AdminTranslationAnalyticsSummary>('/admin/video-translations/analytics'),
    listTranslationJobs: (
      query: { page?: number; limit?: number; status?: TranslationJobStatus; videoId?: string; userId?: string } = {},
    ) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<TranslationJobItem>>(
        `/admin/video-translations/jobs${qs ? `?${qs}` : ''}`,
      );
    },
    getTranslationJobDetail: (jobId: string) =>
      this.request<TranslationJobItem>(`/admin/video-translations/jobs/${jobId}`),
    retryTranslationJob: (jobId: string) =>
      this.request<TranslationJobItem>(`/admin/video-translations/jobs/${jobId}/retry`, {
        method: 'POST',
      }),
    cancelTranslationJob: (jobId: string) =>
      this.request<TranslationJobItem>(`/admin/video-translations/jobs/${jobId}/cancel`, {
        method: 'POST',
      }),
    getTranslationProviders: () =>
      this.request<TranslationProviderConfigItem>('/admin/video-translations/providers'),
    updateTranslationProviders: (payload: Partial<TranslationProviderConfigItem>) =>
      this.request<TranslationProviderConfigItem>('/admin/video-translations/providers', {
        method: 'PATCH',
        body: payload,
      }),
    getTranslationLanguages: () =>
      this.request<TranslationLanguage[]>('/admin/video-translations/languages'),
    updateTranslationLanguages: (
      languages: Array<{
        code: TranslationLanguageCode;
        isEnabled?: boolean;
        isDefaultTarget?: boolean;
        sttSupported?: boolean;
        translationSupported?: boolean;
        ttsSupported?: boolean;
        voiceLabel?: string;
      }>,
    ) =>
      this.request<TranslationLanguage[]>('/admin/video-translations/languages', {
        method: 'PATCH',
        body: { languages },
      }),
    getTranslationUsageSummary: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<TranslationUsageHistoryItem>>(
        `/admin/video-translations/usage?page=${page}&limit=${limit}`,
      ),
    listTranslationReports: (status?: string, page = 1, limit = 25) =>
      this.request<PaginatedResponse<TranslationReportItem>>(
        `/admin/video-translations/reports?page=${page}&limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`,
      ),
    resolveTranslationReport: (
      reportId: string,
      payload: { status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN'; resolutionNotes: string; disableTrack?: boolean },
    ) =>
      this.request<TranslationReportItem>(`/admin/video-translations/reports/${reportId}`, {
        method: 'PATCH',
        body: payload,
      }),
    toggleTranslationTrack: (translationId: string, disabled: boolean, reason: string) =>
      this.request<VideoTranslationItem>(`/admin/video-translations/tracks/${translationId}`, {
        method: 'PATCH',
        body: { disabled, reason },
      }),
    setUserTranslationPrivilege: (userId: string, suspended: boolean, reason?: string) =>
      this.request<UserProfile>(`/admin/users/${userId}/translation-privileges`, {
        method: 'PATCH',
        body: { suspended, reason },
      }),
    getRewardsAnalytics: () =>
      this.request<AdminRewardAnalyticsSummary>('/admin/rewards/analytics'),
    listRewardLevels: () =>
      this.request<RewardLevelConfig[]>('/admin/rewards/levels'),
    updateRewardLevel: (
      levelId: string,
      payload: Partial<Pick<RewardLevelConfig, 'name' | 'minLifetimePoints' | 'maxLifetimePoints' | 'benefits' | 'eligibilityNotes' | 'isActive'>>,
    ) =>
      this.request<RewardLevelConfig>(`/admin/rewards/levels/${levelId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listRewardRules: () =>
      this.request<RewardPointRule[]>('/admin/rewards/rules'),
    createRewardRule: (payload: Omit<RewardPointRule, 'id' | 'updatedAt'>) =>
      this.request<RewardPointRule>('/admin/rewards/rules', { method: 'POST', body: payload }),
    updateRewardRule: (ruleId: string, payload: Partial<RewardPointRule>) =>
      this.request<RewardPointRule>(`/admin/rewards/rules/${ruleId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listRewardUsers: (page = 1, limit = 25, level?: RewardLevelKey) =>
      this.request<PaginatedResponse<RewardWallet & { userName?: string; userEmail?: string }>>(
        `/admin/rewards/users?page=${page}&limit=${limit}${level ? `&level=${level}` : ''}`,
      ),
    getRewardUserDetail: (userId: string) =>
      this.request<{
        wallet: RewardWallet;
        transactions: RewardTransaction[];
        achievements: UserRewardAchievement[];
        redemptions: RewardRedemption[];
      }>(`/admin/rewards/users/${userId}`),
    adjustUserRewardPoints: (
      userId: string,
      payload: {
        pointsDelta: number;
        transactionType: 'ADMIN_ADJUSTMENT' | 'BONUS' | 'REVERSED' | 'REFUND';
        reason: string;
      },
    ) =>
      this.request<{ wallet: RewardWallet; transaction: RewardTransaction }>(
        `/admin/rewards/users/${userId}/adjust-points`,
        { method: 'POST', body: payload },
      ),
    listAdminRewardTransactions: (page = 1, limit = 30) =>
      this.request<PaginatedResponse<RewardTransaction>>(
        `/admin/rewards/transactions?page=${page}&limit=${limit}`,
      ),
    listAdminRewardCatalog: () =>
      this.request<RewardCatalogItem[]>('/admin/rewards/catalog'),
    createRewardCatalogItem: (payload: Record<string, unknown>) =>
      this.request<RewardCatalogItem>('/admin/rewards/catalog', {
        method: 'POST',
        body: payload,
      }),
    updateRewardCatalogItem: (rewardId: string, payload: Record<string, unknown>) =>
      this.request<RewardCatalogItem>(`/admin/rewards/catalog/${rewardId}`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminRewardRedemptions: (status?: RedemptionStatus, page = 1, limit = 25) =>
      this.request<PaginatedResponse<RewardRedemption>>(
        `/admin/rewards/redemptions?page=${page}&limit=${limit}${status ? `&status=${status}` : ''}`,
      ),
    approveRedemption: (redemptionId: string, payload: { notes: string; voucherReference?: string }) =>
      this.request<RewardRedemption>(`/admin/rewards/redemptions/${redemptionId}/approve`, {
        method: 'POST',
        body: payload,
      }),
    rejectRedemption: (redemptionId: string, payload: { notes: string }) =>
      this.request<RewardRedemption>(`/admin/rewards/redemptions/${redemptionId}/reject`, {
        method: 'POST',
        body: payload,
      }),
    listAdminCoupons: () =>
      this.request<RewardCoupon[]>('/admin/rewards/coupons'),
    createAdminCoupon: (payload: Record<string, unknown>) =>
      this.request<RewardCoupon>('/admin/rewards/coupons', { method: 'POST', body: payload }),
    listAdminReferrals: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<ReferralRecord>>(
        `/admin/rewards/referrals?page=${page}&limit=${limit}`,
      ),
    listAdminReferralCampaigns: () =>
      this.request<ReferralCampaign[]>('/admin/rewards/referral-campaigns'),
    createAdminReferralCampaign: (payload: Record<string, unknown>) =>
      this.request<ReferralCampaign>('/admin/rewards/referral-campaigns', {
        method: 'POST',
        body: payload,
      }),
    listAdminExperienceApplications: (status?: ExperienceAppStatus, page = 1, limit = 25) =>
      this.request<PaginatedResponse<RewardExperienceApplication>>(
        `/admin/rewards/experience-applications?page=${page}&limit=${limit}${status ? `&status=${status}` : ''}`,
      ),
    reviewExperienceApplication: (
      appId: string,
      payload: { status: ExperienceAppStatus; adminNotes: string },
    ) =>
      this.request<RewardExperienceApplication>(
        `/admin/rewards/experience-applications/${appId}`,
        { method: 'PATCH', body: payload },
      ),
    listRewardFraudCases: (status?: FraudCaseStatus, page = 1, limit = 25) =>
      this.request<PaginatedResponse<RewardFraudCase>>(
        `/admin/rewards/fraud-cases?page=${page}&limit=${limit}${status ? `&status=${status}` : ''}`,
      ),
    resolveRewardFraudCase: (
      caseId: string,
      payload: {
        status: FraudCaseStatus;
        resolutionNotes: string;
        reverseTransaction?: boolean;
        suspendUserRewards?: boolean;
      },
    ) =>
      this.request<RewardFraudCase>(`/admin/rewards/fraud-cases/${caseId}/resolve`, {
        method: 'POST',
        body: payload,
      }),
    setUserRewardPrivilege: (userId: string, suspended: boolean, reason?: string) =>
      this.request<RewardWallet>(`/admin/rewards/users/${userId}/suspend`, {
        method: 'PATCH',
        body: { suspended, reason },
      }),
    getRewardPlatformConfig: () =>
      this.request<RewardPlatformConfig>('/admin/rewards/config'),
    updateRewardPlatformConfig: (payload: Partial<RewardPlatformConfig>) =>
      this.request<RewardPlatformConfig>('/admin/rewards/config', {
        method: 'PATCH',
        body: payload,
      }),
    exportRewardReport: () =>
      this.request<{ csv: string }>('/admin/rewards/reports'),
    listScratchCampaigns: () =>
      this.request<RewardScratchCampaignItem[]>('/admin/rewards/scratch-campaigns'),
    createScratchCampaign: (payload: Record<string, unknown>) =>
      this.request<RewardScratchCampaignItem>('/admin/rewards/scratch-campaigns', {
        method: 'POST',
        body: payload,
      }),
    updateScratchCampaign: (campaignId: string, payload: Record<string, unknown>) =>
      this.request<RewardScratchCampaignItem>(`/admin/rewards/scratch-campaigns/${campaignId}`, {
        method: 'PATCH',
        body: payload,
      }),
    grantScratchCard: (payload: {
      userId: string;
      campaignId: string;
      grantedReason?: string;
      expiresHours?: number;
    }) =>
      this.request<UserScratchCardItem>('/admin/rewards/scratch-cards/grant', {
        method: 'POST',
        body: payload,
      }),
    listAdminStories: (status?: StoryStatus, page = 1, limit = 25, q?: string) => {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) qs.set('status', status);
      if (q?.trim()) qs.set('q', q.trim());
      return this.request<PaginatedResponse<StoryItem>>(`/admin/stories?${qs.toString()}`);
    },
    moderateAdminStory: (
      storyId: string,
      payload: { status: 'ACTIVE' | 'HIDDEN_BY_ADMIN'; reason: string },
    ) =>
      this.request<StoryItem>(`/admin/stories/${storyId}/moderate`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminJobs: (status?: JobStatus, page = 1, limit = 25, q?: string) => {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) qs.set('status', status);
      if (q?.trim()) qs.set('q', q.trim());
      return this.request<PaginatedResponse<JobPostingItem>>(`/admin/jobs?${qs.toString()}`);
    },
    moderateAdminJob: (
      jobId: string,
      payload: { action: 'REMOVE' | 'RESTORE'; reason: string },
    ) =>
      this.request<JobPostingItem>(`/admin/jobs/${jobId}/moderate`, {
        method: 'PATCH',
        body: payload,
      }),
    listAdminPosts: (status?: FeedPostStatus, page = 1, limit = 25, q?: string) => {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) qs.set('status', status);
      if (q?.trim()) qs.set('q', q.trim());
      return this.request<PaginatedResponse<FeedPostItem>>(`/admin/posts?${qs.toString()}`);
    },
    moderateAdminPost: (
      postId: string,
      payload: { action: 'REMOVE' | 'RESTORE'; reason: string },
    ) =>
      this.request<FeedPostItem>(`/admin/posts/${postId}/moderate`, {
        method: 'PATCH',
        body: payload,
      }),
    listBusinessCategories: (q?: string) => {
      const qs = q ? `?q=${encodeURIComponent(q)}` : '';
      return this.request<BusinessCategoryItem[]>(`/admin/platform/business-categories${qs}`);
    },
    createBusinessCategory: (payload: {
      name: string;
      slug?: string;
      description?: string;
      icon?: string;
      subcategories?: string[];
      sortOrder?: number;
      isActive?: boolean;
    }) =>
      this.request<BusinessCategoryItem>('/admin/platform/business-categories', {
        method: 'POST',
        body: payload,
      }),
    updateBusinessCategory: (
      categoryId: string,
      payload: Partial<{
        name: string;
        description: string;
        icon: string;
        subcategories: string[];
        sortOrder: number;
        isActive: boolean;
      }>,
    ) =>
      this.request<BusinessCategoryItem>(`/admin/platform/business-categories/${categoryId}`, {
        method: 'PATCH',
        body: payload,
      }),
    reorderBusinessCategories: (orderedIds: string[]) =>
      this.request<BusinessCategoryItem[]>('/admin/platform/business-categories/reorder', {
        method: 'PATCH',
        body: { orderedIds },
      }),
    listIndiaLocations: (state?: string) => {
      const qs = state ? `?state=${encodeURIComponent(state)}` : '';
      return this.request<IndiaLocationItem[]>(`/admin/platform/india-locations${qs}`);
    },
    updateIndiaLocation: (
      locationId: string,
      payload: { districts?: string[]; majorCities?: string[]; isActive?: boolean },
    ) =>
      this.request<IndiaLocationItem>(`/admin/platform/india-locations/${locationId}`, {
        method: 'PATCH',
        body: payload,
      }),
    getPlatformPolicies: () =>
      this.request<PlatformPoliciesConfig>('/admin/platform/policies'),
    updatePlatformPolicies: (payload: Partial<PlatformPoliciesConfig>) =>
      this.request<PlatformPoliciesConfig>('/admin/platform/policies', {
        method: 'PATCH',
        body: payload,
      }),
    verifyBusinessProfile: (
      userId: string,
      payload: {
        status: BusinessVerificationStatus;
        indiaEligibilityStatus?: IndiaEligibilityStatus;
        notes?: string;
      },
    ) =>
      this.request<{
        userId: string;
        businessVerificationStatus: BusinessVerificationStatus;
        indiaEligibilityStatus: IndiaEligibilityStatus;
        isVerified: boolean;
      }>(`/admin/platform/businesses/${userId}/verify`, {
        method: 'POST',
        body: payload,
      }),
    getProjectCommissionConfig: () =>
      this.request<ProjectCommissionConfigItem>('/admin/projects/commission-config'),
    updateProjectCommissionConfig: (payload: {
      defaultRatePercent?: number;
      defaultRateBps?: number;
      enabled?: boolean;
      effectiveStartDate?: string;
      effectiveEndDate?: string | null;
      applicableCategories?: string[];
      applicablePaymentTypes?: CommissionPaymentType[];
      requireAgreementBeforeAcceptance?: boolean;
      termsSummary?: string;
      changeNote: string;
    }) =>
      this.request<ProjectCommissionConfigItem>('/admin/projects/commission-config', {
        method: 'PATCH',
        body: payload,
      }),
    listAdminProjectCommissionLedger: (query: {
      page?: number;
      limit?: number;
      projectId?: string;
    } = {}) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.projectId) params.set('projectId', query.projectId);
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectCommissionLedgerItem>>(
        `/admin/projects/commission-ledger${qs ? `?${qs}` : ''}`,
      );
    },
    listAdminProjectPayments: (query: {
      page?: number;
      limit?: number;
      projectId?: string;
      status?: ProjectPaymentStatus;
    } = {}) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.projectId) params.set('projectId', query.projectId);
      if (query.status) params.set('status', query.status);
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectPaymentTransactionItem>>(
        `/admin/projects/payments${qs ? `?${qs}` : ''}`,
      );
    },
    listAdminProjectAgreements: (query: { page?: number; limit?: number; projectId?: string } = {}) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.projectId) params.set('projectId', query.projectId);
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectCommissionAgreementItem>>(
        `/admin/projects/agreements${qs ? `?${qs}` : ''}`,
      );
    },
    listAdminProjectRefunds: (query: { page?: number; limit?: number; status?: ProjectRefundStatus } = {}) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.status) params.set('status', query.status);
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectPaymentRefundItem>>(
        `/admin/projects/refunds${qs ? `?${qs}` : ''}`,
      );
    },
    reviewProjectRefund: (
      refundId: string,
      payload: { action: 'APPROVE' | 'REJECT'; adminNotes: string },
    ) =>
      this.request<ProjectPaymentRefundItem>(`/admin/projects/refunds/${refundId}/review`, {
        method: 'POST',
        body: payload,
      }),
    reconcileRewards: () =>
      this.request<{
        checkedAt: string;
        walletsChecked: number;
        discrepanciesFound: number;
        reconciledCleanly: boolean;
      }>('/admin/rewards/reconcile', { method: 'POST' }),
    getLeadAnalytics: () =>
      this.request<AdminLeadAnalyticsSummary>('/admin/leads/analytics'),
    listAdminLeads: (
      query: {
        page?: number;
        limit?: number;
        status?: LeadStatus;
        source?: LeadSource;
        state?: string;
        q?: string;
      } = {},
    ) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<AdminLeadSummaryItem>>(
        `/admin/leads${qs ? `?${qs}` : ''}`,
      );
    },
    getAdminLeadById: (leadId: string) =>
      this.request<AdminLeadSummaryItem>(`/admin/leads/${leadId}`),
    revealAdminLeadContact: (leadId: string, reason: string) =>
      this.request<{
        leadId: string;
        customerName: string;
        customerPhone: string;
        customerEmail?: string;
      }>(`/admin/leads/${leadId}/reveal-contact`, {
        method: 'POST',
        body: { reason },
      }),
    listLeadReports: (status?: string, page = 1, limit = 25) =>
      this.request<PaginatedResponse<LeadReportItem>>(
        `/admin/leads/reports?page=${page}&limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`,
      ),
    resolveLeadReport: (
      reportId: string,
      payload: {
        status: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';
        resolutionNotes: string;
        markLeadAsSpam?: boolean;
      },
    ) =>
      this.request<LeadReportItem>(`/admin/leads/reports/${reportId}/resolve`, {
        method: 'PATCH',
        body: payload,
      }),
    setupMfa: () =>
      this.request<AdminMfaSetupResponse>('/admin/auth/mfa/setup', { method: 'POST' }),
    enableMfa: (code: string) =>
      this.request<{ enabled: boolean }>('/admin/auth/mfa/enable', {
        method: 'POST',
        body: { code },
      }),
    disableMfa: (code: string) =>
      this.request<{ enabled: boolean }>('/admin/auth/mfa/disable', {
        method: 'POST',
        body: { code },
      }),
    listRoleVerifications: (
      query: {
        page?: number;
        limit?: number;
        accountRole?: AccountRole;
        status?: RoleVerificationStatus;
        search?: string;
      } = {},
    ) => {
      const params = new URLSearchParams();
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      if (query.accountRole) params.set('accountRole', query.accountRole);
      if (query.status) params.set('status', query.status);
      if (query.search) params.set('search', query.search);
      const qs = params.toString();
      return this.request<PaginatedResponse<RoleVerificationRecordItem>>(
        `/admin/role-verifications${qs ? `?${qs}` : ''}`,
      );
    },
    getRoleVerificationById: (verificationId: string) =>
      this.request<RoleVerificationRecordItem>(`/admin/role-verifications/${verificationId}`),
    reviewRoleVerification: (
      verificationId: string,
      payload: { action: RoleVerificationReviewAction; reason?: string },
    ) =>
      this.request<RoleVerificationRecordItem>(
        `/admin/role-verifications/${verificationId}/review`,
        {
          method: 'POST',
          body: payload,
        },
      ),
    getRoleVerificationEvidenceLinks: (verificationId: string) =>
      this.request<Array<{ id: string; fileName?: string; downloadUrl: string; expiresAt?: string }>>(
        `/admin/role-verifications/${verificationId}/evidence-links`,
        { method: 'POST' },
      ),
    getOperationsHealth: () =>
      this.request<AdminOperationsHealthResponse>('/admin/operations/health'),
    listPosts: (query: { status?: FeedPostStatus; page?: number; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (query.status) params.set('status', query.status);
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<PaginatedResponse<FeedPostItem>>(`/admin/posts${qs ? `?${qs}` : ''}`);
    },
    moderatePost: (postId: string, action: 'REMOVE' | 'RESTORE', reason: string) =>
      this.request<FeedPostItem>(`/admin/posts/${postId}/moderate`, {
        method: 'PATCH',
        body: { action, reason },
      }),
    listJobs: (query: { status?: JobStatus; page?: number; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (query.status) params.set('status', query.status);
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<PaginatedResponse<JobPostingItem>>(`/admin/jobs${qs ? `?${qs}` : ''}`);
    },
    moderateJob: (jobId: string, action: 'REMOVE' | 'RESTORE', reason: string) =>
      this.request<JobPostingItem>(`/admin/jobs/${jobId}/moderate`, {
        method: 'PATCH',
        body: { action, reason },
      }),
  };

  public readonly projects = {
    getConfig: () => this.request<ProjectPlatformConfig>('/projects/config', { auth: false }),
    discover: (query: ProjectDiscoveryQuery = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<ProjectItem>>(`/projects${qs ? `?${qs}` : ''}`);
    },
    create: (payload: CreateProjectPayload) =>
      this.request<ProjectItem>('/projects', { method: 'POST', body: payload }),
    uploadAttachment: (projectId: string, formData: FormData) =>
      this.uploadFormData<ProjectAttachment>(`/projects/${projectId}/attachments`, formData),
    getMine: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<ProjectItem>>(`/projects/mine?page=${page}&limit=${limit}`),
    getSaved: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<ProjectItem>>(`/projects/saved?page=${page}&limit=${limit}`),
    getMyApplications: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<ProjectApplicationItem>>(
        `/projects/my-applications?page=${page}&limit=${limit}`,
      ),
    getMyInvitations: () =>
      this.request<ProjectInvitationItem[]>('/projects/my-invitations'),
    getById: (projectId: string) =>
      this.request<ProjectDetailResponse>(`/projects/${projectId}`),
    update: (projectId: string, payload: Record<string, unknown>) =>
      this.request<ProjectItem>(`/projects/${projectId}`, { method: 'PATCH', body: payload }),
    remove: (projectId: string) =>
      this.request<{ deleted: boolean }>(`/projects/${projectId}`, { method: 'DELETE' }),
    save: (projectId: string) =>
      this.request<{ saved: boolean }>(`/projects/${projectId}/save`, { method: 'POST' }),
    unsave: (projectId: string) =>
      this.request<{ saved: boolean }>(`/projects/${projectId}/save`, { method: 'DELETE' }),
    report: (projectId: string, reason: string, details?: string) =>
      this.request<ProjectReportItem>(`/projects/${projectId}/reports`, {
        method: 'POST',
        body: { reason, details },
      }),
    submitApplication: (projectId: string, payload: SubmitProjectApplicationPayload) =>
      this.request<ProjectApplicationItem>(`/projects/${projectId}/applications`, {
        method: 'POST',
        body: payload,
      }),
    listApplications: (projectId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<ProjectApplicationItem>>(
        `/projects/${projectId}/applications?page=${page}&limit=${limit}`,
      ),
    updateMyApplication: (applicationId: string, payload: Partial<SubmitProjectApplicationPayload>) =>
      this.request<ProjectApplicationItem>(`/projects/applications/${applicationId}`, {
        method: 'PATCH',
        body: payload,
      }),
    withdrawApplication: (applicationId: string) =>
      this.request<ProjectApplicationItem>(`/projects/applications/${applicationId}/withdraw`, {
        method: 'POST',
      }),
    updateApplicationStatus: (
      applicationId: string,
      status: ApplicationStatus,
      ownerNotes?: string,
      requestedInfoMessage?: string,
      acceptCommissionAgreement?: boolean,
    ) =>
      this.request<ProjectApplicationItem>(`/projects/applications/${applicationId}/status`, {
        method: 'PATCH',
        body: { status, ownerNotes, requestedInfoMessage, acceptCommissionAgreement },
      }),
    sendInvitation: (
      projectId: string,
      payload: { inviteeId: string; role: ProjectParticipationRole; message?: string },
    ) =>
      this.request<ProjectInvitationItem>(`/projects/${projectId}/invitations`, {
        method: 'POST',
        body: payload,
      }),
    respondInvitation: (
      invitationId: string,
      accept: boolean,
      acceptCommissionAgreement?: boolean,
    ) =>
      this.request<ProjectInvitationItem>(`/projects/invitations/${invitationId}/respond`, {
        method: 'POST',
        body: { accept, acceptCommissionAgreement },
      }),
    getWorkspace: (projectId: string) =>
      this.request<ProjectWorkspaceResponse>(`/projects/${projectId}/workspace`),
    listMembers: (projectId: string) =>
      this.request<ProjectCollaboratorItem[]>(`/projects/${projectId}/members`),
    updateMemberPermissions: (
      projectId: string,
      memberUserId: string,
      payload: Partial<Pick<ProjectCollaboratorItem, 'role' | 'canManageTasks' | 'canManageMilestones' | 'canInviteMembers'>>,
    ) =>
      this.request<ProjectCollaboratorItem>(`/projects/${projectId}/members/${memberUserId}`, {
        method: 'PATCH',
        body: payload,
      }),
    createTask: (
      projectId: string,
      payload: {
        title: string;
        description?: string;
        priority?: TaskPriority;
        assignedToId?: string;
        dueDate?: string;
      },
    ) =>
      this.request<ProjectTaskItem>(`/projects/${projectId}/tasks`, {
        method: 'POST',
        body: payload,
      }),
    updateTask: (
      projectId: string,
      taskId: string,
      payload: Partial<{
        title: string;
        description: string;
        status: TaskStatus;
        priority: TaskPriority;
        assignedToId: string | null;
        dueDate: string | null;
      }>,
    ) =>
      this.request<ProjectTaskItem>(`/projects/${projectId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: payload,
      }),
    createMilestone: (
      projectId: string,
      payload: {
        title: string;
        description?: string;
        amount?: number;
        currency?: string;
        dueDate?: string;
        assignedMemberId?: string;
        deliverables?: string;
      },
    ) =>
      this.request<ProjectMilestoneItem>(`/projects/${projectId}/milestones`, {
        method: 'POST',
        body: payload,
      }),
    updateMilestone: (
      projectId: string,
      milestoneId: string,
      payload: Partial<{
        title: string;
        description: string;
        amount: number;
        dueDate: string | null;
        assignedMemberId: string | null;
        deliverables: string;
        submissionNotes: string;
        status: MilestoneStatus;
        approvalNotes: string;
        paymentProvider: 'NONE' | 'MANUAL_RECORD' | 'RAZORPAY';
        paymentTrackingStatus: ProjectMilestoneItem['paymentTrackingStatus'];
        externalPaymentRef: string;
      }>,
    ) =>
      this.request<ProjectMilestoneItem>(`/projects/${projectId}/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: payload,
      }),
    getCommissionDisclosure: (projectId: string) =>
      this.request<ProjectCommissionDisclosureResponse>(
        `/projects/${projectId}/commission-disclosure`,
      ),
    acceptCommissionAgreement: (
      projectId: string,
      payload: { accepted: true; applicationId?: string; participatingUserIds?: string[] },
    ) =>
      this.request<ProjectCommissionAgreementItem>(`/projects/${projectId}/commission-agreement`, {
        method: 'POST',
        body: payload,
      }),
    listCommissionAgreements: (projectId: string) =>
      this.request<ProjectCommissionAgreementItem[]>(
        `/projects/${projectId}/commission-agreements`,
      ),
    getFinancials: (projectId: string) =>
      this.request<ProjectFinancialSummaryResponse>(`/projects/${projectId}/financials`),
    initiateMilestonePayment: (projectId: string, milestoneId: string, idempotencyKey: string) =>
      this.request<InitiateMilestonePaymentResult>(
        `/projects/${projectId}/milestones/${milestoneId}/payments/initiate`,
        { method: 'POST', body: { idempotencyKey } },
      ),
    verifyMilestonePayment: (
      projectId: string,
      milestoneId: string,
      payload: {
        paymentTransactionId: string;
        razorpayOrderId: string;
        razorpayPaymentId: string;
        razorpaySignature: string;
      },
    ) =>
      this.request<{
        transaction: ProjectPaymentTransactionItem;
        ledgerEntry: ProjectCommissionLedgerItem;
        milestone: ProjectMilestoneItem;
      }>(`/projects/${projectId}/milestones/${milestoneId}/payments/verify`, {
        method: 'POST',
        body: payload,
      }),
    requestMilestoneRefund: (
      projectId: string,
      milestoneId: string,
      payload: {
        paymentTransactionId: string;
        refundAmountPaise: number;
        reason: string;
        idempotencyKey?: string;
      },
    ) =>
      this.request<ProjectPaymentRefundItem>(
        `/projects/${projectId}/milestones/${milestoneId}/refunds`,
        { method: 'POST', body: payload },
      ),
    postUpdate: (
      projectId: string,
      payload: { title: string; content: string; attachments?: ProjectAttachment[] },
    ) =>
      this.request<ProjectUpdateItem>(`/projects/${projectId}/updates`, {
        method: 'POST',
        body: payload,
      }),
  };

  public readonly messages = {
    listConversations: (query: { search?: string; archived?: boolean; page?: number; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (query.search) params.set('search', query.search);
      if (query.archived !== undefined) params.set('archived', String(query.archived));
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<PaginatedResponse<ConversationItem>>(
        `/messages/conversations${qs ? `?${qs}` : ''}`,
      );
    },
    createOrGetDirectConversation: (participantId: string, leadId?: string) =>
      this.request<ConversationItem>('/messages/conversations', {
        method: 'POST',
        body: { participantId, ...(leadId ? { leadId } : {}) },
      }),
    getConversation: (conversationId: string) =>
      this.request<ConversationItem>(`/messages/conversations/${conversationId}`),
    updateConversation: (
      conversationId: string,
      payload: { title?: string; isArchived?: boolean; isMuted?: boolean },
    ) =>
      this.request<ConversationItem>(`/messages/conversations/${conversationId}`, {
        method: 'PATCH',
        body: payload,
      }),
    markConversationRead: (conversationId: string) =>
      this.request<{ readCount: number }>(`/messages/conversations/${conversationId}/read`, {
        method: 'POST',
      }),
    markAllRead: () =>
      this.request<{ conversationsCleared: number; messagesMarkedRead: number }>(
        '/messages/read-all',
        { method: 'POST' },
      ),
    uploadAttachment: (
      conversationId: string,
      formData: FormData,
      onProgress?: (percent: number) => void,
    ) =>
      this.uploadFormData<MessageAttachment>(
        `/messages/conversations/${conversationId}/attachments`,
        formData,
        onProgress,
      ),
    listAttachments: (conversationId: string, page = 1, limit = 30) =>
      this.request<
        PaginatedResponse<{
          messageId: string;
          senderId?: string;
          senderName: string;
          createdAt: string;
          attachment: MessageAttachment;
        }>
      >(`/messages/conversations/${conversationId}/attachments?page=${page}&limit=${limit}`),
    archiveConversation: (conversationId: string, archived = true) =>
      this.request<ConversationItem>(`/messages/conversations/${conversationId}/archive`, {
        method: 'POST',
        body: { archived },
      }),
    muteConversation: (conversationId: string, muted = true) =>
      this.request<ConversationItem>(`/messages/conversations/${conversationId}/mute`, {
        method: 'POST',
        body: { muted },
      }),
    deleteConversationForMe: (conversationId: string) =>
      this.request<{ deleted: boolean }>(`/messages/conversations/${conversationId}`, {
        method: 'DELETE',
      }),
    listMessages: (
      conversationId: string,
      query: { before?: string; q?: string; limit?: number } = {},
    ) => {
      const params = new URLSearchParams();
      if (query.before) params.set('before', query.before);
      if (query.q) params.set('q', query.q);
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<{ items: MessageItem[]; hasMore: boolean; nextBefore: string | null }>(
        `/messages/conversations/${conversationId}/messages${qs ? `?${qs}` : ''}`,
      );
    },
    sendMessage: (
      conversationId: string,
      payload: {
        content: string;
        type?: MessageType;
        replyToMessageId?: string;
        clientMessageId?: string;
        attachments?: MessageAttachment[];
      },
    ) =>
      this.request<MessageItem>(`/messages/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: payload,
      }),
    pinMessage: (messageId: string) =>
      this.request<MessageItem>(`/messages/${messageId}/pin`, { method: 'POST' }),
    unpinMessage: (messageId: string) =>
      this.request<MessageItem>(`/messages/${messageId}/pin`, { method: 'DELETE' }),
    editMessage: (messageId: string, content: string) =>
      this.request<MessageItem>(`/messages/${messageId}`, {
        method: 'PATCH',
        body: { content },
      }),
    deleteMessage: (messageId: string, mode: MessageDeleteMode = 'FOR_EVERYONE') =>
      this.request<MessageItem>(`/messages/${messageId}?mode=${encodeURIComponent(mode)}`, {
        method: 'DELETE',
        body: { mode },
      }),
    addReaction: (messageId: string, emoji: PredefinedReaction) =>
      this.request<MessageItem>(`/messages/${messageId}/reactions`, {
        method: 'POST',
        body: { emoji },
      }),
    removeReaction: (messageId: string, emoji?: PredefinedReaction) =>
      this.request<MessageItem>(`/messages/${messageId}/reactions`, {
        method: 'DELETE',
        body: emoji ? { emoji } : undefined,
      }),
    reportMessage: (messageId: string, reason: string, details?: string) =>
      this.request<MessageReportItem>(`/messages/${messageId}/reports`, {
        method: 'POST',
        body: { reason, details },
      }),
    getProjectChat: (projectId: string) =>
      this.request<ConversationItem>(`/messages/projects/${projectId}`),
    initializeProjectChat: (projectId: string) =>
      this.request<ConversationItem>(`/messages/projects/${projectId}/initialize`, {
        method: 'POST',
      }),
    getPresence: (userIds: string[]) =>
      this.request<UserPresenceInfo[]>(
        `/messages/presence?userIds=${encodeURIComponent(userIds.join(','))}`,
      ),
    updatePresencePrivacy: (payload: {
      availability?: UserSelectableAvailability | AvailabilityStatus;
      dndUntil?: string | null;
      showOnlineStatus?: boolean;
      showLastSeen?: boolean;
    }) =>
      this.request<UserPresenceInfo>('/messages/presence', {
        method: 'PATCH',
        body: payload,
      }),
  };

  public readonly sponsorships = {
    getConfig: () =>
      this.request<SponsorshipPlatformConfigItem>('/sponsorships/config', { auth: false }),

    getMyCreatorProfile: () =>
      this.request<CreatorProfileItem>('/sponsorships/creators/me'),
    upsertMyCreatorProfile: (payload: Record<string, unknown>) =>
      this.request<CreatorProfileItem>('/sponsorships/creators/me', {
        method: 'PUT',
        body: payload,
      }),
    discoverCreators: (query: {
      q?: string;
      category?: string;
      language?: string;
      location?: string;
      platform?: SocialPlatform;
      minFollowers?: number;
      verifiedOnly?: boolean;
      availability?: 'AVAILABLE' | 'LIMITED' | 'BOOKED';
      page?: number;
      limit?: number;
    } = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<CreatorProfileItem>>(
        `/sponsorships/creators${qs ? `?${qs}` : ''}`,
        { auth: false },
      );
    },
    getCreatorProfile: (userIdOrUsername: string) =>
      this.request<CreatorProfileItem>(`/sponsorships/creators/${userIdOrUsername}`, {
        auth: false,
      }),

    getMyBrandProfile: () =>
      this.request<BrandProfileItem>('/sponsorships/brands/me'),
    upsertMyBrandProfile: (payload: Record<string, unknown>) =>
      this.request<BrandProfileItem>('/sponsorships/brands/me', {
        method: 'PUT',
        body: payload,
      }),
    getBrandProfile: (userId: string) =>
      this.request<BrandProfileItem>(`/sponsorships/brands/${userId}`, { auth: false }),

    getCreatorAnalytics: () =>
      this.request<CreatorAnalyticsDashboard>('/sponsorships/analytics/creator'),
    getBrandAnalytics: () =>
      this.request<BrandAnalyticsDashboard>('/sponsorships/analytics/brand'),
    getCampaignAnalytics: (campaignId: string) =>
      this.request<CampaignAnalyticsDetail>(`/sponsorships/campaigns/${campaignId}/analytics`),

    discoverCampaigns: (query: {
      section?: CampaignDiscoverySection;
      q?: string;
      category?: string;
      industry?: string;
      location?: string;
      workMode?: CampaignWorkMode;
      platform?: SocialPlatform;
      creatorCategory?: string;
      language?: string;
      compensationType?: CampaignCompensationType;
      minBudget?: number;
      maxBudget?: number;
      status?: 'APPROVED' | 'ACTIVE' | 'COMPLETED';
      sort?: 'recent' | 'budget_high' | 'deadline' | 'applicants';
      page?: number;
      limit?: number;
    } = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<SponsorshipCampaignItem>>(
        `/sponsorships/campaigns${qs ? `?${qs}` : ''}`,
      );
    },
    getMyCampaigns: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<SponsorshipCampaignItem>>(
        `/sponsorships/campaigns/mine?page=${page}&limit=${limit}`,
      ),
    createCampaign: (payload: Record<string, unknown>) =>
      this.request<SponsorshipCampaignItem>('/sponsorships/campaigns', {
        method: 'POST',
        body: payload,
      }),
    uploadCampaignAttachment: (campaignId: string, formData: FormData) =>
      this.uploadFormData<CampaignAttachment>(
        `/sponsorships/campaigns/${campaignId}/attachments`,
        formData,
      ),
    getCampaignById: (campaignId: string) =>
      this.request<SponsorshipCampaignItem>(`/sponsorships/campaigns/${campaignId}`),
    updateCampaign: (campaignId: string, payload: Record<string, unknown>) =>
      this.request<SponsorshipCampaignItem>(`/sponsorships/campaigns/${campaignId}`, {
        method: 'PATCH',
        body: payload,
      }),
    pauseCampaign: (campaignId: string, note?: string) =>
      this.request<SponsorshipCampaignItem>(`/sponsorships/campaigns/${campaignId}/pause`, {
        method: 'POST',
        body: { note },
      }),
    resumeCampaign: (campaignId: string, note?: string) =>
      this.request<SponsorshipCampaignItem>(`/sponsorships/campaigns/${campaignId}/resume`, {
        method: 'POST',
        body: { note },
      }),
    closeCampaign: (campaignId: string, note?: string) =>
      this.request<SponsorshipCampaignItem>(`/sponsorships/campaigns/${campaignId}/close`, {
        method: 'POST',
        body: { note },
      }),

    submitApplication: (
      campaignId: string,
      payload: {
        introduction: string;
        suitabilityReason: string;
        proposedPrice: number;
        currency?: string;
        expectedDeliverables: string[];
        portfolioLinks?: string[];
        previousWorkNotes?: string;
        availability: string;
      },
    ) =>
      this.request<CampaignApplicationItem>(
        `/sponsorships/campaigns/${campaignId}/applications`,
        { method: 'POST', body: payload },
      ),
    listCampaignApplications: (campaignId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<CampaignApplicationItem>>(
        `/sponsorships/campaigns/${campaignId}/applications?page=${page}&limit=${limit}`,
      ),
    getMyApplications: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<CampaignApplicationItem>>(
        `/sponsorships/applications/mine?page=${page}&limit=${limit}`,
      ),
    withdrawApplication: (applicationId: string) =>
      this.request<CampaignApplicationItem>(
        `/sponsorships/applications/${applicationId}/withdraw`,
        { method: 'POST' },
      ),
    updateApplicationStatus: (
      applicationId: string,
      payload: {
        status: CampaignApplicationStatus;
        brandNotes?: string;
        rejectionReason?: string;
        requestedInfoMessage?: string;
      },
    ) =>
      this.request<CampaignApplicationItem>(
        `/sponsorships/applications/${applicationId}/status`,
        { method: 'PATCH', body: payload },
      ),
    respondToDirectOffer: (
      applicationId: string,
      payload: { accept: boolean; note?: string },
    ) =>
      this.request<{
        application: CampaignApplicationItem;
        agreement?: CampaignAgreementItem;
        collaborationId?: string;
      }>(`/sponsorships/applications/${applicationId}/accept-offer`, {
        method: 'POST',
        body: payload,
      }),
    sendInvitation: (
      campaignId: string,
      payload: {
        creatorUserId: string;
        message?: string;
        proposedCompensation?: number;
        currency?: string;
      },
    ) =>
      this.request<CampaignInvitationItem>(
        `/sponsorships/campaigns/${campaignId}/invitations`,
        { method: 'POST', body: payload },
      ),
    getMyInvitations: () =>
      this.request<CampaignInvitationItem[]>('/sponsorships/invitations/mine'),
    respondInvitation: (invitationId: string, accept: boolean) =>
      this.request<{
        invitation: CampaignInvitationItem;
        negotiation?: CampaignNegotiationItem;
      }>(`/sponsorships/invitations/${invitationId}/respond`, {
        method: 'POST',
        body: { accept },
      }),

    getOrStartNegotiation: (applicationId: string) =>
      this.request<{
        negotiation: CampaignNegotiationItem;
        agreement?: CampaignAgreementItem;
      }>(`/sponsorships/applications/${applicationId}/negotiation`),
    postNegotiationMessage: (
      negotiationId: string,
      payload: {
        message: string;
        proposedPrice?: number;
        proposedDeliverables?: string[];
        proposedDeadline?: string;
        isCounteroffer?: boolean;
      },
    ) =>
      this.request<CampaignNegotiationItem>(
        `/sponsorships/negotiations/${negotiationId}/messages`,
        { method: 'POST', body: payload },
      ),
    acceptNegotiationTerms: (
      negotiationId: string,
      payload: {
        accept: boolean;
        contentRequirements?: string;
        approvalRequirements?: string;
        cancellationTerms?: string;
      },
    ) =>
      this.request<{
        negotiation: CampaignNegotiationItem;
        agreement?: CampaignAgreementItem;
        collaborationId?: string;
      }>(`/sponsorships/negotiations/${negotiationId}/decision`, {
        method: 'POST',
        body: payload,
      }),

    listMyCollaborations: () =>
      this.request<CampaignCollaborationItem[]>('/sponsorships/collaborations/mine'),
    getWorkspace: (collaborationId: string) =>
      this.request<{
        collaboration: CampaignCollaborationItem;
        agreement: CampaignAgreementItem | null;
        deliverables: CampaignDeliverableItem[];
        submissions: CampaignSubmissionItem[];
        payment: CampaignPaymentItem | null;
        myRole: 'BRAND' | 'CREATOR';
      }>(`/sponsorships/collaborations/${collaborationId}`),
    createDeliverable: (
      collaborationId: string,
      payload: {
        title: string;
        description?: string;
        format: string;
        platform: SocialPlatform;
        dueDate?: string;
      },
    ) =>
      this.request<CampaignDeliverableItem>(
        `/sponsorships/collaborations/${collaborationId}/deliverables`,
        { method: 'POST', body: payload },
      ),
    updateDeliverable: (
      deliverableId: string,
      payload: {
        title?: string;
        description?: string;
        status?: DeliverableStatus;
        dueDate?: string | null;
      },
    ) =>
      this.request<CampaignDeliverableItem>(`/sponsorships/deliverables/${deliverableId}`, {
        method: 'PATCH',
        body: payload,
      }),
    uploadCollaborationMedia: (collaborationId: string, formData: FormData) =>
      this.uploadFormData<{ url: string; key: string }>(
        `/sponsorships/collaborations/${collaborationId}/media`,
        formData,
      ),
    submitContent: (
      collaborationId: string,
      payload: {
        deliverableId: string;
        submissionType: 'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK';
        mediaUrl: string;
        linkedVideoId?: string;
        caption?: string;
        notes?: string;
      },
    ) =>
      this.request<CampaignSubmissionItem>(
        `/sponsorships/collaborations/${collaborationId}/submissions`,
        { method: 'POST', body: payload },
      ),
    publishSubmissionToPlatform: (submissionId: string) =>
      this.request<CampaignSubmissionItem>(`/sponsorships/submissions/${submissionId}/publish`, {
        method: 'POST',
      }),
    openCollaborationChat: (collaborationId: string) =>
      this.request<ConversationItem>(`/sponsorships/collaborations/${collaborationId}/chat`, {
        method: 'POST',
      }),
    reviewSubmission: (
      submissionId: string,
      payload: {
        reviewStatus: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
        reviewFeedback?: string;
      },
    ) =>
      this.request<CampaignSubmissionItem>(`/sponsorships/submissions/${submissionId}/review`, {
        method: 'PATCH',
        body: payload,
      }),
    addOrToggleTask: (
      collaborationId: string,
      payload: { title?: string; completed?: boolean; dueDate?: string },
      taskId?: string,
    ) =>
      this.request<CampaignCollaborationItem>(
        taskId
          ? `/sponsorships/collaborations/${collaborationId}/tasks/${taskId}`
          : `/sponsorships/collaborations/${collaborationId}/tasks`,
        { method: taskId ? 'PATCH' : 'POST', body: payload },
      ),
    postCollaborationUpdate: (collaborationId: string, content: string) =>
      this.request<CampaignCollaborationItem>(
        `/sponsorships/collaborations/${collaborationId}/updates`,
        { method: 'POST', body: { content } },
      ),
    completeCollaboration: (collaborationId: string) =>
      this.request<CampaignCollaborationItem>(
        `/sponsorships/collaborations/${collaborationId}/complete`,
        { method: 'POST' },
      ),

    listMyPayments: () =>
      this.request<CampaignPaymentItem[]>('/sponsorships/payments/mine'),
    requestPaymentRefund: (
      paymentId: string,
      payload: { refundAmountInr?: number; reason: string },
    ) =>
      this.request<CampaignPaymentItem>(`/sponsorships/payments/${paymentId}/refund-request`, {
        method: 'POST',
        body: payload,
      }),
    updatePaymentRecord: (
      paymentId: string,
      payload: {
        status: CampaignPaymentStatus;
        paymentProvider?: 'NONE' | 'MANUAL_EXTERNAL' | 'RAZORPAY';
        verificationSource?:
          | 'UNVERIFIED'
          | 'MANUAL_EXTERNAL_RECORD'
          | 'RAZORPAY_WEBHOOK'
          | 'ADMIN_RECONCILED';
        externalReference?: string;
        note: string;
        disputeReason?: string;
        refundReason?: string;
      },
    ) =>
      this.request<CampaignPaymentItem>(`/sponsorships/payments/${paymentId}`, {
        method: 'PATCH',
        body: payload,
      }),

    upsertAffiliateProgram: (
      campaignId: string,
      payload: {
        commissionModel: 'PERCENTAGE' | 'FIXED_PER_CONVERSION';
        commissionValue: number;
        currency?: string;
        eligibleProducts: string[];
        attributionWindowDays?: number;
        conversionConditions: string;
        startDate?: string;
        endDate?: string;
        isActive?: boolean;
      },
    ) =>
      this.request<AffiliateProgramItem>(
        `/sponsorships/campaigns/${campaignId}/affiliate-program`,
        { method: 'PUT', body: payload },
      ),
    getAffiliateProgram: (campaignId: string) =>
      this.request<AffiliateProgramItem | null>(
        `/sponsorships/campaigns/${campaignId}/affiliate-program`,
      ),
    createAffiliateLink: (campaignId: string, destinationUrl: string) =>
      this.request<AffiliateLinkItem>(
        `/sponsorships/campaigns/${campaignId}/affiliate-links`,
        { method: 'POST', body: { destinationUrl } },
      ),
    trackReferralClick: (code: string) =>
      this.request<{ destinationUrl: string; suspiciousFlag: boolean }>(
        `/sponsorships/affiliate/r/${code}`,
        { auth: false },
      ),
    recordAffiliateConversion: (payload: {
      referralCode: string;
      orderReference: string;
      saleAmount: number;
    }) =>
      this.request<AffiliateCommissionItem>('/sponsorships/affiliate/conversions', {
        method: 'POST',
        body: payload,
      }),
    getMyAffiliateDashboard: () =>
      this.request<{ links: AffiliateLinkItem[]; commissions: AffiliateCommissionItem[] }>(
        '/sponsorships/affiliate/mine',
      ),
    disputeCommission: (commissionId: string, reason: string) =>
      this.request<AffiliateCommissionItem>(
        `/sponsorships/affiliate/commissions/${commissionId}/dispute`,
        { method: 'POST', body: { reason } },
      ),

    createReport: (payload: {
      targetType: 'CAMPAIGN' | 'CREATOR_PROFILE' | 'BRAND_PROFILE' | 'SUBMISSION';
      targetId: string;
      reason: string;
      details?: string;
    }) =>
      this.request<CampaignReportItem>('/sponsorships/reports', {
        method: 'POST',
        body: payload,
      }),
  };

  public readonly subscriptions = {
    listPlans: () =>
      this.request<SubscriptionPlanItem[]>('/subscriptions/plans', { auth: false }),
    getPlanById: (planId: string) =>
      this.request<SubscriptionPlanItem>(`/subscriptions/plans/${planId}`, { auth: false }),
    getMySubscription: () =>
      this.request<{
        trial: SubscriptionTrialItem;
        subscription: UserSubscriptionItem | null;
        mandates: SubscriptionMandateItem[];
        config: SubscriptionPlatformConfigItem;
      }>('/subscriptions/me'),
    getMyHistory: () =>
      this.request<SubscriptionHistoryEntry[]>('/subscriptions/me/history'),
    getMyEntitlements: () =>
      this.request<UserEntitlementSnapshot>('/subscriptions/me/entitlements'),
    listMyPayments: () =>
      this.request<SubscriptionPaymentItem[]>('/subscriptions/me/payments'),
    listMyInvoices: () =>
      this.request<SubscriptionInvoiceItem[]>('/subscriptions/me/invoices'),
    listMyMandates: () =>
      this.request<SubscriptionMandateItem[]>('/subscriptions/me/mandates'),
    createSubscription: (payload: {
      planId?: string;
      planCode?: string;
      preferredPaymentMethod?: PaymentMethodCategory;
      upiApp?: string;
      replacePendingCheckout?: boolean;
      consentAccepted: boolean;
    }) =>
      this.request<CreateSubscriptionCheckoutResult>('/subscriptions/create', {
        method: 'POST',
        body: payload,
      }),
    refreshSubscriptionStatus: (subscriptionId: string) =>
      this.request<{
        subscription: UserSubscriptionItem;
        reconciled: boolean;
        outcome: string;
        gatewayStatusReason?: string;
      }>(`/subscriptions/${subscriptionId}/refresh`, {
        method: 'POST',
      }),
    verifyCheckout: (
      subscriptionId: string,
      payload: {
        razorpayPaymentId: string;
        razorpaySignature: string;
        razorpaySubscriptionId?: string;
        paymentMethodCategory?: PaymentMethodCategory;
        upiHandleMasked?: string;
        upiApp?: string;
      },
    ) =>
      this.request<UserSubscriptionItem>(
        `/subscriptions/${subscriptionId}/checkout/verify`,
        { method: 'POST', body: payload },
      ),
    cancelSubscription: (
      subscriptionId: string,
      payload: {
        cancelAtCycleEnd?: boolean;
        reason: string;
        confirmCancellation: boolean;
      },
    ) =>
      this.request<UserSubscriptionItem>(`/subscriptions/${subscriptionId}/cancel`, {
        method: 'POST',
        body: payload,
      }),
    reactivateSubscription: (subscriptionId: string) =>
      this.request<UserSubscriptionItem>(`/subscriptions/${subscriptionId}/reactivate`, {
        method: 'POST',
      }),
    getPaymentById: (paymentId: string) =>
      this.request<SubscriptionPaymentItem>(`/subscriptions/payments/${paymentId}`),
    retryPayment: (paymentId: string) =>
      this.request<{ subscription: UserSubscriptionItem; retryGuidance: string }>(
        `/subscriptions/payments/${paymentId}/retry`,
        { method: 'POST' },
      ),
    requestRefund: (paymentId: string, reason: string) =>
      this.request<SubscriptionRefundItem>(
        `/subscriptions/payments/${paymentId}/refund-request`,
        { method: 'POST', body: { reason } },
      ),
    getInvoicePdfUrl: (invoiceId: string) =>
      `${this.baseUrl}/subscriptions/invoices/${invoiceId}/pdf`,
  };

  public readonly videoTranslations = {
    getConfig: () =>
      this.request<{
        translationEnabled: boolean;
        languages: TranslationLanguage[];
        maxVideoDurationSeconds: number;
        maxTargetLanguagesPerVideo: number;
        dataProcessingDisclosure: string;
      }>('/video-translations/config', { auth: false }),
    listLanguages: () =>
      this.request<TranslationLanguage[]>('/video-translations/languages', { auth: false }),
    requestTranslation: (
      videoId: string,
      payload: {
        autoDetectLanguage?: boolean;
        sourceLanguageCode?: TranslationLanguageCode;
        targetSubtitleLanguages: TranslationLanguageCode[];
        generateDubbedAudio?: boolean;
        targetAudioLanguages?: TranslationLanguageCode[];
        style?: TranslationStyle;
        voiceProfile?: TtsVoiceProfile;
        confirmQuotaEstimate?: boolean;
      },
    ) =>
      this.request<TranslationJobItem>(`/videos/${videoId}/translations`, {
        method: 'POST',
        body: payload,
      }),
    requestViewerTranslation: (
      videoId: string,
      targetLanguageCode: TranslationLanguageCode,
    ) =>
      this.request<{
        outcome: 'QUEUED' | 'IN_PROGRESS' | 'ALREADY_READY' | 'ORIGINAL_LANGUAGE';
        job?: TranslationJobItem;
        translation?: VideoTranslationItem;
      }>(`/videos/${videoId}/translations/on-demand`, {
        method: 'POST',
        body: { targetLanguageCode },
      }),
    getVideoTranslations: (videoId: string) =>
      this.request<VideoTranslationOverviewResponse>(`/videos/${videoId}/translations`),
    listVideoJobs: (videoId: string) =>
      this.request<TranslationJobItem[]>(`/videos/${videoId}/translations/jobs`),
    getJobById: (jobId: string) =>
      this.request<TranslationJobItem>(`/video-translations/jobs/${jobId}`),
    retryJob: (jobId: string) =>
      this.request<TranslationJobItem>(`/video-translations/jobs/${jobId}/retry`, {
        method: 'POST',
      }),
    cancelJob: (jobId: string) =>
      this.request<TranslationJobItem>(`/video-translations/jobs/${jobId}/cancel`, {
        method: 'POST',
      }),
    deleteTranslation: (videoId: string, translationId: string) =>
      this.request<{ deleted: boolean }>(`/videos/${videoId}/translations/${translationId}`, {
        method: 'DELETE',
      }),
    getTranscript: (videoId: string) =>
      this.request<VideoTranscriptItem>(`/videos/${videoId}/transcript`),
    updateTranscript: (
      videoId: string,
      payload: {
        sourceLanguageCode?: TranslationLanguageCode;
        confirmDetectedLanguage?: boolean;
        changeNote?: string;
        segments: Array<{
          segmentId: string;
          startMs: number;
          endMs: number;
          text: string;
          speakerId?: string;
        }>;
      },
    ) =>
      this.request<VideoTranscriptItem>(`/videos/${videoId}/transcript`, {
        method: 'PATCH',
        body: payload,
      }),
    getTranscriptVersions: (videoId: string) =>
      this.request<TranscriptVersionItem[]>(`/videos/${videoId}/transcript/versions`),
    getTranslatedTranscript: (videoId: string, languageCode: TranslationLanguageCode) =>
      this.request<VideoTranslationItem>(
        `/videos/${videoId}/translations/${languageCode}/transcript`,
      ),
    updateTranslatedTranscript: (
      videoId: string,
      languageCode: TranslationLanguageCode,
      payload: {
        changeNote?: string;
        regenerateAssets?: boolean;
        segments: Array<{ segmentId: string; translatedText: string }>;
      },
    ) =>
      this.request<VideoTranslationItem>(
        `/videos/${videoId}/translations/${languageCode}/transcript`,
        { method: 'PATCH', body: payload },
      ),
    getSubtitles: (videoId: string, languageCode: TranslationLanguageCode, format: 'VTT' | 'SRT' = 'VTT') =>
      this.request<{
        languageCode: TranslationLanguageCode;
        rtl: boolean;
        aiGeneratedLabel: string;
        provenance: string;
        format: 'VTT' | 'SRT';
        content: string;
        cues: SubtitleCue[];
        url?: string;
      }>(`/videos/${videoId}/translations/${languageCode}/subtitles?format=${format}`),
    getDubbedAudio: (videoId: string, languageCode: TranslationLanguageCode) =>
      this.request<{
        languageCode: TranslationLanguageCode;
        audioUrl: string;
        durationSeconds: number;
        voiceProfile: TtsVoiceProfile;
        voiceLabel: string;
        aiGeneratedLabel: string;
      }>(`/videos/${videoId}/translations/${languageCode}/audio`),
    getMyLanguagePreferences: () =>
      this.request<LanguagePreferenceItem>('/users/me/language-preferences'),
    updateMyLanguagePreferences: (payload: Partial<LanguagePreferenceItem>) =>
      this.request<LanguagePreferenceItem>('/users/me/language-preferences', {
        method: 'PATCH',
        body: payload,
      }),
    getMyUsage: () =>
      this.request<TranslationUsageSummary>('/video-translations/usage/me'),
    listMyUsageHistory: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<TranslationUsageHistoryItem>>(
        `/video-translations/usage/me/history?page=${page}&limit=${limit}`,
      ),
    reportTranslation: (
      videoId: string,
      payload: {
        translationId?: string;
        languageCode?: TranslationLanguageCode;
        reason: string;
        details?: string;
      },
    ) =>
      this.request<TranslationReportItem>(`/videos/${videoId}/translations/reports`, {
        method: 'POST',
        body: payload,
      }),
  };

  public readonly rewards = {
    getDashboard: () => this.request<RewardDashboardResponse>('/rewards/dashboard'),
    getWallet: () => this.request<RewardWallet>('/rewards/wallet'),
    listTransactions: (page = 1, limit = 25) =>
      this.request<PaginatedResponse<RewardTransaction>>(
        `/rewards/transactions?page=${page}&limit=${limit}`,
      ),
    listLevels: () => this.request<RewardLevelConfig[]>('/rewards/levels', { auth: false }),
    listAchievements: () =>
      this.request<RewardAchievement[]>('/rewards/achievements', { auth: false }),
    getMyAchievements: () =>
      this.request<UserRewardAchievement[]>('/rewards/achievements/me'),
    listCatalog: (category?: RewardCatalogCategory, page = 1, limit = 20) =>
      this.request<PaginatedResponse<RewardCatalogItem>>(
        `/rewards/catalog?page=${page}&limit=${limit}${category ? `&category=${category}` : ''}`,
      ),
    getCatalogItem: (rewardId: string) =>
      this.request<RewardCatalogItem>(`/rewards/catalog/${rewardId}`),
    redeemReward: (payload: { rewardId: string; couponCode?: string; confirmTerms: boolean }) =>
      this.request<RewardRedemption>('/rewards/redemptions', {
        method: 'POST',
        body: payload,
      }),
    listMyRedemptions: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<RewardRedemption>>(
        `/rewards/redemptions?page=${page}&limit=${limit}`,
      ),
    getRedemptionById: (redemptionId: string) =>
      this.request<RewardRedemption>(`/rewards/redemptions/${redemptionId}`),
    cancelRedemption: (redemptionId: string) =>
      this.request<RewardRedemption>(`/rewards/redemptions/${redemptionId}/cancel`, {
        method: 'POST',
      }),
    getMyReferrals: () => this.request<ReferralSummaryResponse>('/rewards/referrals/me'),
    generateReferralCode: () =>
      this.request<{ referralCode: string; shareUrl: string }>('/rewards/referrals/generate', {
        method: 'POST',
      }),
    listReferralHistory: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<ReferralRecord>>(
        `/rewards/referrals/history?page=${page}&limit=${limit}`,
      ),
    listMyCoupons: () => this.request<RewardCoupon[]>('/rewards/coupons/me'),
    applyExperience: (payload: { rewardId: string; statement: string }) =>
      this.request<RewardExperienceApplication>('/rewards/experience-applications', {
        method: 'POST',
        body: payload,
      }),
    listMyExperienceApplications: () =>
      this.request<RewardExperienceApplication[]>('/rewards/experience-applications/me'),
    updateVisibilityPreferences: (achievementsVisibleOnProfile: boolean) =>
      this.request<RewardWallet>('/rewards/preferences', {
        method: 'PATCH',
        body: { achievementsVisibleOnProfile },
      }),
    listScratchCards: () =>
      this.request<UserScratchCardItem[]>('/rewards/scratch-cards'),
    revealScratchCard: (cardId: string) =>
      this.request<UserScratchCardItem>(`/rewards/scratch-cards/${cardId}/reveal`, {
        method: 'POST',
      }),
  };

  public readonly userAnalytics = {
    getMyOverview: (days = 14) =>
      this.request<UserAnalyticsOverviewResponse>(`/analytics/me/overview?days=${days}`),
  };

  public readonly stories = {
    getFeed: () => this.request<StoryFeedGroup[]>('/stories/feed'),
    uploadMedia: (file: { uri?: string; name: string; mimeType: string; file?: Blob }) => {
      const form = new FormData();
      if (file.file) {
        form.append('media', file.file, file.name);
      } else if (file.uri) {
        form.append('media', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
      }
      return this.request<{
        storageKey: string;
        storageProvider: 'local' | 's3' | 'cloudinary';
        mediaUrl: string;
        mediaType: StoryMediaType;
      }>('/stories/upload', {
        method: 'POST',
        body: form,
      });
    },
    create: (payload: {
      mediaType?: StoryMediaType;
      storageKey?: string;
      storageProvider?: 'local' | 's3' | 'cloudinary';
      mediaUrl?: string;
      thumbnailUrl?: string;
      caption?: string;
      category?: VideoCategory;
      originalLanguage?: string;
      linkUrl?: string;
      privacy?: StoryPrivacy;
    }) =>
      this.request<StoryItem>('/stories', {
        method: 'POST',
        body: payload,
      }),
    recordView: (storyId: string) =>
      this.request<{ viewed: boolean; viewsCount: number }>(`/stories/${storyId}/view`, {
        method: 'POST',
      }),
    toggleLike: (storyId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/stories/${storyId}/like`, {
        method: 'POST',
      }),
    getViewers: (storyId: string) =>
      this.request<StoryViewerItem[]>(`/stories/${storyId}/viewers`),
    remove: (storyId: string) =>
      this.request<{ deleted: boolean }>(`/stories/${storyId}`, {
        method: 'DELETE',
      }),
    listUserHighlights: (userId: string) =>
      this.request<StoryHighlightItem[]>(`/stories/highlights/user/${userId}`),
    createHighlight: (payload: {
      title: string;
      coverUrl?: string;
      storyIds: string[];
      isVisible?: boolean;
    }) =>
      this.request<StoryHighlightItem>('/stories/highlights', {
        method: 'POST',
        body: payload,
      }),
    updateHighlight: (
      highlightId: string,
      payload: Partial<{
        title: string;
        coverUrl: string;
        storyIds: string[];
        isVisible: boolean;
        sortOrder: number;
      }>,
    ) =>
      this.request<StoryHighlightItem>(`/stories/highlights/${highlightId}`, {
        method: 'PATCH',
        body: payload,
      }),
    deleteHighlight: (highlightId: string) =>
      this.request<{ deleted: boolean }>(`/stories/highlights/${highlightId}`, {
        method: 'DELETE',
      }),
  };

  public readonly leads = {
    submitEnquiry: (payload: CreateEnquiryPayload) =>
      this.request<CustomerEnquiryItem>('/leads/enquiries', {
        method: 'POST',
        body: payload,
      }),
    getMyEnquiries: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<CustomerEnquiryItem>>(
        `/leads/enquiries/mine?page=${page}&limit=${limit}`,
      ),
    getEnquiryByReference: (referenceNumber: string, lookupToken?: string) =>
      this.request<CustomerEnquiryItem>(
        `/leads/enquiries/reference/${encodeURIComponent(referenceNumber)}${lookupToken ? `?token=${encodeURIComponent(lookupToken)}` : ''}`,
        { auth: !lookupToken },
      ),
    listLeads: (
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
      } = {},
    ) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<BusinessLeadItem>>(
        `/leads${qs ? `?${qs}` : ''}`,
      );
    },
    getLeadById: (leadId: string) =>
      this.request<LeadDetailResponse>(`/leads/${leadId}`),
    updateLead: (
      leadId: string,
      payload: {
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
    ) =>
      this.request<BusinessLeadItem>(`/leads/${leadId}`, {
        method: 'PATCH',
        body: payload,
      }),
    updateLeadStatus: (
      leadId: string,
      payload: {
        status: LeadStatus;
        reason?: string;
        lostReason?: string;
        customerVisibleResponse?: string;
        actualConvertedValuePaise?: number;
      },
    ) =>
      this.request<BusinessLeadItem>(`/leads/${leadId}/status`, {
        method: 'PATCH',
        body: payload,
      }),
    updateLeadPriority: (leadId: string, priority: LeadPriority) =>
      this.request<BusinessLeadItem>(`/leads/${leadId}/priority`, {
        method: 'PATCH',
        body: { priority },
      }),
    assignLead: (
      leadId: string,
      payload: { assignedToUserId: string | null; note?: string },
    ) =>
      this.request<BusinessLeadItem>(`/leads/${leadId}/assign`, {
        method: 'POST',
        body: payload,
      }),
    addActivity: (
      leadId: string,
      payload: {
        activityType: LeadFollowUpType;
        description: string;
        outcome?: string;
        scheduledAt?: string;
        isCompleted?: boolean;
      },
    ) =>
      this.request<LeadActivityItem>(`/leads/${leadId}/activities`, {
        method: 'POST',
        body: payload,
      }),
    updateFollowUp: (
      leadId: string,
      activityId: string,
      payload: { isCompleted: boolean; outcome?: string; nextFollowUpAt?: string | null },
    ) =>
      this.request<LeadActivityItem>(
        `/leads/${leadId}/follow-ups/${activityId}`,
        { method: 'PATCH', body: payload },
      ),
    convertLead: (
      leadId: string,
      payload: {
        actualConvertedValuePaise: number;
        customerVisibleResponse?: string;
        linkedProjectId?: string;
        linkedPaymentReference?: string;
        note?: string;
      },
    ) =>
      this.request<BusinessLeadItem>(`/leads/${leadId}/convert`, {
        method: 'POST',
        body: payload,
      }),
    openLeadChat: (leadId: string) =>
      this.request<ConversationItem>(`/leads/${leadId}/chat`, {
        method: 'POST',
      }),
    getAnalyticsOverview: (period: '7d' | '30d' | '90d' | 'all' = '30d', businessUserId?: string) =>
      this.request<LeadAnalyticsOverviewResponse>(
        `/leads/analytics/overview?period=${period}${businessUserId ? `&businessUserId=${encodeURIComponent(businessUserId)}` : ''}`,
      ),
    getAnalyticsBySource: (period: '7d' | '30d' | '90d' | 'all' = '30d', businessUserId?: string) =>
      this.request<LeadAnalyticsOverviewResponse['bySource']>(
        `/leads/analytics/sources?period=${period}${businessUserId ? `&businessUserId=${encodeURIComponent(businessUserId)}` : ''}`,
      ),
    getSettings: () =>
      this.request<LeadEnquirySettingsItem>('/leads/settings'),
    updateSettings: (payload: {
      enquiriesEnabled?: boolean;
      allowVideoEnquiriesByDefault?: boolean;
      duplicateWindowHours?: number;
      maxEnquiriesPerSenderPerDay?: number;
      responseWindowNote?: string;
      autoNotifyTeamOnNewLead?: boolean;
    }) =>
      this.request<LeadEnquirySettingsItem>('/leads/settings', {
        method: 'PATCH',
        body: payload,
      }),
    listTeamMembers: () =>
      this.request<BusinessTeamMemberItem[]>('/leads/team'),
    addTeamMember: (payload: {
      memberUserId?: string;
      memberEmail?: string;
      memberRoleTitle?: string;
      canViewAllLeads?: boolean;
      canEditAssignedLeads?: boolean;
      canAssignLeads?: boolean;
      canViewAnalytics?: boolean;
    }) =>
      this.request<BusinessTeamMemberItem>('/leads/team', {
        method: 'POST',
        body: payload,
      }),
    revokeTeamMember: (memberUserId: string) =>
      this.request<{ revoked: boolean }>(`/leads/team/${memberUserId}`, {
        method: 'DELETE',
      }),
    reportLead: (
      leadId: string,
      payload: { reason: string; details?: string },
    ) =>
      this.request<LeadReportItem>(`/leads/${leadId}/report`, {
        method: 'POST',
        body: payload,
      }),
  };

  public readonly roleVerifications = {
    getPolicies: () =>
      this.request<RoleVerificationPolicy[]>('/role-verifications/policies'),
    listMine: () =>
      this.request<{
        identityVerificationStatus: string;
        records: RoleVerificationRecordItem[];
      }>('/role-verifications/me'),
    submitOrUpdate: (payload: {
      accountRole: AccountRole;
      evidenceType: RoleVerificationEvidenceType;
      summary: string;
      organizationOrHandle?: string;
      evidenceReferences: Array<{
        id?: string;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        storageKey?: string;
        externalUrl?: string;
        note?: string;
      }>;
      submitForReview?: boolean;
    }) =>
      this.request<RoleVerificationRecordItem>('/role-verifications', {
        method: 'POST',
        body: payload,
      }),
    uploadEvidence: async (filePayload: {
      uri?: string;
      file?: Blob | File;
      name: string;
      mimeType: string;
    }) => {
      const formData = new FormData();
      if (filePayload.file) {
        formData.append('file', filePayload.file, filePayload.name);
      } else if (filePayload.uri) {
        formData.append('file', {
          uri: filePayload.uri,
          name: filePayload.name,
          type: filePayload.mimeType,
        } as unknown as Blob);
      }
      return this.request<RoleVerificationEvidenceRef>('/role-verifications/evidence/upload', {
        method: 'POST',
        body: formData,
      });
    },
    getMyEvidenceLinks: (verificationId: string) =>
      this.request<Array<{ id: string; fileName?: string; downloadUrl: string; expiresAt?: string }>>(
        `/role-verifications/${verificationId}/evidence-links`,
        { method: 'POST' },
      ),
  };

  public readonly network = {
    sendConnectionRequest: (recipientId: string, note?: string) =>
      this.request<ConnectionRequestItem>('/network/connections/requests', {
        method: 'POST',
        body: { recipientId, ...(note ? { note } : {}) },
      }),
    respondConnectionRequest: (requestId: string, action: 'ACCEPT' | 'REJECT' | 'WITHDRAW') =>
      this.request<{ request: ConnectionRequestItem; status: ConnectionStatus }>(
        `/network/connections/requests/${requestId}/respond`,
        {
          method: 'POST',
          body: { action },
        },
      ),
    removeConnection: (peerUserId: string) =>
      this.request<{ removed: boolean }>(`/network/connections/${peerUserId}`, {
        method: 'DELETE',
      }),
    listConnections: (query: { search?: string; page?: number; limit?: number } = {}) => {
      const params = new URLSearchParams();
      if (query.search) params.set('search', query.search);
      if (query.page) params.set('page', String(query.page));
      if (query.limit) params.set('limit', String(query.limit));
      const qs = params.toString();
      return this.request<PaginatedResponse<NetworkUserItem>>(
        `/network/connections${qs ? `?${qs}` : ''}`,
      );
    },
    listConnectionRequests: (direction: 'incoming' | 'outgoing' = 'incoming', page = 1, limit = 20) =>
      this.request<PaginatedResponse<ConnectionRequestItem>>(
        `/network/connections/requests?direction=${direction}&page=${page}&limit=${limit}`,
      ),
    listFollowers: (userId?: string, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (userId) params.set('userId', userId);
      return this.request<PaginatedResponse<NetworkUserItem>>(
        `/network/followers?${params.toString()}`,
      );
    },
    listFollowing: (userId?: string, page = 1, limit = 20) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (userId) params.set('userId', userId);
      return this.request<PaginatedResponse<NetworkUserItem>>(
        `/network/following?${params.toString()}`,
      );
    },
    getStatus: (peerUserId: string) =>
      this.request<{
        connectionStatus: ConnectionStatus;
        connectionRequestId?: string;
        isFollowing: boolean;
        isFollower: boolean;
        mutualConnectionsCount: number;
      }>(`/network/status/${peerUserId}`),
    recordProfileView: (userId: string) =>
      this.request<{ recorded: boolean }>(`/network/profiles/${userId}/view`, {
        method: 'POST',
      }),
    listMyProfileViews: (page = 1, limit = 20) =>
      this.request<ProfileViewsOverviewResponse>(
        `/network/profiles/me/views?page=${page}&limit=${limit}`,
      ),
  };

  public readonly jobs = {
    list: (
      query: {
        q?: string;
        workMode?: JobWorkMode;
        employmentType?: JobEmploymentType;
        experienceLevel?: JobExperienceLevel;
        category?: string;
        location?: string;
        skill?: string;
        page?: number;
        limit?: number;
      } = {},
    ) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<PaginatedResponse<JobPostingItem>>(`/jobs${qs ? `?${qs}` : ''}`);
    },
    create: (payload: {
      companyName: string;
      title: string;
      description: string;
      workMode?: JobWorkMode;
      employmentType?: JobEmploymentType;
      experienceLevel?: JobExperienceLevel;
      category?: string;
      requiredSkills?: string[];
      salaryMin?: number;
      salaryMax?: number;
      salaryCurrency?: string;
      salaryPeriod?: JobSalaryPeriod;
      location?: { country?: string; state?: string; district?: string; city?: string };
      expiresInDays?: number;
    }) => this.request<JobPostingItem>('/jobs', { method: 'POST', body: payload }),
    getById: (jobId: string) => this.request<JobPostingItem>(`/jobs/${jobId}`),
    update: (jobId: string, payload: Record<string, unknown>) =>
      this.request<JobPostingItem>(`/jobs/${jobId}`, { method: 'PATCH', body: payload }),
    listMinePosted: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<JobPostingItem>>(`/jobs/me/posted?page=${page}&limit=${limit}`),
    listMineApplied: (page = 1, limit = 20) =>
      this.request<PaginatedResponse<JobApplicationItem>>(`/jobs/me/applied?page=${page}&limit=${limit}`),
    uploadResume: (formData: FormData) =>
      this.uploadFormData<{
        resumeFileName: string;
        resumeMimeType: string;
        resumeSizeBytes: number;
        resumeStorageKey: string;
      }>('/jobs/resume/upload', formData),
    apply: (
      jobId: string,
      payload: {
        coverNote?: string;
        portfolioUrl?: string;
        expectedCompensation?: string;
        resumeFileName?: string;
        resumeMimeType?: string;
        resumeSizeBytes?: number;
        resumeStorageKey?: string;
      },
    ) => this.request<JobApplicationItem>(`/jobs/${jobId}/apply`, { method: 'POST', body: payload }),
    listApplications: (jobId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<JobApplicationItem>>(
        `/jobs/${jobId}/applications?page=${page}&limit=${limit}`,
      ),
    updateApplicationStatus: (
      applicationId: string,
      status: JobApplicationStatus,
      posterNotes?: string,
    ) =>
      this.request<JobApplicationItem>(`/jobs/applications/${applicationId}/status`, {
        method: 'PATCH',
        body: { status, ...(posterNotes ? { posterNotes } : {}) },
      }),
  };

  public readonly posts = {
    getFeed: (
      query: {
        tab?: 'for_you' | 'following' | 'trending';
        format?: FeedPostFormat;
        category?: string;
        authorId?: string;
        q?: string;
        cursor?: string;
        limit?: number;
      } = {},
    ) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return this.request<CursorPaginatedResponse<FeedPostItem>>(`/posts/feed${qs ? `?${qs}` : ''}`);
    },
    uploadMedia: (formData: FormData) =>
      this.uploadFormData<FeedPostAttachment>('/posts/media', formData),
    create: (payload: {
      format: FeedPostFormat;
      title?: string;
      content: string;
      category?: string;
      hashtags?: string[];
      externalUrl?: string;
      attachments?: FeedPostAttachment[];
    }) => this.request<FeedPostItem>('/posts', { method: 'POST', body: payload }),
    getById: (postId: string) => this.request<FeedPostItem>(`/posts/${postId}`),
    remove: (postId: string) =>
      this.request<{ deleted: boolean }>(`/posts/${postId}`, { method: 'DELETE' }),
    like: (postId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/posts/${postId}/like`, {
        method: 'POST',
      }),
    unlike: (postId: string) =>
      this.request<{ liked: boolean; likesCount: number }>(`/posts/${postId}/like`, {
        method: 'DELETE',
      }),
    listComments: (postId: string, page = 1, limit = 20) =>
      this.request<PaginatedResponse<FeedPostCommentItem>>(
        `/posts/${postId}/comments?page=${page}&limit=${limit}`,
      ),
    addComment: (postId: string, content: string) =>
      this.request<FeedPostCommentItem>(`/posts/${postId}/comments`, {
        method: 'POST',
        body: { content },
      }),
  };

  public readonly recommendations = {
    getOverview: (limit = 8) =>
      this.request<RecommendationOverviewResponse>(`/recommendations/overview?limit=${limit}`),
    listSection: <T = unknown>(
      section: RecommendationSection,
      params?: { cursor?: string | null; limit?: number },
    ) => {
      const qs = new URLSearchParams({ section });
      if (params?.cursor) qs.set('cursor', params.cursor);
      if (params?.limit) qs.set('limit', String(params.limit));
      return this.request<RecommendationSectionPage<T>>(`/recommendations/section?${qs.toString()}`);
    },
    dismiss: (targetType: RecommendationDismissTarget, targetId: string) =>
      this.request<{ dismissed: boolean }>('/recommendations/dismiss', {
        method: 'POST',
        body: { targetType, targetId },
      }),
  };
}
