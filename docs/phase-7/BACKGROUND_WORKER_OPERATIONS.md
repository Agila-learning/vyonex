# VYONEX – Background Worker Operations Guide

## 1. Standalone vs In-Process Architecture

VYONEX cleanly separates background processing from HTTP/WebSocket traffic in staging and production:
- **API Process (`pnpm --filter @vyonex/backend start:api` / PM2 `vyonex-api`)**: Sets `ENABLE_IN_PROCESS_WORKERS=false`. Serves REST APIs, webhooks, media streaming, and Socket.IO without running cron loops inside HTTP workers.
- **Worker Process (`pnpm --filter @vyonex/backend start:worker` / PM2 `vyonex-worker`)**: Runs [apps/backend/src/worker.ts](file:///c:/VYONEX/apps/backend/src/worker.ts), coordinating:
  1. **AI Translation & Dubbing Queue** (`translationQueue.service.ts`): Concurrency-bounded (`TRANSLATION_WORKER_CONCURRENCY`, default `2`), exponential retry backoff, dead-letter tracking (`FAILED`), stale lock recovery on startup (`recoverStaleTranslationJobs()`).
  2. **Rewards & Reservation Expiry Worker** (`rewardWorker.ts`): Runs `runRewardExpirySweep()` hourly under distributed lease `'reward_expiry_sweep'` (`acquireDistributedLease`) so multiple instances never double-debit points or double-refund cancelled stock.
  3. **Media & Temp Workspace Cleanup** (`workerCoordinator.ts`): Runs `runMediaCleanupSweep()` hourly under distributed lease `'media_cleanup_sweep'`, archiving empty `DRAFT` videos older than 14 days and removing stale `vyonex-tr-*` temp directories older than 6 hours.
  4. **Heartbeat Telemetry**: Records live status, `processedCount`, `failedCount`, `instanceId`, and `lastHeartbeatAt` to `workerHeartbeats` collection every `WORKER_HEARTBEAT_INTERVAL_MS` (`30000ms`), visible to Super Admin via `GET /api/v1/admin/operations/health`.

---

## 2. Restart Recovery, Idempotency & Distributed Locking

| Job Type | Atomic Claim / Idempotency Mechanism | Restart Recovery |
| --- | --- | --- |
| AI Translation Job | Partial unique active index `(videoId, dedupSignature)` + atomic `findOneAndUpdate` setting `lockUntil` | `recoverStaleTranslationJobs()` requeues active locks expired on crash |
| Point Expiry Batch | Atomic conditional `findOneAndUpdate({ status: 'COMPLETED' })` + unique `idempotencyKey: expiry:<txId>` | Skipped already-`EXPIRED` batches safely |
| Reservation Expiry | Atomic `findOneAndUpdate({ status: 'RESERVED' })` + `idempotencyKey: rdm-exp:<id>` | Never double-refunds or over-restores catalog quantity |
| Scheduled Housekeeping | MongoDB `workerLeases` TTL lock keyed by `leaseKey` + `ownerInstanceId` | Lease expires automatically after 10–15 min if holder dies |
| Razorpay Webhooks | Synchronous controller/webhook handler with unique `subscriptionWebhookEvents.eventId` (`X-Razorpay-Event-Id`) | Provider retries receive safe `200` no-op deduplication |

---

## 3. Graceful Shutdown & Operations Commands

On `SIGINT` / `SIGTERM`, `worker.ts` clears intervals, stops polling new translation jobs, updates `WorkerHeartbeatModel` status to `STOPPED`, disconnects MongoDB, and exits `0`.

```powershell
# Start API-only process
pnpm --filter @vyonex/backend start:api

# Start dedicated background worker process
pnpm --filter @vyonex/backend start:worker
```
