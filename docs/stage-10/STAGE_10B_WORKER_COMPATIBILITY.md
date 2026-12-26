# VYONEX Stage 10B – Render Free Worker Execution Compatibility Matrix

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10B  
**Runtime Model:** Single-Instance Render Free Web Service (`ENABLE_IN_PROCESS_WORKERS=true`, `plan: free`, 15m idle sleep)

---

## 1. Background Job Compatibility Matrix

| Job / Loop | Trigger & Frequency | Continuous Execution Needed? | Scheduled Invocation Supported? | Distributed Locking & Idempotency | Render Free Sleep Behavior & Risk | Zero-Cost Mitigation Implemented |
|---|---|---|---|---|---|---|
| **Translation Queue Poller** (`translationQueue.service.ts`) | `3s` polling loop (`startTranslationWorkerLoop`) inside `server.ts` | Yes while queue non-empty; idle otherwise | Yes (`processNextQueuedTranslationJobs()`) | Atomic `findOneAndUpdate` claim on `QUEUED` jobs with 5m `lockUntil`; translation asset upserts keyed by `translationId` | Pauses while service sleeps after 15m idle; interrupted job resets via `recoverStaleTranslationJobs()` on boot | [`server.ts`](file:///C:/VYONEX/apps/backend/src/server.ts) runs `recoverStaleTranslationJobs()` automatically on every Render wake/startup. |
| **Reward Expiry Sweep** (`rewardWorker.ts`) | Every `60s` timer + hourly housekeeping | No (periodic idempotent sweep) | Yes | Protected by `acquireDistributedLease('reward_expiry_sweep', 10m)` + unique ledger `idempotencyKey` (`expiry:<txId>`, `rdm-exp-refund:<id>`) | Pauses during sleep; zero duplicate credits/debits on restart | Idempotent catch-up executes on wake (within `60s` timer and startup housekeeping). |
| **Media & Chunk Upload Cleanup** (`workerCoordinator.ts`) | Hourly (`housekeeping.service.ts`) | No | Yes (`POST /admin/operations/run-maintenance` or hourly timer) | `acquireDistributedLease('media_cleanup_sweep', 15m)`; targets expired chunk sessions, 14-day empty drafts, >6h `vyonex-*` temp dirs | Delayed if container sleeps all day | Triggered on Render wake by [`server.ts`](file:///C:/VYONEX/apps/backend/src/server.ts) + manual Super Admin trigger. |
| **FFmpeg Stale Clip Recovery** (`videoProcessing.service.ts`) | Hourly (`housekeeping.service.ts`) | No | Yes | Atomic `findOneAndUpdate` claiming `PROCESSING` jobs exceeding attempt/timeout window | Delayed while asleep until next wake | Runs automatically on container boot/wake inside `runScheduledHousekeeping()`. |
| **DPDP Scheduled Account Anonymization** (`privacy.service.ts`) | Hourly (`housekeeping.service.ts`) | No | Yes (`processDueAccountDeletions(50)`) | Guarded by `media_cleanup_sweep` 15m lease + filters `deletionScheduledAt <= now` and `privacyAnonymizedAt` unset | Deletion may occur slightly after exact UTC timestamp if service slept across window | Caught up automatically on next HTTP request wake or admin maintenance run; billing/reward ledgers preserved. |
| **Lead Follow-Up Reminders** (`lead.service.ts`) | Hourly (`housekeeping.service.ts`) | No | Yes (`dispatchDueFollowUpReminders()`) | `acquireDistributedLease('lead_followup_reminder_sweep', 10m)` + per-activity reminder sent flag + deterministic notification `idempotencyKey` | Pauses while service sleeps | Dispatches cleanly on wake without duplicate alerts. |

---

## 2. Safest Zero-Cost Operational Arrangement

1. Keep `ENABLE_IN_PROCESS_WORKERS=true` on the Render Free Web Service so all queue polling and hourly lease-guarded housekeeping execute without requiring a `$7/mo` Render Background Worker.
2. During multi-day QA testing, admins can invoke `POST /api/v1/admin/operations/run-maintenance` (RBAC + TOTP MFA + audit logged) to flush all sweeps deterministically on demand.
3. **Production Upgrade Rule:** Before onboarding paying public traffic, switch `ENABLE_IN_PROCESS_WORKERS=false` on the API service and enable the dedicated `vyonex-worker` process (`start:worker`) on Render Starter/Standard (`$7/mo`).
