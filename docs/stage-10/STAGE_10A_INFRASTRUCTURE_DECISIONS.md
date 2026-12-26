# VYONEX Stage 10A – Approved Zero-Cost Staging Infrastructure Decisions

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10A  
**Preserved Core Policies:** ₹149/month (`14900` paise INR) membership, 7-day eligible trial, strict `402` gating, `5%` (`500` bps) project commission, `10%` sponsorship commission, separate points ledger.

---

## 1. Approved Architecture Summary

| Layer | Approved Staging Platform | Configuration Artifact | Fixed Monthly Cost | Notes |
|---|---|---|---|---|
| **Backend API + Socket.IO** | **Render Free Tier** (`plan: free`) | [`deploy/render.staging.yaml`](file:///C:/VYONEX/deploy/render.staging.yaml) | `₹0 / mo` | Uses `ENABLE_IN_PROCESS_WORKERS=true` and filtered monorepo build (`pnpm --filter @vyonex/backend... build`); sleeps after 15m inactivity. |
| **Super Admin Web** | **Cloudflare Pages Free Tier** | [`apps/admin-web/public/_redirects`](file:///C:/VYONEX/apps/admin-web/public/_redirects) | `₹0 / mo` | Commercial-safe static CDN hosting with `/* /index.html 200` SPA fallback and `VITE_API_BASE_URL`. |
| **Media & Video Storage** | **Cloudinary Free Tier** | [`cloudinary.storage.ts`](file:///C:/VYONEX/apps/backend/src/common/storage/cloudinary.storage.ts) | `₹0 / mo` *(25 credits)* | `STORAGE_PROVIDER=cloudinary`; `MAX_VIDEO_SIZE_MB=95`; S3/R2 adapter preserved intact. |
| **Database** | **MongoDB Atlas (`vyonex_staging`)** | [`apps/backend/.env.staging.example`](file:///C:/VYONEX/apps/backend/.env.staging.example) | `₹0 / mo` (M0) | Strict isolation from `vyonex_dev`, `vyonex_test`, and `vyonex_prod`. |
| **Payments** | **Razorpay Test Mode (`RAZORPAY_MODE=test`)** | [`env.ts`](file:///C:/VYONEX/apps/backend/src/config/env.ts) | `₹0 / mo` | Strict boot failure if `RAZORPAY_MODE=live` in staging. |
| **AI Translation & Dubbing** | **OpenAI API + `ffmpeg-static`** | [`translationQueue.service.ts`](file:///C:/VYONEX/apps/backend/src/modules/videoTranslations/translationQueue.service.ts) | Variable usage | Set hard spend cap in OpenAI billing before running live tests. |
| **Email & Push** | **Brevo Free (`300/day`) + FCM Free** | [`verifyExternalIntegrations.ts`](file:///C:/VYONEX/apps/backend/src/scripts/verifyExternalIntegrations.ts) | `₹0 / mo` | Env fields configured & probed; server/mobile provider wiring pending live credentials. |

---

## 2. Post-Edit Verification Summary (Zero Live External Deployment Performed Yet)

- `pnpm -r build`: `exit 0` (`9/9` packages, Vite `1,660` modules, `dist/_redirects` confirmed present)
- `pnpm --filter @vyonex/backend... build`: `exit 0` (`5/10` backend dependency graph packages)
- `pnpm -r typecheck` & `pnpm -r lint`: `exit 0` (`9/9` packages)
- `tests/cloudinary-adapter.unit.test.ts` (mocked HTTP): **`5/5` passed** (`195ms`)
- Frontend & Validation Vitest: **`7/7` passed** (`@vyonex/validation` `2/2`, `@vyonex/admin-web` `3/3`, `@vyonex/user-mobile` `2/2`)
- Targeted Atlas integration suite (`vyonex_test`): **`4/4` files passed, `13/13` tests passed** (`341.09s`) across `phase6b-translations`, `stage1-security`, `phase7-hardening`, `stage8-closure`
- External live credentials check (`verify:integrations`): Razorpay, OpenAI, Cloudinary, Brevo, and FCM remain unconfigured locally (`BLOCKED_PENDING_CREDENTIALS` / `LOCAL_STORAGE_ACTIVE`), matching expected pre-deployment gate.
