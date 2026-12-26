# VYONEX – Stage 5 API Documentation

**Base Prefix:** `/api/v1`  
**Authentication:** Bearer JWT (`Authorization: Bearer <token>`)

---

## 1. Campaign Lifecycle & Analytics Endpoints (Additive Stage 5)

### `POST /api/v1/sponsorships/campaigns` & `PATCH /api/v1/sponsorships/campaigns/:id`
Supports Stage 5 fields: `objectives` (`CAMPAIGN_OBJECTIVES`), `promotedProductOrService`, `promotedVideoId`, `indiaTargets` (`panIndia`, `state`, `district`, `city`, `pinCode` reusing Phase 1 validation), and `ownershipAndUsageRights`.
- Enforces `requirePermissions(PERMISSIONS.CAMPAIGN_CREATE)` and `requireEntitlement('SPONSOR_CAMPAIGN_MANAGEMENT')` (`402` if expired sponsor).
- `DEF-S5-01`: Re-validates `minCampaignBudgetInr` and `requireBrandVerificationToPublish` on every `PENDING_REVIEW` or `ACTIVE` transition, and enforces strict state transitions (`DRAFT->PENDING_REVIEW`, `ACTIVE<->PAUSED`, `ACTIVE/PAUSED->COMPLETED/CANCELLED`).

### `POST /api/v1/sponsorships/campaigns/:id/pause`
### `POST /api/v1/sponsorships/campaigns/:id/resume`
### `POST /api/v1/sponsorships/campaigns/:id/close`
Optional body `{ note?: string }`. Updates status with immutable `statusHistory` audit trail (`pausedAt` / `closedAt`).

### `GET /api/v1/sponsorships/campaigns/:id/analytics`
Requires campaign ownership (`403` otherwise) and `requireEntitlement('BRAND_CAMPAIGN_ANALYTICS')`.
Returns `CampaignAnalyticsDetail`:
- Linked approved video metrics (`impressionsCount`, `qualifiedViewsCount`, `engagementCount`)
- Valid non-suspicious affiliate click metrics (`affiliateClicksTotal`, `affiliateUniqueClicks`, `affiliateSuspiciousClicksExcluded`, `ctrPercent`, `affiliateConversions`)
- Phase 3 CRM attribution (`enquiriesGenerated`, `leadConversions`, `convertedRevenueInr` via `source: 'CAMPAIGN'`)
- Separated spend & ROI (`verifiedSpendInr`, `manualRecordedSpendInr`, `pendingSpendInr`, `refundedSpendInr`, `costPerEnquiryInr`, `verifiedRoiPercent`, `estimatedAttributedRoiPercent`).

---

## 2. Explicit Offer Acceptance, Submissions Moderation & Collaboration Chat

### `POST /api/v1/sponsorships/applications/:applicationId/accept-offer`
Body: `{ accept: boolean; note?: string }`.
Creator decision endpoint for `OFFER_SENT` (or finalized negotiation). Explicitly records `creatorAcceptedAt` and `agreementVersion` on `CampaignAgreementModel` before provisioning `CampaignCollaborationModel` & `CampaignPaymentModel` (`DEF-S5-03`). Attempting direct `PATCH /applications/:id/status` with `ACCEPTED` without prior creator confirmation returns HTTP `400` (`CREATOR_ACCEPTANCE_REQUIRED`).

### `POST /api/v1/sponsorships/collaborations/:collaborationId/submissions` (Extended)
Accepts optional `linkedVideoId` (must belong to creator). Blocked unless mutual agreement (`brandAcceptedAt && creatorAcceptedAt`) exists.

### `POST /api/v1/sponsorships/submissions/:submissionId/publish`
Participant-only endpoint marking an approved deliverable published. Rejects (`403`) if sponsor review != `'APPROVED'`, if `adminModerationStatus` is `'FLAGGED'`/`'REMOVED'`, or if a `VIDEO`/`linkedVideoId` lacks `VideoModel.status === 'APPROVED'` (`VIDEO_MODERATION_REQUIRED`).

### `POST /api/v1/sponsorships/collaborations/:collaborationId/chat`
Creates or opens contextual `ConversationModel` linked via `campaignCollaborationId` (hydrated `campaignContext`), enforcing collaboration participant authorization (`403` for outsiders).

---

## 3. Sponsorship Refund Request & Super Admin Governance

### `POST /api/v1/sponsorships/payments/:paymentId/refund-request`
Body: `{ refundAmountInr?: number; reason: string }`. Records `refundRequestedBy`, `refundRequestedAt`, `refundReason`, transitions payment to `'DISPUTED'` (never auto-marks `REFUNDED`).

### `GET /api/v1/admin/sponsorships/submissions?page=1&limit=25&status=`
Requires `PERMISSIONS.CAMPAIGN_MODERATE`. Lists campaign deliverable submissions with `linkedVideoStatus` and `adminModerationStatus`.

### `PATCH /api/v1/admin/sponsorships/submissions/:submissionId/moderate`
Requires `PERMISSIONS.CAMPAIGN_MODERATE`. Body: `{ adminModerationStatus: 'APPROVED' | 'FLAGGED' | 'REMOVED'; adminNotes: string }`. Updates `adminFlagged`, clears `publishedToPlatformAt` on `REMOVED`, records `AdminAuditLogModel` (`ADMIN_CAMPAIGN_SUBMISSION_MODERATED`), and notifies creator.
