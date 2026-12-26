# VYONEX – Stage 6 Remaining Gaps & Prioritized Action Plan

**Audit Date:** 2026-12-25  
**Overall Verdict:** **B. Mostly complete, with specific gaps requiring correction**

---

## Prioritized Remaining Tasks (Before Full E2E & Production Launch)

### Priority 1 — Critical Internal Security, Compliance & Policy Closures (Code + Product Decisions)
1. **Resolve Founder Product Policy Sign-Offs (`DEF-007`, `DEF-008`):**
   - Decide whether post-trial strict HTTP `402` gating applies to `VIDEO_FEED`, `PROJECT_MARKETPLACE`, and `DIRECT_MESSAGING` (`isEnforced: true`) or stays soft-gated.
   - Finalize Google Play Billing / Apple StoreKit IAP vs Razorpay UPI AutoPay mobile billing strategy for store compliance.
2. **Add Magic-Byte File Validation to Remaining Upload Routes (`DEF-018`):**
   - Add extension allowlist + `verifySafeMediaMagicBytes` checks inside `profile.routes.ts` (`avatar`, `cover`, `portfolio`) and `project.routes.ts` (`attachments`).
   - Add TOTP replay step tracking (`usedTotpStep`) for multi-instance Admin MFA hardening.
3. **Wire Phase 7 DPDP Privacy & Admin MFA/Ops UI (`DEF-006`):**
   - Expose `/users/me/export`, `/users/me/consent`, `/users/me/delete`, and `/users/policies` in `@vyonex/api-client` and `SettingsScreen.tsx`.
   - Expose Admin TOTP MFA challenge/enrollment and `/admin/ops/health` dashboard in `admin-web` (`LoginPage.tsx`, `SettingsPage.tsx`) and `admin-mobile`.
4. **Implement User Block Safety Control (`DEF-010`) & Profile Polish (`DEF-015`, `DEF-017`):**
   - Implement `UserBlockModel` + block/unblock APIs enforced across DMs, comments, feed/discovery, and enquiries, plus `PublicProfileScreen` UI control.
   - Add Followers/Following list modal and strict `socialLinks` scheme checks.

### Priority 2 — QA, Visual Verification & Automated Frontend Tests
5. **Execute Interactive Visual UI Inspection (Stage 3/4/5 UI Sign-Off):**
   - Launch Chrome with remote debugging (`--remote-debugging-port=9222`) or inspect live on physical Android/iOS devices via Expo Dev Client across light & dark themes (especially `AdminMobile`'s 13-tab bar on small viewports, VideoFeed playback in native APK, and Stage 4/5 screens).
6. **Add Frontend Automated Tests (`DEF-009`) & Dedicated Phase 1 Test Suite:**
   - Add Jest / React Testing Library tests for critical flows (Auth, Trial 402 paywall modal, Video upload, CRM forms, Chat attachments, Sponsorship offer acceptance) and add `phase1-india-platform.integration.test.ts`.
   - Check/resolve `stage1-security.integration.test.ts:231` TypeScript type annotation cleanliness if needed for IDE zero-error cleanliness.
7. **Complete Video Upload Resumable Chunking / Trimming (`DEF-011`):**
   - Wire multipart/chunked upload endpoints behind `StorageService` if uploading large 100 MB+ raw videos over mobile networks.

### Priority 3 — External Credentials, Cloud Provisioning & Provider Sandbox Testing
8. **Configure External Provider Accounts & Run Live Sandbox Integration Verification (`DEF-002`, `DEF-004`, `DEF-013`):**
   - Supply Razorpay Test/Live keys + UPI AutoPay Plan ID + Route onboarding (and add Razorpay order/payout routes for Sponsorship payments if automated collection is desired).
   - Supply `OPENAI_API_KEY` and test real Whisper + GPT + TTS translation/dubbing on Tamil/Hindi/Urdu/English samples.
   - Wire & configure Auth providers (`TWILIO`/OTP SMS, Google OAuth, Apple Sign-In), Push (`FCM` / `Expo Push`), Email (`SMTP`), and optional WhatsApp BSP.
9. **Provision Production Infrastructure & Run Restore Drill (`DEF-003`):**
   - Provision S3 + CloudFront signed URLs (`STORAGE_PROVIDER=s3`), EC2 + Nginx HTTPS + PM2 (`vyonex-api` + `vyonex-worker`), Redis Socket.IO adapter if scaling horizontally, Sentry DSN, and execute a documented MongoDB Atlas M10 PITR backup/restore drill.
