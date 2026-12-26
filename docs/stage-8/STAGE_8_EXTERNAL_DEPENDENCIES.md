# VYONEX Stage 8 – External Dependencies & Pre-Launch Register

**Date:** 2026-12-25  

---

## External Dependencies Out of Internal Development Scope (Not Mocked)

1. **`DEF-002` — Live Payment & AI Keys:** Production `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (for live UPI AutoPay / Route creator payouts), `OPENAI_API_KEY`, and external creator social OAuth tokens.
2. **`DEF-003` — Production Cloud Infrastructure:** Live Render Web/Worker services, Vercel Pro or Cloudflare Pages for Admin Web, Cloudinary or Private AWS S3 + CloudFront CDN, and MongoDB Atlas M10+ production cluster (assessed in `docs/infrastructure/*`).
3. **`DEF-004` — External Auth Providers (`501`):** Mobile OTP SMS, Google OAuth, and Apple Sign-In remain intentionally gated at `501` until external provider keys/console apps are provisioned.
4. **`DEF-013` — External Push & Transactional Email Dispatch:** FCM HTTP v1 service account + mobile `google-services.json` and Brevo transactional API key (assessed in [FIREBASE_NOTIFICATION_ASSESSMENT.md](file:///C:/VYONEX/docs/infrastructure/FIREBASE_NOTIFICATION_ASSESSMENT.md) and [BREVO_EMAIL_ASSESSMENT.md](file:///C:/VYONEX/docs/infrastructure/BREVO_EMAIL_ASSESSMENT.md)).
5. **App Store & Play Store Billing Compliance:** Google Play Billing / India UCB and Apple StoreKit 2 wrappers required before public store distribution of paid digital subscriptions ([STAGE_7_BILLING_COMPATIBILITY_ASSESSMENT.md](file:///C:/VYONEX/docs/stage-7/STAGE_7_BILLING_COMPATIBILITY_ASSESSMENT.md)).
6. **`DEF-007` / `DEF-008` — Legal Sign-Off:** Formal counsel review of Privacy Policy, Refund Policy, ₹149/month mandate text, 5%/10% commission terms, and AI disclosure.
7. **Live Device / Browser Visual Walkthrough:** Deferred cleanly to Stage 9 E2E execution against live dev servers/devices.
