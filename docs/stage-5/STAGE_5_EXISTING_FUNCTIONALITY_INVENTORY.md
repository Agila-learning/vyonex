# VYONEX – Stage 5 Existing Functionality Inventory

**Audited:** 2026-12-25 (Updated after Stage 5 additive endpoints & UIs — see [STAGE_5_API_DOCUMENTATION.md](file:///C:/VYONEX/docs/stage-5/STAGE_5_API_DOCUMENTATION.md))

---

## 1. Roles & Permissions

Source: [apps/backend/src/modules/roles/role.types.ts](file:///C:/VYONEX/apps/backend/src/modules/roles/role.types.ts)
- **Supported Phase 5 Marketplace Roles:** `BRAND_ADVERTISER`, `INFLUENCER`, `CONTENT_CREATOR`, `SPONSORSHIP_MANAGER`, `MARKETING_PARTNER`, `CAMPAIGN_MANAGER`.
- **RBAC Permission Keys:**
  - `PERMISSIONS.CAMPAIGN_CREATE` (`BRAND_ADVERTISER`, `COMPANY_OWNER`, `PROJECT_OWNER`, `SPONSORSHIP_MANAGER`, `MARKETING_PARTNER`, `CAMPAIGN_MANAGER`)
  - `PERMISSIONS.CAMPAIGN_APPLY` (`INFLUENCER`, `CONTENT_CREATOR`, `MARKETING_PARTNER`)
  - `PERMISSIONS.CAMPAIGN_MANAGE` (shared across brand & creator roles)
  - `PERMISSIONS.AFFILIATE_MANAGE` (shared across brand & creator roles)
  - `PERMISSIONS.CAMPAIGN_MODERATE` (Super Admin governance)

---

## 2. Subscription Entitlement Integration

Source: [apps/backend/src/modules/subscriptions/entitlement.service.ts](file:///C:/VYONEX/apps/backend/src/modules/subscriptions/entitlement.service.ts), [sponsorship.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/sponsorship.routes.ts)
- `SPONSORSHIP_MARKETPLACE` -> `FREE` (`isEnforced: false`)
- `CREATOR_PRO_ANALYTICS` -> `PREMIUM` (`isEnforced: true`) on `GET /api/v1/sponsorships/analytics/creator`
- `BRAND_CAMPAIGN_ANALYTICS` -> `PREMIUM` (`isEnforced: true`) on `GET /api/v1/sponsorships/analytics/brand`
- `AFFILIATE_PRO_TOOLS` -> `PREMIUM` (`isEnforced: true`) on `POST /api/v1/sponsorships/campaigns/:id/affiliate-links`

---

## 3. MongoDB Collections & Models (`apps/backend/src/modules/sponsorships/models/`)

| Model | Collection | Implemented Fields & Indexes | File |
|---|---|---|---|
| `CreatorProfileModel` | `creatorProfiles` | Display name, unique username, categories, niches, languages, location, service regions, social accounts (`verificationSource`: `SELF_REPORTED` vs `ADMIN_VERIFIED`), `verifiedMetrics`, `audienceDemographics`, portfolio items, previous collabs, pricing rates, availability, preferred types. | [profiles.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/profiles.model.ts) |
| `BrandProfileModel` | `brandProfiles` | Company name, logo, cover, description, industry, website, location, contact email/phone, highlights, preferences, verification fields. | [profiles.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/profiles.model.ts) |
| `SponsorshipCampaignModel` | `sponsorshipCampaigns` | Brand user/profile, title, description, category, industry, targetAudience, preferredCreatorCategories, requiredLanguages, targetLocations, workMode, follower/engagement thresholds, budgetAmount, currency, compensationType, dates, deliverablesSummary, creatorsRequired, contentFormats, platformRequirements, guidelines, attachments, `isFeatured`, `status` (`DRAFT`, `PENDING_REVIEW`, `APPROVED`, `ACTIVE`, `PAUSED`, `COMPLETED`, `CANCELLED`, `REJECTED`), moderation audit fields. | [campaign.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/campaign.model.ts) |
| `CampaignReportModel` | `campaignReports` | Reporter, `targetType` (`CAMPAIGN`, `CREATOR_PROFILE`, `BRAND_PROFILE`, `SUBMISSION`), targetId, reason, details, resolution status (unique per reporter+target). | [campaign.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/campaign.model.ts) |
| `SponsorshipPlatformConfigModel` | `sponsorshipPlatformConfigs` | Global singleton config: `categories`, `platformCommissionPercent` (default `10%`), `minCampaignBudgetInr` (default `1000`), `maxCreatorsPerCampaign` (`50`), `requireBrandVerificationToPublish` (`false`), `autoFlagSuspiciousClicksPerHour` (`100`). | [campaign.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/campaign.model.ts) |
| `CampaignApplicationModel` | `campaignApplications` | Application status history, pitch, suitability, `proposedPrice`, `expectedDeliverables`, portfolioLinks, attachments; partial unique index prevents duplicate active applications per creator/campaign. | [applicationNegotiation.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/applicationNegotiation.model.ts) |
| `CampaignInvitationModel` | `campaignInvitations` | Direct brand->creator invitations with pending partial unique index. | [applicationNegotiation.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/applicationNegotiation.model.ts) |
| `CampaignNegotiationModel` | `campaignNegotiations` | Counteroffer revision log (`revisions`), `brandAcceptedTerms`, `creatorAcceptedTerms`, automatic reset of acceptance flags on counteroffers. | [applicationNegotiation.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/applicationNegotiation.model.ts) |
| `CampaignAgreementModel` | `campaignAgreements` | Mutually accepted terms snapshot (`finalCompensation`, `deliverables`, `approvalRequirements`, `cancellationTerms`, `disclaimerNote`). | [applicationNegotiation.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/applicationNegotiation.model.ts) |
| `CampaignCollaborationModel` | `campaignCollaborations` | Brand + creator workspace with tasks, status (`ACTIVE`/`COMPLETED`/`DISPUTED`/`CANCELLED`), updates timeline. | [collaboration.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/collaboration.model.ts) |
| `CampaignDeliverableModel` | `campaignDeliverables` | Deliverable title, format, platform, dueDate, `status` (`PENDING`..`COMPLETED`), `latestSubmissionId`. | [collaboration.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/collaboration.model.ts) |
| `CampaignSubmissionModel` | `campaignSubmissions` | Versioned submission (`version`, `submissionType`, `mediaUrl`, `reviewStatus`, `reviewFeedback`, `adminFlagged`, `adminNotes`). | [collaboration.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/collaboration.model.ts) |
| `CampaignPaymentModel` | `campaignPayments` | `agreedAmount`, `platformCommissionAmount`, `netCreatorAmount`, `status` (`NOT_INITIATED`..`DISPUTED`), `paymentProvider` (`NONE`/`MANUAL_EXTERNAL`/`RAZORPAY`), `verificationSource`, `externalReference`, immutable-style `history[]`. | [payment.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/payment.model.ts) |
| `AffiliateProgramModel`, `AffiliateLinkModel`, `AffiliateClickModel`, `AffiliateConversionModel`, `AffiliateCommissionModel` | `affiliate*` | Percentage or fixed commission models, attribution window, salted SHA-256 click tracking, hourly spike flag, unique `orderReference` conversions, commission dispute status. | [affiliate.model.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/models/affiliate.model.ts) |

---

## 4. Backend Services & Endpoints Inventory

- **User Routes (`/api/v1/sponsorships/*` in [sponsorship.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/sponsorships/sponsorship.routes.ts)):**
  - Profiles: `GET/PUT /creators/me`, `GET /creators`, `GET /creators/:userIdOrUsername`, `GET/PUT /brands/me`, `GET /brands/:userId`
  - Campaigns: `GET /config`, `GET /campaigns`, `GET /campaigns/mine`, `POST /campaigns`, `POST /campaigns/:id/attachments`, `GET /campaigns/:id`, `PATCH /campaigns/:id`
  - Applications/Invites: `GET /applications/mine`, `POST /campaigns/:id/applications`, `GET /campaigns/:id/applications`, `POST /applications/:applicationId/withdraw`, `PATCH /applications/:applicationId/status`, `POST /campaigns/:id/invitations`, `GET /invitations/mine`, `POST /invitations/:invitationId/respond`
  - Negotiation: `GET /applications/:applicationId/negotiation`, `POST /negotiations/:negotiationId/messages`, `POST /negotiations/:negotiationId/decision`
  - Collaboration & Deliverables: `GET /collaborations/mine`, `GET /collaborations/:collaborationId`, `POST /collaborations/:collaborationId/deliverables`, `PATCH /deliverables/:deliverableId`, `POST /collaborations/:collaborationId/media`, `POST /collaborations/:collaborationId/submissions`, `PATCH /submissions/:submissionId/review`, `POST /collaborations/:collaborationId/tasks`, `PATCH /collaborations/:collaborationId/tasks/:taskId`, `POST /collaborations/:collaborationId/updates`, `POST /collaborations/:collaborationId/complete`
  - Payments & Affiliates: `GET /payments/mine`, `PATCH /payments/:paymentId`, `GET/PUT /campaigns/:id/affiliate-program`, `POST /campaigns/:id/affiliate-links`, `GET /affiliate/r/:code`, `POST /affiliate/conversions`, `GET /affiliate/mine`, `POST /affiliate/commissions/:commissionId/dispute`
  - Analytics & Reports: `GET /analytics/creator`, `GET /analytics/brand`, `POST /reports`
- **Admin Routes (`/api/v1/admin/sponsorships/*` in [admin.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/admin/admin.routes.ts)):**
  - `GET /sponsorships/analytics`, `GET /sponsorships/campaigns`, `POST /sponsorships/campaigns/:campaignId/moderate`, `GET /sponsorships/creators`, `PATCH /sponsorships/creators/:userId/verify`, `GET /sponsorships/brands`, `PATCH /sponsorships/brands/:userId/verify`, `GET /sponsorships/payments`, `PATCH /sponsorships/payments/:paymentId`, `GET /sponsorships/commissions`, `PATCH /sponsorships/commissions/:commissionId`, `GET /sponsorships/reports`, `PATCH /sponsorships/reports/:reportId`, `PATCH /users/:userId/campaign-privileges`, `GET/PATCH /sponsorships/config`

---

## 5. Client Screens Inventory

- **User Mobile ([apps/user-mobile/src/screens/sponsorships/](file:///C:/VYONEX/apps/user-mobile/src/screens/sponsorships/)):**
  - [CampaignMarketplaceScreens.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/sponsorships/CampaignMarketplaceScreens.tsx): `CampaignMarketplaceScreen`, `CampaignDetailsScreen`, `CreateCampaignScreen`, `BrandProfileScreen`, `MyCampaignsScreen`
  - [CampaignFlowScreens.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/sponsorships/CampaignFlowScreens.tsx): `CampaignApplyScreen`, `CampaignApplicationsScreen`, `CampaignNegotiationScreen`
  - [CampaignWorkspaceScreens.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/sponsorships/CampaignWorkspaceScreens.tsx): `CampaignWorkspaceScreen`, `ContentSubmissionScreen`, `CampaignAnalyticsScreen`, `AffiliateDashboardScreen`, `CampaignPaymentHistoryScreen`
  - [CreatorHubScreens.tsx](file:///C:/VYONEX/apps/user-mobile/src/screens/sponsorships/CreatorHubScreens.tsx): `CreatorDashboardScreen`, `CreatorProfileFormScreen`, `CreatorDiscoveryScreen`, `CreatorProfilePreviewScreen`
- **Super Admin Web & Mobile:** [SponsorshipsManagementPage.tsx](file:///C:/VYONEX/apps/admin-web/src/pages/SponsorshipsManagementPage.tsx) and [AdminSponsorshipsScreen.tsx](file:///C:/VYONEX/apps/admin-mobile/src/screens/AdminSponsorshipsScreen.tsx)
