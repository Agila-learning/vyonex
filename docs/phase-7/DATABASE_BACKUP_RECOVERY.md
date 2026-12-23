# VYONEX – MongoDB Atlas Database, Backup & Recovery Guide

## 1. Environment & Access Isolation

| Environment | Database Name | Atlas Access Policy | `autoIndex` |
| --- | --- | --- | --- |
| **Development** | `vyonex_dev` | Scoped dev credentials | `true` |
| **Automated Tests** | `vyonex_test` | Isolated DB enforced by `setupAtlasTestEnvironment()` | `true` |
| **Staging** | `vyonex_staging` | Separate Atlas cluster/project & least-privilege `readWrite` role (`vyonex_staging` only) | `false` (run `verify:indexes` during deploy) |
| **Production** | `vyonex_prod` | Dedicated Atlas M10+ tier, IP allowlist (EC2/NAT only), separate `readWrite` user (never Atlas Admin key on app server) | `false` (run `verify:indexes` during deploy) |

---

## 2. Connection Pooling, Timeouts & Index Hygiene
Configured in [apps/backend/src/config/database.ts](file:///c:/VYONEX/apps/backend/src/config/database.ts):
- `maxPoolSize`: Configurable (`MONGODB_MAX_POOL_SIZE`, default `25` staging/prod, `10` dev)
- `minPoolSize`: Configurable (`MONGODB_MIN_POOL_SIZE`, default `2`)
- `socketTimeoutMS`: `45000` (`MONGODB_SOCKET_TIMEOUT_MS`)
- `serverSelectionTimeoutMS`: `20000` (`MONGODB_SERVER_SELECTION_TIMEOUT_MS`)
- `TLS`: Enforces `TLSv1.2` max pin automatically for `mongodb+srv://` connections on newer OpenSSL runtimes.
- **Index Synchronization Script**: `pnpm --filter @vyonex/backend verify:indexes` (`apps/backend/src/scripts/verifyIndexes.ts`) loads all Phase 1–6C schemas, invokes `.syncIndexes()`, and outputs exact collection/index counts cleanly.

---

## 3. Backup, Point-in-Time Recovery, RPO & RTO Strategy
> **Note:** Atlas M10+ Continuous Cloud Backups must be enabled on the target production Atlas cluster before launch. Free/Shared M0 development clusters support manual `mongodump` snapshots only.

- **Target RPO (Recovery Point Objective)**: `<= 5 minutes` (via Atlas Continuous Cloud Backup + Oplog Point-in-Time Restore on M10+).
- **Target RTO (Recovery Time Objective)**: `<= 30 minutes` (automated Atlas PITR restore to staging/new cluster + DNS/env switch).
- **Retention Schedule**: Hourly snapshots (24h), Daily snapshots (7 days), Weekly snapshots (4 weeks), Monthly snapshots (12 months).

---

## 4. Non-Destructive Backup & Staging Restore Verification Procedure
1. **Manual Snapshot Backup (`mongodump`)**:
   ```bash
   mongodump --uri="$MONGODB_URI" --archive=vyonex-backup-$(date -u +%Y%m%d%H%M).gz --gzip
   ```
2. **Staging Restore Drill** (Required before production go-live — currently **NOT TESTED** against an M10 cluster):
   - Trigger Atlas Point-in-Time Restore into `vyonex_staging` cluster (NEVER restore directly over `vyonex_prod`).
   - Run `pnpm --filter @vyonex/backend verify:indexes` and `pnpm --filter @vyonex/backend reconcile:rewards`.
   - Confirm API `/api/v1/readyz` and sample read queries succeed before signing off DR drill.
