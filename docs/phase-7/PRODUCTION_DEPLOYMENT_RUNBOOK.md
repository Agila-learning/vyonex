# VYONEX – Production Deployment & Rollback Runbook

## 1. Pre-Deployment Verification Gate
Run cleanly on the release commit before deploying:
```powershell
pnpm -r build
pnpm -r typecheck
pnpm -r lint
$env:NODE_OPTIONS = "--tls-max-v1.2"; pnpm --filter @vyonex/backend test
```
Verify:
- `NODE_ENV=production` env validates (`JWT_ACCESS_SECRET` != `JWT_REFRESH_SECRET`, HTTPS `PUBLIC_BASE_URL`, private S3 bucket, non-test MongoDB Atlas URI).
- MongoDB Atlas automated snapshot verified prior to release.
- Staging restore / integration verification (`pnpm --filter @vyonex/backend verify:integrations`) reviewed.

---

## 2. Deployment Procedure (EC2 + PM2 + Nginx)
1. Execute atomic non-destructive release script:
   ```bash
   bash deploy/scripts/deploy.sh production
   ```
   This script:
   - Extracts clean archive (`git archive HEAD`), links shared `.env`, installs locked dependencies (`--frozen-lockfile`),
   - Builds shared packages, backend TypeScript, and Admin Web Vite production dist,
   - Synchronizes database indexes non-destructively (`verify:indexes`),
   - Atomically swaps `/var/www/vyonex/current` symlink,
   - Reloads PM2 `vyonex-api` and `vyonex-worker` (`deploy/ecosystem.config.cjs`),
   - Polls `http://127.0.0.1:5000/api/v1/readyz` for `ready: true`.

---

## 3. Post-Deployment Smoke Checks
1. `curl -fsS https://api.vyonex.com/api/v1/health` -> verify `status: "ok"`.
2. `curl -fsS https://api.vyonex.com/api/v1/readyz` -> verify `ready: true`.
3. Sign into Admin Web (`https://admin.vyonex.com`) with Super Admin + TOTP MFA -> inspect `/admin/operations/health` (confirm `translation_worker` heartbeat & queue `0` failed) and run Rewards Reconciliation check (`/admin/rewards/reconcile`).
4. Monitor `pm2 logs` and CloudWatch error filters for 15 minutes post-release.

---

## 4. Rollback Procedures
- **Backend & Admin Web Instant Rollback**:
  ```bash
  bash deploy/scripts/rollback.sh production
  ```
  Restores the `/var/www/vyonex/current` symlink to the prior timestamped release directory and reloads PM2 `vyonex-api` + `vyonex-worker` cleanly without touching MongoDB data.
- **Database Safety**: Zero destructive schema drops are automated on deploy. Any schema adjustments are additive (`default` values) so the prior code version reads documents cleanly on rollback. If corrupted data requires rollback, perform MongoDB Atlas PITR restore into staging first, validate, then promote.
- **Mobile App Rollback**: Halt Play Store staged rollout (`<100%`) or ship hotfix patch build incrementing `versionCode` / `buildNumber`.
