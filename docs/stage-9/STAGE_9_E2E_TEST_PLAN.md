# VYONEX Stage 9 – End-to-End Test Plan

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 9 (Comprehensive End-to-End & Cross-Module Regression Validation)  
**Test Database:** `vyonex_test` (strictly isolated from `vyonex_dev`)  
**Workspace Root:** `C:\VYONEX`

---

## 1. Purpose & Gate Verification

Stage 9 executes full multi-actor end-to-end (E2E) validation across the VYONEX platform following Stage 8 completion (`GO` gate recorded in [`STAGE_8_PRODUCT_COMPLETION_DECISION.md`](file:///C:/VYONEX/docs/stage-8/STAGE_8_PRODUCT_COMPLETION_DECISION.md)).

### Non-Negotiable Constraints
1. Preserve business rules: ₹149/month membership (`14900` paise INR), 7-day eligible trial, strict `402` gating (with billing/privacy/support accessible), `5%` (`500` bps) project commission, `10%` sponsorship commission, separate points ledger.
2. Never run destructive test cleanups against `vyonex_dev`; enforce `vyonex_test` via `setupAtlasTestEnvironment()`.
3. Never fabricate external provider live runs or blocked browser/emulator visual passes.

---

## 2. E2E Multi-Actor Test Matrix

Implemented in [`apps/backend/tests/stage9-e2e.integration.test.ts`](file:///C:/VYONEX/apps/backend/tests/stage9-e2e.integration.test.ts) using real HTTP requests, Express app, Socket.IO server, `ffmpeg-static` binary clipping, and MongoDB Atlas `vyonex_test` persistence:

| Suite ID | Scenario Scope | Actors | Key Assertions |
|---|---|---|---|
| **E2E-1** | Auth, Password Reset, RBAC Isolation & Super Admin TOTP MFA | Creator, Viewer, Super Admin | `401` invalid credentials; `400` self-escalation to `SUPER_ADMIN`; `403` ordinary user on `/admin/dashboard`; password reset login cycle; TOTP MFA enablement, single-step replay rejection (`401 MFA_CODE_REPLAYED`), next-window MFA login success. |
| **E2E-2** | Business Video Upload, FFmpeg Clipping, Moderation Loop, Streaming & Social Block | Creator, Viewer, Super Admin | Real `ffmpeg-static` MP4 generation -> chunked upload init/part/complete with server-side clip (`trimStartSeconds: 0, trimEndSeconds: 2`) -> hidden from peer feeds while `PENDING_REVIEW` -> Reject -> Appeal -> Approve -> HTTP `206` Range streaming -> Like/Save/Share/Follow/Comment/Qualified View -> `block` returns `403` on peer comments & DM -> `unblock`. |
| **E2E-3** | Project Collaboration, Socket.IO Chat, 5% Commission, Partial Refund & CRM Isolation | Project Owner, Developer, Sales Rep, Customer, Guest, Super Admin | Project publish -> Developer proposal acceptance -> Socket.IO authenticated WebSocket connect + project room message -> explicit 5% commission acceptance -> `₹1,00,000` milestone payment verification (`500,000` paise commission / `9,500,000` net) -> partial refund `₹20,000` (`REQUESTED` then admin `APPROVE` -> 2 ledger entries) -> guest `VX-ENQ-*` lookup & invalid token rejection (`403`) -> Rep lead assignment & `openLeadChat` -> Rep revocation (`403` on lead + lead chat) -> CRM conversion leaves `ProjectCommissionLedgerModel` untouched. |
| **E2E-4** | Expired 7-Day Trial `402` Gating & ₹149/mo Renewal Webhook Idempotency | Project Owner | Trial & subscription expired -> protected CRM `listLeads` returns `402` -> `/subscriptions/plans` (`14900` paise) & checkout remain open -> verified `UPI_AUTOPAY` subscription -> duplicate `subscription.charged` webhooks deduplicated to 1 `SubscriptionWebhookEventModel` record -> CRM access restored. |
| **E2E-5** | Sponsorship 10% Commission, Explicit Offer Acceptance & Spend Isolation | Brand Advertiser, Influencer, Super Admin | Brand profile verified -> India-targeted campaign approved by Admin -> Creator application -> Sponsor `OFFER_SENT` does NOT activate contract -> explicit `respondToDirectOffer(accept: true)` records `creatorAcceptedAt` -> `10%` platform commission (`₹2,000` on `₹20,000`) -> `MANUAL_EXTERNAL` spend shows `₹0` `verifiedPaidExpenditure` and `₹20,000` `manualRecordedExpenditure` -> zero project ledger leakage. |

---

## 3. Full Regression, Build & Bundle Scope

In addition to `stage9-e2e.integration.test.ts`, Stage 9 runs:
1. Monorepo workspace build (`pnpm -r build`), TypeScript typecheck (`pnpm -r typecheck`), ESLint (`pnpm -r lint`) across all 9 packages.
2. Frontend and shared validation Vitest suites (`@vyonex/validation`, `@vyonex/admin-web`, `@vyonex/user-mobile`).
3. Android Hermes Metro bundle exports for `@vyonex/user-mobile` and `@vyonex/admin-mobile` (`EXPO_NO_TELEMETRY=1`).
4. Full backend Phase 1–Stage 9 integration regression suite (`pnpm --filter @vyonex/backend test` across all 17 files on `vyonex_test`).
5. Live Chrome preview verification (`vite preview`) and gap/classification audit for live mobile devices.
