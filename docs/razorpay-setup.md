# VYONEX – Razorpay Subscriptions & UPI AutoPay Setup Guide (Phase 6A)

## 1. Environment Variables

Configure these keys in `apps/backend/.env` (never commit secrets or expose them to mobile/web clients):

```env
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RAZORPAY_PLAN_ID_MONTHLY=plan_...
RAZORPAY_MODE=test
```

Use `RAZORPAY_MODE=test` for staging/local verification and `RAZORPAY_MODE=live` only when live KYC, UPI AutoPay merchant enablement, and live webhooks are configured.

## 2. Subscription Plan Creation (₹149/month)

In the Razorpay Dashboard (**Subscriptions → Plans → Create Plan**):
- **Plan Name:** VYONEX Premium Monthly
- **Billing Frequency:** Every `1` Month(s)
- **Amount:** `₹149.00` (`14900` paise, currency `INR`)
- Copy the resulting `plan_...` ID into `RAZORPAY_PLAN_ID_MONTHLY` (and update it via Admin Web if rotated).

## 3. Trial-to-Paid Billing Behaviour (`start_at`)

- New eligible accounts receive an immediate UTC **7-day free trial** (`subscriptionTrials` collection, one per account regardless of role switching).
- When a user initiates a subscription while their trial is still active, VYONEX sets Razorpay `start_at` to the user's `trialExpiresAt` Unix timestamp so the first ₹149 monthly debit occurs only after the trial expires.
- Users whose trial has already expired or been converted start billing immediately on mandate authorisation.
- Frontend callbacks never activate a subscription on their own: the server verifies Checkout signatures via `HMAC_SHA256(razorpay_payment_id + "|" + stored_subscription_id, RAZORPAY_KEY_SECRET)` and processes verified webhooks.

## 4. UPI AutoPay & Mandate Limits / RBI Considerations

- **UPI AutoPay** must be enabled explicitly on the merchant's Razorpay account (available for supported UPI apps such as Google Pay, PhonePe, Paytm, BHIM, Amazon Pay, subject to NPCI/RBI recurring mandate rules).
- ₹149/month (`14900` paise) is well under NPCI's Additional Factor of Authentication (AFA)-free e-mandate ceiling (₹15,000 per recurring transaction).
- Always distinguish mandate registration (`subscription.authenticated` -> `subscriptionMandates.status = ACTIVE`) from an actual captured monthly debit (`subscription.charged`).
- If UPI AutoPay is disabled in `subscriptionPlatformConfigs` or unavailable on a user's instrument, the UI offers **Debit/Credit Card Recurring Mandates** or **NetBanking e-Mandate** without silent method switching.

## 5. Webhook Configuration

Configure a webhook in Razorpay Dashboard pointing to:

```text
POST https://<your-api-domain>/api/v1/webhooks/razorpay
```

- Secret: must match `RAZORPAY_WEBHOOK_SECRET`.
- VYONEX preserves exact raw request bytes (`express.json({ verify })`) to validate `X-Razorpay-Signature` with constant-time comparison (`crypto.timingSafeEqual`).
- Webhook deduplication uses `X-Razorpay-Event-Id` (or SHA-256 fallback) in `subscriptionWebhookEvents` plus timestamp ordering checks to ignore out-of-order stale events.
- Recommended Razorpay events to subscribe:
  - `subscription.authenticated`
  - `subscription.activated`
  - `subscription.charged`
  - `subscription.pending`
  - `subscription.halted`
  - `subscription.cancelled`
  - `subscription.paused`
  - `subscription.resumed`
  - `subscription.completed`
  - `payment.failed`
  - `refund.processed`
  - `token.cancelled`

## 6. Local Webhook Testing

Using ngrok or Cloudflare Tunnel:
1. Start backend (`pnpm --filter @vyonex/backend dev`).
2. Expose port 5000: `ngrok http 5000`.
3. Register `https://<ngrok-host>/api/v1/webhooks/razorpay` in Razorpay Test Mode Webhooks with your `RAZORPAY_WEBHOOK_SECRET`.

## 7. Reconciliation, Failed Payments & Refunds

- **Grace Period:** Failed recurring charges move a subscription to `PAST_DUE` and set `gracePeriodEndsAt` (default 3 days, configurable by Super Admin).
- **Immutable Ledger & Refunds:** Confirmed payments in `subscriptionPayments` are never overwritten or deleted. Approved refunds invoke `razorpay.payments.refund(...)` and track status in `subscriptionRefunds` while recording `refundedAmountPaise`.
- **GST Invoices:** Generated sequentially (`VX-INV-...`) for verified captured payments in `subscriptionInvoices`, downloadable as binary PDF via `GET /api/v1/subscriptions/invoices/:invoiceId/pdf`. GST remains disabled (`0%`) by default unless enabled with a verified legal GSTIN by Super Admin.
