# VYONEX Stage 10 – Remaining Blockers Before Staging Go-Live & Production

> **SUPERSEDED HISTORICAL REPORT:** This pre-Stage-10A snapshot (written prior to Cloudinary, Brevo REST v3, and Firebase FCM implementations) has been superseded by [`STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md`](file:///C:/VYONEX/docs/stage-10/STAGE_10_FINAL_STAGING_COMPLETION_REPORT.md). Preserved for historical traceability only.

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10

---

## 1. Infrastructure & Credential Blockers (Staging Gate)

1. **Paid Cloud Hosting Approval (`~₹600/mo` Render Starter):** Confirm whether to provision Render Starter + Cloudflare Pages + Cloudflare R2 (or alternative VPS/AWS).
2. **Staging Database (`vyonex_staging`):** Create dedicated MongoDB Atlas `vyonex_staging` database + least-privilege `readWrite` user (`MONGODB_URI`).
3. **Private Object Storage (`STORAGE_PROVIDER=s3`):** Provision Cloudflare R2 or AWS S3 staging bucket (`S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`). *(Note: Using Cloudinary instead requires implementing `CloudinaryStorageAdapter` first.)*
4. **Razorpay Test Sandbox Credentials (`RAZORPAY_MODE=test`):** `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and ₹149 (`14900` paise) `RAZORPAY_PLAN_ID_MONTHLY`.
5. **OpenAI API Credentials (`OPENAI_API_KEY`):** Required for real language detection, 11-language translation, and TTS dubbing QA.
6. **Transactional Email (`BREVO_API_KEY` + Sender) & Push (`FIREBASE_*` + `google-services.json`):** Required for password-reset/verification/billing emails and live mobile push delivery (plus thin adapter code wiring `BrevoEmailProvider` & `FcmPushProvider` / `expo-notifications`).
7. **OTP SMS & Google/Apple OAuth Keys:** Optional if testing social sign-in/mobile SMS OTP in staging (currently returns `501`).

## 2. Verification Blockers Pending Staging Availability

1. Live Chromium Super Admin Web UI QA (Chrome DevTools attachment against deployed staging URL).
2. Real Android Device / Emulator QA (`Pixel_4` / `Pixel_7` / physical phone) against live HTTPS staging API.
3. Live `mongodump` / Atlas backup + restore drill on `vyonex_staging`.
4. Play Store / App Store billing policy compliance wrapper (required before public app store commercial distribution).
