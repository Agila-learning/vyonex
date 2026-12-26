# VYONEX – Infrastructure Costs, Free-Plan Limits & Upgrade Triggers

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Estimated Monthly Cost Matrix (USD Reference Estimates)

| Component | Dev / Internal QA | Pilot / Soft Launch (Always-On) | Initial Commercial Launch | Production Scale |
|---|---|---|---|---|
| **MongoDB Atlas** | **$0** (M0 512 MB shared) | **$9** (Flex/Shared) or **$0** (M0 non-prod) | **~$57+** (**M10** 2 GB RAM, automated backups) | **$140+** (M20/M30 + read replicas) |
| **Render API + Socket.IO** | **$0** (local) | **$7** (Render Starter 512 MB) | **$7–$25** (Starter/Standard API) | **$50+** (Multi-instance Standard + Redis) |
| **Render Worker (`worker.ts`)** | `$0` (in-process) | Included via `ENABLE_IN_PROCESS_WORKERS=true` | **$7** (Dedicated Render Worker) | **$25+** (Dedicated FFmpeg/AI workers) |
| **Admin Web Hosting** | `$0` (local Vite) | **$0** (**Cloudflare Pages**) or **$20** (**Vercel Pro**) | **$0** (**Cloudflare Pages**) or **$20** (**Vercel Pro**) | **$20+** (Vercel Pro / Cloudflare Pro) |
| **Media & Video Storage** | **$0** (Local disk) | **$0** (**Cloudinary Free**: 25 credits, 100 MB video cap) | **~$10–$30** (Private **S3 + CloudFront**) or **$89** (Cloudinary Plus) | **Usage-based** (**S3 + CloudFront** recommended over Cloudinary credits) |
| **Push Notifications (FCM)** | **$0** | **$0** | **$0** | **$0** (Free unlimited FCM) |
| **Transactional Email (Brevo)** | **$0** (300/day free) | **$0** (300/day free) | **$9** (Brevo Starter) | **$25+** |
| **Total Estimated Burn** | **$0/mo** | **~$16/mo** *(Cloudflare Pages + Render Starter + Cloudinary Free + M0/M2)* | **~$100–$120/mo** *(M10 + Render API/Worker + S3/CloudFront + Brevo)* | **$260+/mo** |

---

## 2. Critical Free-Plan Constraints & Upgrade Triggers

1. **Vercel Hobby (`$0`):** Disallowed for commercial applications — **must upgrade to Vercel Pro ($20/mo)** or use **Cloudflare Pages ($0 commercial-permitted)** before launch.
2. **Render Free (`$0`):** Sleeps after 15m inactivity & loses local files — unsuitable for Socket.IO or Razorpay webhooks. Upgrade to **Render Starter ($7/mo)** immediately for any external/demo deployment.
3. **Cloudinary Free (`25 credits/mo`, `100 MB` video max):** 25 GB combined bandwidth/storage/transformations burns fast once video feeds get traffic. Trigger switch to **S3 + CloudFront** (or Cloudinary Plus) as soon as monthly video bandwidth exceeds 15 GB or uploads exceed 95 MB.
4. **MongoDB Atlas M0 (`512 MB`, 500 max connections):** Insufficient backup SLA and burst throughput for live billing. Upgrade to **M10** before onboarding paying ₹149/month subscribers.
5. **Brevo Free (`300 emails/day`):** Trigger upgrade to Starter ($9/mo) at ~200 emails/day or > 3,000 MAU.
