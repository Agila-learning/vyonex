# VYONEX Stage 10A – Cloudflare Pages Deployment Report (`@vyonex/admin-web`)

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10A  
**SPA Routing Artifact:** [`apps/admin-web/public/_redirects`](file:///C:/VYONEX/apps/admin-web/public/_redirects) (`/* /index.html 200`)

---

## 1. Readiness Verification

| Requirement | Verification Result | Details |
|---|---|---|
| **Commercial Eligibility** | **Compliant (`₹0/mo`)** | Cloudflare Pages Free permits commercial B2B web apps (unlike Vercel Hobby, which prohibits commercial usage). |
| **Monorepo Build Output** | **Verified Locally (`exit 0`)** | Vite built `1,660` modules cleanly (`dist/index.html` `0.90 kB`, CSS `50.74 kB`, JS `605.78 kB`) and copied `dist/_redirects` (`ADMIN_WEB_REDIRECTS=True`). |
| **SPA Fallback Routing** | **Verified Locally** | `apps/admin-web/public/_redirects` rewrites client routes (`/login`, `/signup`, `/users`, `/videos`, `/projects`, `/subscriptions`, `/settings`) cleanly to `/index.html`. |
| **API Base URL Configuration** | **Verified in Source** | [`apps/admin-web/src/lib/api.ts`](file:///C:/VYONEX/apps/admin-web/src/lib/api.ts) reads `import.meta.env.VITE_API_BASE_URL`; documented in [`apps/admin-web/.env.staging.example`](file:///C:/VYONEX/apps/admin-web/.env.staging.example). |
| **Zero Secret Leakage** | **Verified** | Only public `VITE_API_BASE_URL` is configured on Cloudflare Pages; zero DB, JWT, Cloudinary, Razorpay, Brevo, or Firebase secrets exist in `apps/admin-web`. |
| **Live HTTPS Deployment** | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** | Cloudflare account & staging API URL not yet connected; ready for one-time Cloudflare Pages project creation. |

---

## 2. Exact Cloudflare Pages Build Settings

- **Root directory:** `/` (repository root, so workspace packages `packages/*` resolve cleanly)
- **Build command:** `pnpm install --frozen-lockfile && pnpm --filter @vyonex/admin-web... build`
- **Build output directory:** `apps/admin-web/dist`
- **Environment Variable (`Preview` & `Production` for staging branch):** `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
- **Backend CORS Match:** Add the deployed `https://<project>.pages.dev` URL to `CLIENT_ORIGINS` on Render (no trailing slash, no wildcard `*`).
