# VYONEX Stage 10 – Environment & Secrets Configuration Report

> **SUPERSEDED HISTORICAL REPORT:** This pre-Stage-10A/10D/10F snapshot has been superseded by [`STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md`](file:///C:/VYONEX/docs/stage-10/STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md). Preserved for historical traceability only.

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10  
**Security Check:** Audited `apps/backend/.env` key presence only — zero secret values were read, copied, or logged.

---

## 1. Current Local Environment Inventory (Secret-Safe Audit)

| Group | Keys Checked in `apps/backend/.env` | Current State | Required Action for Staging |
|---|---|---|---|
| **Core & Security** | `NODE_ENV`, `PORT`, `API_PREFIX`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_ORIGINS`, `PUBLIC_BASE_URL`, `SEED_ADMIN_*` | `SET` (dev defaults / `vyonex_dev`) | Create **distinct** high-entropy secrets (`>=32` chars, different access vs refresh), set `NODE_ENV=staging`, separate `vyonex_staging` Atlas DB, enable `ADMIN_MFA_REQUIRED=true` and `ADMIN_INVITE_CODE`. |
| **Object Storage (`STORAGE_PROVIDER`)** | `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT` | **UNSET** (`STORAGE_PROVIDER=local`) | Supply Cloudflare R2 or AWS S3 private bucket credentials (`STORAGE_PROVIDER=s3`). |
| **Razorpay Sandbox (`RAZORPAY_MODE=test`)** | `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_MONTHLY` | **UNSET** | Create test API keys, ₹149 (`14900` paise) monthly plan ID, and staging webhook secret. |
| **OpenAI AI Translation** | `OPENAI_API_KEY` | **UNSET** | Create OpenAI API key with staging spending cap (`TRANSLATION_PROVIDER=OPENAI`). |
| **Email (Brevo)** | `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | **UNSET** *(+ backend mailer adapter needed)* | Supply Brevo API key & verified sender email + wire `BrevoEmailProvider`. |
| **Push Notifications (FCM)** | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, Android `google-services.json`, Apple APNs key | **UNSET** *(+ `FcmPushProvider` & `expo-notifications` needed)* | Supply Firebase project credentials & wire push provider. |
| **OTP / OAuth** | SMS OTP provider key, `GOOGLE_OAUTH_CLIENT_ID`, `APPLE_SERVICE_ID` | **UNSET** (`auth.routes.ts` returns `501`) | Optional unless testing social sign-in / mobile SMS OTP in staging. |
| **Observability** | `SENTRY_DSN`, `ALERT_WEBHOOK_URL`, `METRICS_AUTH_TOKEN` | **UNSET** | Optional; recommended for staging crash/alert tracking. |

---

## 2. Frontend & Mobile Secret Boundary Rules

- `apps/admin-web` reads **only** `VITE_API_BASE_URL` ([`api.ts`](file:///C:/VYONEX/apps/admin-web/src/lib/api.ts)).
- `apps/user-mobile` and `apps/admin-mobile` read **only** `EXPO_PUBLIC_API_BASE_URL` / `EXPO_PUBLIC_API_URL` (plus optional public `EXPO_PUBLIC_RAZORPAY_KEY_ID` / `EXPO_PUBLIC_SOCKET_URL`).
- Never place `MONGODB_URI`, `JWT_*`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `BREVO_API_KEY`, `FIREBASE_PRIVATE_KEY`, or `S3_SECRET_ACCESS_KEY` into `VITE_*` or `EXPO_PUBLIC_*` client environments.
