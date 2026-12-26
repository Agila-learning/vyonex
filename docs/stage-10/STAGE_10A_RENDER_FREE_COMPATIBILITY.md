# VYONEX Stage 10A – Render Free Compatibility Report

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10A  
**Blueprint:** [`deploy/render.staging.yaml`](file:///C:/VYONEX/deploy/render.staging.yaml)

---

## 1. Render Free Configuration Audit

| Setting | Configured Value | Compatibility Notes |
|---|---|---|
| **Plan Tier** | `plan: free` | `0 INR` fixed cost; **15-minute idle spin-down** and `512 MB` RAM limit apply. |
| **Root & Build Command** | `corepack enable && corepack prepare pnpm@9.15.4 --activate && pnpm install --frozen-lockfile && pnpm --filter @vyonex/backend... build` | Builds `@vyonex/shared-types`, `shared-utils`, `api-client`, `validation`, and `@vyonex/backend` without building `@vyonex/admin-web` (which builds on Cloudflare Pages), saving RAM on Render Free. Verified locally (`exit 0`). |
| **Start Command** | `pnpm --filter @vyonex/backend start:api` (`node dist/server.js`) | Runs Express API + Socket.IO + `ENABLE_IN_PROCESS_WORKERS=true`. |
| **Health Probe** | `healthCheckPath: /api/v1/health` | Returns DB status, uptime, and ok/degraded state (`apps/backend/src/app.ts`). |
| **Ephemeral Disk Mitigation** | `STORAGE_PROVIDER=cloudinary`, `MAX_VIDEO_SIZE_MB=95` | Prevents data loss across Render sleeps/redeploys and fits Cloudinary Free 100 MB video upload limit. |
| **MongoDB Atlas & CORS** | `TLSv1.2` pinned in [`database.ts`](file:///C:/VYONEX/apps/backend/src/config/database.ts); explicit `CLIENT_ORIGINS` (`*` forbidden in `staging`) | Tested cleanly with Atlas TLS. |
| **Graceful Shutdown** | `SIGINT` / `SIGTERM` handlers (`server.ts`) | Stops translation & reward worker loops, closes Socket.IO & HTTP server, and disconnects MongoDB cleanly (10s forced guard). |

---

## 2. Functionality Requiring Paid Workers (Important Free-Tier Limitations)

Render's free tier provides **no free standalone always-on Background Worker**. Setting `ENABLE_IN_PROCESS_WORKERS=true` in `server.ts` runs:
- Translation queue polling (`startTranslationWorkerLoop`),
- Reward points worker loop (`startRewardWorkerLoop`).

**Limitations on Render Free:**
1. **15-Minute Sleep / Cold Starts (~30–50s):** Drops idle Socket.IO connections, delays Razorpay webhooks on cold wake, and pauses in-process translation/reward workers while no HTTP traffic arrives.
2. **Scheduled Housekeeping Sweeps (`apps/backend/src/worker.ts`):** `worker.ts`'s `runScheduledHousekeeping()` loops (`reward_expiry_sweep`, `media_cleanup_sweep` + stale FFmpeg clip recovery, `processDueAccountDeletions` DPDP anonymization, and `lead_followup_reminder_sweep`) run only when `start:worker` executes.
   - **Zero-Cost Alternative Without Data Corruption:** No financial or deletion ledger data is lost — `SubscriptionTrial`, `ProjectCommissionLedger`, and `AccountDeletionRequest` states stay consistent in MongoDB. Until upgrading to a paid Render Worker (`$7/mo`), trigger scheduled maintenance cleanly during testing or wake intervals, or migrate cron sweeps to a free external scheduled trigger / dedicated worker on upgrade.
3. **Large Video Memory Ceiling (`512 MB` RAM):** Server-side `ffmpeg-static` trimming (`clipVideoSegment`) and translation audio extraction should be tested with short clips (`< 25–50 MB` in staging) under `MAX_VIDEO_SIZE_MB=95`.
