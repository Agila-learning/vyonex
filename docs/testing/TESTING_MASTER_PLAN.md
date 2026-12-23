# VYONEX – Comprehensive Testing Master Plan

**Scope:** Phases 1–7 across backend, User Mobile, Admin Web, Admin Mobile, infrastructure, and external services.

---

## 1. Static Analysis
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SA-01` | Workspace TypeScript Build | Clean lockfile & pnpm install | Run `pnpm -r build` | Zero compile errors across all packages/apps | Exit 0 across 9 workspace projects (`admin-web` 1,644 modules) | **PASS** | `task-2096` | P0 |
| `SA-02` | Strict Typechecking | Built workspace packages | Run `pnpm -r typecheck` | Zero TS errors across strict `tsconfig`s | Exit 0 across all 9 projects | **PASS** | `task-2165` | P0 |
| `SA-03` | ESLint Compliance | Lint rules configured | Run `pnpm -r lint` | 0 errors and 0 warnings | Exit 0 (`0` errors, `0` warnings) | **PASS** | `task-2165` | P1 |
| `SA-04` | Dependency Vulnerability Scan | Network access to npm advisory DB | Run `pnpm audit` & review `mongodb`/`tar` advisories | Zero unmitigated Critical/High runtime CVEs | 72 advisories (`6` critical incl. `tar` CLI & `mongodb@6.20.0`) | **PARTIAL** | `task-1952`, [SECURITY_AUDIT.md](file:///c:/VYONEX/docs/phase-7/SECURITY_AUDIT.md) | P1 |

## 2. Unit Testing
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `UT-01` | Shared Utils, Validation Schemas & TOTP Math | Unit runner configured | Run isolated pure-function unit suites for `@vyonex/validation`, `@vyonex/shared-utils`, `totp.ts`, `subtitleFormatter.ts` | 100% deterministic edge-case coverage | No standalone unit test suites exist (`0` unit test files) | **NOT TESTED** | `Get-ChildItem *.test.*` | P1 |

## 3. Backend API Testing (Atlas `vyonex_test`)
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `API-01` | Auth & RBAC Flows | Atlas `vyonex_test` reachable (`TLSv1.2`) | Run `auth-rbac.integration.test.ts` | Register, login, refresh rotation, RBAC & audit logs pass | `5 / 5 passed` | **PASS** | [auth-rbac.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/auth-rbac.integration.test.ts) | P0 |
| `API-02` | Profiles, Videos, Moderation & Analytics | Same | Run `phase2-social.integration.test.ts` | Pending video isolation, approval, likes/comments/follows pass | `3 / 3 passed` | **PASS** | [phase2-social.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase2-social.integration.test.ts) | P0 |
| `API-03` | Project Marketplace & Workspaces | Same | Run `phase3-projects.integration.test.ts` | Project filters, proposals, milestones, moderation pass | `3 / 3 passed` | **PASS** | [phase3-projects.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase3-projects.integration.test.ts) | P0 |
| `API-04` | Messaging & Socket.IO Rooms | Same | Run `phase4-messaging.integration.test.ts` | 1:1/project rooms, revocation, receipts, admin moderation pass | `4 / 4 passed` | **PASS** | [phase4-messaging.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase4-messaging.integration.test.ts) | P0 |
| `API-05` | Sponsorships & Affiliates | Same | Run `phase5-sponsorships.integration.test.ts` | Profiles, campaigns, negotiations, affiliates pass | `3 / 3 passed` | **PASS** | [phase5-sponsorships.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase5-sponsorships.integration.test.ts) | P0 |
| `API-06` | Subscriptions, Trials & Razorpay HMAC | Same | Run `phase6a-subscriptions.integration.test.ts` | Trial, 402 gating, webhooks, invoices, refunds pass | `4 / 4 passed` | **PASS** | [phase6a-subscriptions.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase6a-subscriptions.integration.test.ts) | P0 |
| `API-07` | Multilingual Translation Queue (Mock AI) | Same + Mock providers | Run `phase6b-translations.integration.test.ts` | 11 langs, Urdu RTL, VTT/SRT, quota & recovery pass | `3 / 3 passed` | **PASS** | [phase6b-translations.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase6b-translations.integration.test.ts) | P0 |
| `API-08` | Rewards, Loyalty, Referrals & Fraud | Same | Run `phase6c-rewards.integration.test.ts` | Bronze–Diamond tiers, race lock, referrals, fraud hold, expiry pass | `6 / 6 passed` | **PASS** | [phase6c-rewards.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase6c-rewards.integration.test.ts) | P0 |
| `API-09` | Security Hardening, MFA, Workers & DPDP | Same | Run `phase7-hardening.integration.test.ts` | SSRF, NoSQL sanitize, magic bytes, MFA, leases, DPDP export/delete pass | `5 / 5 passed` | **PASS** | [phase7-hardening.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase7-hardening.integration.test.ts) | P0 |

## 4. Mobile UI Testing (`@vyonex/user-mobile` & `@vyonex/admin-mobile`)
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `MOB-01` | Offline Android Hermes Bundle Export | Expo CLI 52 offline | Export `user-mobile` & `admin-mobile` Android bundles | Valid `.hbc` bundles cleanly generated | `user-mobile` (991 modules, 3.51 MB), `admin-mobile` (910 modules, 2.9 MB) | **PASS** | `task-2101` | P0 |
| `MOB-02` | Self-Follow UI Suppression & Video Upload Nav | Dev Expo Go / Emulator + running backend | Log into User Mobile -> tap Home own video -> verify Follow hidden; upload video -> verify redirect & feed refresh | Own videos omit Follow; upload redirects/refreshes cleanly | Self-follow fixed in code (untested live); Upload stays on Create tab | **FAIL (`DEF-005`)** | [VideoFeedCard.tsx](file:///c:/VYONEX/apps/user-mobile/src/components/VideoFeedCard.tsx), [UploadVideoScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/UploadVideoScreen.tsx) | P1 |
| `MOB-03` | Interactive RN Component / Detox E2E Tests | RN Testing Library or Detox | Run all 5 tabs, Messaging, Projects, Sponsorships, Subscriptions, Rewards | Automated screen coverage | Zero automated mobile UI tests exist | **NOT TESTED** | `Get-ChildItem *.test.*` | P1 |

## 5. Admin UI Testing (`@vyonex/admin-web` & `@vyonex/admin-mobile`)
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ADM-01` | Admin Web Vite Production Build | Clean build | Run `pnpm --filter @vyonex/admin-web build` | Clean JS/CSS bundle | Built 1,644 modules cleanly | **PASS** | `task-2096` | P0 |
| `ADM-02` | Admin TOTP MFA, Operations & Reconcile UI | Running Admin Web & Mobile | Sign in with TOTP MFA enabled, view Worker Health & Reconcile Rewards | UI prompts MFA code & renders ops dashboards | Backend ready; Admin Web/Mobile lack MFA input & Ops UI (`DEF-006`) | **FAIL (`DEF-006`)** | [LoginPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/LoginPage.tsx), [AdminLoginScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminLoginScreen.tsx) | P1 |

## 6. End-to-End, Role & Permission Testing
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `E2E-01` | Multi-Role Cross-Module Lifecycle (API) | `vyonex_test` | Execute User -> Video -> Project -> Chat -> Sponsorship -> Rewards via `@vyonex/api-client` | Strict RBAC isolation & cross-module rewards | Covered across 36 Atlas integration tests | **PASS** | Backend test suite | P0 |
| `E2E-02` | Browser + Mobile Full Interactive E2E | Staging API + Playwright + Expo | Test live browser Admin Web + User Mobile together | Real client session persistence & UI state | No Playwright/Detox suite executed | **NOT TESTED** | Pending Stage QA | P1 |

## 7. Payment, AI, Media, Security, Performance & Recovery Testing
| Test ID | Feature | Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence | Priority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `PAY-01` | Razorpay Sandbox UPI/Card Mandate & Webhook | Valid `rzp_test_*` keys + webhook secret | Run `verify:integrations` + create mandate + test debit + refund | Gateway confirms `VERIFIED` & webhooks activate/refund | Blocked (`RAZORPAY_KEY_ID` unset); mock HMAC verified | **BLOCKED (`DEF-002`)** | [RAZORPAY_VERIFICATION.md](file:///c:/VYONEX/docs/phase-7/RAZORPAY_VERIFICATION.md) | P0 |
| `AI-01` | Live OpenAI Whisper / GPT / TTS Dubbing | Valid `OPENAI_API_KEY` + sample audio | Queue Tamil/Hindi/Urdu translation job & inspect output | Accurate transcript, RTL Urdu, audible MP3 | Blocked (`OPENAI_API_KEY` unset); mock queue verified | **BLOCKED (`DEF-002`)** | [video-translation-ai-setup.md](file:///c:/VYONEX/docs/video-translation-ai-setup.md) | P0 |
| `MED-01` | Private Unpublished Video Access Control | `STORAGE_PROVIDER=local` & `s3` | Fetch `/api/v1/media/videos/<pendingKey>` anonymously | Requests for unapproved/private media rejected `401/403` | Local `/media` router serves pending files if filename known (`DEF-001`) | **FAIL (`DEF-001`)** | [media.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/media/media.routes.ts) | P0 |
| `SEC-01` | Injection, SSRF, Magic Bytes & MFA | Running Express backend | Send `$where`, `169.254.169.254`, MZ executable header, invalid TOTP | Blocked cleanly (`400`/`401`) | Passed in `phase7-hardening.integration.test.ts` | **PASS** | `phase7-hardening.integration.test.ts` | P0 |
| `PERF-01` | Staging Load & Database Recovery Drill | Deployed AWS EC2 staging + Atlas M10 | Run 200-VU load test & Atlas PITR restore | P95 < 300ms, 0% data loss | Only local 40-req Atlas benchmark executed (`24ms`/`172ms` p95) | **NOT TESTED** | [PERFORMANCE_REPORT.md](file:///c:/VYONEX/docs/phase-7/PERFORMANCE_REPORT.md) | P1 |
