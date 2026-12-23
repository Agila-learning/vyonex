# VYONEX – Stage 1 Test Baseline

**Date:** 2026-12-23  
**Project Root:** `C:\VYONEX`

---

## 1. Git Baseline State
- `git status -sb`: `## No commits yet on master` (all workspace source files currently untracked on `master`; zero remotes configured prior to Stage 1 push).
- `.gitignore` verified via `git status --ignored -s`:
  - `!! apps/backend/.env` (properly ignored — contains MongoDB Atlas dev URI and dev seed admin credentials; never committed)
  - `!! apps/backend/uploads/` (properly ignored)
  - `node_modules/`, `dist/`, `build/`, `.expo/`, `.turbo/`, `coverage/` properly ignored.

---

## 2. Database & Environment Isolation Verification
- Inspected [apps/backend/tests/test-db.ts](file:///c:/VYONEX/apps/backend/tests/test-db.ts):
  - `buildAtlasTestUri()` rewrites `url.pathname = '/vyonex_test'`.
  - Sets `NODE_ENV = 'test'`, `STORAGE_PROVIDER = 'local'`, `LOCAL_STORAGE_DIR = path.resolve(process.cwd(), '.test-uploads')`.
  - Confirmed integration tests NEVER target `vyonex_dev` or production DBs.

---

## 3. Baseline Verification Command Results (Pre-Edit)

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Monorepo Build | `pnpm -r build` | **PASS** (exit `0`) | 9/9 workspace packages compiled (`admin-web` Vite 1,644 modules) |
| Typecheck | `pnpm -r typecheck` | **PASS** (exit `0`) | 0 TypeScript errors across all 9 packages/apps |
| ESLint | `pnpm -r lint` | **PASS** (exit `0`) | 0 errors, 0 warnings across all 9 packages/apps |
| Backend Integration Suite | `$env:NODE_OPTIONS = "--tls-max-v1.2"; pnpm --filter @vyonex/backend test` | **PASS** (exit `0`) | **9 / 9 test files passed, 36 / 36 tests passed** (`861.98s` on Atlas `vyonex_test`) |

### Per-Suite Baseline Breakdown (`vyonex_test`)
- `tests/auth-rbac.integration.test.ts`: `5 passed`
- `tests/phase2-social.integration.test.ts`: `3 passed`
- `tests/phase3-projects.integration.test.ts`: `3 passed`
- `tests/phase4-messaging.integration.test.ts`: `4 passed`
- `tests/phase5-sponsorships.integration.test.ts`: `3 passed`
- `tests/phase6a-subscriptions.integration.test.ts`: `4 passed`
- `tests/phase6b-translations.integration.test.ts`: `3 passed`
- `tests/phase6c-rewards.integration.test.ts`: `6 passed`
- `tests/phase7-hardening.integration.test.ts`: `5 passed`
