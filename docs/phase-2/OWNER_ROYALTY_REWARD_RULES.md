# VYONEX – OWNER ROYALTY REWARD RULES

**Module Reused:** Phase 6C Immutable Rewards & Loyalty Engine (`RewardPointsService`, `RewardWalletService`, `RewardReconciliationService`, `RewardFraudDetectionService`)  
**Tiers Preserved:** `BRONZE`, `SILVER`, `GOLD`, `PLATINUM`, `DIAMOND`

---

## 1. Important Non-Cash Financial Distinction

Reward points are **NOT**:
- Cash project commission (`5%` monetary ledger is completely separate).
- A bank balance or stored-value payment instrument.
- Company equity, shares, or guaranteed monetary royalty.
- An automatic payout entitlement.

Points are governed by configurable rules, expiry policies, fraud detection, redemptions from Super Admin-configured reward catalogs/coupons/experiences, and strict wallet-vs-ledger reconciliation.

---

## 2. Verified Royalty & Collaboration Point Triggers

No points are awarded merely for creating a draft project or submitting a proposal. Points are awarded only on verified business outcomes with deduplicated `claimKey` idempotency and daily/monthly caps:

| Rule Code | Trigger Event | Default Points | Caps (Daily / Monthly) | Verification Condition |
| --- | --- | ---: | ---: | --- |
| `PROJECT_COMPLETED` | Project completed | `150` | `300 / 3,000` | Project transitioned to `COMPLETED` with ≥ 1 non-owner collaborator |
| `BUSINESS_COLLABORATION_COMPLETED` | Multi-party collaboration finished | `100` | `300 / 2,000` | Verified non-solo project completion for owner & collaborators |
| `ELIGIBLE_PROJECT_CONTRIBUTION` | Milestone payment verified | `60` | `240 / 2,400` | Verified Razorpay milestone payment settled (`payee !== payer`) |
| `CLIENT_REFERRAL_QUALIFIED` | Referred client pays milestone | `120` | `360 / 3,600` | Referred payer (non-fraudulent `ReferralRegistration`) completes verified milestone payment |
| `VERIFIED_BUSINESS_INTRODUCTION` | Business invitation leads to paid work | `80` | `240 / 2,400` | Inviter receives points when invited collaborator completes a verified paid milestone |

*(Legacy `PROJECT_PUBLISHED` & `PROJECT_MILESTONE_APPROVED` rules remain active for Phase 3/6C compatibility.)*

---

## 3. Reversal on Refund, Dispute, or Fraud

When a verified milestone payment is **100% refunded** or lost in a **chargeback/dispute (`payment.dispute.lost`)**, `rewardPointsService.reverseActivityPointsForEntity` creates an immutable negative `REVERSED` ledger transaction (preserving original entries for audit), decrements `availablePoints`/`lifetimeEarnedPoints`, increments `reversedPoints`, and resynchronizes the user's tier level without introducing discrepancies in `rewardReconciliationService.reconcileAllWallets()`.
