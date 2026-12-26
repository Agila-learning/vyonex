# VYONEX – Brevo Transactional Email Assessment

**Assessment Mode:** Read-Only Architecture Compatibility Review  
**Date:** 2026-12-25

---

## 1. Current Email Gaps in Codebase

- [auth.routes.ts](file:///C:/VYONEX/apps/backend/src/modules/auth/auth.routes.ts) and `auth.service.ts` implement `/forgot-password`, `/reset-password`, and `/verify-email` token generation & verification in MongoDB (`UserModel.emailVerificationTokenHash`, `passwordResetTokenHash`), **but do not yet dispatch external transactional emails** (requiring an `IEmailService` adapter).

---

## 2. Server-Side Brevo Integration Blueprint

1. **Email Provider Interface (`IEmailProvider`):**
   - Implement `BrevoEmailProvider` using Brevo's HTTPS `/v3/smtp/email` API (`BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`) strictly inside `apps/backend` (never expose API keys to clients).
2. **Template Coverage Across VYONEX Workflows:**
   - **Auth & Security:** Email verification link, password recovery reset code/link, Super Admin MFA change alert, welcome onboarding email.
   - **Projects & CRM:** New proposal/acceptance notifications, business enquiry receipt (customer tracking token notice — never leaking private CRM notes) and lead follow-up digest.
   - **Sponsorships & Billing:** Brand offer / agreement acceptance confirmations, ₹149/month Razorpay payment & GST invoice notifications (attaching/linking authenticated receipt), 7-day trial expiry reminder (`D-2`), and payment failure grace-period alerts.
   - **Admin Alerts:** High auth-failure bursts, critical worker failure alerts (`monitoring.ts`).
3. **Free-Tier Limit (`300 Emails / Day`) & Failure Handling:**
   - **300 emails/day cap** supports dev, pilot testing, and early launch (~50–100 active daily users), assuming marketing digests (`marketingEmails` opt-in) are disabled by default and high-frequency social likes/comments stay in-app + FCM rather than emailing every event.
   - **Quota & Reliability Strategy:**
     - Queue non-blocking email jobs or wrap dispatch in non-fatal `try/catch` with structured retry (`429` / `5xx`) and log suppression (redact recipient email hashes/PII in info logs).
     - **Upgrade Trigger:** Upgrade to **Brevo Starter ($9/month for 5,000+ emails/month without daily 300 cap)** as soon as daily transactional volume approaches 200/day or trial expiry reminders scale.
