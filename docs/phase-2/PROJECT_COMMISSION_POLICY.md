# VYONEX – PROJECT COMMISSION POLICY (`5%` / `500 bps`)

**Policy Version:** 1.0 (Initial Configurable Seed)  
**Default Commission Rate:** **5% (`500` basis points)**  
**Currency & Arithmetic:** `INR` represented strictly in **integer paise** (`commissionPaise = round(grossEligiblePaymentPaise * commissionRateBps / 10000)`).

---

## 1. Worked Commission Example (Integer Paise)

| Description | Paise | INR Display |
| --- | ---: | ---: |
| Eligible milestone payment successfully received | `10,000,000` | `₹1,00,000` |
| VYONEX commission at 5% (`500 bps`) | `500,000` | `₹5,000` |
| Project owner's net share (before applicable statutory taxes / gateway deductions) | `9,500,000` | `₹95,000` |

---

## 2. What IS vs IS NOT Commissionable

### Commissionable (Eligible Transactions)
- Verified project milestone payments processed through the approved Razorpay Order payment workflow (`ProjectPaymentTransaction.status = 'VERIFIED'`), backed by cryptographic checkout/webhook verification and an accepted immutable `ProjectCommissionAgreement`.

### Non-Commissionable (Zero Commission Calculated)
- Project proposal estimates or project `budgetRange` estimates.
- Unapproved (`PENDING`, `IN_PROGRESS`, `SUBMITTED`, `REJECTED`) milestones.
- Failed, cancelled, abandoned, or pending payments (`INITIATED`, `PROCESSING`, `FAILED`).
- Historical or current manual external bookkeeping entries (`paymentProvider = 'MANUAL_RECORD'`, `paymentTrackingStatus = 'CONFIRMED_EXTERNALLY'`).
- Compensation types marked `VOLUNTEER` unless explicitly enrolled with a commission agreement.
- Amounts never actually captured/received by the payment provider.

---

## 3. Immutable Agreements & Configurable Versions

1. Super Admin configures global commission settings (`ProjectCommissionConfigModel`: percentage/bps, effective start/end date, applicable categories, applicable payment types, enabled flag, terms snapshot) with every edit appended to `auditHistory` and `adminAuditLogs`.
2. Before accepting an eligible proposal/arrangement on commission-gated projects or initiating any verified milestone payment, VYONEX presents the disclosure and captures an immutable `ProjectCommissionAgreementModel` snapshot (policy version, bps, terms snapshot, participating user IDs, timestamp, acceptor ID, IP/user-agent metadata).
3. Changing future commission rates creates a new policy version (`policyVersion + 1`) and **never** retroactively alters historical agreements, verified transactions, or append-only `ProjectCommissionLedger` records. Future projects or transactions under a changed policy require explicit re-acceptance.

---

## 4. Separation from ₹149/month Membership & Royalty Points

- **Membership (`₹149/month` + `7-day trial`):** Unchanged subscription entitlement system under Razorpay Subscriptions.
- **Project Commission (`5%`):** Transactional service commission on verified project milestone collections.
- **Owner Royalty Rewards:** Non-cash platform loyalty points governed by Phase 6C immutable ledger & tiers.
