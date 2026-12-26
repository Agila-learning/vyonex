# VYONEX Stage 10A – Remaining Blockers Before Live Staging Verification

> **SUPERSEDED HISTORICAL REPORT:** This Stage 10A snapshot (written before Stage 10D Brevo REST v3 and Stage 10F Firebase FCM integrations were completed) has been superseded by [`STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md`](file:///C:/VYONEX/docs/stage-10/STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md). Preserved for historical traceability only.

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10A  
**Zero-Cost Infrastructure Budget Confirmed:** `₹0/mo` across Render Free + Cloudflare Pages Free + Cloudinary Free + Atlas M0 + Razorpay Test + Brevo Free + FCM *(only OpenAI variable test usage applies when running AI translation tests).*

---

## 1. External Credentials & Accounts Needed to Complete Live Staging

| # | Provider / Service | Exact Keys / Inputs Needed | Purpose |
|---|---|---|---|
| 1 | **MongoDB Atlas (`vyonex_staging`)** | `MONGODB_URI` (scoped `readWrite` user on `vyonex_staging`) | Dedicated staging persistence & index sync |
| 2 | **Cloudinary Free** | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Real media upload, clipping, streaming & cleanup verification (`CloudinaryStorageAdapter` ready) |
| 3 | **Render Free + Cloudflare Pages** | Live Render Service HTTPS URL (`PUBLIC_BASE_URL`) & Cloudflare Pages URL (`CLIENT_ORIGINS`) | Hosting API, Socket.IO, and Super Admin Web |
| 4 | **Razorpay Sandbox (`RAZORPAY_MODE=test`)** | `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_MONTHLY` (₹149 / 14900 paise) | Real sandbox subscription checkout, webhook idempotency, 5% project & 10% sponsorship commissions, refunds |
| 5 | **OpenAI API** | `OPENAI_API_KEY` (recommend `$5` hard monthly cap) | Live language detection, 11-language translation & TTS audio dubbing |
| 6 | **Brevo Email** | `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | Password reset, email verification, billing & CRM emails *(requires thin `BrevoEmailProvider` wiring once key is shared)* |
| 7 | **Firebase Cloud Messaging (FCM)** | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (+ optional `google-services.json`) | Live push dispatch *(requires thin `FcmPushProvider` + `expo-notifications` wiring once credentials are shared)* |

## 2. Live Runtime QA Remaining After Credentials Are Applied

- Run `pnpm --filter @vyonex/backend verify:integrations` against staging env (verify `VERIFIED` for Cloudinary, Razorpay, OpenAI, Brevo, and `CONFIGURED` for FCM).
- Run `NODE_ENV=staging pnpm --filter @vyonex/backend verify:indexes` against `vyonex_staging`.
- Run Super Admin Web live browser walkthrough on Cloudflare Pages URL.
- Run User Mobile & Admin Mobile staging walkthrough on local Android AVDs (`Pixel_4` / `Pixel_7`) or physical phone against Render HTTPS API URL.
