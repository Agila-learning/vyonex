# VYONEX – PAYMENT PROVIDER DEPENDENCIES & BLOCKERS

**Audit Date:** 2026-12-25  
**Gateway Evaluated:** Razorpay (`apps/backend/src/modules/subscriptions/razorpayClient.ts`)

---

## 1. Environment & Credential Blockers (Unchanged Outside Code)

1. **`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`:**
   - Not populated in local/sandbox `apps/backend/.env` (`DEF-002`).
   - Verified milestone payment creation (`initiateMilestonePayment`) calls `IRazorpayGateway.createOrder` and returns HTTP `503 RAZORPAY_NOT_CONFIGURED` cleanly until live/sandbox merchant keys are supplied. No fake checkout tokens or fake payment successes are generated in production code.

---

## 2. Marketplace / Automated Split-Settlement Dependency (Razorpay Route)

1. **Automated Payout / 95%–5% Split Transfer:**
   - Standard Razorpay `Orders` + `Payments` captures `100%` of the gross milestone payment into VYONEX's primary merchant account.
   - Automatically splitting/routing **95% (`netOwnerAmountPaise`)** to a project owner or freelancer bank account requires:
     1. Explicit **Razorpay Route (Marketplace / Linked Accounts)** product approval on the merchant account.
     2. Payee KYC, PAN, GST/bank verification, and Linked Account creation (`acc_...`) via Razorpay Accounts API.
     3. Route Transfer authorization and tax/TDS/TCS compliance configuration by qualified Indian tax/legal counsel.
2. **Current Safe Implementation:**
   - Every `ProjectPaymentTransaction` explicitly records `settlementStatus: 'SETTLEMENT_PENDING_MANUAL_OR_ROUTE'`.
   - VYONEX never marks `ROUTE_TRANSFER_INITIATED` or pretends an automated owner payout occurred without live Razorpay Route enablement and credentials.

---

## 3. Native Mobile Checkout SDK Dependency

- `apps/user-mobile` invokes backend order initiation and exposes server-verified checkout verification (`verifyMilestonePayment`) + status tracking. Full one-tap native checkout inside APK builds requires integrating `react-native-razorpay` (custom Dev Client / native build) + App Store / Play Store billing review where applicable (`DEF-008`).

---

## 4. Test Verification Scope Honesty

- Automated integration tests in [phase2-project-commission.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase2-project-commission.integration.test.ts) exercise real MongoDB Atlas (`vyonex_test`), real Express/Zod/RBAC middleware, real HMAC-SHA256 checkout & webhook signature verification, and real append-only commission ledger/refund/reward state transitions using an **injected deterministic `IRazorpayGateway` mock adapter** via `setRazorpayGatewayAdapter`.
- **Real Razorpay sandbox/live settlement calls remain `BLOCKED_PENDING_CREDENTIALS` (`DEF-002`)** until valid Razorpay credentials and Route permissions are provided.
