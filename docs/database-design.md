# VYONEX – Database Design

## 1. Phase 1 Active Collections (MongoDB + Mongoose)

### `users`
Stores user identities, business profile metadata, multi-role assignments, and verification/status flags.
- **Indexes**:
  - `email`: unique
  - `phoneNumber`: unique partial index (`phoneNumber: { $type: 'string' }`)
  - `roles`: standard index
  - `status`: standard index
  - `createdAt`: descending index
  - Text index on `fullName`, `email`, `businessName`
- **Security**: `passwordHash`, `emailVerificationTokenHash`, `passwordResetTokenHash` use `select: false`.

### `roles`
Stores platform role definitions (`COMPANY_OWNER`, `PROJECT_OWNER`, `FREELANCER`, `INFLUENCER`, `SPONSOR`, `SUPER_ADMIN`) and their assigned permission keys.
- **Indexes**: `key` (unique).

### `permissions`
Canonical permission catalog grouped by module (`users`, `roles`, `videos`, `projects`, `sponsorships`, `admin`).
- **Indexes**: `key` (unique), `module`.

### `refreshTokens`
Tracks active and rotated refresh token hashes per user session family.
- **Indexes**:
  - `tokenHash`: unique
  - `userId`: index + compound `(userId, revokedAt)`
  - `tokenFamily`: index
  - `expiresAt`: TTL index (`expireAfterSeconds: 0`)

### `adminAuditLogs`
Immutable audit trail for administrative actions (`ADMIN_LOGIN`, `ADMIN_USER_UPDATED`, `ADMIN_ROLE_PERMISSIONS_UPDATED`).
- **Indexes**: `actorId`, `action`, `createdAt` (descending).

---

## 2. Planned Schema Designs (Milestones 2–8)

These collections are designed in advance so Phase 1 user/role references map cleanly when each milestone activates:

| Future Collection | Milestone | Key References & Purpose |
| --- | --- | --- |
| `videos` | Milestone 2 | `creatorId -> users._id`, `categoryId -> categories._id`, `moderationStatus` (`PENDING` \| `APPROVED` \| `REJECTED`), storage & CDN manifest URLs |
| `videoTranslations` | Milestone 3 | `videoId -> videos._id`, `languageCode` (en, ta, hi, te, kn, ml, mr, ur, bn, gu, pa), `transcriptUrl`, `subtitleVttUrl`, `dubbedAudioUrl`, `jobStatus` |
| `subscriptions` | Milestone 2/6 | `userId -> users._id`, plan (`₹149/mo`), `trialEndsAt` (7-day trial), `mandateStatus`, `currentPeriodEnd`, `autoRenew` |
| `paymentTransactions` | Milestone 2/6 | `userId -> users._id`, `subscriptionId -> subscriptions._id`, `idempotencyKey` (unique), `gatewayPaymentId`, `amountInr`, `status` (append-only financial ledger) |
| `projects` & `projectApplications` & `projectMilestones` | Milestone 4 | `ownerId -> users._id`, `freelancerId -> users._id`, budget, skills, proposal quotes, milestone escrow approval state |
| `sponsors` & `campaigns` & `campaignApplications` | Milestone 5 | `sponsorUserId -> users._id`, `influencerId -> users._id`, objectives, deliverables, performance tracking |
| `rewards` & `rewardTransactions` & `coupons` | Milestone 6 | `userId -> users._id`, tier (`BRONZE`..`DIAMOND`), fraud-resistant engagement score snapshot, benefit redemptions |
| `notifications` | Milestone 2+ | `userId -> users._id`, `type`, `payload`, `readAt` |

---

## 3. Phase 3 & Phase 4 Active Collections

### Phase 3: Project Marketplace & Collaboration
- `projects`: Business opportunities with category, compensation, skills, `workMode`, ownership, and status (`DRAFT`, `PUBLISHED`, `IN_PROGRESS`, `PAUSED`, `COMPLETED`, `ARCHIVED`, `REMOVED`).
- `projectApplications`: Candidate proposals with duplicate-active-application prevention, status transitions (`SUBMITTED`..`ACCEPTED`/`REJECTED`/`WITHDRAWN`), and timestamps.
- `projectInvitations` & `projectCollaborators`: Team membership, roles, and granular workspace permissions (`canManageTasks`, `canManageMilestones`, `canInviteMembers`).
- `projectTasks`, `projectMilestones`, `projectUpdates`, `projectSavedItems`, `projectReports`, `projectConfigs`: Workspace execution, milestone tracking (Razorpay-ready), and moderation/config.

### Phase 4: Real-Time Messaging (`modules/messaging`)
- `conversations`: `type` (`DIRECT` | `PROJECT_GROUP`), `directKey` (partial unique index for 1-to-1 dedup), `projectId` (partial unique index for project chat rooms), `participantIds`, `lastMessagePreview`, `lastMessageAt`.
- `conversationMembers`: Unique `(conversationId, userId)` storing `roleInChat`, `unreadCount`, `lastReadAt`, `isArchived`, `isMuted`, `deletedForUserAt`.
- `messages`: Persists `TEXT`, `SYSTEM`, and `PROJECT_UPDATE` messages; compound sparse unique index `(conversationId, senderId, clientMessageId)` for socket/REST idempotency; text index on `content`; `replyToMessageId`, `deliveredToUserIds`, `readByUserIds`, `isEdited`, `editedAt`, `isDeleted`.
- `messageReactions`: Unique `(messageId, userId, emoji)` for predefined reactions.
- `messageReadReceipts`: Unique `(messageId, userId)` read tracking.
- `messageReports`: Unique `(reporterId, messageId)` moderation reports with `status` (`OPEN` | `REVIEWED` | `DISMISSED` | `ACTION_TAKEN`).
- `userPresence`: Unique `userId`, `isOnline`, `availability`, `activeSocketCount`, `activeConversationId`, `lastSeenAt`, `showOnlineStatus`, `showLastSeen`.
- `users.messagingSuspended`: Boolean enforced by both REST endpoints and Socket.IO handlers.

### Phase 5: Influencer & Sponsorship Marketplace (`modules/sponsorships`)
- `creatorProfiles` & `brandProfiles`: Dedicated creator media kits (separating `selfReported*` vs `verifiedMetrics`) and corporate sponsor profiles (`userId` unique).
- `sponsorshipCampaigns`, `campaignReports`, `sponsorshipPlatformConfigs`: Moderated sponsorship briefs (`DRAFT`/`PENDING_REVIEW` -> `APPROVED`/`ACTIVE`), reports, and platform commission/budget settings.
- `campaignApplications`, `campaignInvitations`, `campaignNegotiations`, `campaignAgreements`: Partial unique active application index `(campaignId, creatorUserId)`, direct invites, counteroffer revisions, and dual-accepted agreement records.
- `campaignCollaborations`, `campaignDeliverables`, `campaignSubmissions`: Private collaboration rooms, deliverable status checklists, and versioned media submissions.
- `campaignPayments`: Razorpay-ready auditable payout ledger with explicit `verificationSource` and immutable status history (`collaborationId` unique).
- `affiliatePrograms`, `affiliateLinks`, `affiliateClicks`, `affiliateConversions`, `affiliateCommissions`: Referral link tracking, click velocity fraud flags, idempotent conversions `(programId, orderReference)`, and commission dispute resolution.
- `users.campaignPublishingSuspended`: Boolean restricting campaign creation when suspended by Super Admin.

---

## 4. Phase 6A Active Collections: Subscriptions & Razorpay UPI AutoPay (`modules/subscriptions`)

- `subscriptionPlans`: Plan catalog with `code` unique (`VYONEX_PREMIUM_MONTHLY`, `14900` integer paise, `currency: 'INR'`, `trialDays: 7`, `isDefault`, `razorpayPlanId`, `benefits`).
- `subscriptionEntitlements`: Central entitlement matrix (`featureKey` unique, `requiredTier` `FREE`–`ADMIN_ONLY`, `isEnforced`).
- `subscriptionPlatformConfigs`: Platform-wide trial length, grace period, ₹149 monthly base price in paise, UPI AutoPay / card / e-Mandate toggles, optional GST settings, and cancellation policy.
- `subscriptionTrials`: Strictly one record per `userId` (unique index) tracking UTC `startedAt`, `expiresAt`, `status` (`NOT_STARTED`..`REVOKED`), unaffected by role switching.
- `subscriptions`: Account-level Razorpay subscription lifecycle (`CREATED`..`SUSPENDED`), `providerSubscriptionId`, `entitlementExpiresAt`, `gracePeriodEndsAt`, `cancelAtCycleEnd`, `lastWebhookAt`.
- `subscriptionMandates`: Masked UPI AutoPay / card recurring / e-Mandate details (`tokenId`, `upiHandleMasked`, `upiApp`, `maxAmountPaise`, `status`). Never stores raw secrets, PANs, CVVs, or PINs.
- `subscriptionStatusHistory`: Append-only audit trail of subscription state transitions.
- `subscriptionPayments`: Immutable payment ledger (`internalPaymentRef` unique, `providerPaymentId` sparse unique) storing integer paise amounts, `refundedAmountPaise`, failure reasons, and authorization flags.
- `subscriptionInvoices`: Sequential invoice records (`invoiceNumber` unique, `paymentId` unique) with tax breakdown in integer paise.
- `subscriptionRefunds`: Refund requests with Super Admin approval workflow and Razorpay `providerRefundId`.
- `subscriptionWebhookEvents`: Atomic idempotency log keyed by unique `eventId` (`X-Razorpay-Event-Id`).

---

## 5. Phase 6B Active Collections: AI Multilingual Video Translation (`modules/videoTranslations`)

- `videoTranslationProviderConfigs`: Singleton AI provider & Phase 6A quota policy config plus per-language capability flags (`EN`..`PA`, `rtl`, `sttSupported`, `translationSupported`, `ttsSupported`, `isEnabled`).
- `videoTranslationJobs`: Persistent queue jobs with `(videoId, dedupSignature)` active partial unique index, retry/backoff timers (`nextRetryAt`, `lockUntil`), attempt limits, and cancellation state.
- `videoTranscripts` & `videoTranscriptVersions`: Original detected/edited timestamped transcripts (`videoId` unique) and immutable version snapshots `(videoId, versionNumber)`.
- `videoTranslations` & `videoTranslationSegments`: Per-target-language status (`(videoId, targetLanguageCode)` unique), provenance (`AI_GENERATED | USER_EDITED | ADMIN_CORRECTED`), moderation disable state, and segment-level translated cues.
- `videoSubtitleAssets` & `videoDubbedAudioAssets`: Storage keys and metadata (`VTT`/`SRT` `.vtt`/`.srt` and neural `.mp3` dubbed tracks) stored externally via `IStorageAdapter`.
- `videoTranslationUsage` & `videoTranslationReports`: Monthly UTC telemetry (`periodMonth`, audio seconds, translation/TTS characters, recorded provider costs) and viewer moderation reports.
- `users.languagePreferences` & `users.translationSuspended`: Viewer subtitle/audio defaults and admin governance toggle.

---

## 6. Phase 6C Active Collections: Rewards, Loyalty & Referrals (`modules/rewards`)

- `rewardLevels`, `rewardPointRules`, `rewardPlatformConfigs`: Configurable Bronze–Diamond metallic tier thresholds/benefits, activity point rules (daily/monthly caps, role eligibility, expiry windows), and global fraud/reservation settings.
- `rewardWallets`: Account-level wallet separating immutable `lifetimeEarnedPoints` (achievement progress) from redeemable `availablePoints`, `pendingPoints`, `redeemedPoints`, `expiredPoints`, `reversedPoints`, `achievementsVisibleOnProfile`, and `levelHistory`.
- `rewardTransactions` & `rewardEventClaims`: Append-only point ledger (`idempotencyKey` unique) and atomic deduplication lock (`claimKey` unique) guaranteeing one-time credit per qualified event/entity.
- `rewardCategories`, `rewardCatalog`, `rewardRedemptions`: Stock-managed perks with conditional atomic decrements (`remainingQuantity >= 1`), tier gating, subscription flags, reservation expiry (`RESERVED -> EXPIRED`), and coupon/voucher issuance.
- `rewardCoupons`, `rewardCouponRedemptions`, `rewardExperienceApplications`: Coupon validation (`maxRedemptions`, `perUserLimit`, level/role rules, UTC expiry) and curated travel/event workflows (`APPLIED -> UNDER_REVIEW -> APPROVED/REJECTED -> CONFIRMED -> COMPLETED`).
- `rewardAchievements`, `userRewardAchievements`, `referralCampaigns`, `userReferralCodes`, `referralRegistrations`, `referralConversions`, `rewardFraudCases`: Achievement milestones, verified referral attribution & anti-self/circular-referral guards, and velocity fraud moderation queues.
