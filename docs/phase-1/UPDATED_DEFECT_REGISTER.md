# VYONEX – Updated Prioritized Defect & Gap Register (Post Phase 1)

**Updated:** 2026-12-24  
**Base Register:** [docs/testing/DEFECT_REGISTER.md](file:///c:/VYONEX/docs/testing/DEFECT_REGISTER.md)  
**Policy:** Strict factual tracking (`P0` = Critical launch blocker, `P1` = Major gap, `P2` = Important cleanup, `P3` = Minor UX/defense refinement).

---

## Summary of Phase 1 Impact

- Phase 1 implemented India-first market configuration (`India`, `+91`, `INR ₹`, all 28 States + 8 UTs with districts & major cities, 6-digit PIN validation), central Super Admin Business Category CRUD/reordering (15 seeded categories), Extended Business Profiles with verification request/approval workflow, India-filtered Discovery & Projects, and Central Platform Policies without breaking `DEF-001` signed media or bottom-tab navigation.
- Product policy alignment confirmed: Strict `₹149` membership access enforcement (`DEF-007`) and 5% project commission / owner royalty ledger expansion will be implemented together in **Phase D (Monetization)** rather than Phase 1.

---

## Active & Historical Defect Status

| ID | Severity | Summary | Status | Notes / Target Phase |
| --- | --- | --- | --- | --- |
| `DEF-001` | `P0` | Unauthenticated direct local media bypasses moderation | **FIXED** | Stage 1 signed media tokens + DB ownership/collaborator authorization preserved in Phase 1. |
| `DEF-002` | `P0` | External Razorpay, Razorpay Route split settlement & OpenAI credentials unconfigured | **Open** | External merchant/Route approval & API keys required prior to live billing/payout verification ([PAYMENT_PROVIDER_BLOCKERS.md](file:///c:/VYONEX/docs/phase-2/PAYMENT_PROVIDER_BLOCKERS.md)). |
| `DEF-003` | `P0` | AWS production infra & Atlas M10 backup restore unprovisioned | **Open** | Infrastructure provisioning outside repo scope until credentials approved. |
| `DEF-004` | `P0` | Mobile OTP (`+91`), Google OAuth & Apple OAuth return `501` | **Open** | Scheduled for production auth hardening / OTP gateway wiring. |
| `DEF-005` | `P1` | Post-upload navigation/refresh flow in User Mobile | **FIXED** | Fixed in Stage D/8 (`onUploadSuccess` CTA + `useFocusEffect` refresh). |
| `DEF-006` | `P1` | Phase 7 Privacy export/delete, Admin MFA input, Ops Health & Rewards reconcile UI wiring | **Open** | Backend endpoints exist; client wiring pending. |
| `DEF-007` | `P1` | Strict membership access restriction post-trial vs soft paywall | **Deferred to Phase D** | User agreed to enforce strict ₹149 access rules cleanly in Phase D alongside 5% commission & rewards. |
| `DEF-008` | `P1` | Native Razorpay Checkout SDK / Play Billing / StoreKit strategy | **Open** | Phase D / Mobile Release preparation. |
| `DEF-009` | `P1` | Missing automated unit, Phase 1 India, and frontend E2E tests | **Open** | End-to-end verification phase will execute after explicit approval. |
| `DEF-010` | `P1` | User-level `blockUser` API & UI action missing | **Open** | Trust & safety follow-up. |
| `DEF-011` | `P1` | Resumable chunked upload HTTP endpoints & trimming controls missing | **Open** | Video pipeline enhancement. |
| `DEF-012` | `P2` | Unreferenced legacy placeholder components in tree | **PARTIAL** | Legacy dead exports unreferenced in navigation. |
| `DEF-013` | `P2` | Notification tap deep-linking, Expo Push/FCM & external SMS/WhatsApp/SMTP dispatch | **Open** | Mobile push & Phase 3 external follow-up channels pending provider credentials. |
| `DEF-014` | `P2` | Dependency advisories in `pnpm audit` | **Open** | Major framework upgrade cycle. |
| `DEF-015` | `P3` | Profile followers/following modal drill-down & secondary social URL SSRF check | **Open** | UI & security cleanup (`ProfileScreen` modal + `socialLinks` SSRF guard). |
| `DEF-016` | `P3` | Self-follow/message suppression & auth/safe-area UX fixes | **FIXED in code** | Verified via bundle/typecheck; live device check recommended. |
| `DEF-017` | `P2` | SSRF guard IPv6 bracket normalization & DNS/socialLinks checks | **Open** | Security hardening. |
| `DEF-018` | `P2` | Auxiliary non-video upload magic-byte checks & TOTP replay step tracking | **Open** | Security hardening. |
| `DEF-019` | `P1` | Phase 3 revoked CRM member lead-chat retention, expired-owner team check & follow-up retry logging | **FIXED** | Fixed & verified in `phase3-leads-crm.integration.test.ts` (2026-12-25 Phase 3 Final Audit) and `stage4-communication.integration.test.ts` for `/media/messages/...` attachments (2026-12-25 Stage 4). |

_Stage 4 verified cleanly on 2026-12-25 (`6 suites / 23 tests` passing on `vyonex_test`, workspace build/typecheck/lint exit `0`, Android bundles passing). External push/SMS notifications (`DEF-013`) and Chrome DevTools live screenshot walkthrough remain external items._

| `DEF-S5-01` – `DEF-S5-06` | `P1` | Stage 5 campaign transition bypass, sponsorship media magic bytes, direct offer creator consent, verified spend misclassification, video moderation bridge, per-campaign ROI/CRM attribution & admin submission moderation | **FIXED** | Fixed & verified in [stage5-sponsorships.integration.test.ts](file:///C:/VYONEX/apps/backend/tests/stage5-sponsorships.integration.test.ts) (`8 suites / 29 tests` passing on `vyonex_test`, 2026-12-25 Stage 5). |

_Stage 6 Complete Platform Audit executed 2026-12-25 (**Verdict B: Mostly Complete**; **14/14 backend suites / 51/51 tests** verified on `vyonex_test`). Open internal/external items recorded in [STAGE_6_REMAINING_GAPS.md](file:///C:/VYONEX/docs/stage-6/STAGE_6_REMAINING_GAPS.md)._
