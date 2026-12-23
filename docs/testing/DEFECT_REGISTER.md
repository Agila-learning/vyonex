# VYONEX – Prioritized Defect & Gap Register

**Audit Date:** 2026-12-23  
**Policy:** Strict factual findings from source inspection and command outputs (`P0` = Critical launch blocker, `P1` = Major functionality/security gap, `P2` = Important cleanup, `P3` = Minor UX/defense refinement).

---

## P0 – Critical Launch Blockers

### `DEF-001` — Unauthenticated Direct Media Access Bypasses Video Moderation on Local Storage
- **Affected Module:** [media.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/media/media.routes.ts)
- **Severity:** `P0` / `CRITICAL`
- **Reproduction Steps:** Upload a video (`status: PENDING_REVIEW`). Request `GET /api/v1/media/videos/<filename>` directly without an Authorization header.
- **Expected Behaviour:** Unpublished (`PENDING_REVIEW`, `REJECTED`, `DRAFT`) videos and private project/campaign attachments must require authenticated owner/moderator authorization (or short-lived signed tokens) and block anonymous access.
- **Actual Behaviour:** `mediaRouter.get('/:folder/:filename')` reads local files strictly by folder/filename with zero JWT or moderation-status check. (Note: On `STORAGE_PROVIDER=s3`, objects are ACL private with 3600s presigned URLs, avoiding static path exposure.)
- **Recommended Fix:** Require signed HMAC time-limited media tokens (or optional JWT + DB ownership/moderation check against `VideoModel`) on `/api/v1/media/*`.
- **Status:** FIXED (2026-12-23 — Stage 1 implemented [mediaAccessToken.ts](file:///c:/VYONEX/apps/backend/src/common/storage/mediaAccessToken.ts), DB ownership/moderation/collaborator authorization in [media.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/media/media.routes.ts), and signed URL hydration in `video.service.ts` / `project.service.ts`; all 12 test scenarios verified in [stage1-security.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/stage1-security.integration.test.ts)).

### `DEF-002` — External Razorpay & OpenAI Provider Credentials Unconfigured / Live Integration Untested
- **Affected Module:** [apps/backend/.env](file:///c:/VYONEX/apps/backend/.env), [razorpayClient.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/razorpayClient.ts), [openaiProviders.ts](file:///c:/VYONEX/apps/backend/src/modules/videoTranslations/providers/openaiProviders.ts)
- **Severity:** `P0` / `CRITICAL`
- **Reproduction Steps:** Run `pnpm --filter @vyonex/backend verify:integrations`.
- **Expected Behaviour:** Real Razorpay sandbox checkout/webhooks and OpenAI Whisper/GPT/TTS calls verified end-to-end.
- **Actual Behaviour:** Both return `BLOCKED_PENDING_CREDENTIALS` because `RAZORPAY_*` and `OPENAI_API_KEY` are absent; tests rely on mocks/HMAC simulation.
- **Dependencies:** Merchant Razorpay account + OpenAI billing API key.
- **Status:** Open (External dependency).

### `DEF-003` — AWS Production Infrastructure & Atlas M10 Backup Restore Unprovisioned
- **Affected Module:** [deploy/ecosystem.config.cjs](file:///c:/VYONEX/deploy/ecosystem.config.cjs), [deploy/nginx/vyonex-api.conf](file:///c:/VYONEX/deploy/nginx/vyonex-api.conf), [DATABASE_BACKUP_RECOVERY.md](file:///c:/VYONEX/docs/phase-7/DATABASE_BACKUP_RECOVERY.md)
- **Severity:** `P0` / `CRITICAL`
- **Expected Behaviour:** Live EC2, TLS HTTPS domain, private S3 bucket, CloudFront signed keys, separate `vyonex-worker`, and verified M10 PITR restore drill.
- **Actual Behaviour:** Only local dev environment (`vyonex_dev`) and test (`vyonex_test`) are active; AWS staging/prod hosts and Atlas Continuous Backup restores are untested.
- **Status:** Open (External provisioning).

### `DEF-004` — Mobile OTP, Google OAuth & Apple OAuth Return `501 NOT_IMPLEMENTED`
- **Affected Module:** [auth.providers.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.providers.ts), [auth.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.routes.ts), [LoginScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/LoginScreen.tsx)
- **Severity:** `P0` / `HIGH`
- **Reproduction Steps:** Call `POST /api/v1/auth/otp/request`, `/otp/verify`, `/oauth/google`, or `/oauth/apple`, or inspect `LoginScreen.tsx`.
- **Expected Behaviour:** Original Master Prompt Section 4 requires Mobile OTP, Google auth, and Apple auth alongside Email login.
- **Actual Behaviour:** Backend providers throw `501 NOT_IMPLEMENTED` stub errors and mobile auth screens omit OTP/Google/Apple triggers.
- **Recommended Fix:** Implement Twilio/MSG91/SNS OTP adapter + Google `google-auth-library` & Apple JWKS identity verification + Expo UI buttons.
- **Status:** Open (Confirmed `501` in Stage 1 Task 4).

---

## P1 – Major Functionality & Security Gaps

### `DEF-005` — Video Upload Completion Does Not Navigate Back to Feed or Refresh Home Feed
- **Affected Module:** [UploadVideoScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx), [App.tsx](file:///c:/VYONEX/apps/user-mobile/src/App.tsx), [HomeScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/HomeScreen.tsx)
- **Severity:** `P1`
- **Reproduction Steps:** Submit a video on the Create tab in User Mobile.
- **Expected Behaviour:** Prompt workflow requires verifying that after a successful upload (or user action), appropriate navigation feedback and feed/my-videos state update cleanly (`onUploadSuccess` -> redirect or explicit CTA to Home / refresh state).
- **Actual Behaviour:** `UploadVideoScreen` receives only `onOpenTranslationManager`, resets fields, calls `loadMyVideos()`, and remains stationary on the Create tab without notifying `HomeScreen` to refresh or navigating cleanly.
- **Recommended Fix:** Pass an optional navigation callback from `MainTabs` (`navigation.navigate('Home')` or toast action) plus tab-focus refresh (`useFocusEffect`) on `HomeScreen`.
- **Status:** Open (Confirmed in Stage 1 Task 4).

### `DEF-006` — Phase 7 Privacy, Admin MFA & Operational Health Endpoints Not Wired Into Clients/UI
- **Affected Module:** [packages/api-client/src/index.ts](file:///c:/VYONEX/packages/api-client/src/index.ts), [SettingsScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/SettingsScreen.tsx), [LoginPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/LoginPage.tsx), [AdminLoginScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminLoginScreen.tsx), [SettingsPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/SettingsPage.tsx)
- **Severity:** `P1`
- **Expected Behaviour:** Users can export data (`GET /users/me/export`), delete account (`POST /users/me/delete-account`), accept consent (`POST /users/me/consent`), and view policies from Settings; Super Admins can enter MFA code (`mfaCode`), enroll TOTP MFA (`/admin/auth/mfa/*`), inspect `/admin/operations/health`, and run `/admin/rewards/reconcile` in Admin Web/Mobile.
- **Actual Behaviour:** Backend endpoints work and pass integration tests, but `@vyonex/api-client` and all frontend UIs lack these calls and controls. If MFA is enabled for an Admin user, web/mobile login forms cannot submit `mfaCode`.
- **Status:** Open (Confirmed in Stage 1 Task 4).

### `DEF-007` — Core Platform Features Not Restricted After Trial Expiry (Soft Paywall vs Strict Entitlement)
- **Affected Module:** [entitlement.service.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/entitlement.service.ts), [video.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/videos/video.routes.ts), [project.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/project.routes.ts)
- **Severity:** `P1`
- **Expected Behaviour:** Original Master Prompt Section 5 Rule 8–9 requires restricting normal platform access after paid entitlement expires and showing a renewal screen.
- **Actual Behaviour:** Currently only `ADVANCED_VIDEO_ANALYTICS`, `CREATOR_PRO_ANALYTICS`, `BRAND_CAMPAIGN_ANALYTICS`, `AFFILIATE_PRO_TOOLS`, `AI_AUDIO_DUBBING`, and opt-in reward items enforce paid entitlements (`isEnforced: true`). `VIDEO_FEED`, `PROJECT_MARKETPLACE`, `DIRECT_MESSAGING` default `isEnforced: false`.
- **Recommended Fix:** Clarify business policy with product owner: if strict access gate is required post-trial, switch `DEFAULT_ENTITLEMENT_SEEDS` / attach `requireEntitlement` middleware to protected platform endpoints & display renewal screen in mobile on HTTP `402`.
- **Status:** Open (Product policy decision).

### `DEF-008` — No Native Razorpay Checkout SDK or Google Play / Apple App Store In-App Purchase Strategy
- **Affected Module:** [SubscriptionCheckoutScreens.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/subscriptions/SubscriptionCheckoutScreens.tsx)
- **Severity:** `P1`
- **Expected Behaviour:** Smooth in-app Razorpay checkout and compliant Play Store / App Store digital subscription billing strategy (Master Prompt Section 5).
- **Actual Behaviour:** Mobile checkout uses external browser link (`Linking.openURL`) + manual `razorpayPaymentId`/`razorpaySignature` text fields as fallback, and lacks Play Billing / StoreKit integration required by Apple/Google store review guidelines for in-app digital memberships.
- **Status:** Open (Confirmed in Stage 1 Task 4).

### `DEF-009` — Zero Unit Tests and Zero Frontend Automated UI/E2E Tests
- **Affected Module:** `apps/user-mobile`, `apps/admin-web`, `apps/admin-mobile`, `packages/*`
- **Severity:** `P1`
- **Expected Behaviour:** Automated component tests, Zod/utility unit suites, and browser/mobile E2E flows.
- **Actual Behaviour:** Only 9 backend integration test files (`36` tests) exist across the entire repo.
- **Status:** Open (Note: Stage 1 added 10th backend suite `stage1-security.integration.test.ts`; frontend still has 0 tests).

### `DEF-010` — User Blocking Capability (`blockUser`) Absent
- **Affected Module:** [report.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/reports/report.routes.ts), [interaction.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/interactions/interaction.routes.ts)
- **Severity:** `P1`
- **Expected Behaviour:** Phase 7 Section 13 specifies verifying both "Report user" and "Block user" safety controls (preventing DMs, comments, and feed exposure from blocked accounts).
- **Actual Behaviour:** Content/user reporting exists (`POST /reports`), but user blocking does not exist.
- **Status:** Open (Confirmed in Stage 1 Task 4).

### `DEF-011` — Resumable Chunked Upload Endpoints & Video Trimming Controls Missing
- **Affected Module:** [video.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/videos/video.routes.ts), [UploadVideoScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx)
- **Severity:** `P1`
- **Expected Behaviour:** Master Prompt Section 6 mentions video trimming and Phase 2 mentions resumable upload support.
- **Actual Behaviour:** `initResumableUpload` exists in storage adapters (`s3.storage.ts`, `local.storage.ts`), but no `/videos/:id/resumable-upload` REST route or UI chunk uploader exists; trimming relies solely on OS gallery picker `allowsEditing: true`.
- **Status:** Open (Confirmed in Stage 1 Task 4).

---

## P2 – Important Issues

### `DEF-012` — Outdated Placeholder Copy in `DashboardPage.tsx` & Dead Placeholder Components
- **Affected Module:** [DashboardPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/DashboardPage.tsx#L88), [PlaceholderPage.tsx](file:///c:/VYONEX/apps/admin-web/src/components/PlaceholderPage.tsx), [ModulePlaceholderScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/ModulePlaceholderScreen.tsx), [AdminApprovalsPlaceholderScreen](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminAuxScreens.tsx#L9)
- **Severity:** `P2`
- **Actual Behaviour:** `DashboardPage.tsx` subtitle still states *"Upcoming module charts remain explicit placeholders."*; unused placeholder files (`PlaceholderPage.tsx`, `ModulePlaceholderScreen.tsx`, `AdminApprovalsPlaceholderScreen`) remain in source tree (no longer routed).
- **Recommended Fix:** Update subtitle copy cleanly and remove dead placeholder exports after verification.
- **Status:** Open.

### `DEF-013` — Notification Taps Do Not Deep-Link & Push Delivery Not Connected
- **Affected Module:** [NotificationsScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/NotificationsScreen.tsx), [notification.service.ts](file:///c:/VYONEX/apps/backend/src/modules/notifications/notification.service.ts)
- **Severity:** `P2`
- **Actual Behaviour:** Tapping a notification only marks `isRead = true` without navigating to the related video/project/campaign/chat/reward; Expo Push / FCM remote dispatch is not connected.
- **Status:** Open.

### `DEF-014` — Dependency Advisories in `pnpm audit` (`mongodb@6.20.0`, `tar`, `vite`)
- **Affected Module:** Root `pnpm-lock.yaml` / [apps/backend/package.json](file:///c:/VYONEX/apps/backend/package.json)
- **Severity:** `P2`
- **Actual Behaviour:** `72` workspace advisories (`mongodb@6.20.0` SRV/OIDC via `mongoose@8.9.5`; dev CLI `tar`, `vite`, `esbuild`). Requires major-version upgrade validation (Mongoose 9 / Vite 7 / Expo 53).
- **Status:** Open.

---

## P3 – Minor Issues & Enhancements

### `DEF-015` — Profile Followers/Following Drill-Down Modal & Secondary Social URL SSRF Coverage
- **Affected Module:** [ProfileScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/ProfileScreen.tsx), [profile.service.ts](file:///c:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts)
- **Severity:** `P3`
- **Actual Behaviour:** `socialUserRouter` `/followers` and `/following` endpoints exist in backend and `@vyonex/api-client`, but `ProfileScreen.tsx` displays only integer counts without tapping to list followers/following. `assertSafeExternalUrl` protects `UserModel.website`, while `ProfileModel.socialLinks.*` only uses Zod `.url()`.
- **Status:** Open.

### `DEF-016` — Self-Follow / Self-Message UI Trigger & Safe-Area / Auth UX Fixes
- **Affected Module:** [VideoFeedCard.tsx](file:///c:/VYONEX/apps/user-mobile/src/components/VideoFeedCard.tsx), [DiscoverScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/DiscoverScreen.tsx), [PublicProfileScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/PublicProfileScreen.tsx), [App.tsx](file:///c:/VYONEX/apps/user-mobile/src/App.tsx)
- **Severity:** `P3`
- **Actual Behaviour:** Self-follow/message triggers suppressed on `VideoFeedCard`, `DiscoverScreen`, and `PublicProfileScreen`, `optionalAuthenticate` stale-token `401` resolved, safe-area inset fitting applied across user & admin mobile screens, and language selector/auth UI upgraded (`typecheck`, `lint`, and Hermes Metro bundles pass).
- **Status:** FIXED in code; live browser/device visual walkthrough recommended.

### `DEF-017` — SSRF Guard IPv6 Bracket Normalization & Secondary Social Links Gap
- **Affected Module:** [ssrfGuard.ts](file:///c:/VYONEX/apps/backend/src/common/utils/ssrfGuard.ts), [profile.service.ts](file:///c:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts)
- **Severity:** `P2`
- **Actual Behaviour:** Discovered in Stage 1 Task 3 audit: `assertSafeExternalUrl` rejects `127.0.0.1`, `169.254.169.254`, `localhost`, and `file://`, but `URL.hostname` leaves brackets around IPv6 literals (`[::1]`), non-dotted IPv4 encodings are skipped, DNS resolution is not re-checked, and `ProfileModel.socialLinks` relies on Zod `.url()` only.
- **Status:** Open.

### `DEF-018` — Non-Video Upload Magic-Byte Check & TOTP Per-Step Replay Prevention
- **Affected Module:** [profile.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/profiles/profile.routes.ts), [project.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/project.routes.ts), [sponsorship.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/sponsorships/sponsorship.routes.ts), [totp.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/totp.ts), [auth.service.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.service.ts)
- **Severity:** `P2`
- **Actual Behaviour:** Discovered in Stage 1 Task 3 audit: `verifySafeMediaMagicBytes` protects video & thumbnail uploads, whereas profile avatars/covers, project attachments, and sponsorship submission uploads validate only MIME headers; Admin TOTP accepts a `[-1, 0, +1]` step window without `lastMfaUsedStep` tracking or per-account MFA lockout counters.
- **Status:** Open.
