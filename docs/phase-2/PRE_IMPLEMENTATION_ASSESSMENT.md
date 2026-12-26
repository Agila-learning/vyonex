# VYONEX – PHASE 2 PRE-IMPLEMENTATION ASSESSMENT
## Project Commission (5%), Payment Verification & Owner Royalty Rewards

**Date:** 2026-12-24  
**Branch:** `master` (contains verified Phase 1 India Foundation edits in working tree; no untracked DB resets or `.apk` rebuilds)

---

### 1. Existing Files & Modules Inspected
- **Shared Packages:** [packages/shared-types](file:///c:/VYONEX/packages/shared-types), [packages/shared-utils](file:///c:/VYONEX/packages/shared-utils), [packages/validation](file:///c:/VYONEX/packages/validation), [packages/api-client](file:///c:/VYONEX/packages/api-client)
- **Phase 3 Projects & Milestones:** [project.model.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/models/project.model.ts), [projectMilestone.model.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/models/projectMilestone.model.ts), [projectConfig.model.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/models/projectConfig.model.ts), [project.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/project.service.ts), [projectProposal.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/projectProposal.service.ts), [projectWorkspace.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/projectWorkspace.service.ts), [projectAdmin.service.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/services/projectAdmin.service.ts), [project.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/projects/project.routes.ts)
- **Phase 5 Sponsorship Payments:** [payment.model.ts](file:///c:/VYONEX/apps/backend/src/modules/sponsorships/models/payment.model.ts), [campaignPaymentAffiliate.service.ts](file:///c:/VYONEX/apps/backend/src/modules/sponsorships/services/campaignPaymentAffiliate.service.ts)
- **Phase 6A Subscriptions & Razorpay:** [razorpayClient.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/razorpayClient.ts), [subscriptionWebhook.service.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/subscriptionWebhook.service.ts), [webhook.routes.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/webhook.routes.ts), [billingAndEvents.model.ts](file:///c:/VYONEX/apps/backend/src/modules/subscriptions/models/billingAndEvents.model.ts)
- **Phase 6C Rewards & Reconciliation:** [rewardPoints.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardPoints.service.ts), [rewardWallet.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardWallet.service.ts), [rewardReconciliation.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardReconciliation.service.ts), [rewardReferral.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardReferral.service.ts), [rewardSeeds.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardSeeds.service.ts), [rewardAdmin.service.ts](file:///c:/VYONEX/apps/backend/src/modules/rewards/services/rewardAdmin.service.ts)
- **Apps:** [ProjectDetailsScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/ProjectDetailsScreen.tsx), [ProjectWorkspaceScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/ProjectWorkspaceScreen.tsx), [RewardsHubScreen.tsx](file:///c:/VYONEX/apps/user-mobile/src/screens/RewardsHubScreen.tsx), [ProjectsManagementPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/ProjectsManagementPage.tsx), [RewardsManagementPage.tsx](file:///c:/VYONEX/apps/admin-web/src/pages/RewardsManagementPage.tsx), [AdminProjectsScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminProjectsScreen.tsx), [AdminRewardsScreen.tsx](file:///c:/VYONEX/apps/admin-mobile/src/screens/AdminRewardsScreen.tsx)

---

### 2. Existing Payment & Commission Capabilities
- **Subscriptions (`Phase 6A`):** Full Razorpay Subscriptions SDK wrapper (`createSubscription`, `fetchSubscription`, `fetchPayment`, `cancelSubscription`, `createRefund`, `verifySubscriptionCheckoutSignature`, `verifyRazorpayWebhookSignature`) with injected test adapter support (`setRazorpayGatewayAdapter`), idempotent webhook processing, and raw-body HMAC verification at `POST /api/v1/webhooks/razorpay`.
- **Sponsorships (`Phase 5`):** `CampaignPaymentModel` stores brand-creator commission breakdown (`platformCommissionAmount`, `netCreatorAmount`) with explicit `verificationSource` distinction (`MANUAL_EXTERNAL_RECORD` vs `RAZORPAY_WEBHOOK` vs `ADMIN_RECONCILED`).
- **Project Milestones (`Phase 3`):** `ProjectMilestoneModel` tracks `PENDING → SUBMITTED → APPROVED → PAID` with manual external payment references (`paymentProvider: 'NONE' | 'MANUAL_RECORD' | 'RAZORPAY'`, `paymentTrackingStatus: 'NOT_APPLICABLE' | 'PENDING_CONFIRMATION' | 'CONFIRMED_EXTERNALLY'`, `externalPaymentRef`).

---

### 3. Existing Reward Capabilities (`Phase 6C`)
- Atomic immutable points ledger (`RewardWalletModel`, `RewardTransactionModel`, `RewardEventClaimModel`) with Bronze/Silver/Gold/Platinum/Diamond levels, daily/monthly caps, expiry worker, fraud scoring (`RewardFraudCaseModel`), voucher/redemption workflows, and deterministic wallet-vs-ledger reconciliation (`rewardReconciliationService.reconcileAllWallets`).
- Already seeds `PROJECT_PUBLISHED`, `PROJECT_MILESTONE_APPROVED`, `PROJECT_COMPLETED` (requires `members.length > 0`), and `REFERRAL_QUALIFIED`.

---

### 4. Missing Functionality (To Be Implemented in Phase 2)
1. **Integer Paise Commission Math & Configurable Commission Policy:** Central `ProjectCommissionConfigModel` (`defaultRateBps = 500` / 5%, effective start/end dates, applicable categories/payment types, versioned audit log).
2. **Pre-Acceptance Commission Disclosure & Immutable Agreements:** `ProjectCommissionAgreementModel` storing owner/participant snapshot, bps, terms text, IP/user-agent metadata, and status before eligible collaboration acceptance or milestone checkout.
3. **Razorpay Order-Based Project Milestone Payment Lifecycle:** Standard Razorpay `orders.create` / `orders.fetch` / HMAC checkout signature (`order_id|payment_id`) / verified webhook handling (`order.paid`, `payment.captured`, `payment.failed`, `refund.processed`, `payment.dispute.*`) separated cleanly from historical `MANUAL_RECORD` entries.
4. **Append-Only Commission Ledger & Refund/Reversal Engine:** `ProjectPaymentTransactionModel`, `ProjectCommissionLedgerModel`, `ProjectPaymentRefundModel`, `ProjectPaymentWebhookEventModel` with proportional full/partial refund reversals, failure/pending state separation, and Super Admin approval.
5. **Expanded Owner Royalty Reward Triggers & Reversal:** Configurable rules for `ELIGIBLE_PROJECT_CONTRIBUTION`, `BUSINESS_COLLABORATION_COMPLETED`, `CLIENT_REFERRAL_QUALIFIED`, and `VERIFIED_BUSINESS_INTRODUCTION`, plus entity-scoped ledger reversal on payment refund/fraud.
6. **UI & Admin Views:** User Mobile agreement disclosure + milestone payment/commission/refund/royalty views; Admin Web Commission Config, Ledger, Transactions, Refunds, Rewards & Audit tabs; Admin Mobile Project Commission & Refund summary/review actions.

---

### 5. Proposed Files to Modify
- `packages/shared-types/src/index.ts`, `phase3.ts`, `phase6c.ts`
- `packages/shared-utils/src/index.ts`
- `packages/validation/src/phase3.ts`, `phase6c.ts`, `index.ts`
- `packages/api-client/src/index.ts`
- `apps/backend/src/modules/subscriptions/razorpayClient.ts`, `subscriptionWebhook.service.ts`
- `apps/backend/src/modules/projects/models/project.model.ts`, `projectMilestone.model.ts`
- `apps/backend/src/modules/projects/services/project.service.ts`, `projectProposal.service.ts`, `projectWorkspace.service.ts`
- `apps/backend/src/modules/projects/project.controller.ts`, `project.routes.ts`
- `apps/backend/src/modules/admin/admin.controller.ts`, `admin.routes.ts`
- `apps/backend/src/modules/rewards/services/rewardSeeds.service.ts`, `rewardPoints.service.ts`
- `apps/user-mobile/src/screens/CreateProjectScreen.tsx`, `ProjectDetailsScreen.tsx`, `ProjectWorkspaceScreen.tsx`, `RewardsHubScreen.tsx`
- `apps/admin-web/src/pages/ProjectsManagementPage.tsx` (plus dedicated Project Commission Management page & sidebar/route if appropriate) & `RewardsManagementPage.tsx`
- `apps/admin-mobile/src/screens/AdminProjectsScreen.tsx` & `AdminRewardsScreen.tsx`
- Matrix & Defect Register docs

---

### 6. Proposed New Files
- `packages/shared-types/src/phase2Commission.ts`
- `packages/validation/src/phase2Commission.ts`
- `apps/backend/src/modules/projects/models/projectCommissionConfig.model.ts`
- `apps/backend/src/modules/projects/models/projectCommissionAgreement.model.ts`
- `apps/backend/src/modules/projects/models/projectPaymentTransaction.model.ts`
- `apps/backend/src/modules/projects/models/projectCommissionLedger.model.ts`
- `apps/backend/src/modules/projects/models/projectPaymentRefund.model.ts`
- `apps/backend/src/modules/projects/models/projectPaymentWebhookEvent.model.ts`
- `apps/backend/src/modules/projects/services/projectCommission.service.ts`
- `apps/backend/src/modules/projects/services/projectPayment.service.ts`
- `apps/backend/tests/phase2-project-commission.integration.test.ts`
- `apps/admin-web/src/pages/ProjectCommissionsPage.tsx`
- `docs/phase-2/` documentation deliverables (`PHASE_2_PROJECT_COMMISSION_REPORT.md`, `PROJECT_COMMISSION_POLICY.md`, `PROJECT_PAYMENT_WORKFLOW.md`, `OWNER_ROYALTY_REWARD_RULES.md`, `PAYMENT_PROVIDER_BLOCKERS.md`)

---

### 7. Additive Database Changes
- New collections: `projectCommissionConfigs`, `projectCommissionAgreements`, `projectPaymentTransactions`, `projectCommissionLedgers`, `projectPaymentRefunds`, `projectPaymentWebhookEvents`.
- Additive optional fields on `projects` and `projectMilestones` preserving all existing records and semantics (`MANUAL_RECORD` / `CONFIRMED_EXTERNALLY`).

---

### 8. API Changes
- **User / Project Endpoints:** Commission disclosure & agreement acceptance (`GET /projects/:id/commission-disclosure`, `POST /projects/:id/commission-agreement`, `GET /projects/:id/commission-agreements`), Milestone Razorpay payment initiation & verification (`POST /projects/:id/milestones/:milestoneId/payments/initiate`, `POST /projects/:id/milestones/:milestoneId/payments/verify`), Project financial ledger summary (`GET /projects/:id/financials`), Milestone refund request (`POST /projects/:id/milestones/:milestoneId/refunds`).
- **Webhook Endpoint:** Existing `POST /api/v1/webhooks/razorpay` routed to `projectPaymentService` when event metadata/records correspond to project orders/payments/refunds/disputes.
- **Admin Endpoints:** `/api/v1/admin/projects/commission-config`, `/api/v1/admin/projects/commission-ledger`, `/api/v1/admin/projects/payments`, `/api/v1/admin/projects/agreements`, `/api/v1/admin/projects/refunds`, `/api/v1/admin/projects/refunds/:refundId/review`.

---

### 9. Risks to Existing Features & Mitigation
- **Phase 3 Backward Compatibility:** Existing [phase3-projects.integration.test.ts](file:///c:/VYONEX/apps/backend/tests/phase3-projects.integration.test.ts) accepts an application directly via `PATCH /projects/applications/:id/status { status: 'ACCEPTED' }` and marks a milestone `PAID` via `MANUAL_RECORD`.
  - *Mitigation:* Enforce commission agreement strictly before ALL Razorpay payment initiations (`initiateMilestonePayment`) and before proposal acceptance whenever `project.commissionRequiredForAcceptance === true` or `config.requireAgreementForLegacyApi === true`, while allowing explicit `acceptCommissionAgreement` or pre-accepted `ProjectCommissionAgreementModel` on new flows and keeping `MANUAL_RECORD` separated as unverified external bookkeeping (zero commission ledger entry created on unverified manual records).
- **Phase 6A Subscription Webhooks:** Shared `/api/v1/webhooks/razorpay` must distinguish subscription events from project order/payment events cleanly without breaking either.

---

### 10. External Razorpay Approvals / Credentials Required
1. `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are currently unconfigured in `apps/backend/.env` (`DEF-002`).
2. Automated marketplace split settlement (`95%` owner / `5%` platform via **Razorpay Route / Linked Accounts & Transfers API**) requires explicit **Razorpay Merchant approval, Route product activation, and payee KYC bank account linking** in the Razorpay Dashboard. Until enabled and configured, verified collections can be tracked in `ProjectCommissionLedger` with `settlementStatus: 'SETTLEMENT_PENDING_MANUAL_OR_ROUTE'` without fabricating split transfers.
