# VYONEX – Production Migration, Env Inventory & Rollback Strategy

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Consolidated Environment Variable Inventory

| Group | Variables | Notes |
|---|---|---|
| **Core Runtime & DB** | `NODE_ENV`, `PORT`, `API_PREFIX`, `INSTANCE_ID`, `CLIENT_ORIGINS`, `MONGODB_URI`, `MONGODB_MAX_POOL_SIZE` | Never point staging/dev to production DB (`vyonex_prod` vs `vyonex_dev` vs `vyonex_test`). |
| **Auth & Security** | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `MEDIA_SIGNING_SECRET`, `MFA_ENCRYPTION_KEY`, `ADMIN_INVITE_CODE` | Min 32-char high-entropy secrets in Render Secret Groups. |
| **Storage** | `STORAGE_PROVIDER` (`local` \| `s3` \| `cloudinary`), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(or AWS `S3_*` / `CLOUDFRONT_*`)* | Never use `local` on ephemeral Render containers. |
| **Payments & AI** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `FFMPEG_PATH` | Live Razorpay mode enabled only after webhook & reconciliation verification. |
| **Push & Email** | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS` | Required to replace `NoopPushProvider` and enable auth/billing emails. |
| **Frontend Clients** | `VITE_API_BASE_URL` (Admin Web), `EXPO_PUBLIC_API_BASE_URL` (User & Admin Mobile), `EXPO_PUBLIC_STORE_CHANNEL` | HTTPS only (`https://api.vyonex...`). |

---

## 2. Deployment Order (Low-Risk Sequence)

1. Provision **MongoDB Atlas** cluster (`vyonex_prod`), create DB user, restrict network access, verify indexes (`pnpm --filter @vyonex/backend verify:indexes`).
2. Provision **Cloudinary / S3** private media storage and verify credentials.
3. Configure **Brevo** domain DNS (SPF/DKIM/DMARC) and **Firebase FCM** service account.
4. Deploy **Render API Service (`start:api`)** -> verify `/api/v1/health` and `/api/v1/ready`.
5. Deploy **Render Worker Service (`start:worker`)** -> verify `WorkerHeartbeatModel` records appear in Admin Ops Health.
6. Deploy **Admin Web (Cloudflare Pages / Vercel Pro)** pointing to Render API URL; update backend `CLIENT_ORIGINS`.
7. Configure **Razorpay Live Webhooks** (`/api/v1/webhooks/razorpay`) and run ₹1/test-mode checkout verification before promoting mobile EAS builds.

---

## 3. Backup, Migration & Rollback Strategy

- **Storage Provider Migration:** Because `VideoModel.storageProvider` and `storageKey` exist per document, moving from Cloudinary Free -> S3 + CloudFront is incremental: implement `S3StorageAdapter` reads alongside `CloudinaryStorageAdapter` reads while flipping `STORAGE_PROVIDER=s3` for all new uploads, then run a background copy script for historical assets.
- **Database Backups:** Enable continuous Atlas M10+ cloud backups + daily snapshots before every schema change; all Stage 1–8 schema changes are additive and backward-compatible.
- **Application Rollback:** Render immutable deploys allow single-click rollback of `vyonex-api` and `vyonex-worker` images, while Cloudflare Pages / Vercel provide instant static deployment alias rollback (`Admin Web`).
- **Financial & Policy Guardrail:** Membership pricing (`₹149/month`), `7-day` trial, `5%` project commission, and `10%` sponsorship commission remain immutable in database/config collections across all hosting moves.
