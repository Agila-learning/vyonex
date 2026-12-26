# VYONEX Stage 10B – MongoDB Atlas Staging Database Provisioning Report

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10B

---

## 1. Strict Environment & Database Isolation Rules

| Environment | Database Name | Application Role | Guardrails Verified |
|---|---|---|---|
| **Development** | `vyonex_dev` | Local developer workspace | Never touched by staging scripts or destructive suites |
| **Automated CI / Tests** | `vyonex_test` | Integration suites (`setupAtlasTestEnvironment`) | [`env.ts`](file:///C:/VYONEX/apps/backend/src/config/env.ts) & [`verifyIndexes.ts`](file:///C:/VYONEX/apps/backend/src/scripts/verifyIndexes.ts) explicitly **abort** if `vyonex_test` appears in `NODE_ENV=staging` or `production` |
| **Staging** | **`vyonex_staging`** | Controlled pre-production staging (`Render Free`) | Dedicated Atlas DB user with `readWrite@vyonex_staging` only; `autoIndex: false` |
| **Production** | `vyonex_prod` | Future commercial cluster | Strictly isolated; never referenced in staging artifacts |

---

## 2. Provisioning & Readiness Audit

1. **TLS Connectivity:** [`database.ts`](file:///C:/VYONEX/apps/backend/src/config/database.ts) pins `TLSv1.2` for `mongodb+srv://` connections (compatible with Node 20–24 OpenSSL on Render Free & Atlas M0/Flex).
2. **Pool Tuning for Free Tier:** [`apps/backend/.env.staging.example`](file:///C:/VYONEX/apps/backend/.env.staging.example) configures `MONGODB_MAX_POOL_SIZE=15` and `MONGODB_MIN_POOL_SIZE=2` to conserve Atlas M0 connection headroom (`500` total shared limit).
3. **Complete Index Synchronization (`verify:indexes`):** Updated [`verifyIndexes.ts`](file:///C:/VYONEX/apps/backend/src/scripts/verifyIndexes.ts) to load all 60+ Phase 1–7 models (including webhooks, CRM leads, notifications, chunk uploads, refresh tokens, audit logs, and worker leases) so `syncIndexes()` creates every unique and TTL index cleanly when `autoIndex: false`.
4. **Seed Idempotency:** [`seed.ts`](file:///C:/VYONEX/apps/backend/src/scripts/seed.ts) uses non-destructive `updateOne`/`$addToSet` role-permission synchronization and strictly enforces one-time Super Admin creation.
5. **Provisioning Status:** **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** — awaiting creation of the `vyonex_staging` database user & URI inside your Atlas console.
