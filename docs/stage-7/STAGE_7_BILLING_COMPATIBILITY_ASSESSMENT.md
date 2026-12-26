# VYONEX Stage 7 – Billing, Store Compliance & Payment Compatibility Assessment

**Assessment Date:** 2026-12-25  
**Platform:** VYONEX – Where Ideas Meet Opportunities  
**Current Billing Model:** Preserved intact (7-day eligible trial, ₹149/month = `14900 paise` INR, Razorpay UPI AutoPay / Cards / e-Mandate, strict Phase 6A entitlement gating, 5% project milestone commission, 10% default sponsorship campaign commission).

---

## 1. Executive Summary

VYONEX operates as an India-first B2B networking, video knowledge sharing, project collaboration, CRM lead-management, and creator sponsorship platform. Because Stage 7 preserves the approved **Razorpay UPI AutoPay / INR ₹149/month** membership policy and existing **5% project** and **10% sponsorship** commissions, mobile distribution on Google Play Store and Apple App Store triggers distinct platform billing rules that must be respected prior to public store submission.

| Revenue Stream | Nature of Purchase | Current Implementation | Google Play Billing Rule (India / Global) | Apple App StoreKit Rule |
|---|---|---|---|---|
| **VYONEX Premium Membership** (`₹149/mo`, 7-day trial) | Digital platform features, CRM access, translation quota, AI audio dubbing, loyalty perks | Razorpay subscription checkout (`UPI AutoPay`, Cards, e-Mandate) with strict `402 PAYMENT_REQUIRED` enforcement | **In-App Purchase Required** when unlocking digital features consumed inside Android app distributed via Google Play (India User Choice Billing may allow alternative billing only under Play's India program with service fee disclosure) | **In-App Purchase (StoreKit) Required** inside iOS app for digital content/features unless classified under Apple Reader / Enterprise outside-app B2B contracts without in-app checkout links |
| **Project Milestone Payments & 5% Commission** (`PROJECT_COMMISSION`) | Real-world / B2B freelance & business project service contracts | Explicit commission disclosure (`500 bps`), milestone escrow/payment ledger via Razorpay / admin-reconciled settlement | **Exempt from Play Billing** (physical/real-world services & B2B person-to-person freelance service contracts settled outside app goods) | **Exempt from Apple IAP (3.1.3(e) Person-to-Person / Real-World Services)** provided platform fees relate to services consumed outside the app |
| **Sponsorship & Brand Campaigns (10% Commission)** | Brand-to-creator marketing campaign deliverables & affiliate payouts | Brand escrow / Razorpay / verified payout reconciliation | **Exempt from Play Billing** when compensating creators for real-world/cross-platform advertising services | **Exempt from Apple IAP** when settling off-platform marketing/agency service deliverables |

---

## 2. Current Technical Compatibility Check in VYONEX

1. **Money Representation & Ledger Separation (`verified`):**
   - Membership (`14900 paise` INR) uses integer paise in `SubscriptionPlanModel` (`subscription.service.ts`) and separate webhook/payment/mandate/refund models (`billingAndEvents.model.ts`, `subscriptionCore.model.ts`).
   - Project 5% commission (`500 bps`) uses `ProjectCommissionConfigModel` and `ProjectPaymentTransactionModel` — zero shared ledger with membership or sponsorship payouts.
   - Sponsorship 10% commission remains isolated in `campaignPayment.model.ts` / `BrandAnalyticsDashboard.verifiedPaidExpenditure`.
2. **Backend Provider Abstraction (`verified`):**
   - `apps/backend/src/modules/subscriptions/razorpayClient.ts` isolates signature verification (`verifySubscriptionCheckoutSignature`) and checkout creation.
   - No hardcoded Razorpay-only checks inside `entitlement.service.ts` prevent adding a future Play Purchase Token (`GOOGLE_PLAY`) or Apple App Store Server API JWS (`APPLE_STOREKIT`) verifier that grants the exact same `SubscriptionModel` entitlement record!

---

## 3. Store Submission Action Plan Before Public Android/iOS Store Release

### 3.1 Android (Google Play Store)
- **Play-distributed APK/AAB:** Either:
  1. Integrate `react-native-iap` / Google Play Billing Library for digital membership (`vyonex_premium_monthly_inr149`) with a backend `/subscriptions/verify/google-play` receipt validation webhook & Real-Time Developer Notifications (RTDN), OR
  2. Enroll in Google Play **India User Choice Billing (UCB)** / Alternative Billing Only program where eligible in India (requires Google Play billing declaration, UX disclosure sheet, and reporting transactions to Google Play API).
- **Direct / Enterprise / Web Distribution:** Razorpay UPI AutoPay checkout works natively without Play Billing restrictions when users subscribe via Web (`admin-web` / web portal) or direct enterprise distribution.

### 3.2 iOS (Apple App Store)
- **App Store Review Guideline 3.1.1:** Unlocking digital in-app subscriptions (CRM, AI video dubbing, premium feed/creator tools) inside an iOS app requires **StoreKit 2 In-App Purchase** alongside any multi-platform account access purchased externally on the web.
- **Guideline 3.1.3(b) Multiplatform Services:** Users who subscribe on VYONEX Web via Razorpay UPI AutoPay can access their active `VYONEX_PREMIUM` entitlement seamlessly on iOS as long as the iOS binary does **not** surface external payment links/buttons directing users away from StoreKit (unless covered by an explicit storefront external-link entitlement).
- **Recommended Safe Rollout:** Keep Razorpay as the primary Web & direct India UPI AutoPay engine, keep backend `SubscriptionModel` provider-agnostic (`provider: 'RAZORPAY' | 'GOOGLE_PLAY' | 'APPLE_STOREKIT'`), and gate external checkout UI buttons cleanly per build flavor (`EXPO_PUBLIC_STORE_CHANNEL=web|play|appstore`).

---

## 4. Risks & Non-Goals Confirmed in Stage 7
- No speculative changes were made to live Razorpay pricing (`₹149/month`), trial length (`7 days`), strict entitlement middleware (`402 PAYMENT_REQUIRED`), 5% project commission, or 10% sponsorship commission.
- No simulated Play/Apple store receipts were added; real store verification must be tested with Google Play Console License Testers and Apple Sandbox StoreKit accounts when credentials and store listings are provisioned.
