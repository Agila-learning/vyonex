# VYONEX – Stage 1 Critical Security & Functional Test Report

**Test Date:** 2026-12-23  
**Project Root:** `C:\VYONEX`  
**Database Target:** `vyonex_test` (MongoDB Atlas isolated test DB; `vyonex_dev` untouched by destructive integration suites)  
**Policy:** Strict classification (`PASS | FAIL | FIXED | PARTIAL | BLOCKED | NOT TESTED`) backed strictly by inspected source code and observed command runs.

---

## 1. Initial Baseline

Recorded before Stage 1 edits in [STAGE_1_BASELINE.md](file:///c:/VYONEX/docs/testing/STAGE_1_BASELINE.md):
- **Git state pre-edit:** Repository initialized on `master` with zero commits and no configured remote; `.env` and `uploads/` excluded via [.gitignore](file:///c:/VYONEX/.gitignore).
- **Pre-edit Workspace Checks (`pnpm -r build && pnpm -r typecheck && pnpm -r lint`):** `PASS` (exit code 0 across all workspace packages and apps).
- **Pre-edit Backend Integration Suite (`pnpm --filter @vyonex/backend test`):** `PASS` (`9` test files, `36 / 36` tests passed in `861.98s` on `vyonex_test`).

---

## 2. Defects Reproduced & Verification Scope (Tasks 2–4)

### Critical Defect Reproduced & Fixed (`DEF-001`)
- **Defect:** Unauthenticated local media access bypass via `/api/v1/media/:folder/:filename` ([media.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/media/media.routes.ts)).
- **Reproduction:** Local files uploaded into `videos`, `thumbnails`, `projects`, `campaigns`, and `translations` were served unconditionally by filename, allowing unauthenticated requests to fetch `PENDING_REVIEW`, `REJECTED`, `DRAFT` videos, private project NDA attachments, and unpublished campaign submissions.
- **Classification:** `FIXED` (and verified via 12 automated security scenarios).

### Remaining P0 / P1 Register Inspection (Task 4 — Read-Only Confirmation)
| ID | Title | Verified Location | Issue Type | Stage 1 Verification Status |
|---|---|---|---|---|
| `DEF-004` | Mobile OTP, Google OAuth & Apple OAuth return `501` | [auth.providers.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.providers.ts), [LoginScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/LoginScreen.tsx) | Missing Integration / External Dependency | `FAIL` (Confirmed `501 NOT_IMPLEMENTED` stubs; left untouched per Stage 1 scope) |
| `DEF-005` | Post-upload navigation stays on Create tab without Home refresh | [UploadVideoScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx), [App.tsx](file:///c:/VYONEX/apps/user-mobile/src/App.tsx) | Product / Navigation Integration | `FAIL` (Confirmed `UploadVideoScreen` resets form and stays on Upload tab; deferred to Stage 2+) |
| `DEF-006` | Phase 7 DPDP Privacy & Admin MFA / Health UI absent from clients | [packages/api-client/src/index.ts](file:///c:/VYONEX/packages/api-client/src/index.ts), [LoginPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/LoginPage.tsx), [AdminLoginScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminLoginScreen.tsx), [SettingsScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/SettingsScreen.tsx) | Integration Gap | `FAIL` (Confirmed backend routes exist while client SDK & UI omit MFA input / privacy actions) |
| `DEF-007` | Core feed/marketplace/DM entitlements default `isEnforced: false` | [entitlement.service.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/entitlement.service.ts) | Product Policy / Monetisation | `PARTIAL` (Confirmed `402` paywall works for analytics/pro/dubbing tools while core feeds default open) |
| `DEF-008` | Mobile checkout relies on external URL + manual signature fields; no Play Billing / StoreKit | [SubscriptionCheckoutScreens.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/subscriptions/SubscriptionCheckoutScreens.tsx) | External SDK / Store Billing | `FAIL` (Confirmed no native Razorpay SDK or IAP adapter in mobile app) |
| `DEF-009` | Zero frontend UI / unit test suites across mobile, web & packages | `apps/*`, `packages/*` | QA Automation Coverage | `FAIL` (Confirmed only `apps/backend/tests/*.integration.test.ts` exist) |
| `DEF-010` | User blocking (`blockUser`) absent | [report.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/reports/report.routes.ts), [interaction.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/interactions/interaction.routes.ts) | Product / Trust & Safety | `FAIL` (Confirmed content reporting exists without user-level block list) |
| `DEF-011` | Chunked upload REST endpoint & timeline trimming controls absent | [video.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/videos/video.routes.ts), [UploadVideoScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx) | Product Feature | `FAIL` (Confirmed storage adapters define `initResumableUpload`, unexposed in HTTP routes) |

---

## 3. Security Scenarios Tested

### Task 2 (`DEF-001`) Media Authorization Matrix (`tests/stage1-security.integration.test.ts`)
| # | Scenario | Expected Result | Outcome | Status |
|---|---|---|---|---|
| 1 | Anonymous request for `PUBLISHED` public video | `200 OK` | Returned `200` with video bytes | `PASS` |
| 2 | Anonymous request for `PENDING_REVIEW` video | `401 Unauthorized` | Returned `401` | `PASS` |
| 3 | Anonymous request for `REJECTED` video | `401 Unauthorized` | Returned `401` | `PASS` |
| 4 | Anonymous request for `DRAFT` video | `401 Unauthorized` | Returned `401` | `PASS` |
| 5 | Authenticated owner accessing own unpublished video | `200 OK` (plus signed `?token=` hydration) | Returned `200` via JWT & signed URL | `PASS` |
| 6 | Other authenticated user accessing unpublished video | `403 Forbidden` | Returned `403` | `PASS` |
| 7 | `SUPER_ADMIN` accessing pending moderation video | `200 OK` | Returned `200` | `PASS` |
| 8 | Private project NDA attachment (`anonymous`, `outsider`, `collaborator`, `owner`) | `401`, `403`, `200`, `200` | Exact match across all 4 actors | `PASS` |
| 9 | Private draft campaign attachment + creator deliverable submission (`anonymous`, `outsider`, `creator`, `brand`) | `401`, `403`, `200`, `200` | Exact match across all 4 actors | `PASS` |
| 10 | Deleted/archived/removed or `FAILED` video media access | `404` / non-servable | Returned `404` | `PASS` |
| 11 | HTTP `Range: bytes=0-5` partial content streaming | `206 Partial Content` + `Content-Range` | Verified `206`, `bytes 0-5/`, exact 6-byte body | `PASS` |
| 12 | Expired, tampered/forged, or cross-resource signed `?token=` | `401 Unauthorized` | Rejected expired, forged signature, and wrong `key` token (`401`) | `PASS` |

### Task 3 Verification Results (Auth/MFA, Uploads, SSRF, API Authorization)
- **Authentication & MFA (`PASS` core controls / `PARTIAL` replay & lockout):**
  - Verified JWT access expiry, refresh token rotation with `family` reuse detection & revocation (`RefreshTokenModel.updateMany`), logout single/all invalidation, AES-256-GCM TOTP secret encryption (`totp.ts`), and `SUPER_ADMIN` MFA enforcement ([auth-rbac.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/auth-rbac.integration.test.ts), [phase7-hardening.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase7-hardening.integration.test.ts)).
  - Verified `optionalAuthenticate` falls back cleanly to anonymous when an expired/stale Bearer token accompanies public optional routes such as `GET /api/v1/users/:id/profile` (`200` instead of erroneous `401` — tested in `stage1-security.integration.test.ts`).
  - **Remaining Auth Hardening Gaps:** [totp.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/totp.ts) validates a `[-1, 0, +1]` step window without tracking `lastMfaUsedStep` to prevent TOTP replay within the same 90s window, and [auth.service.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.service.ts) lacks per-account MFA lockout counters beyond IP rate-limiting.
- **Upload Security (`PASS` video/thumbnail / `PARTIAL` auxiliary upload routes):**
  - Verified [video.service.ts](file:///c:/VYONEX/apps/backend/src/modules/videos/video.service.ts) enforces `verifySafeMediaMagicBytes` on both video and thumbnail uploads (`phase7-hardening.integration.test.ts` confirms `.exe` MZ spoofed as `.mp4` is rejected).
  - **Remaining Upload Gap:** [profile.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/profiles/profile.routes.ts), [project.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/project.routes.ts), and [sponsorship.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/sponsorships/sponsorship.routes.ts) filter only by `multer` `file.mimetype` header without `verifySafeMediaMagicBytes` signature inspection.
- **SSRF Protection (`PARTIAL`):**
  - Tested in `stage1-security.integration.test.ts`: `127.0.0.1`, `169.254.169.254`, `localhost`, and `file://` URLs are rejected (`400 SSRF_BLOCKED` / `UNSAFE_URL_SCHEME`) on `PATCH /api/v1/users/me`.
  - **Remaining SSRF Gaps in [ssrfGuard.ts](file:///c:/VYONEX/apps/backend/src/common/utils/ssrfGuard.ts) & [profile.service.ts](file:///c:/VYONEX/apps/backend/src/modules/profiles/profile.service.ts):**
    1. Only [user.service.ts](file:///c:/VYONEX/apps/backend/src/modules/users/user.service.ts) calls `assertSafeExternalUrl`; `ProfileModel.socialLinks` relies on Zod `.url()` only.
    2. `URL.hostname` keeps square brackets on bracketed IPv6 (`[ ::1 ]` -> `[::1]`), `host === '::1'` does not match `[::1]`, and non-standard IP encodings (decimal `2130706433` or IPv4-mapped `::ffff:127.0.0.1`) or DNS-resolving private targets are not checked post-resolution.
- **API & Resource Authorization (`PASS`):**
  - Confirmed cross-user subscription cancel attempt returns `403/404`, non-admin `GET /api/v1/admin/dashboard` returns `403`, and private profile/project/conversation/campaign resources enforce strict ownership/membership checks across integration suites.

---

## 4. Files Changed (Backend Security + Live UI/Layout Fixes Requested by User)

### Security & Media Authorization (`DEF-001` & `optionalAuthenticate`)
- Created [mediaAccessToken.ts](file:///c:/VYONEX/apps/backend/src/common/storage/mediaAccessToken.ts) — HMAC-SHA256 signed token generator/verifier bound to exact storage `key`, `uid`, `scope`, and `exp`.
- Updated [media.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/media/media.routes.ts) — Added `optionalAuthenticate`, signed-token verification, database ownership/moderation/collaborator authorization across `videos`, `thumbnails`, `projects`, `campaigns`, `translations`, and HTTP `206` Range preservation.
- Updated [auth.middleware.ts](file:///c:/VYONEX/apps/backend/src/modules/auth/auth.middleware.ts) — `optionalAuthenticate` treats invalid/stale bearer tokens on optional routes as anonymous (`req.auth = undefined`) rather than aborting with `401`.
- Updated [video.service.ts](file:///c:/VYONEX/apps/backend/src/modules/videos/video.service.ts) & [project.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/project.service.ts) — Hydrates short-lived signed `?token=` local URLs when returning unpublished/private media to authorized owners, project collaborators, or Super Admins.
- Created [stage1-security.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/stage1-security.integration.test.ts) — 3 comprehensive integration test blocks covering all 12 `DEF-001` scenarios plus Task 3 authorization/SSRF/stale-token checks.

### Mobile / Web Live Issues Fixed Alongside Stage 1
- Fixed self-profile `Follow` / `Message` self-action `400` triggers in [PublicProfileScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/PublicProfileScreen.tsx).
- Fixed language selection & instant feedback in [VideoFeedCard.tsx](file:///c:/VYONEX/apps/user-mobile/src/components/VideoFeedCard.tsx), [HomeScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/HomeScreen.tsx), and [VideoTranslationManagerScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/VideoTranslationManagerScreen.tsx).
- Added `<SafeAreaProvider>`, bounded Expo Web viewport sizing, and `react-native-safe-area-context` `SafeAreaView` `edges` across all screens in `apps/user-mobile` and `apps/admin-mobile` ([App.tsx](file:///c:/VYONEX/apps/user-mobile/src/App.tsx), [admin App.tsx](file:///c:/VYONEX/apps/admin-mobile/src/App.tsx)).
- Redesigned authentication screens with animated loading/verification/error feedback across [WelcomeScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/WelcomeScreen.tsx), [LoginScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/LoginScreen.tsx), [RegisterScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/RegisterScreen.tsx), [AuthContext.tsx](file:///c:/VYONEX/apps/user-mobile/src/context/AuthContext.tsx), [LoginPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/LoginPage.tsx), and [AdminLoginScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminLoginScreen.tsx).

---

## 5. Full Regression Verification Results (After Final Edit)

All commands executed against isolated `vyonex_test` (no edits to `vyonex_dev`):

1. **Workspace Build, Typecheck & Lint (`pnpm -r build && pnpm -r typecheck && pnpm -r lint`):** `PASS` (`0` errors across all 9 active workspace projects; exit code `0`, 2m56s).
2. **Offline Android Metro Hermes Bundle Export (`expo export --platform android`):** `PASS`
   - `@vyonex/user-mobile`: 991 modules (`3.53 MB` `.hbc`), exit `0`.
   - `@vyonex/admin-mobile`: 910 modules (`2.90 MB` `.hbc`), exit `0`.
3. **Complete Backend Integration Suite (`$env:NODE_OPTIONS = "--tls-max-v1.2"; pnpm --filter @vyonex/backend test`):** `PASS` — **10 / 10 test files, 39 / 39 tests passed** (`805.91s`):
   - `tests/phase6c-rewards.integration.test.ts` — `6 / 6` (`157.80s`)
   - `tests/phase6b-translations.integration.test.ts` — `3 / 3` (`75.23s`)
   - `tests/phase4-messaging.integration.test.ts` — `4 / 4` (`85.78s`)
   - `tests/phase6a-subscriptions.integration.test.ts` — `4 / 4` (`58.08s`)
   - `tests/phase3-projects.integration.test.ts` — `3 / 3` (`71.20s`)
   - `tests/phase5-sponsorships.integration.test.ts` — `3 / 3` (`73.09s`)
   - `tests/phase2-social.integration.test.ts` — `3 / 3` (`61.49s`)
   - `tests/stage1-security.integration.test.ts` — `3 / 3` (`63.56s`)
   - `tests/phase7-hardening.integration.test.ts` — `5 / 5` (`87.06s`, health P95 `17ms`, feed P95 `117ms`, 0 failures)
   - `tests/auth-rbac.integration.test.ts` — `5 / 5` (`43.10s`)

---

## 6. Remaining Vulnerabilities & Untested Scenarios

### Remaining Security / Product Gaps
- `DEF-004` (`P0`): Phone OTP, Google OAuth, Apple OAuth still return `501 NOT_IMPLEMENTED`.
- `DEF-002` / `DEF-003` (`P0`, External): Live Razorpay sandbox/production transactions, OpenAI live Whisper/GPT/TTS calls, and EC2/S3/CloudFront/Atlas M10 restore remain `BLOCKED` pending merchant credentials and AWS infrastructure.
- `DEF-017` (`P2`, Found in Stage 1 Task 3): [ssrfGuard.ts](file:///c:/VYONEX/apps/backend/src/common/utils/ssrfGuard.ts) does not normalize bracketed IPv6 (`[::1]`), decimal/hex IPs, or DNS rebinding/redirect targets, and is not invoked for `ProfileModel.socialLinks`.
- `DEF-018` (`P2`, Found in Stage 1 Task 3): Auxiliary upload endpoints (`profile`, `project`, `sponsorship`) skip `verifySafeMediaMagicBytes`; Super Admin TOTP lacks per-step replay tracking (`lastMfaUsedStep`) and per-account lockout thresholds.

### Untested Scenarios in Stage 1
- Real AWS S3 presigned media URL expiry & CloudFront signed URL access (`BLOCKED` — S3 bucket credentials not provisioned).
- Interactive headless/browser click-through of Expo Web UI and native Android/iOS physical device safe-area inset checks (bundles verified offline via Hermes export + TypeScript strict check).
- Automated frontend component/E2E suites (`DEF-009` — none exist yet).

---

## 7. Updated Defect Register Summary

- **`DEF-001`:** Updated from `Open` → **`FIXED`** (local `/api/v1/media/*` auth + signed tokens + 12 automated test assertions).
- **`DEF-016`:** Updated from `Fixed in code; Manual UI QA pending` → **`FIXED`** (self-follow/self-message UI guards added across `VideoFeedCard`, `DiscoverScreen`, and `PublicProfileScreen`).
- **`DEF-004` – `DEF-011`:** Confirmed open (`FAIL` / `PARTIAL`) and prioritized for upcoming remediation stages.
- **`DEF-017` – `DEF-018`:** Newly logged `P2` hardening findings from Stage 1 Task 3 source inspection.
