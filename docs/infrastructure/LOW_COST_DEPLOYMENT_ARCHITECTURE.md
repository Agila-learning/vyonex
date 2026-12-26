# VYONEX – Low-Cost Cloud Deployment Architecture Assessment

**Assessment Mode:** Read-Only Architectural Compatibility Review  
**Date:** 2026-12-25  
**Preserved Policies:** 7-day eligible trial, ₹149/month (`14900` paise INR) membership, strict `402` gating, 5% project commission, 10% sponsorship commission, MongoDB Atlas database.

---

## 1. Proposed Stack Compatibility Verdict

| Layer | Candidate Service | Compatibility with VYONEX Monorepo | Commercial / Stage Recommendation |
|---|---|---|---|
| **Media & Video Storage/CDN** | **Cloudinary** | Compatible via a new `CloudinaryStorageAdapter` implementing `IStorageAdapter` ([storage.types.ts](file:///C:/VYONEX/apps/backend/src/common/storage/storage.types.ts)) alongside `local` and `s3`. | Viable for **Dev / Demo / Initial Launch** (watch 25 credits & 100 MB video limit); keep S3 + CloudFront ready for video-heavy scale. |
| **Super Admin Web** | **Vercel** | Fully compatible with Vite SPA build (`dist/index.html`, 1,660 modules) when SPA fallback routing is configured. | **Commercial Caution:** Vercel Hobby is strictly **non-commercial**. Commercial VYONEX requires **Vercel Pro** (or commercial-friendly free static hosting such as **Cloudflare Pages**). |
| **Backend + Socket.IO** | **Render** | Compatible via Node 20+, `pnpm -r build` + `pnpm --filter @vyonex/backend start`, `/api/v1/health`, and WebSocket upgrades ([socket.ts](file:///C:/VYONEX/apps/backend/src/modules/messaging/socket.ts)). | Render Free sleeps after 15m inactivity (breaks Socket.IO & in-process timers) + uses ephemeral disk; **Render Starter ($7/mo)** minimum for initial launch. |
| **Database** | **MongoDB Atlas** | Currently connected via Mongoose (`TLSv1.2` pinned for `mongodb+srv://` in [database.ts](file:///C:/VYONEX/apps/backend/src/config/database.ts)). | Keep M0/M2 for dev/demo; upgrade to **M10+ dedicated replica set** for production launch SLA & backups. |
| **Push Notifications** | **Firebase Cloud Messaging (FCM)** | Compatible with existing `PushNotificationProvider` hook in [notification.service.ts](file:///C:/VYONEX/apps/backend/src/modules/notifications/notification.service.ts), preserving `NotificationModel`. | **Recommended** across Android, iOS (via APNs bridge), Web Push, and Expo dev/EAS builds. |
| **Transactional Email** | **Brevo (SMTP / REST API)** | Requires adding a server-side `BrevoEmailProvider` implementing verification, password reset, CRM, sponsorship, and billing mailers. | **Recommended** for initial launch (`300 emails/day` free tier); upgrade to paid plan when daily auth/receipt volume grows. |

---

## 2. Logical Topology Diagram

```mermaid
flowchart TB
  UM["User Mobile (Expo Android/iOS)"] -->|"HTTPS REST + WSS Socket.IO"| RENDER["Render Web Service (Node.js + Express + Socket.IO)"]
  AM["Super Admin Mobile (Expo Android/iOS)"] -->|"HTTPS REST (ADMIN scope)"| RENDER
  AW["Super Admin Web (Vercel Pro / Cloudflare Pages)"] -->|"HTTPS REST"| RENDER

  RENDER -->|"Mongoose TLS 1.2"| ATLAS["MongoDB Atlas (vyonex_dev / vyonex_prod)"]
  RENDER -->|"Signed Upload & Restricted Delivery"| CLOUD["Cloudinary (Videos, Images, Subtitles, Dubs)"]
  RENDER -->|"Server API (Secret Key)"| BREVO["Brevo Transactional Email API"]
  RENDER -->|"FCM HTTP v1 Service Account"| FCM["Firebase Cloud Messaging"]
  FCM -->|"Push Payload"| UM
  FCM -->|"Push Payload"| AM
  RENDER -->|"Billing / Webhooks"| RZP["Razorpay UPI AutoPay & Cards"]
  RENDER -->|"Async STT / Translate / TTS"| OAI["OpenAI / Speech Providers + ffmpeg-static"]
```

---

## 3. Lifecycle Fit Recommendation

1. **Development:** Local disk storage (`STORAGE_PROVIDER=local`) + Atlas `vyonex_dev` + local Vite + Expo Go/dev client.
2. **Demo / Pilot:** Vercel Pro (or Cloudflare Pages) + Render Starter (`ENABLE_IN_PROCESS_WORKERS=true` with Cloudinary authenticated assets) + Atlas M0/M2 + Brevo Free + FCM.
3. **Initial Launch:** Render Starter (`vyonex-api`) + Render Background Worker (`vyonex-worker`) + Vercel Pro + Cloudinary Plus/S3 + Atlas M10 + Brevo Starter + FCM + Razorpay Live.
4. **Production Scale:** Multi-instance backend + Redis (`@socket.io/redis-adapter`) + private AWS S3 + CloudFront signed URLs + Atlas M10+/M30 + dedicated FFmpeg/AI workers.
