# VYONEX – API Documentation (Phase 1)

**Base Prefix:** `/api/v1`  
**Response Envelope:**
```json
{
  "success": true,
  "message": "Human-readable summary",
  "data": {},
  "requestId": "uuid",
  "timestamp": "2026-12-22T14:00:00.000Z"
}
```

## Health

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Returns application health, uptime, environment name, and MongoDB connection state (no secrets). |

## Authentication (`/api/v1/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Register user with business roles (blocks `SUPER_ADMIN`). Returns user + JWT pair. |
| `POST` | `/auth/login` | Public | Email/password login (`scope: USER`). Returns user + JWT pair. |
| `POST` | `/auth/refresh` | Public | Rotates refresh token and issues a new token pair. Detects reuse. |
| `POST` | `/auth/logout` | Bearer | Revokes the supplied refresh token. |
| `POST` | `/auth/logout-all` | Bearer | Revokes all active refresh token sessions for the authenticated user. |
| `GET` | `/auth/me` | Bearer | Returns current user profile and effective RBAC permissions. |
| `POST` | `/auth/forgot-password` | Public | Prepares password reset token hash without leaking account existence. |
| `POST` | `/auth/reset-password` | Public | Resets password using valid reset token and revokes existing sessions. |
| `POST` | `/auth/verify-email` | Public | Verifies email address using verification token. |
| `POST` | `/auth/otp/request` | Public | Phase 2+ provider interface (returns `501 OTP_PROVIDER_NOT_CONFIGURED`). |
| `POST` | `/auth/oauth/google` | Public | Phase 2+ provider interface (returns `501 GOOGLE_OAUTH_NOT_CONFIGURED`). |
| `POST` | `/auth/oauth/apple` | Public | Phase 2+ provider interface (returns `501 APPLE_OAUTH_NOT_CONFIGURED`). |

## Users (`/api/v1/users`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/users/me` | Bearer | Fetch current user's full profile. |
| `PATCH` | `/users/me` | Bearer | Update onboarding/profile details (`fullName`, `businessName`, `industry`, `location`, `skills`, `interests`, `preferredLanguage`, `onboardingCompleted`). |

## Roles & Permissions (`/api/v1/roles`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/roles` | Public | Lists user-assignable business roles. |
| `GET` | `/roles/permissions` | Bearer | Lists the platform permission catalog. |
| `POST` | `/roles/switch` | Bearer | Switches `activeRole` among roles already assigned to the user. |
| `POST` | `/roles/self-assign` | Bearer | Updates user's business roles (strictly rejects `SUPER_ADMIN`). |

## Super Admin (`/api/v1/admin`)

All routes except `/admin/auth/login` require `Authorization: Bearer <admin-token>` with `scope: ADMIN` and `SUPER_ADMIN` role.

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `POST` | `/admin/auth/login` | Public | Separate Super Admin login (`scope: ADMIN`). Rejects non-admins with `403`. |
| `GET` | `/admin/dashboard` | `admin:dashboard:view` | Live user counts, role breakdown, active sessions, and 24h audit count. |
| `GET` | `/admin/users` | `admin:user:read` | Paginated user listing with `search`, `role`, and `status` filters. |
| `GET` | `/admin/users/:userId` | `admin:user:read` | Fetch detailed user record. |
| `PATCH` | `/admin/users/:userId` | `admin:user:update` | Verify, suspend/block/activate, or update user roles (writes audit log). |
| `GET` | `/admin/roles` | `admin:role:manage` | Lists all roles including `SUPER_ADMIN`. |
| `PATCH` | `/admin/roles/:roleKey/permissions` | `admin:role:manage` | Updates permissions assigned to a role (writes audit log). |
| `GET` | `/admin/audit-logs` | `admin:audit:view` | Paginated list of administrative audit events. |

---

## Phase 2: Profiles, Videos, Social, Discovery, Analytics & Notifications

### Professional Profiles (`/api/v1/profiles`, `/api/v1/users`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/profiles/me` | Bearer | Get or initialize authenticated user's professional profile. |
| `PATCH` | `/profiles/me` | Bearer | Update username, bio, company details, portfolio, social links, and privacy. |
| `POST` | `/profiles/me/media` | Bearer | Upload `avatar` / `cover` images via storage adapter. |
| `GET` | `/profiles/check-username` | Optional | Check username availability. |
| `GET` | `/users/:identifier/profile` | Optional | View public profile by userId or `@username` (respects privacy flags). |

### Videos & Moderation (`/api/v1/videos`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/videos` | Bearer | Create video draft (`DRAFT`). |
| `POST` | `/videos/:id/upload` | Bearer | Upload `video` & optional `thumbnail` (`UPLOADING -> PROCESSING -> PENDING_REVIEW`). |
| `POST` | `/videos/:id/submit` | Bearer | Submit a draft video for Super Admin moderation. |
| `POST` | `/videos/:id/appeal` | Bearer | Appeal a `REJECTED` video back to `PENDING_REVIEW`. |
| `GET` | `/videos/feed` | Optional | Cursor-paginated `PUBLISHED` feed (`for_you`, `following`, `trending`, `business_ideas`, `technology`, `projects`, `learning`). |
| `GET` | `/videos/trending` | Optional | Top trending published videos. |
| `GET` | `/videos/mine` | Bearer | Authenticated creator's uploaded videos across statuses. |
| `GET` | `/videos/saved` | Bearer | Authenticated user's saved videos. |
| `GET` | `/videos/:id` | Optional | Fetch video (unapproved videos restricted to creator or Super Admin). |
| `PATCH` | `/videos/:id` | Bearer | Update metadata or archive video (cannot self-publish). |
| `DELETE` | `/videos/:id` | Bearer | Delete own video and clean up storage object. |

### Social Interactions, Analytics, Discovery, Reports & Notifications

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST/DELETE` | `/videos/:id/like` | Bearer | Like or unlike a published video. |
| `POST/DELETE` | `/videos/:id/save` | Bearer | Save or remove saved video. |
| `POST` | `/videos/:id/share` | Optional | Track share count and return share URL. |
| `GET/POST` | `/videos/:id/comments` | Opt/Bearer | List or post comments and replies. |
| `PATCH/DELETE` | `/comments/:commentId` | Bearer | Edit or delete own comment. |
| `POST/DELETE` | `/comments/:commentId/like` | Bearer | Like or unlike a comment. |
| `POST/DELETE` | `/users/:id/follow` | Bearer | Follow or unfollow a creator. |
| `GET` | `/users/:id/followers` & `/following` | Optional | Paginated follower and following lists. |
| `POST` | `/videos/:id/analytics` | Optional | Record `IMPRESSION`, `START`, `QUALIFIED_VIEW` (session-deduped ≥3s), `HEARTBEAT`, `COMPLETE`. |
| `GET` | `/videos/:id/analytics` | Bearer | Video performance summary (owner or Super Admin only). |
| `GET` | `/discover` | Optional | Search users, companies, videos, categories, hashtags with filters. |
| `POST` | `/reports` | Bearer | Report a video, comment, or profile. |
| `GET/PATCH` | `/notifications`, `/read-all`, `/:id/read` | Bearer | In-app notifications and unread counters. |

### Admin Video Moderation (`/api/v1/admin`)

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/admin/videos/pending` | `video:moderate` | List `PENDING_REVIEW` queue. |
| `GET` | `/admin/videos` | `video:moderate` | List videos filtered by status. |
| `GET` | `/admin/videos/:videoId/history` | `video:moderate` | View moderation history timeline. |
| `POST` | `/admin/videos/:videoId/approve` | `video:moderate` | Approve & publish video (notifies creator). |
| `POST` | `/admin/videos/:videoId/reject` | `video:moderate` | Reject video with reason (notifies creator). |
| `POST` | `/admin/videos/:videoId/remove` | `video:moderate` | Remove published video (notifies creator). |
| `GET` | `/admin/videos/analytics` | `video:moderate` | Platform-wide video performance overview. |
| `GET/PATCH` | `/admin/reports`, `/admin/reports/:reportId/resolve` | `video:moderate` | Review and resolve user content reports. |

### Project Marketplace (`/api/v1/projects`) & Admin Governance

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/projects`, `/projects/mine`, `/projects/saved` | Opt/Bearer | Discover projects with filters/sections, view own or saved projects. |
| `POST/GET/PATCH/DELETE` | `/projects`, `/projects/:id` | Bearer | Create, view, update, or archive/delete owned projects. |
| `POST/GET` | `/projects/:id/applications`, `/projects/applications/:appId/status` | Bearer | Submit proposals, shortlist, interview, accept, reject, or withdraw. |
| `POST` | `/projects/:id/invitations`, `/projects/invitations/:id/respond` | Bearer | Send or accept/decline direct collaboration invitations. |
| `GET/POST/PATCH` | `/projects/:id/workspace`, `/tasks`, `/milestones`, `/updates` | Member | Collaborator workspace tasks, milestone tracking, and project updates. |
| `GET/POST/PATCH` | `/admin/projects/*` | Super Admin | Project analytics, reports, removal, config, and publishing suspension. |

### Real-Time Messaging (`/api/v1/messages` & Socket.IO)

| Method / Event | Endpoint / Event Name | Auth | Description |
| --- | --- | --- | --- |
| `GET/POST` | `/messages/conversations` | Bearer | List inbox/archived conversations or create/get deduped 1-to-1 chat. |
| `GET/PATCH/DELETE` | `/messages/conversations/:id` | Participant | Inspect conversation, rename group, or delete from personal view. |
| `POST` | `/messages/conversations/:id/read`, `/archive`, `/mute` | Participant | Mark messages read, toggle archive, or toggle mute notifications. |
| `GET/POST` | `/messages/conversations/:id/messages` | Participant | Cursor-paginated/searchable history and rate-limited message sending. |
| `PATCH/DELETE` | `/messages/:messageId` | Sender | Edit own message within 15m window or soft-delete content. |
| `POST/DELETE` | `/messages/:messageId/reactions` | Participant | Add or remove predefined reaction (`👍 ❤️ 🚀 👏 💡 ✅`). |
| `POST` | `/messages/:messageId/reports` | Participant | Report an inappropriate message for admin review. |
| `GET/POST` | `/messages/projects/:projectId`, `/initialize` | Collaborator | Access or initialize project collaboration group chat room. |
| `GET/PATCH` | `/messages/presence` | Bearer | Query peer online status or update availability & visibility privacy. |
| `GET/PATCH` | `/admin/messages/analytics`, `/reports`, `/reports/:reportId/context` | Super Admin | Messaging metrics, report queue, audit-logged context view (`ADMIN_PRIVILEGED_MESSAGE_ACCESS`), and privilege suspension (`/admin/users/:userId/messaging-privileges`). |
| **Socket.IO** | `conversation:join`, `conversation:leave`, `conversation:active`, `message:send`, `message:new`, `message:updated`, `message:deleted`, `message:reaction`, `typing:start`, `typing:stop`, `typing:status`, `message:read`, `message:read_receipt`, `presence:update` | JWT Handshake | Authenticated real-time room sync, typing indicators, delivery acks, read receipts, and presence. |

### Influencer & Sponsorship Marketplace (`/api/v1/sponsorships` & `/api/v1/admin/sponsorships`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET/PUT` | `/sponsorships/creators/me`, `/creators`, `/creators/:userIdOrUsername` | Opt/Bearer | Creator media kit CRUD, verification separation, and filtered creator discovery. |
| `GET/PUT` | `/sponsorships/brands/me`, `/brands/:userId` | Opt/Bearer | Brand sponsor profile management and public sponsor views. |
| `GET/POST/PATCH` | `/sponsorships/campaigns`, `/campaigns/mine`, `/campaigns/:id`, `/attachments` | Bearer/Perm | Draft/submit campaigns (`PENDING_REVIEW` gate), discovery sections/filters, attachments. |
| `POST/GET/PATCH` | `/sponsorships/campaigns/:id/applications`, `/applications/:id/status`, `/withdraw` | Bearer/Perm | Creator proposals, duplicate active guard, brand shortlist/accept/reject, status history. |
| `POST/GET` | `/sponsorships/campaigns/:id/invitations`, `/invitations/:id/respond` | Bearer | Direct brand invitations to creators and invitation response flow. |
| `GET/POST` | `/sponsorships/applications/:id/negotiation`, `/negotiations/:id/messages`, `/decision` | Participant | Counteroffers, revision logs, dual acceptance creating `CampaignAgreement` & workspace. |
| `GET/POST/PATCH` | `/sponsorships/collaborations/:id`, `/deliverables`, `/submissions`, `/submissions/:id/review`, `/tasks`, `/updates`, `/complete` | Participant | Private collaboration room, versioned uploads, brand approval/revisions, completion. |
| `GET/PATCH` | `/sponsorships/payments/mine`, `/payments/:paymentId` | Participant | Auditable ledger; enforces verified source / external reference (no fake PAID simulation). |
| `PUT/GET/POST` | `/sponsorships/campaigns/:id/affiliate-program`, `/affiliate-links`, `/affiliate/r/:code`, `/affiliate/conversions`, `/affiliate/mine`, `/commissions/:id/dispute` | Bearer/Opt | Referral links, click fraud checks, idempotent conversions, commissions & disputes. |
| `GET` | `/sponsorships/analytics/creator`, `/analytics/brand` | Bearer | Aggregated creator & brand dashboards distinguishing verified vs self-reported/manual records. |
| `GET/POST/PATCH` | `/admin/sponsorships/analytics`, `/campaigns`, `/campaigns/:id/moderate`, `/creators/:id/verify`, `/brands/:id/verify`, `/payments/:id`, `/commissions/:id`, `/reports`, `/config`, `/admin/users/:id/campaign-privileges` | Super Admin | Campaign approval/rejection, creator/brand verification, ledger reconciliation, commission/report resolution & audit logging. |

### Subscriptions, Billing & Razorpay Webhooks (`/api/v1/subscriptions`, `/api/v1/webhooks`, `/api/v1/admin/subscriptions`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/subscriptions/plans`, `/subscriptions/plans/:planId` | Public | Lists active/future subscription plans (default: `VYONEX_PREMIUM_MONTHLY`, `14900` paise INR). |
| `GET` | `/subscriptions/me`, `/me/history`, `/me/entitlements` | Bearer | Account trial status (UTC), Razorpay subscription, mandates, config, lifecycle history & entitlements. |
| `POST` | `/subscriptions/create` | Bearer | Initializes Razorpay Subscription with explicit mandate consent and `start_at` trial deferral. |
| `POST` | `/subscriptions/:id/checkout/verify` | Bearer | Server-side HMAC Checkout signature verification + gateway state lookup (never trusts client alone). |
| `POST` | `/subscriptions/:id/cancel`, `/:id/reactivate` | Bearer | Cycle-end or immediate Razorpay cancellation (preserving paid access) and reactivation. |
| `GET/POST` | `/subscriptions/me/payments`, `/payments/:paymentId`, `/:id/retry`, `/:id/refund-request` | Bearer | Immutable payment ledger, recovery guidance for failed charges, and refund request submission. |
| `GET` | `/subscriptions/me/invoices`, `/invoices/:invoiceId/pdf` | Bearer | Auto-generated GST-ready invoices and binary PDF download stream. |
| `POST` | `/webhooks/razorpay` | Webhook HMAC | Raw-body verified Razorpay webhook listener with `X-Razorpay-Event-Id` idempotency. |
| `GET/PATCH/POST` | `/admin/subscriptions/analytics`, `/`, `/:id`, `/:id/status`, `/payments`, `/mandates`, `/refunds`, `/refunds/:id/process`, `/plans`, `/entitlements`, `/config`, `/reports` | Super Admin | Revenue analytics (collected vs MRR/ARR vs refunded/failed), subscriber overrides, Razorpay refund disbursement, feature entitlement matrix, GST/trial/UPI config & CSV export. |

### AI Multilingual Video Translations & Dubbing (`/api/v1/video-translations`, `/api/v1/videos/:videoId/translations`, `/api/v1/admin/video-translations`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/video-translations/config`, `/languages` | Public | Returns enabled status, 11-language capability matrix (`EN`..`PA`, RTL flags, TTS availability), and privacy disclosure. |
| `POST/GET` | `/videos/:videoId/translations`, `/jobs` | Creator / Opt | Queue asynchronous AI translation/dubbing job (`202 Accepted`), list video tracks & jobs (pending video assets restricted to owner/admin). |
| `GET/POST/DELETE` | `/video-translations/jobs/:jobId`, `/:jobId/retry`, `/:jobId/cancel`, `/videos/:videoId/translations/:id` | Owner | Inspect background progress, retry failed jobs, cancel active jobs, or delete derived tracks. |
| `GET/PATCH` | `/videos/:videoId/transcript`, `/transcript/versions`, `/translations/:code/transcript` | Owner / Opt | Edit timestamped original transcript (bumps immutable version & flags outdated tracks) or customize translated subtitles. |
| `GET` | `/videos/:videoId/translations/:code/subtitles`, `/audio` | Opt (Published) / Owner | Fetch validated WebVTT/SRT subtitle cues or signed dubbed MP3 stream (respects original video moderation state). |
| `GET/PATCH` | `/users/me/language-preferences`, `/video-translations/usage/me`, `/usage/me/history` | Bearer | Manage viewer subtitle/audio defaults and track monthly AI quota consumption. |
| `POST` | `/videos/:videoId/translations/reports` | Bearer | Report broken or inappropriate translation tracks. |
| `GET/POST/PATCH` | `/admin/video-translations/analytics`, `/jobs`, `/jobs/:id/retry`, `/jobs/:id/cancel`, `/providers`, `/languages`, `/usage`, `/reports`, `/tracks/:id`, `/admin/users/:id/translation-privileges` | Super Admin | Monitor translation queues, switch AI/FFmpeg providers & tier quotas, toggle languages, resolve reports, and audit actions. |

### Rewards, Loyalty, Achievements & Referrals (`/api/v1/rewards`, `/api/v1/admin/rewards`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/rewards/levels`, `/rewards/achievements` | Public | Returns the 5 configurable metallic levels (Bronze–Diamond) and visible platform achievement definitions. |
| `GET` | `/rewards/dashboard`, `/wallet`, `/transactions`, `/achievements/me` | Bearer | Returns the account's immutable wallet summary, next-tier progress, point ledger history, and unlocked badges. |
| `GET/POST` | `/rewards/catalog`, `/catalog/:rewardId`, `/redemptions`, `/redemptions/:id`, `/redemptions/:id/cancel` | Bearer | Browse eligible catalog perks, execute atomic point-locked redemptions, or cancel pending reservations with refund. |
| `GET/POST` | `/rewards/referrals/me`, `/referrals/generate`, `/referrals/history` | Bearer | Generate unique `VX...` referral links, inspect qualification status, and track referral earnings. |
| `GET/POST/PATCH` | `/rewards/coupons/me`, `/experience-applications`, `/experience-applications/me`, `/preferences` | Bearer | List eligible coupons, submit applications for travel/executive experiences, and toggle profile badge visibility. |
| `GET/POST/PATCH` | `/admin/rewards/analytics`, `/levels`, `/rules`, `/users`, `/users/:id/adjust-points`, `/users/:id/suspend`, `/transactions`, `/catalog`, `/redemptions`, `/coupons`, `/referrals`, `/referral-campaigns`, `/experience-applications`, `/fraud-cases`, `/config`, `/reports` | Super Admin | Full governance console: configure point rules & tier thresholds, approve/reject redemptions & experiences, resolve/reverse fraud cases, manual adjustments with audit trail, and CSV export. |
