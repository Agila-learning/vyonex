# VYONEX Stage 10 – Live Payment Verification Report

**Product:** VYONEX – Where Ideas Meet Opportunities  
**Stage:** 10  
**Policy Baseline Preserved:** ₹149/month (`14900` paise INR), 7-day UTC trial, strict `402` gating, `5%` (`500` bps) project commission, `10%` sponsorship commission, separate points ledger.

---

## 1. Payment & Financial Verification Status

| Workflow | Local Automated E2E Status (`vyonex_test`) | Live Razorpay Sandbox Status (`test` keys) | Classification |
|---|---|---|---|
| **Membership Subscription Checkout (`₹149/mo` UPI AutoPay / Card)** | Tested via `IRazorpayGateway` adapter + real HMAC SHA-256 signature verification (`phase6a-subscriptions`, `stage9-e2e`) | Not tested against live Razorpay API (missing `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID_MONTHLY`) | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** |
| **Webhook Signature & Idempotency (`X-Razorpay-Signature`, `X-Razorpay-Event-Id`)** | Verified raw-body `timingSafeEqual` & event deduplication (`phase6a-subscriptions`, `stage9-e2e`) | Pending live HTTPS webhook URL + Razorpay Dashboard `RAZORPAY_WEBHOOK_SECRET` | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** |
| **Subscription Renewal, Payment Failure Grace & Cancellation** | Tested via deterministic mocks on `vyonex_test` (`phase6a-subscriptions`) | Requires live Razorpay test mandate charge/halt/cancel events | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** |
| **5% Project Milestone Payment, Commission Ledger & Partial/Full Refund Reversal** | Verified integer-paise arithmetic (`500,000` paise on `₹1,00,000`) & proportional refund reversal (`phase2-project-commission`, `stage9-e2e`) | Pending live Razorpay order capture & refund API test | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** |
| **10% Sponsorship Payment & Manual vs Verified Spend Isolation** | Verified separation from 5% project ledger & manual external spend isolation (`stage5-sponsorships`, `stage9-e2e`) | Pending live Razorpay test capture | **`BLOCKED_BY_EXTERNAL_DEPENDENCY`** |
| **Razorpay Route Split Settlements / Payouts** | Not enabled or claimed | Requires live Razorpay Route KYC onboarding & linked-account approval | **`NOT_TESTED`** |

> Per Stage 10 strict rules, **zero synthetic live payment claims** are recorded. Live sandbox checkout and webhook verification will execute immediately once test keys and staging HTTPS webhook URL are configured.
