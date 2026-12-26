# VYONEX – VERIFIED PROJECT PAYMENT WORKFLOW

**Models:** `projectMilestones`, `projectCommissionAgreements`, `projectPaymentTransactions`, `projectCommissionLedgers`, `projectPaymentRefunds`, `projectPaymentWebhookEvents`  
**Gateway Module:** [razorpayClient.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/razorpayClient.ts) & [projectPayment.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/projectPayment.service.ts)

---

## 1. Milestone & Verified Payment State Flow

Existing milestone statuses remain preserved:

`PENDING` → `IN_PROGRESS` / `SUBMITTED` → `APPROVED` → `PAID`

### Payment Transaction Lifecycle
1. **Approval Gate:** Milestone must be `APPROVED` with `amount >= ₹1` (`100 paise`), initiated by an authorized project member (`owner` or collaborator).
2. **Agreement Gate:** Project must have an `ACTIVE` immutable `ProjectCommissionAgreement` accepted by the project owner.
3. **Order Initiation (`POST /projects/:id/milestones/:milestoneId/payments/initiate`):**
   - Validates `idempotencyKey` (safe retry returns the existing order/transaction).
   - Calls `IRazorpayGateway.createOrder` with `notes.vyonexScope = 'PROJECT_MILESTONE'`.
   - Creates `ProjectPaymentTransaction` (`status: 'PROCESSING'`, `verificationStatus: 'UNVERIFIED'`) snapshotting `commissionBpsApplied` and `commissionPolicyVersion` from the agreement.
4. **Authoritative Verification (Checkout Signature + API Cross-Check + Webhook):**
   - **Checkout verification (`POST .../payments/verify`):** Verifies `HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)` via `timingSafeEqual` AND calls `IRazorpayGateway.fetchPayment` to confirm `status === 'captured'`, `amount === grossAmountPaise`, and `currency === 'INR'`.
   - **Webhook verification (`POST /api/v1/webhooks/razorpay`):** Verifies raw-body `X-Razorpay-Signature` HMAC, deduplicates by unique `eventId` in `projectPaymentWebhookEvents`, handles `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`, `payment.dispute.created`, and `payment.dispute.lost`.
5. **Idempotent Ledger Recording:**
   - Creates exactly one `COMMISSION_CHARGE` row in append-only `projectCommissionLedgers` (`idempotencyKey: ledger-charge:<txId>`), recording gross, commission, GST/gateway fee fields, net owner amount, and verification reference.
   - Updates `ProjectMilestone` to `status: 'PAID'`, `paymentProvider: 'RAZORPAY'`, `paymentTrackingStatus: 'VERIFIED'`, storing paise fields.
6. **Manual External Records Preserved:**
   - `MANUAL_RECORD` updates keep `paymentTrackingStatus: 'CONFIRMED_EXTERNALLY'`, never create gateway transactions, never calculate commission ledgers, and cannot be converted into verified Razorpay transactions.

---

## 2. Refunds, Reversals & Disputes

1. **Refund Request (`POST .../refunds`):** Validates requester is project payer/payee/owner, checks no concurrent `REQUESTED`/`APPROVED`/`PROCESSING` refund exists, verifies `refundAmountPaise <= remainingGrossPaise`, and pre-computes proportional `commissionAdjustmentPaise` & `netOwnerAdjustmentPaise`.
2. **Super Admin Review (`POST /admin/projects/refunds/:refundId/review`):** Rejects cleanly or approves and invokes `IRazorpayGateway.createRefund`.
3. **Confirmation Rule:** Refund stays `PROCESSING` until Razorpay confirms `processed` (synchronously or via `refund.processed` webhook). Only upon provider confirmation does VYONEX append a `PARTIAL_REFUND_REVERSAL` or `FULL_REFUND_REVERSAL` ledger entry referencing the original `COMMISSION_CHARGE` entry, update `refundedAmountPaise`, and trigger full reward point reversal if 100% refunded.
4. **Disputes / Chargebacks:** `payment.dispute.created` flags `DISPUTED`; `payment.dispute.lost` appends `DISPUTE_REVERSAL` and reverses related milestone contribution points.
