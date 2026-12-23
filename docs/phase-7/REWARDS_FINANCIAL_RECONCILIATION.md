# VYONEX – Rewards Financial Reconciliation Guide

## 1. Accounting Invariants (Phase 6C)

VYONEX maintains strict ledger immutability across `rewardWallets` and `rewardTransactions`:
1. **`availablePoints`**: Sum of settled inflows minus redemptions, expiries, and admin reversals (`COMPLETED` amounts).
2. **`pendingPoints`**: Positive awards held under `PENDING_REVIEW` (burst/velocity fraud alerts or manual rules).
3. **`lifetimeEarnedPoints`**: Cumulative qualifying points earned for Bronze–Diamond tier progression. Redeeming or expiring points MUST NOT deduct `lifetimeEarnedPoints`; only fraud/admin reversals (`REVERSED`) reduce it.
4. **No Silent Edits**: Every balance change appends a row in `rewardTransactions` with a unique `idempotencyKey`.

---

## 2. Reconciliation Engine ([rewardReconciliation.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardReconciliation.service.ts))

Recomputes every wallet's expected balances strictly from its append-only `rewardTransactions` history and flags any variance (`delta = walletValue - ledgerComputedValue`) without mutating database records:

- **API Endpoint (Super Admin)**: `GET /api/v1/admin/rewards/reconcile` (automatically records `ADMIN_REWARDS_LEDGER_RECONCILED` audit log).
- **CLI Script**:
  ```powershell
  pnpm --filter @vyonex/backend reconcile:rewards
  ```
  Exits with code `0` if `discrepanciesFound === 0`, or code `1` with discrepancy samples if ledger drift is ever detected.

---

## 3. Operational Remediation Procedure
If a discrepancy is ever reported:
1. Inspect all `rewardTransactions` for the affected `userId` via Admin Web Rewards Ledger (`GET /admin/rewards/users/:userId`).
2. Never overwrite `rewardWallets` directly in MongoDB.
3. Issue an explicit `ADMIN_ADJUSTMENT` or `REVERSED` transaction (`POST /admin/rewards/users/:userId/adjust-points`) with mandatory audit reason documenting the investigation.
4. Re-run `pnpm --filter @vyonex/backend reconcile:rewards` to confirm clean parity.
