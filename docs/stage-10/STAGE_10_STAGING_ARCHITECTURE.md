# VYONEX Stage 10 – Low-Cost Staging Architecture

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10 (Controlled Staging Deployment Preparation — Non-Production)  
**Basis:** [`LOW_COST_DEPLOYMENT_ARCHITECTURE.md`](file:///C:/VYONEX/docs/infrastructure/LOW_COST_DEPLOYMENT_ARCHITECTURE.md) & actual codebase inspection (`apps/backend/src/config/env.ts`, `storage.factory.ts`, `deploy/*`)

---

## 1. Staging Topology (Separate from Development & Production)

| Component | Recommended Low-Cost Staging Choice | Existing Codebase Support | Cost Tier |
|---|---|---|---|
| **Backend API + Socket.IO + FFmpeg** | **Render Starter Web Service** (`vyonex-staging-api`, Singapore region, Node >=20, `ffmpeg-static`) — or single small VPS with `deploy/ecosystem.config.cjs` + `deploy/nginx/vyonex-api.conf` | Ready (`start:api`, `/api/v1/health`, `/api/v1/readyz`, `trust proxy`, `NODE_ENV=staging`, [`render.staging.yaml`](file:///C:/VYONEX/deploy/render.staging.yaml)) | ~₹600/mo (`$7`) fixed |
| **Background Workers** | `ENABLE_IN_PROCESS_WORKERS=true` on `vyonex-staging-api` for initial staging; optional dedicated `vyonex-staging-worker` (`start:worker`) | Ready (`start:worker`, distributed DB leases, heartbeats, FFmpeg & DPDP deletion sweep) | ₹0 shared (or ~₹600/mo separate) |
| **Super Admin Web** | **Cloudflare Pages** (Free tier, commercial-permitted, SPA `_redirects`) OR **Vercel Pro** (Note: Vercel Hobby prohibits commercial apps) | Ready (`pnpm --filter @vyonex/admin-web build`, `1,660` Vite modules, `VITE_API_BASE_URL`) | ₹0/mo (Cloudflare Pages) |
| **User Mobile & Admin Mobile** | Expo EAS **`preview`** profile (APK / internal distribution pointing to HTTPS staging backend) | Ready (`eas.json`, `EXPO_PUBLIC_API_BASE_URL`, `withCleartextTraffic` fallback) | ₹0/mo (Expo Free EAS tier limits) |
| **Database (Staging Isolated)** | Separate **MongoDB Atlas M0 / Flex** database (`vyonex_staging`) in Mumbai/Singapore — NEVER `vyonex_prod` and NEVER `vyonex_test` | Ready (`database.ts` TLSv1.2 pin, `env.ts` blocks `vyonex_test` in `staging`) | ₹0/mo (M0) or ~₹775/mo (Flex) |
| **Media & Video Storage** | **Cloudflare R2** (via existing `STORAGE_PROVIDER=s3` + `S3_ENDPOINT`) or **AWS S3 (`ap-south-1`)** private bucket (Note: `CloudinaryStorageAdapter` is not yet coded in `storage.factory.ts`) | **Ready today** via [`s3.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/s3.storage.ts) (`S3_ENDPOINT` + `forcePathStyle`) | ₹0/mo (R2 10 GB free, ₹0 egress) |
| **Payments (Sandbox Only)** | **Razorpay Test Mode (`RAZORPAY_MODE=test`)** (`env.ts` rejects `live` in `staging`) | Ready (`razorpay.ts`, `webhook.routes.ts`, ₹149/mo plan, 5% project / 10% sponsorship commissions) | ₹0/mo (blocked pending test keys) |
| **AI Multilingual (11 Languages)** | **OpenAI API** (`OPENAI_API_KEY`) + bundled `ffmpeg-static` | Ready (`translationQueue.service.ts`) | Variable usage (~₹150–₹500 in test QA) |
| **Email & Push Notifications** | **Brevo Free (`300/day`)** + **Firebase Cloud Messaging (`FCM`)** | **Adapter wiring pending** (`NoopPushProvider` & Auth OTP/OAuth currently return `501`/noop) | ₹0/mo free tiers (blocked pending keys) |

---

## 2. Deployment & Architecture Constraints

1. **Strict Environment Isolation:** `apps/backend/src/config/env.ts` rejects `RAZORPAY_MODE=live` and `vyonex_test` whenever `NODE_ENV=staging`. Production `vyonex_prod` must never be referenced from staging configs.
2. **Storage Reality Check:** `storage.factory.ts` only dispatches `'local'` or `'s3'`. Because Render disks are ephemeral, staging must use `STORAGE_PROVIDER=s3` (Cloudflare R2 or AWS S3 private bucket) immediately, OR implement `CloudinaryStorageAdapter` before using Cloudinary.
3. **Approval Gate:** No paid Render Starter / Atlas Flex / cloud resources were provisioned yet pending user confirmation and credential delivery.
