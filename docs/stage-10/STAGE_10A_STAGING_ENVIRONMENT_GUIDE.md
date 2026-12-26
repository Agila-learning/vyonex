# VYONEX Stage 10A – Staging Environment Setup Guide

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10A

---

## 1. MongoDB Atlas Staging Database Isolation (`vyonex_staging`)

Create a **dedicated staging database** inside your existing Atlas cluster/account — never reuse `vyonex_dev`, `vyonex_test`, or `vyonex_prod`:
1. In **Database Access**, create a dedicated user (e.g., `vyonex_staging_app`) with role **`readWrite` restricted to database `vyonex_staging` only** (not `atlasAdmin`, not access to `vyonex_dev`/`vyonex_prod`).
2. Construct `MONGODB_URI` pointing explicitly to `/vyonex_staging` (`mongodb+srv://vyonex_staging_app:<password>@<cluster>.mongodb.net/vyonex_staging?retryWrites=true&w=majority`).
3. Ensure Atlas **Network Access** permits Render egress IPs (during initial Render Free staging where outbound IPs are dynamic, restrict access tightly with the DB-scoped user + rotate credentials before scaling; switch to static NAT/VPC allowlist on paid tiers).
4. Once `MONGODB_URI` is set in staging, synchronize schemas non-destructively:
   `NODE_ENV=staging pnpm --filter @vyonex/backend verify:indexes`

---

## 2. Four Application Staging Templates

| Application | Template Path | Required Public/Server Keys |
|---|---|---|
| **Backend API** | [`apps/backend/.env.staging.example`](file:///C:/VYONEX/apps/backend/.env.staging.example) | `NODE_ENV=staging`, `MONGODB_URI` (`vyonex_staging`), distinct `>=32`-char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`, `ADMIN_MFA_REQUIRED=true`, `ADMIN_INVITE_CODE`, `SEED_ADMIN_*`, `CLIENT_ORIGINS`, `PUBLIC_BASE_URL`, `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_*`, `RAZORPAY_MODE=test` + `RAZORPAY_*`, `OPENAI_API_KEY`, `BREVO_*`, `FIREBASE_*` |
| **Super Admin Web** | [`apps/admin-web/.env.staging.example`](file:///C:/VYONEX/apps/admin-web/.env.staging.example) | `VITE_API_BASE_URL=https://<render-api>/api/v1` only |
| **User Mobile** | [`apps/user-mobile/.env.staging.example`](file:///C:/VYONEX/apps/user-mobile/.env.staging.example) | `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SOCKET_URL`, `EXPO_PUBLIC_RAZORPAY_KEY_ID` (`rzp_test_...` public key ID only) |
| **Super Admin Mobile** | [`apps/admin-mobile/.env.staging.example`](file:///C:/VYONEX/apps/admin-mobile/.env.staging.example) | `EXPO_PUBLIC_API_BASE_URL` only |

[`apps/backend/src/config/env.ts`](file:///C:/VYONEX/apps/backend/src/config/env.ts) enforces at boot that `NODE_ENV=staging` cannot use `RAZORPAY_MODE=live`, `vyonex_test`, `*` CORS origins, duplicate JWT secrets, placeholder strings, or missing Cloudinary credentials.
