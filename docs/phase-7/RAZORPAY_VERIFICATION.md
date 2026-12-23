# VYONEX – Razorpay Subscription & Payment Verification Report

**Model:** VYONEX Premium — ₹149/month (`14900` paise INR), 7-day UTC free trial (`trialDays: 7`), recurring UPI AutoPay / Cards / e-Mandates.

---

## 1. Verification Status Matrix (Strict Separation)

| Stage | Verification Type | Status | Notes |
| --- | --- | --- | --- |
| **Test Suite Mock/Local Gateway (`vyonex_test`)** | Automated vitest suite (`phase6a-subscriptions.integration.test.ts`, 4 tests) | **PASS** | Verified integer-paise math, 7-day UTC trial auto-start, role-switch anti-abuse, HTTP 402 gating after trial expiry, server HMAC checkout verification (`crypto.timingSafeEqual`), idempotent webhook deduplication, grace-period failure recovery, Admin refund approval, and sequential GST PDF invoice generation. |
| **External Credential Check (`verify:integrations`)** | CLI probe (`verifyExternalIntegrations.ts`) | **BLOCKED (Pending Sandbox Credentials)** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `RAZORPAY_PLAN_ID_MONTHLY` are currently unset in `apps/backend/.env`. |
| **Live Razorpay Test Sandbox** | Manual / staging test-card & UPI mandate checkout | **NOT TESTED** | Pending merchant test API keys and sandbox webhook tunnel (`https://staging-api.vyonex.com/api/v1/webhooks/razorpay`). |
| **Production Live Payments** | Real `rzp_live_*` charges | **NOT AUTHORIZED / NOT TESTED** | Forbidden until explicit merchant KYC, RBI e-mandate / UPI AutoPay activation, and sign-off. |

---

## 2. Safeguards Audited in Code

1. **No Client-Only Activation**: Checkout verify (`POST /subscriptions/:id/checkout/verify`) validates HMAC-SHA256 signature server-side (`RAZORPAY_KEY_SECRET`) and checks payment state against Razorpay before updating subscription status.
2. **Raw Body Webhook Verification**: Express `app.ts` captures exact raw `Buffer` (`req.rawBody`) prior to JSON parsing and validates `X-Razorpay-Signature` with `crypto.timingSafeEqual` inside `webhook.routes.ts`. Unverified/malformed signatures return `400` and log a security warning.
3. **Webhook Idempotency**: `subscriptionWebhookEvents` enforces a unique index on `eventId` (`X-Razorpay-Event-Id`), preventing duplicate charge ledger entries or double entitlement extensions on retries.
4. **Integer Paise & Invoices**: ₹149 is strictly stored as `14900` paise (`amountPaise`), generating GST-ready `PDFKit` binary streams.
5. **Cancellation & Grace Period**: Cycle-end cancellation preserves paid entitlement until `currentPeriodEnd`; failed recurring payments enter a configurable grace period before entitlement suspension.

---

## 3. Live Sandbox Verification Checklist (When Keys Are Added)
1. Set `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET=...`, `RAZORPAY_WEBHOOK_SECRET=...`, and `RAZORPAY_PLAN_ID_MONTHLY=plan_...` in staging `.env`.
2. Run `pnpm --filter @vyonex/backend verify:integrations` — verify `razorpay.status === "VERIFIED"`.
3. Configure Razorpay Dashboard Test Webhook URL to `/api/v1/webhooks/razorpay` subscribed to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `payment.failed`, `subscription.halted`, `subscription.cancelled`, `refund.processed`.
4. Execute one end-to-end test trial -> UPI AutoPay / test-card checkout -> webhook charge -> invoice download -> refund test flow without touching production.
