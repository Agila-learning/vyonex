# VYONEX Stage 10C – External Provider Configuration & Staging Readiness Audit

> **NOTE — HISTORICAL PRE-IMPLEMENTATION AUDIT (PARTIALLY SUPERSEDED):** The Brevo REST v3 (`BrevoEmailProvider`), Firebase FCM (`FcmPushProvider` / `expo-notifications`), and EAS `staging` profile gaps noted below were implemented in Stages 10D–10F. See [`STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md`](file:///C:/VYONEX/docs/stage-10/STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md) for current completion status. Preserved for historical traceability only.

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10C (Credential Mapping, Provider Compatibility, Security & Missing Configuration Audit)  
**Security Policy:** Zero actual keys, passwords, tokens, or connection strings appear anywhere in this document.

---

## 1. Repository Secret Hygiene & `.gitignore` Audit

- **Git Tracking Check:** Verified via `git ls-files` and recursive workspace scan — zero `.env` (only `.env.example`, `.env.production.example`, `.env.staging.example`), zero `google-services.json`, and zero Firebase service-account JSON files are committed to Git.
- **`.gitignore` Hardening Applied:** Expanded [`.gitignore`](file:///C:/VYONEX/.gitignore) to ignore `.env`, `.env.*` (preserving `.example` templates), `google-services.json`, `GoogleService-Info.plist`, `*firebase-adminsdk*.json`, `*service-account*.json`, and `*.pem`/`*.p8`/`*.p12`/`*.jks`/`*.keystore`.
- **Chat Exposure Security Notice:** Secret keys pasted directly in chat transcripts should be pasted only into Render/EAS secret managers going forward and rotated before any commercial/production cutover.

---

## 2. Provider-by-Provider Audit & Credential Mapping

### 1) MongoDB Atlas (`vyonex_staging`)
- **Status:** **`PARTIALLY CONFIGURED / UNDEPLOYED`**
- **Variables:** `MONGODB_URI`, `MONGODB_MAX_POOL_SIZE=15`, `MONGODB_MIN_POOL_SIZE=2` (Render backend only)
- **Verification:** Separate `vyonex_staging` DB and scoped `readWrite` user confirmed created externally; [`env.ts`](file:///C:/VYONEX/apps/backend/src/config/env.ts) & [`verifyIndexes.ts`](file:///C:/VYONEX/apps/backend/src/scripts/verifyIndexes.ts) isolate `vyonex_staging` from `vyonex_dev`, `vyonex_test`, and `vyonex_prod`, with `TLSv1.2` pinned in [`database.ts`](file:///C:/VYONEX/apps/backend/src/config/database.ts).
- **Missing / Action:** Paste the `vyonex_staging` URI into Render, allowlist Render outbound connections in Atlas Network Access (paired with scoped DB user), and run `NODE_ENV=staging pnpm --filter @vyonex/backend verify:indexes` after deploy.

### 2) Cloudinary Free Media Storage
- **Status:** **`READY IN CODE / CREDENTIALS AVAILABLE`**
- **Variables:** `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER_PREFIX=vyonex-staging`, `MAX_VIDEO_SIZE_MB=95`, `MAX_IMAGE_SIZE_MB=10` (Render backend only; NEVER in Web/Mobile)
- **Verification:** [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) handles signed `image`/`video`/`raw` uploads, `authenticated` vs `upload` delivery, SHA-1 delivery URLs, MIME/size checks (respecting 100 MB Free video cap), retry safety, and idempotent deletions.
- **Missing / Action:** Enter `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` into Render Env Vars, deploy, and run `verify:integrations` to verify live ping.

### 3) Razorpay (`test` Sandbox Mode)
- **Status:** **`PARTIALLY CONFIGURED (2 SETTINGS MISSING)`**
- **Variables:**
  - Backend: `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_MONTHLY`
  - User Mobile: `EXPO_PUBLIC_RAZORPAY_KEY_ID` (public test Key ID only — NEVER secret)
- **Missing Settings & Mismatches Found:**
  1. `RAZORPAY_PLAN_ID_MONTHLY` (`plan_...` for ₹149/month = `14900` paise INR) not yet created/provided.
  2. `RAZORPAY_WEBHOOK_SECRET` not yet created (requires deployed Render HTTPS webhook URL `https://<render-api>/api/v1/webhooks/razorpay`).
  3. [`apps/user-mobile/eas.json`](file:///C:/VYONEX/apps/user-mobile/eas.json) lacks `EXPO_PUBLIC_RAZORPAY_KEY_ID` and a `staging` profile (`preview` currently points to `http://10.114.250.7:5000`).
  4. Mobile [`SubscriptionCheckoutScreens.tsx`](file:///C:/VYONEX/apps/user-mobile/src/screens/subscriptions/SubscriptionCheckoutScreens.tsx) does not yet bundle native `react-native-razorpay` SDK (accepts manual/webview payment verification IDs + server verification).

### 4) OpenAI API (Phase 6B Translation & Dubbing)
- **Status:** **`KEY AVAILABLE / BACKEND-ONLY READY`**
- **Variables:** `OPENAI_API_KEY`, `TRANSLATION_ENABLED=true`, `TRANSLATION_PROVIDER=OPENAI`, `TRANSCRIPTION_PROVIDER=OPENAI`, `TTS_PROVIDER=OPENAI`, `TRANSLATION_WORKER_CONCURRENCY=2`
- **Verification:** Key lives strictly in backend; [`openaiProviders.ts`](file:///C:/VYONEX/apps/backend/src/modules/videoTranslations/providers/openaiProviders.ts) uses `whisper-1`, `gpt-4o-mini`, `gpt-4o-mini-tts` with `90s` timeout and `429` retry scheduling; per-user quotas exist in `translationConfig.service.ts`.
- **Risk / Action:** Confirm an explicit OpenAI billing **Monthly Budget / Hard Limit** (e.g., `$5`) inside OpenAI Project Settings so QA tests cannot overspend; remember Render Free sleeps after 15m idle, interrupting long audio jobs if no request keeps it awake.

### 5) Brevo Transactional Email
- **Status:** **`CREDENTIAL TYPE MISMATCH + SENDER ADAPTER NOT YET WIRED`**
- **Provided Credential vs Current Backend Code:**
  - User generated **SMTP relay credentials** (`smtp-relay.brevo.com:587`, login, `xsmtpsib-...` SMTP key).
  - [`env.ts`](file:///C:/VYONEX/apps/backend/src/config/env.ts) and [`verifyExternalIntegrations.ts`](file:///C:/VYONEX/apps/backend/src/scripts/verifyExternalIntegrations.ts) currently expect a **Brevo REST API v3 key (`BREVO_API_KEY=xkeysib-...`)** rather than an SMTP key (`xsmtpsib-...`).
  - Also, [`auth.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/auth/auth.service.ts) generates hashed email verification and password reset tokens without yet invoking a `BrevoEmailProvider` / SMTP mailer!
- **Action Required:** Either generate a Brevo **REST API v3 key (`xkeysib-...`)** (works over HTTPS port 443 cleanly on Render without SMTP port latency) and wire `BrevoEmailProvider` in backend, OR add `nodemailer` SMTP transport wired to `BREVO_SMTP_*` before testing live email delivery.

### 6) Firebase Cloud Messaging (FCM)
- **Status:** **`CREDENTIALS GENERATED / CODE WIRING NEEDED FOR LIVE PUSH`**
- **Variables & Assets:**
  - Backend: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
  - Mobile: Android `google-services.json` for `com.vyonex.user` ([`apps/user-mobile/app.json`](file:///C:/VYONEX/apps/user-mobile/app.json)) and `com.vyonex.admin` ([`apps/admin-mobile/app.json`](file:///C:/VYONEX/apps/admin-mobile/app.json))
- **Gaps Identified:**
  1. [`notification.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/notifications/notification.service.ts) uses `NoopPushProvider` (`sendPush` does nothing) and lacks `DevicePushTokenModel` + device registration routes (`POST /notifications/devices`).
  2. Mobile `app.json` files declare matching Android package names (`com.vyonex.user`, `com.vyonex.admin`), **but** do not yet include `expo.android.googleServicesFile` or `expo-notifications`.
- **Action Required:** Store `google-services.json` via gitignored local path + EAS File Secrets (`EXPO_PUBLIC` must never contain service-account JSON), and wire `FcmPushProvider` + `expo-notifications` when ready to activate live push delivery.

### 7) Render Free & Cloudflare Pages Hosting
- **Status:** **`READY IN CONFIG / PENDING GITHUB PUSH & DEPLOY`**
- **Variables:**
  - Render Web Service (`vyonex-staging-api`): [`deploy/render.staging.yaml`](file:///C:/VYONEX/deploy/render.staging.yaml) (`NODE_ENV=staging`, `ADMIN_MFA_REQUIRED=true`, `STORAGE_PROVIDER=cloudinary`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_INVITE_CODE`, `SEED_ADMIN_*`, `CLIENT_ORIGINS`, `PUBLIC_BASE_URL`).
  - Cloudflare Pages (`@vyonex/admin-web`): `VITE_API_BASE_URL=https://<render-api>.onrender.com/api/v1` + verified [`apps/admin-web/public/_redirects`](file:///C:/VYONEX/apps/admin-web/public/_redirects).
- **Mismatch Note:** Ensure EAS `staging` build profile passes `EXPO_PUBLIC_API_BASE_URL` / `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` pointing to the deployed Render HTTPS domain instead of `preview`'s stale LAN IP (`10.114.250.7`).
