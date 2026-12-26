# VYONEX – Stage 5 Test Report

**Test Database:** `vyonex_test` (MongoDB Atlas isolated test DB; `vyonex_dev` untouched)  
**Executed:** 2026-12-25 (after final Stage 5 code edit)

---

## 1. Workspace Build, Typecheck & Lint

Command: `pnpm -r build; if ($?) { pnpm -r typecheck }; if ($?) { pnpm -r lint }`  
Scope: 9 of 10 workspace projects (`design-tokens`, `shared-types`, `validation`, `shared-utils`, `api-client`, `backend`, `admin-web`, `user-mobile`, `admin-mobile`)
- **`pnpm -r build`:** **PASSED** (`exit code 0`, Vite `admin-web` bundle: `1659 modules`, `dist/assets/index-BHhlMX4i.js 594.14 kB`).
- **`pnpm -r typecheck`:** **PASSED** (`exit code 0`, 0 TS errors).
- **`pnpm -r lint`:** **PASSED** (`exit code 0`, 0 ESLint errors, 0 ESLint warnings).

---

## 2. Mobile Android Metro / Hermes Bundle Checks

Command (`BypassSandbox: true`, `EXPO_NO_TELEMETRY=1`, `CI=1`):
- `pnpm --filter @vyonex/user-mobile exec expo export --platform android --output-dir .expo-verify-tmp` -> **PASSED** (`exit code 0`, `1008 modules` bundled in `18974ms`, `_expo/static/js/android/index-c11831d5d544c6de82c6346c2879ccd3.hbc` `3.85 MB`).
- `pnpm --filter @vyonex/admin-mobile exec expo export --platform android --output-dir .expo-verify-tmp` -> **PASSED** (`exit code 0`, `918 modules` bundled in `9025ms`, `_expo/static/js/android/index-e4c3872ed8bbefc7b9f2ee05e804226a.hbc` `3.02 MB`).
- Temporary `.expo-verify-tmp` folders cleaned immediately; zero APKs generated.

---

## 3. Backend Integration Tests (`vyonex_test`)

Command (`BypassSandbox: true`, sequential via `fileParallelism: false`):
`pnpm --filter @vyonex/backend exec vitest run tests/stage5-sponsorships.integration.test.ts tests/phase5-sponsorships.integration.test.ts tests/phase2-project-commission.integration.test.ts tests/phase3-leads-crm.integration.test.ts tests/phase4-messaging.integration.test.ts tests/stage4-communication.integration.test.ts tests/phase6a-subscriptions.integration.test.ts tests/phase6c-rewards.integration.test.ts`

**Overall Result:** **8 Test Files Passed (8/8) | 29 Tests Passed (29/29), 0 Failed, 0 Skipped** — Duration: `865.04s`.

| Suite File | Tests | Result | Duration | Verified Stage 5 / Regression Coverage |
|---|---:|---|---|---|
| [stage5-sponsorships.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/stage5-sponsorships.integration.test.ts) | 3 | **PASSED** (3/3) | `114,423ms` | `DEF-S5-01` budget & brand-verification revalidation on `updateCampaign`; Pause/Resume/Close & backward-transition blocks; India State/District/PIN discovery; `DEF-S5-02` `MZ` PE magic-byte spoofing rejection on attachments & collaboration media + private download `401`/`403`; `DEF-S5-03` blocked forced `ACCEPTED`, explicit `OFFER_SENT` + `respondToDirectOffer`, agreement version & acceptance gating; `DEF-S5-05` `VideoModel` moderation enforcement before `publishSubmissionToPlatform`, rejection feedback >=5 chars, Super Admin `listAdminSubmissions` & audited `moderateSubmission` (`403` for non-admin); `DEF-S5-04` 10% sponsorship vs 0% Phase 2 ledger, manual spend separated from `verifiedPaidExpenditure`; `DEF-S5-06` per-campaign analytics with CRM `CAMPAIGN` leads, excluded suspicious clicks, CPE, verified vs estimated ROI, `openCollaborationChat`, `SPONSORSHIP_CAMPAIGN_COMPLETED` idempotent reward, proportional refund adjustment, cross-business isolation, and expired sponsor HTTP `402`. |
| [phase5-sponsorships.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase5-sponsorships.integration.test.ts) | 3 | **PASSED** (3/3) | `85,129ms` | Profiles, self-verification block, applications, counteroffer negotiation, affiliates, suspension. |
| [phase2-project-commission.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase2-project-commission.integration.test.ts) | 3 | **PASSED** (3/3) | `89,759ms` | Phase 2 5% integer-paise project commission isolation & refunds. |
| [phase3-leads-crm.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase3-leads-crm.integration.test.ts) | 2 | **PASSED** (2/2) | `78,666ms` | CRM public enquiry, guest tokens, `DEF-019` revocation, lead analytics. |
| [phase4-messaging.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase4-messaging.integration.test.ts) | 4 | **PASSED** (4/4) | `95,527ms` | Direct & project rooms, Socket.IO auth, moderation & rate limiting. |
| [stage4-communication.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/stage4-communication.integration.test.ts) | 4 | **PASSED** (4/4) | `118,503ms` | Stage 4 attachments, pinning, safe context, notification dedupe, `read-all`. |
| [phase6a-subscriptions.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase6a-subscriptions.integration.test.ts) | 4 | **PASSED** (4/4) | `63,936ms` | ₹149 plan, 7-day trial, 402 gating, webhooks, GST PDF invoice, refunds. |
| [phase6c-rewards.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase6c-rewards.integration.test.ts) | 6 | **PASSED** (6/6) | `179,738ms` | Bronze–Diamond tiers, atomic redemptions, coupons, referrals, fraud holds. |

---

## 4. Non-Executed / External Items Note

- Live Razorpay sponsorship checkout, Route split settlements, and payouts remain externally blocked until live Razorpay keys & Route onboarding are provided (`DEF-002`); no checkout/payouts are simulated.
- Live external social platform OAuth sync (YouTube/Instagram/LinkedIn) and external push/SMS/WhatsApp/email credentials (`DEF-013`) are absent and unexecuted.
- Interactive Chrome DevTools live UI screenshots remain blocked by host Chrome remote debugging configuration (`DevToolsActivePort ENOENT`).
