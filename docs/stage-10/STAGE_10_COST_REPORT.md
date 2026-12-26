# VYONEX Stage 10 – Staging Cost Control Report (INR)

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10  
**Reference Exchange Rate:** ~₹86 per USD *(approximate indicator for budgeting; billed in USD/INR per provider)*

---

## 1. Estimated Monthly Staging Operating Cost (INR)

| Service / Component | Cost Category | Staging Pilot Tier (Recommended) | Estimated Monthly INR | Free Alternative / Notes |
|---|---|---|---|---|
| **Render Web Service (`vyonex-staging-api`)** | **Fixed Cost** | Starter (512 MB RAM, always-on WebSocket + webhooks, `ENABLE_IN_PROCESS_WORKERS=true`) | **~₹600 / mo** (`$7`) | Render Free sleeps after 15m idle and breaks Socket.IO & Razorpay webhooks; avoid for real mobile/webhook QA. |
| **Super Admin Web (`@vyonex/admin-web`)** | **Fixed Cost** | **Cloudflare Pages** (Free tier) | **₹0 / mo** | **Recommended over Vercel Pro (~₹1,720 / `$20`)** because Cloudflare Pages permits commercial staging/production use for free. |
| **MongoDB Atlas (`vyonex_staging`)** | **Fixed / Optional Upgrade** | Atlas **M0 Shared** (512 MB) for initial staging *(optional upgrade to Flex ~₹775/mo for heavier load)* | **₹0 / mo** (M0) *(or ~₹775 / `$9` Flex)* | M0 requires manual `mongodump` snapshots; M10 automated PITR (~₹4,900/mo) deferred until production launch. |
| **Private Object Storage (`STORAGE_PROVIDER=s3`)** | **Variable Usage** | **Cloudflare R2** (10 GB free storage, **₹0 egress**) | **₹0 / mo** *(inside 10 GB free tier)* | Supported today via `S3_ENDPOINT` in [`s3.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/s3.storage.ts). AWS S3 `ap-south-1` adds ~₹2/GB + ₹7.7/GB egress. |
| **Razorpay (`RAZORPAY_MODE=test`)** | **Variable Usage** | Test Sandbox Account | **₹0 / mo** | Test-mode UPI/Card charges incur ₹0 real fee. |
| **OpenAI API (Whisper + GPT + TTS)** | **Variable Usage** | Pay-as-you-go with hard monthly cap (`$5` / ~₹430 limit recommended) | **~₹150–₹430 / mo** *(only when translating test videos)* | Set hard monthly spend limit in OpenAI Billing before running Stage 10 AI QA. |
| **Brevo Transactional Email** | **Variable / Free Tier** | Free (`300 emails/day`) | **₹0 / mo** | Sufficient for staging & pilot QA; upgrade to Starter (~₹775/mo) only when >300/day. |
| **Firebase Cloud Messaging (FCM)** | **Variable / Free Tier** | Spark / Blaze FCM push delivery | **₹0 / mo** | Unlimited free push notifications on Android/iOS via APNs bridge. |
| **Optional Dedicated Worker (`vyonex-staging-worker`)** | **Optional Service** | Separate Render Starter Worker | **~₹600 / mo** (`$7`) | **Keep disabled initially** (`ENABLE_IN_PROCESS_WORKERS=true` on API saves ₹600/mo in staging). |
| **Optional Error Tracking (`Sentry`)** | **Optional Service** | Developer Free Tier (`5k events/mo`) | **₹0 / mo** | Optional; `SENTRY_DSN` can be left blank initially. |

---

## 2. Total Monthly Budget Summary

- **Minimum Functional Always-On Staging Pilot (`Render Starter + Cloudflare Pages + Atlas M0 + R2 Free + Razorpay Test + OpenAI Cap`):**
  - **Fixed Cost:** **~₹600 / month** (`Render Starter $7`)
  - **Variable Usage (OpenAI QA):** **~₹150–₹430 / month**
  - **Estimated Total Staging Burn:** **~₹750–₹1,030 / month**
- **With Optional Dedicated Worker + Atlas Flex:** **~₹2,100–₹2,400 / month** *(unneeded until load scaling)*.

---

## 3. Staging Shutdown & Cost-Zeroing Procedure

1. Suspend/scale down `vyonex-staging-api` service in Render Dashboard (`Settings -> Suspend Service`) when idle between test sprints (`₹0` compute accrual once deleted or paused per Render billing rules; note Render prorates starter instance hours only while active).
2. Cap OpenAI monthly soft/hard limit at `$5` (~₹430) and disable `TRANSLATION_ENABLED=false` during idle windows.
3. Retain encrypted `mongodump` archive locally or in R2 bucket cleanly before suspending services.
