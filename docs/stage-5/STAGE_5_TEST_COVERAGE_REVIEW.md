# VYONEX – Stage 5 Test Coverage Review (Module 10)

**Audited:** 2026-12-25 (Updated Post-Stage 5 Implementation)  
**Existing Test Files:**
- [apps/backend/tests/phase5-sponsorships.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/phase5-sponsorships.integration.test.ts) (`546` lines, `3` tests — re-executed **PASSED 3/3**)
- [apps/backend/tests/stage5-sponsorships.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/stage5-sponsorships.integration.test.ts) (`3` comprehensive tests covering `DEF-S5-01` through `DEF-S5-06`, India targeting, video moderation, CRM/affiliate ROI, refunds, cross-business isolation, rewards, and 402 entitlement — **PASSED 3/3**)

---

## 1. Post-Implementation Execution Summary

See [STAGE_5_TEST_REPORT.md](file:///C:/VYONEX/docs/stage-5/STAGE_5_TEST_REPORT.md) for full `vyonex_test` verification results (`8/8` suites, `29/29` tests passing) alongside `pnpm -r build`, `typecheck`, `lint`, and Android Hermes bundle checks (`user-mobile` 1008 modules, `admin-mobile` 918 modules). Only `DEF-009` automated React/React-Native frontend unit tests and external provider keys (`DEF-002`, `DEF-013`) remain outside Stage 5.

---

## 2. Currently Covered Scenarios (Inspected in `phase5-sponsorships.integration.test.ts`)

1. **Test 1 — Profiles, Self-Verification Prevention, Campaign Approval & Filters:**
   - Multi-role switching (`CAMPAIGN_MANAGER`).
   - Blocks creator self-verification (`verifiedMetrics.verifiedFollowers` & `isVerified` ignored on upsert).
   - Super Admin verifies creator and brand profiles.
   - Brand creates campaign (`PENDING_REVIEW`), cannot set `ACTIVE` directly (`updateCampaign` rejects), campaign hidden from public/outsider/application until Super Admin `APPROVE` + `FEATURE`.
2. **Test 2 — Application, Deduplication, Invitation, Counteroffers, Deliverables, Revisions & Payment Integrity:**
   - Duplicate active application blocked; brand invitation accepted -> negotiation initialized.
   - Counteroffer resets prior creator acceptance flags; mutual acceptance provisions agreement, collaboration workspace (2 deliverables), and `NOT_INITIATED` payment record.
   - Outsider blocked from `getWorkspace`.
   - Content submission v1 -> brand `REVISION_REQUESTED` -> v2 -> brand `APPROVED` -> `completeCollaboration`.
   - Blocks `UNVERIFIED` -> `PAID` simulation and creator marking own payment `PAID`; Super Admin reconciliation succeeds; creator/brand analytics verified.
3. **Test 3 — Affiliates, Fraud/Disputes, Reports & Admin Suspension:**
   - Brand creates affiliate program -> creator creates `VX...` referral link -> click tracking (`visitorHash` click) -> outsider blocked from recording conversion -> brand records conversion & duplicate order blocked -> creator disputes & admin approves -> creator reports campaign -> admin resolves -> admin suspends brand campaign publishing -> subsequent `createCampaign` rejected.

---

## 3. Missing Test Coverage Identified (To Implement in Stage 5)

| Missing Scenario | Security / Functional Risk Covered |
|---|---|
| **Campaign Pause, Resume, Close & Transition Guard (`DEF-S5-04`)** | Pausing an active campaign hides it from open discovery or marks closed; prevents illegal transitions (`COMPLETED -> ACTIVE`, `DRAFT -> ACTIVE`). |
| **`updateCampaign` Policy Validation (`DEF-S5-01`)** | Updating `DRAFT -> PENDING_REVIEW` must enforce `minCampaignBudgetInr` and `requireBrandVerificationToPublish` identically to `createCampaign`. |
| **Upload Validation & Magic-Byte Spoofing (`DEF-S5-02`)** | Uploading spoofed `.mp4`/`.pdf`/`.png` files with `MZ` executable header to `/campaigns/:id/attachments` or `/collaborations/:id/media` must fail (`400`). |
| **Two-Way Cross-Business Isolation** | Brand B cannot view Brand A's private draft campaigns, list Brand A's campaign applicants, review Brand A's deliverables, modify Brand A's affiliate program, or read Brand A's `/campaigns/:id/analytics` or payment records (and vice versa). |
| **Private Deliverable `/media/campaigns/...` Auth Denial** | Unauthenticated (`401`) and unrelated third-party user (`403`) requests to `/api/v1/media/campaigns/:filename` for collaboration deliverables must be rejected. |
| **Deliverable Video Moderation Isolation** | Approving a sponsored deliverable inside a collaboration must NOT make an unapproved `VideoModel` public in the video feed without Super Admin video moderation approval. |
| **Direct Application Offer Consent (`DEF-S5-03`)** | Direct offer selection preserves creator confirmation / agreement integrity before finalizing obligations. |
| **Per-Campaign Analytics & CRM Attribution** | Verifies impressions, qualified views, deduplicated vs suspicious affiliate clicks, Phase 3 `CAMPAIGN` leads (`BusinessLeadModel`), cost per enquiry, and separated Verified vs Estimated ROI without double-counting duplicate clicks/leads. |
| **Subscription Entitlement Boundary Checks** | Expired trial/subscription user receives HTTP `402` on `CREATOR_PRO_ANALYTICS`, `BRAND_CAMPAIGN_ANALYTICS`, and `AFFILIATE_PRO_TOOLS`, while free `SPONSORSHIP_MARKETPLACE` discovery remains accessible. |
| **Payment Refund, Cancellation & Reward Integration/Reversal** | Completing a collaboration awards `SPONSORSHIP_CAMPAIGN_COMPLETED` (200 pts) once idempotently (`claimKey`); valid affiliate conversion awards `AFFILIATE_VALID_CONVERSION` only when `fraudFlagged === false`; payment refund/cancellation updates payment ledger cleanly without touching Phase 2 `ProjectCommissionLedgerModel`. |
| **Admin Submission Moderation & Audit Log Verification** | Super Admin moderating/flagging reported `CampaignSubmission` records writes immutable `AdminAuditLogModel` entries; non-admin attempts fail with `403`. |
| **Frontend Component / Hook Tests (`DEF-009` carryover)** | Zero automated Jest/React Testing Library tests currently exist for Mobile (`apps/user-mobile`, `apps/admin-mobile`) or Admin Web (`SponsorshipsManagementPage`). |
