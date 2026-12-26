# VYONEX – Render & Vercel Hosting Compatibility Assessment

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Render Compatibility for `@vyonex/backend` (Express + Socket.IO + Workers)

1. **Monorepo Build & Runtime:**
   - Root `package.json` uses `pnpm@9.15.4`, Node `>=20.0.0`, and Turborepo.
   - Render Build Command: `corepack enable && pnpm install --frozen-lockfile && pnpm -r build`.
   - Web Service Start Command: `pnpm --filter @vyonex/backend start:api` (`node dist/server.js`).
   - Background Worker Start Command: `pnpm --filter @vyonex/backend start:worker` (`node dist/worker.js`).
2. **Health Check & Connectivity:**
   - Health Endpoint: `GET /api/v1/health` and readiness endpoint `GET /api/v1/ready` ([app.ts](file:///C:/VYONEX/apps/backend/src/app.ts)).
   - MongoDB Atlas: Compatible out-of-the-box (`TLSv1.2` pinning already in [database.ts](file:///C:/VYONEX/apps/backend/src/config/database.ts)). Allow Render egress IPs in Atlas Network Access.
   - CORS & HTTPS: Render terminates TLS cleanly (supports HTTPS & custom domains); `app.set('trust proxy', 1)` is already configured in [app.ts](file:///C:/VYONEX/apps/backend/src/app.ts#L53) for rate limiters and `CLIENT_ORIGINS` enforcement.
3. **Socket.IO Compatibility:**
   - [socket.ts](file:///C:/VYONEX/apps/backend/src/modules/messaging/socket.ts) configures `transports: ['websocket', 'polling']`. Render supports WebSocket upgrades on HTTP/1.1 services, **provided sticky sessions or single-instance routing are used** (multi-instance scaling requires adding `@socket.io/redis-adapter` + Render Key Value/Redis).
4. **Render Free Tier Limitations (Critical):**
   - **15-Minute Sleep / Cold Starts:** Spins down idle services, breaking persistent Socket.IO connections, delaying incoming Razorpay webhooks (`> 5s` cold start risk), and halting `ENABLE_IN_PROCESS_WORKERS` cron/queue loops.
   - **Ephemeral Filesystem:** Restarts wipe local storage (`LOCAL_STORAGE_DIR=uploads`). **Cloudinary or S3 is mandatory on Render** — never store persistent uploads on Render local disk.
   - **Recommendation:** Use **Render Starter ($7/mo)** minimum for always-on API + Socket.IO, plus a separate **Render Background Worker ($7/mo)** when `ENABLE_IN_PROCESS_WORKERS=false`. (Note: `ffmpeg-static` runs inside the backend/worker container without system `apt` install, subject to container RAM — 512 MB Starter instances require short videos / `-preset ultrafast`.)

---

## 2. Vercel Commercial Eligibility for `@vyonex/admin-web`

- **Build Output:** Vite compiles `apps/admin-web` to static assets (`dist/index.html`, CSS, JS chunks). Needs `vercel.json` rewrite `{ "source": "/(.*)", "destination": "/index.html" }` for React Router routes (`/login`, `/users`, `/subscriptions`, etc.).
- **Commercial Eligibility Finding:** **Vercel Hobby (free) strictly prohibits commercial applications and revenue-generating businesses.** Because VYONEX operates paid memberships (`₹149/month`), commissions (`5%` / `10%`), and commercial B2B services, **Vercel Hobby is NOT legally compliant for production/commercial use.**
- **Compliant Options:**
  1. **Vercel Pro ($20/user/month)** — commercial-compliant with custom domains, previews, and edge CDN.
  2. **Cloudflare Pages (Free Tier)** — permits commercial static sites with unlimited bandwidth, global CDN, and zero cost for initial launch. *(Recommended low-cost commercial alternative if minimizing burn.)*
