# VYONEX Stage 10B – Controlled Free-Tier Staging Deployment Checklist & Readiness Verdict

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10B  
**Architecture:** Render Free + Cloudflare Pages Free + MongoDB Atlas (`vyonex_staging`) + Cloudinary Free + Razorpay Test Mode + OpenAI (Capped) + Brevo + FCM

---

## 1. Staging Readiness Status

**Internal Code, Worker Safety, Index Coverage & Config Readiness:** **READY FOR CONTROLLED DEPLOYMENT**  
**External Deployment Execution:** **AWAITING USER APPROVAL & CREDENTIALS**

### Verified Post-Edit Checks
- `pnpm -r build`: `exit 0` (`9/9` packages, Admin Web Vite `1,660` modules, `dist/_redirects` verified)
- `pnpm --filter @vyonex/backend... build`: `exit 0` (filtered Render Free build verified)
- `pnpm -r typecheck` & `pnpm -r lint`: `exit 0` (`9/9` packages)
- `tests/cloudinary-adapter.unit.test.ts`: **`5/5` passed** (`194ms`, includes `ADMIN_MFA_REQUIRED` & `STORAGE_PROVIDER=local` staging rejections)
- Frontend & Validation Vitest: **`7/7` passed** (`@vyonex/validation` `2/2`, `@vyonex/admin-web` `3/3`, `@vyonex/user-mobile` `2/2`)
- Atlas Integration Suites (`vyonex_test`): **`4/4` files passed, `16/16` tests passed** (`stage10b-readiness`, `auth-rbac`, `stage7-hardening`, `phase7-hardening`, `371.29s`)

---

## 2. Secret Configuration Checklist (Do Not Commit or Print Values)

| Target | Required Environment Variables |
|---|---|
| **Render (`vyonex-staging-api`)** | `NODE_ENV=staging`, `PORT=5000`, `API_PREFIX=/api/v1`, `MONGODB_URI` (`vyonex_staging`), distinct `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (>= 32 chars), `ADMIN_MFA_REQUIRED=true`, `ADMIN_INVITE_CODE`, `SEED_ADMIN_EMAIL` + strong `>=12`-char `SEED_ADMIN_PASSWORD` *(remove after 1st seed)*, `CLIENT_ORIGINS=https://<pages>.pages.dev`, `PUBLIC_BASE_URL=https://<render>.onrender.com`, `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER_PREFIX=vyonex-staging`, `MAX_VIDEO_SIZE_MB=95`, `ENABLE_IN_PROCESS_WORKERS=true`, `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_MONTHLY`, `OPENAI_API_KEY`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` |
| **Cloudflare Pages (`@vyonex/admin-web`)** | `VITE_API_BASE_URL=https://<render>.onrender.com/api/v1` only |
| **Expo Staging (`user-mobile` / `admin-mobile`)** | `EXPO_PUBLIC_API_BASE_URL=https://<render>.onrender.com/api/v1`, `EXPO_PUBLIC_SOCKET_URL=https://<render>.onrender.com`, `EXPO_PUBLIC_RAZORPAY_KEY_ID` (public test key ID only) |

---

## 3. Exact Controlled Deployment & Verification Sequence

1. **Provision `vyonex_staging` in MongoDB Atlas:** Create `vyonex_staging` DB and `readWrite@vyonex_staging` user; allow Render outbound connections.
2. **Deploy Backend on Render Free (`deploy/render.staging.yaml`):**
   - Connect repo (`branch: master`, `plan: free`), fill Render secret group, deploy with `healthCheckPath: /api/v1/health`.
3. **Deploy Admin Web on Cloudflare Pages:**
   - Root `/`, build `pnpm install --frozen-lockfile && pnpm --filter @vyonex/admin-web... build`, output `apps/admin-web/dist`, set `VITE_API_BASE_URL`, verify `https://<pages>.pages.dev` works on deep links (`/login`, `/users`, `/settings`), then confirm exact origin in Render `CLIENT_ORIGINS`.
4. **Run Post-Deploy Verification Commands (from staging shell/Render Shell):**
   ```bash
   NODE_ENV=staging pnpm --filter @vyonex/backend verify:indexes
   NODE_ENV=staging pnpm --filter @vyonex/backend verify:integrations
   NODE_ENV=staging pnpm --filter @vyonex/backend seed
   ```
   - Verify `/api/v1/health` and `/api/v1/readyz` return HTTP `200`.
   - Sign in on Cloudflare Pages Admin Web, complete mandatory **TOTP MFA Setup & Enable** (`403 MFA_ENROLLMENT_REQUIRED` lifts cleanly once enabled), then remove `SEED_ADMIN_PASSWORD` from Render env.
5. **Rollback Procedure:**
   - **Backend:** Render Dashboard -> `vyonex-staging-api` -> Events -> click **Rollback to this deploy** on last healthy image.
   - **Admin Web:** Cloudflare Pages -> Deployments -> **Rollback** to previous deployment.
   - **VPS Alternative:** `bash deploy/scripts/rollback.sh staging`.
